import { db } from '../../lib/db';
import type { DbClient } from '../../lib/db';
import { generateUUIDv7 } from '../../lib/uuid';
export const MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;
export interface ArchivedSource {
  uuid: string;
  file_name: string;
  mime_type: string;
  byte_size: number;
  sha256: string;
  captured_at: string;
}
const FIELDS = 'uuid,file_name,mime_type,byte_size,sha256,captured_at';

export function encodeOriginal(bytes: Uint8Array): string {
  if (bytes.length > MAX_ORIGINAL_BYTES) throw new Error('Original exceeds the 10 MiB preview limit');
  let binary='';
  for(let offset=0;offset<bytes.length;offset+=32768)
    binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
  return btoa(binary);
}
export function decodeOriginal(encoded: string): Uint8Array<ArrayBuffer> {
  const data=atob(encoded);
  return Uint8Array.from(data,c=>c.charCodeAt(0));
}
export async function checksum(bytes: Uint8Array): Promise<string> {
  const h=await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(h),b=>b.toString(16).padStart(2,'0')).join('');
}
export class OriginalArchive {
  constructor(private readonly client:DbClient = db) {}
  async save(profileId:number, file:Pick<File,'name'|'type'|'size'|'arrayBuffer'>):Promise<ArchivedSource> {
    if(!Number.isSafeInteger(profileId)||profileId<1)throw new Error('Choose a local profile');
    if(file.size>MAX_ORIGINAL_BYTES)throw new Error('Original exceeds the 10 MiB preview limit');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.length!==file.size)throw new Error('File size changed while reading');
    const hash=await checksum(bytes);
    const encoded=encodeOriginal(bytes);
    await this.client.execute(
      'INSERT OR IGNORE INTO archive_sources (uuid,person_id,file_name,mime_type,byte_size,sha256,bytes_b64) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM persons WHERE id=? AND deleted_at IS NULL)',
      [generateUUIDv7(),profileId,file.name||'unnamed',file.type||'application/octet-stream',bytes.length,hash,encoded,profileId],
    );
    const rows=await this.client.query(`SELECT ${FIELDS} FROM archive_sources WHERE person_id=? AND sha256=? AND EXISTS(SELECT 1 FROM persons WHERE id=? AND deleted_at IS NULL)`,[profileId,hash,profileId]);
    if(!rows[0])throw new Error('The profile is no longer available');
    return (await this.readOriginal(profileId, String(rows[0].uuid))).source;
  }
  async list(profileId:number):Promise<ArchivedSource[]> {
    return await this.client.query(`SELECT ${FIELDS} FROM archive_sources WHERE person_id=? AND EXISTS(SELECT 1 FROM persons WHERE id=? AND deleted_at IS NULL) ORDER BY captured_at DESC, uuid DESC`,[profileId,profileId]) as unknown as ArchivedSource[];
  }
  async readOriginal(profileId:number, uuid:string):Promise<{source:ArchivedSource; bytes:Uint8Array<ArrayBuffer>}> {
    const rows=await this.client.query(`SELECT ${FIELDS},bytes_b64 FROM archive_sources WHERE person_id=? AND uuid=? AND EXISTS(SELECT 1 FROM persons WHERE id=? AND deleted_at IS NULL)`,[profileId,uuid,profileId]);
    if(!rows[0])throw new Error('Original is not available for this profile');
    const {bytes_b64,...meta}=rows[0];
    const bytes=decodeOriginal(String(bytes_b64));
    const source=meta as unknown as ArchivedSource;
    if(bytes.length!==source.byte_size||await checksum(bytes)!==source.sha256)throw new Error('Original integrity verification failed');
    return {source,bytes};
  }
}
export const originalArchive = new OriginalArchive();
