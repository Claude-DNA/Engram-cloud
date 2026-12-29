import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { resetMockDb } from '../../test/mockDb';
vi.mock('../../lib/db',async()=>({db:await (await import('../../test/mockDb')).createMockDbClient()}));
const { runMigrations }=await import('../../lib/migrations');
const { db }=await import('../../lib/db');
const { personRepository }=await import('../../repositories/PersonRepository');
const { OriginalArchive, MAX_ORIGINAL_BYTES, encodeOriginal, decodeOriginal }=await import('./OriginalArchive');
let owner:number, other:number;
let archive:InstanceType<typeof OriginalArchive>;
const bytes=Uint8Array.of(0,1,2,255,128,13,10);
const fixture=(name='letter.dat')=>({name,type:'application/octet-stream',size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(0)});
beforeEach(async()=>{
  vi.stubGlobal('crypto',webcrypto);
  resetMockDb();await runMigrations();
  owner=(await personRepository.create({name:'Human'})).id;
  other=(await personRepository.create({name:'AI lineage',profile_kind:'ai'})).id;
  archive=new OriginalArchive(db);
});
afterEach(()=>vi.unstubAllGlobals());
describe('Original archive',()=>{
  it('preserves arbitrary bytes and checksum through a local write/read',async()=>{
    const saved=await archive.save(owner,fixture());
    const read=await archive.readOriginal(owner,saved.uuid);
    expect(Array.from(read.bytes)).toEqual(Array.from(bytes));expect(read.source.sha256).toMatch(/^[0-9a-f]{64}$/);expect(read.source.byte_size).toBe(bytes.length);
  });
  it('isolates profiles; duplicates within one profile do not create copies',async()=>{
    const a=await archive.save(owner,fixture()),duplicate=await archive.save(owner,fixture('same-content.dat'));
    const b=await archive.save(other,fixture());
    expect(duplicate.uuid).toBe(a.uuid);expect(b.uuid).not.toBe(a.uuid);
    expect((await personRepository.findById(owner))?.profile_kind).toBe('human');
    expect((await personRepository.findById(other))?.profile_kind).toBe('ai');
    expect((await archive.list(owner)).map(x=>x.uuid)).toEqual([a.uuid]);
    expect((await archive.list(other)).map(x=>x.uuid)).toEqual([b.uuid]);
    await expect(archive.readOriginal(other,a.uuid)).rejects.toThrow();
  });
  it('rejects excessive, mismatched and nonexistent-profile files',async()=>{
    await expect(archive.save(owner,{...fixture(),size:MAX_ORIGINAL_BYTES+1})).rejects.toThrow();
    await expect(archive.save(owner,{...fixture(),size:1})).rejects.toThrow();
    await expect(archive.save(999999,fixture())).rejects.toThrow();
  });
  it('detects corruption on retrieval and excludes binary data from listing',async()=>{
    const a=await archive.save(owner,fixture());expect(await archive.list(owner)).not.toHaveProperty('0.bytes_b64');
    await db.execute('UPDATE archive_sources SET bytes_b64=? WHERE uuid=?',['AAAA',a.uuid]);
    await expect(archive.readOriginal(owner,a.uuid)).rejects.toThrow(/integrity/);
  });
  it('cannot access or save to a deleted profile',async()=>{
    const a=await archive.save(owner,fixture());await personRepository.softDelete(owner);
    expect(await archive.list(owner)).toEqual([]);await expect(archive.readOriginal(owner,a.uuid)).rejects.toThrow();await expect(archive.save(owner,fixture())).rejects.toThrow();
  });
  it('round-trips binary values without Unicode coercion',()=>expect(Array.from(decodeOriginal(encodeOriginal(bytes)))).toEqual(Array.from(bytes)));
});
