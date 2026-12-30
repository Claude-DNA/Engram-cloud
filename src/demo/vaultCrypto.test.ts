import { describe, it, expect, beforeAll } from 'vitest';
import { sealVault, openVault, parseEnvelope, toBase64, fromBase64, type VaultEnvelope } from './vaultCrypto';
const clear=new TextEncoder().encode('fictional archive test: \u2603, \u041f\u0440\u0438\u0432\u0435\u0442, original data');
const passphrase='test vault only — correct horse hat';
let doc:VaultEnvelope, recovery:string, text:string;
function flip(s:string){return (s.charAt(0)==='A'?'B':'A')+s.slice(1);}
function mutate(fn:(d:VaultEnvelope)=>void){const d=structuredClone(doc);fn(d);return JSON.stringify(d);}
describe('portable full private backup envelope',()=>{
  beforeAll(async()=>{const x=await sealVault(clear,passphrase);doc=x.envelope;recovery=x.recoveryKey;text=JSON.stringify(doc);},20000);
  it('round trips bytes with the exact passphrase',async()=>{expect(Array.from(await openVault(text,{method:'passphrase',secret:passphrase}))).toEqual(Array.from(clear));});
  it('independent recovery key round trip',async()=>{expect(Array.from(await openVault(text,{method:'recovery',secret:recovery}))).toEqual(Array.from(clear));});
  it('envelope has no clear archive or recovery secret',()=>{expect(text).not.toContain('fictional archive');expect(text).not.toContain(passphrase);expect(text).not.toContain(recovery);expect(text).not.toContain(toBase64(clear));});
  it('rejects wrong passphrase',async()=>{await expect(openVault(text,{method:'passphrase',secret:passphrase+'x'})).rejects.toThrow('authenticate');});
  it('rejects wrong recovery key',async()=>{await expect(openVault(text,{method:'recovery',secret:'EGV1-'+Array(8).fill('00000000').join('-')})).rejects.toThrow('authenticate');});
  it('rejects tampered ciphertext',async()=>{await expect(openVault(mutate(d=>d.payload.ciphertext=flip(d.payload.ciphertext)),{method:'passphrase',secret:passphrase})).rejects.toThrow('authenticate');});
  it('rejects tampered payload nonce',async()=>{await expect(openVault(mutate(d=>d.payload.iv=flip(d.payload.iv)),{method:'recovery',secret:recovery})).rejects.toThrow('authenticate');});
  it('authenticate both wrap slots even if other credential used',async()=>{await expect(openVault(mutate(d=>d.recovery.wrapped=flip(d.recovery.wrapped)),{method:'passphrase',secret:passphrase})).rejects.toThrow('authenticate');await expect(openVault(mutate(d=>d.passphrase.wrapped=flip(d.passphrase.wrapped)),{method:'recovery',secret:recovery})).rejects.toThrow('authenticate');});
  it('rejects a changed vault ID',async()=>{await expect(openVault(mutate(d=>d.id=flip(d.id)),{method:'recovery',secret:recovery})).rejects.toThrow('authenticate');});
  it('rejects unsupported and excessive KDF parameters without deriving',()=>{expect(()=>parseEnvelope(mutate(d=>(d.kdf as {iterations:number}).iterations=1))).toThrow();expect(()=>parseEnvelope(mutate(d=>(d.kdf as {iterations:number}).iterations=1000000000))).toThrow();});
  it('rejects truncated or unexpected fields',()=>{expect(()=>parseEnvelope(text.slice(0,-4))).toThrow();expect(()=>parseEnvelope(JSON.stringify({...doc,note:'attack'}))).toThrow();});
  it('rejects malformed non-canonical base64',()=>{expect(()=>fromBase64('Zm9=',3)).toThrow();expect(()=>fromBase64('AAAA',2)).toThrow();});
  it('enforces minimum creation passphrase length',async()=>{await expect(sealVault(clear,'short')).rejects.toThrow('12 characters');});
  it('new backup with same passphrase uses fresh identity, all nonces, salt, recovery',async()=>{const next=await sealVault(clear,passphrase);expect(next.envelope.id).not.toBe(doc.id);expect(next.envelope.kdf.salt).not.toBe(doc.kdf.salt);expect(next.envelope.payload.iv).not.toBe(doc.payload.iv);expect(next.envelope.passphrase.iv).not.toBe(doc.passphrase.iv);expect(next.envelope.recovery.iv).not.toBe(doc.recovery.iv);expect(next.recoveryKey).not.toBe(recovery);expect(next.envelope.payload.ciphertext).not.toBe(doc.payload.ciphertext);});
  it('old backup still recoverable after new backup; no false retroactive revocation',async()=>{const next=await sealVault(clear,'new long passphrase for later');await expect(openVault(JSON.stringify(next.envelope),{method:'recovery',secret:recovery})).rejects.toThrow();expect(Array.from(await openVault(text,{method:'recovery',secret:recovery}))).toEqual(Array.from(clear));});
});
