import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import initSqlJs, { type SqlJsStatic, type Database } from 'sql.js';
import type { Migration } from '../lib/migrations';
import { openVault, fromBase64, MAX_PAYLOAD_BYTES } from './vaultCrypto';

// A real backup downloaded from the first vault build (schema 007), fictional data only.
// Never regenerate it: it stands for files people already hold.
const golden=readFileSync('src/demo/fixtures/v1-schema-007.engram-vault','utf8');
const passphrase='fictional golden backup passphrase';
const recovery='EGV1-19DD95AE-05729DB2-F02F9925-9081B6C9-5D535CA8-BA7B85DF-393E652D-CD663191';

const addColumn:Migration={name:'008_test_column',sql:"ALTER TABLE engram_items ADD COLUMN mood TEXT NOT NULL DEFAULT 'unset';"};
// Dropping a parent table is the case where enforced foreign keys would lose child rows.
const rebuildParent:Migration={name:'009_test_rebuild',sql:`CREATE TABLE archive_new (
  uuid TEXT PRIMARY KEY, person_id INTEGER NOT NULL REFERENCES persons(id), file_name TEXT NOT NULL, mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL, sha256 TEXT NOT NULL, bytes_b64 TEXT NOT NULL, captured_at TEXT NOT NULL, note TEXT);
INSERT INTO archive_new SELECT uuid,person_id,file_name,mime_type,byte_size,sha256,bytes_b64,captured_at,NULL FROM archive_sources;
DROP TABLE archive_sources;
ALTER TABLE archive_new RENAME TO archive_sources;`};

let SQL:SqlJsStatic,sqlite:Uint8Array<ArrayBuffer>,shipped:Migration[];
let demo:typeof import('./db'),migrations:typeof import('../lib/migrations');

/** Start an app session whose build knows the given migrations. */
async function session(known:readonly Migration[]){
  vi.resetModules();
  vi.doMock('sql.js/dist/sql-wasm.wasm?url&inline',()=>({default:'data:application/wasm;base64,'+readFileSync('node_modules/sql.js/dist/sql-wasm.wasm').toString('base64')}));
  demo=await import('./db');migrations=await import('../lib/migrations');
  await migrations.applyMigrations(demo.db,known);
}
function edited(sql:string):Uint8Array{
  const d:Database=new SQL.Database(sqlite);
  try{d.run(sql);return d.export();}finally{d.close();}
}
describe('restoring backups made by older versions',()=>{
  beforeAll(async()=>{
    vi.spyOn(console,'log').mockImplementation(()=>{});
    SQL=await initSqlJs();
    const payload=await openVault(golden,{method:'passphrase',secret:passphrase});
    sqlite=fromBase64(JSON.parse(new TextDecoder().decode(payload)).sqlite,MAX_PAYLOAD_BYTES);
    shipped=(await import('../lib/migrations')).getMigrations();
  },20000);
  beforeEach(()=>{vi.spyOn(console,'log').mockImplementation(()=>{});});

  it('the first vault build\'s file still opens with its recovery key',async()=>{
    expect((await openVault(golden,{method:'recovery',secret:recovery})).length).toBeGreaterThan(0);
  });
  it('the first vault build\'s file restores in the current build',async()=>{
    await session(shipped);
    const p=await demo.prepareDatabaseRestore(sqlite);
    expect(p.summary).toMatchObject({profiles:2,originals:1});
    expect(p.summary.experiences).toBeGreaterThanOrEqual(33);
    p.dispose();
  });
  it('upgrades an older backup and keeps every record',async()=>{
    const known=[...shipped,addColumn,rebuildParent];
    await session(known);
    const before=edited("UPDATE engram_items SET source_uuid=(SELECT uuid FROM archive_sources) WHERE id=1");
    const source=new SQL.Database(before);
    const tables=['persons','life_phases','engram_items','transformations','archive_sources'];
    const counts=tables.map(t=>source.exec(`SELECT COUNT(*) FROM ${t}`)[0].values[0][0]);source.close();
    const p=await demo.prepareDatabaseRestore(before,known);
    expect(p.summary.upgraded).toBe(true);
    // Staged only: the open session is untouched until commit.
    expect((await demo.db.query('SELECT COUNT(*) n FROM engram_items'))[0].n).toBe(0);
    p.commit();
    for(const [i,t] of tables.entries())expect((await demo.db.query(`SELECT COUNT(*) n FROM ${t}`))[0].n).toBe(counts[i]);
    expect((await demo.db.query('SELECT mood,source_uuid FROM engram_items WHERE id=1'))[0]).toMatchObject({mood:'unset',source_uuid:expect.any(String)});
    expect((await demo.db.query('PRAGMA foreign_keys'))[0].foreign_keys).toBe(1);
    await demo.db.execute("UPDATE persons SET name='still writable' WHERE id=1");
  });
  it('a current-version backup is not reported as upgraded',async()=>{
    const known=[...shipped,addColumn];await session(known);
    const p=await demo.prepareDatabaseRestore(await demo.snapshotDb(),known);
    expect(p.summary.upgraded).toBe(false);p.dispose();
  });
  it('explains a backup from a newer version',async()=>{
    await session(shipped);
    await expect(demo.prepareDatabaseRestore(edited("INSERT INTO _migrations(name,applied_at) VALUES('999_future','')"))).rejects.toThrow('newer version');
  });
  it.each([
    ['an extra table',"CREATE TABLE unexpected (data TEXT)",'incompatible'],
    ['an added trigger',"CREATE TRIGGER t AFTER INSERT ON _migrations BEGIN DELETE FROM engram_items; END",'incompatible'],
    ['a missing migration record',"DELETE FROM _migrations WHERE name LIKE '003%'",'incompatible'],
    ['an unknown migration record',"UPDATE _migrations SET name='003_other' WHERE name LIKE '003%'",'incompatible'],
    ['no migration history',"DROP TABLE _migrations",'incompatible'],
    ['a dangling reference',"PRAGMA foreign_keys=OFF; UPDATE engram_items SET person_id=99 WHERE id=1",'integrity check failed'],
    ['a changed original',"UPDATE archive_sources SET sha256='invalid'",'checksum failed'],
    ['a cross-profile link',"UPDATE transformations SET person_id=2 WHERE person_id=1",'Cross-profile'],
  ])('still rejects an older backup with %s',async(_,sql,message)=>{
    const known=[...shipped,addColumn];await session(known);
    await expect(demo.prepareDatabaseRestore(edited(sql),known)).rejects.toThrow(message);
    expect((await demo.db.query('SELECT COUNT(*) n FROM engram_items'))[0].n).toBe(0);
  });
  it('a failing upgrade changes nothing',async()=>{
    // Valid on an empty database, impossible once the backup's rows are there.
    const known=[...shipped,{name:'008_test_fails',sql:'CREATE UNIQUE INDEX one_each ON engram_items(person_id);'}];
    await session(known);
    await expect(demo.prepareDatabaseRestore(sqlite,known)).rejects.toThrow('could not be upgraded');
    expect((await demo.db.query('SELECT COUNT(*) n FROM engram_items'))[0].n).toBe(0);
  });
});
