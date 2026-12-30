import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import wasmDataUrl from 'sql.js/dist/sql-wasm.wasm?url&inline';
import type { Row } from '../lib/db';
import { fromBase64 } from './vaultCrypto';
const MAX_ORIGINAL_BYTES=10*1024*1024;
async function checksum(bytes:Uint8Array<ArrayBuffer>){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

// Demo database only: no Tauri, filesystem database, network or browser storage.
let library:ReturnType<typeof initSqlJs>|null=null;
let database: Database|null=null;
let generation=0;
function getLibrary(){
  if(!library){
    if(!wasmDataUrl.startsWith('data:'))throw new Error('Demo must include offline SQLite bytes');
    const wasmBinary=Uint8Array.from(atob(wasmDataUrl.split(',')[1]),c=>c.charCodeAt(0));
    library=initSqlJs({wasmBinary:wasmBinary.buffer});
  }return library;
}
async function getDb(){
  const SQL=await getLibrary();
  if(!database){database=new SQL.Database();database.run('PRAGMA foreign_keys=ON;');}
  return database;
}
function rows(d:Database,sql:string,params:unknown[]=[]):Row[]{
  const stmt=d.prepare(sql);const result:Row[]=[];
  try{stmt.bind(params as SqlValue[]);while(stmt.step())result.push(stmt.getAsObject() as Row);return result;}
  finally{stmt.free();}
}
async function execute(sql:string,params:unknown[]=[]){
  const d=await getDb();d.run(sql,params as SqlValue[]);generation++;
  return {rows_affected:d.getRowsModified()};
}
async function query(sql:string,params:unknown[]=[]):Promise<Row[]>{return rows(await getDb(),sql,params);}
export const db={execute,query,getPath:async()=>'memory:fictional-demo'};

function schema(d:Database):string{
  return JSON.stringify(rows(d,"SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name"));
}
function migrationNames(d:Database):string{
  return JSON.stringify(rows(d,'SELECT name FROM _migrations ORDER BY name'));
}
export async function snapshotDb():Promise<Uint8Array<ArrayBuffer>>{
  const d=await getDb();
  const copy=new Uint8Array(d.export());
  // sql.js export can reopen the underlying DB. Restore the session pragma.
  d.run('PRAGMA foreign_keys=ON;');
  return copy;
}
export type ArchiveSummary={profiles:number;experiences:number;connections:number;originals:number};
export interface PreparedDatabase{
  summary:ArchiveSummary;
  fixtureRows:Row[];
  revision:number;
  dispose:()=>void;
  commit:()=>void;
}
function count(d:Database,sql:string){return Number(rows(d,sql)[0]?.n??0);}
export async function prepareDatabaseRestore(bytes:Uint8Array):Promise<PreparedDatabase>{
  // Candidate remains isolated until an explicit, revision-bound commit.
  const current=await getDb(),revision=generation,SQL=await getLibrary();
  let candidate:Database|null=null;
  try{
    if(bytes.length<100||bytes.length>32*1024*1024||
      new TextDecoder().decode(bytes.subarray(0,16))!=='SQLite format 3\0')throw new Error('Invalid archive image');
    candidate=new SQL.Database(bytes);
    const d=candidate;
    if(schema(d)!==schema(current)||migrationNames(d)!==migrationNames(current))
      throw new Error('Backup schema is incompatible with this preview');
    d.run('PRAGMA foreign_keys=ON; PRAGMA query_only=ON;');
    if(JSON.stringify(rows(d,'PRAGMA integrity_check'))!==JSON.stringify([{integrity_check:'ok'}])||
       rows(d,'PRAGMA foreign_key_check').length)throw new Error('Archive integrity check failed');
    // Foreign keys alone do not enforce all application-level profile ownership invariants.
    const badLinks=count(d,`SELECT COUNT(*) n FROM transformations t
      JOIN engram_items a ON a.id=t.source_id JOIN engram_items b ON b.id=t.target_id
      WHERE a.person_id<>t.person_id OR b.person_id<>t.person_id`);
    const badPhases=count(d,`SELECT COUNT(*) n FROM engram_items e
      JOIN life_phases p ON p.id=e.life_phase_id WHERE p.person_id<>e.person_id`);
    const badEvidence=count(d,`SELECT COUNT(*) n FROM engram_items e
      JOIN archive_sources s ON s.uuid=e.source_uuid WHERE s.person_id<>e.person_id`);
    if(badLinks||badPhases||badEvidence)throw new Error('Cross-profile archive relationship is invalid');
    for(const s of rows(d,'SELECT byte_size,sha256,bytes_b64 FROM archive_sources')){
      const original=fromBase64(s.bytes_b64,MAX_ORIGINAL_BYTES);
      try{
        if(original.length>MAX_ORIGINAL_BYTES||original.length!==Number(s.byte_size)||
          await checksum(original)!==s.sha256)throw new Error('Original evidence checksum failed');
      }finally{original.fill(0);}
    }
    if(generation!==revision)throw new Error('Current session changed; prepare the restore again');
    const fixtureRows=rows(d,'SELECT e.uuid,e.person_id,p.profile_kind FROM engram_items e JOIN persons p ON p.id=e.person_id');
    const summary:ArchiveSummary={profiles:count(d,'SELECT COUNT(*) n FROM persons'),
      experiences:count(d,'SELECT COUNT(*) n FROM engram_items'),connections:count(d,'SELECT COUNT(*) n FROM transformations'),
      originals:count(d,'SELECT COUNT(*) n FROM archive_sources')};
    return {summary,fixtureRows,revision,dispose:()=>{candidate?.close();candidate=null;},commit:()=>{
      if(!candidate||database!==current||generation!==revision)throw new Error('Current session changed; prepare the restore again');
      candidate.run('PRAGMA query_only=OFF; PRAGMA foreign_keys=ON;');
      database=candidate;candidate=null;generation++;current.close();
    }};
  }catch(error){candidate?.close();throw error;}
}
