/** Versioned portable backup envelope. Browser Web Crypto is the only crypto implementation.
 * Public fields contain format/parameters/ciphertext, never archive names or entries.
 * A unique random data key is independently wrapped by passphrase and recovery keys.
 * The payload authenticates BOTH wrapped keys and the public envelope metadata.
 */
const FORMAT = 'engram-portable-vault/1';
const KIND = 'full-private-preview';
const ITERATIONS = 600_000;
export const MAX_PAYLOAD_BYTES = 32 * 1024 * 1024;
export const MAX_ENVELOPE_BYTES = 45 * 1024 * 1024;
const encoder = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;
type Slot = { iv: string; wrapped: string };
export type VaultEnvelope = { format: typeof FORMAT; kind: typeof KIND; id: string;
  kdf: { name: 'PBKDF2-SHA256'; iterations: typeof ITERATIONS; salt: string };
  passphrase: Slot; recovery: Slot; payload: { iv: string; ciphertext: string } };
export type VaultUnlock = { method: 'passphrase' | 'recovery'; secret: string };

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i=0; i<bytes.length; i+=32768) binary += String.fromCharCode(...bytes.subarray(i,i+32768));
  return btoa(binary);
}
export function fromBase64(value: unknown, maxBytes: number): Bytes {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes/3)*4 || value.length%4!==0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error('Invalid backup encoding');
  const decoded=atob(value);
  const b=new Uint8Array(decoded.length);
  for(let i=0;i<decoded.length;i++)b[i]=decoded.charCodeAt(i);
  if (b.length > maxBytes || toBase64(b)!==value) throw new Error('Invalid backup encoding');
  return b;
}
function fixed(value: unknown, length: number): Bytes {
  const b=fromBase64(value,length);
  if (b.length!==length) throw new Error('Invalid backup encoding');
  return b;
}
function exactObject(value: unknown, keys: readonly string[]): Record<string,unknown> {
  if (value===null || typeof value!=='object' || Array.isArray(value)) throw new Error('Invalid backup format');
  const o=value as Record<string,unknown>;
  if (Object.keys(o).length!==keys.length || keys.some(k=>!Object.prototype.hasOwnProperty.call(o,k)))
    throw new Error('Unsupported backup format');
  return o;
}
export function parseEnvelope(text: string): VaultEnvelope {
  if (text.length>MAX_ENVELOPE_BYTES) throw new Error('Backup exceeds preview size limit');
  const doc=exactObject(JSON.parse(text),['format','kind','id','kdf','passphrase','recovery','payload']);
  if (doc.format!==FORMAT || doc.kind!==KIND) throw new Error('Unsupported backup format');
  fixed(doc.id,16);
  const kdf=exactObject(doc.kdf,['name','iterations','salt']);
  if (kdf.name!=='PBKDF2-SHA256'||kdf.iterations!==ITERATIONS) throw new Error('Unsupported key derivation parameters');
  fixed(kdf.salt,32);
  for(const key of ['passphrase','recovery']){
    const slot=exactObject(doc[key],['iv','wrapped']);
    fixed(slot.iv,12); fixed(slot.wrapped,48);
  }
  const payload=exactObject(doc.payload,['iv','ciphertext']);
  fixed(payload.iv,12);
  // Check bounded/canonical encoding before spending time on the KDF.
  const ct=fromBase64(payload.ciphertext,MAX_PAYLOAD_BYTES+16);
  if (ct.length<17) throw new Error('Invalid backup payload');
  return doc as unknown as VaultEnvelope;
}
function webCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) throw new Error('This browser does not provide Web Crypto in this context');
  return globalThis.crypto;
}
function random(n: number): Bytes { return webCrypto().getRandomValues(new Uint8Array(n)); }
async function aes(raw: Bytes): Promise<CryptoKey> {
  return webCrypto().subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
async function derive(passphrase: string, salt: Bytes): Promise<CryptoKey>{
  // Passphrases are exact strings; no silent trim, normalization, or truncation.
  if (passphrase.length<1 || passphrase.length>1024) throw new Error('Invalid passphrase length');
  const input=encoder.encode(passphrase);
  try {
    const material=await webCrypto().subtle.importKey('raw',input,'PBKDF2',false,['deriveKey']);
    return await webCrypto().subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  } finally {input.fill(0);}
}
function recoveryText(raw: Bytes): string {
  const hex=Array.from(raw,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
  return 'EGV1-'+hex.match(/.{8}/g)!.join('-');
}
function recoveryBytes(text: string): Bytes {
  const value=text.trim().toUpperCase();
  if(!/^EGV1-(?:[0-9A-F]{8}-){7}[0-9A-F]{8}$/.test(value)) throw new Error('Invalid recovery key format');
  return Uint8Array.from(value.slice(5).replaceAll('-','').match(/.{2}/g)!,v=>parseInt(v,16));
}
function wrapAAD(e: Pick<VaultEnvelope,'format'|'kind'|'id'|'kdf'>,slot:'passphrase'|'recovery') {
  return encoder.encode(JSON.stringify([e.format,e.kind,e.id,e.kdf.name,e.kdf.iterations,e.kdf.salt,slot]));
}
function payloadAAD(e: VaultEnvelope) {
  return encoder.encode(JSON.stringify([e.format,e.kind,e.id,e.kdf.name,e.kdf.iterations,e.kdf.salt,
    e.passphrase.iv,e.passphrase.wrapped,e.recovery.iv,e.recovery.wrapped,e.payload.iv]));
}
async function encrypt(key:CryptoKey,iv:Bytes,ad:Bytes,plaintext:Bytes):Promise<Bytes>{
  return new Uint8Array(await webCrypto().subtle.encrypt({name:'AES-GCM',iv,additionalData:ad,tagLength:128},key,plaintext));
}
async function decrypt(key:CryptoKey,iv:Bytes,ad:Bytes,ciphertext:Bytes):Promise<Bytes>{
  return new Uint8Array(await webCrypto().subtle.decrypt({name:'AES-GCM',iv,additionalData:ad,tagLength:128},key,ciphertext));
}
export async function sealVault(payload: Bytes, passphrase:string):Promise<{envelope:VaultEnvelope;recoveryKey:string}>{
  if(payload.length<1||payload.length>MAX_PAYLOAD_BYTES)throw new Error('Archive exceeds the preview size limit');
  if(passphrase.length<12||passphrase.length>1024)throw new Error('Choose a passphrase of at least 12 characters (prefer 5 or more random words).');
  const dek=random(32),recovery=random(32),salt=random(32);
  try{
    const pkey=await derive(passphrase,salt),rkey=await aes(recovery),dataKey=await aes(dek);
    const e:VaultEnvelope={format:FORMAT,kind:KIND,id:toBase64(random(16)),
      kdf:{name:'PBKDF2-SHA256',iterations:ITERATIONS,salt:toBase64(salt)},
      passphrase:{iv:toBase64(random(12)),wrapped:''},recovery:{iv:toBase64(random(12)),wrapped:''},
      payload:{iv:toBase64(random(12)),ciphertext:''}};
    e.passphrase.wrapped=toBase64(await encrypt(pkey,fixed(e.passphrase.iv,12),wrapAAD(e,'passphrase'),dek));
    e.recovery.wrapped=toBase64(await encrypt(rkey,fixed(e.recovery.iv,12),wrapAAD(e,'recovery'),dek));
    e.payload.ciphertext=toBase64(await encrypt(dataKey,fixed(e.payload.iv,12),payloadAAD(e),payload));
    return {envelope:e,recoveryKey:recoveryText(recovery)};
  }finally{dek.fill(0);recovery.fill(0);salt.fill(0);}
}
export async function openVault(text:string,unlock:VaultUnlock):Promise<Bytes>{
  const e=parseEnvelope(text);
  const slot=e[unlock.method];
  let rawRecovery:Bytes|undefined,dek:Bytes|undefined;
  try{
    const key=unlock.method==='passphrase'?await derive(unlock.secret,fixed(e.kdf.salt,32)):
      await aes(rawRecovery=recoveryBytes(unlock.secret));
    dek=await decrypt(key,fixed(slot.iv,12),wrapAAD(e,unlock.method),fixed(slot.wrapped,48));
    if(dek.length!==32)throw new Error('Invalid key');
    const dataKey=await aes(dek);
    return await decrypt(dataKey,fixed(e.payload.iv,12),payloadAAD(e),fromBase64(e.payload.ciphertext,MAX_PAYLOAD_BYTES+16));
  }catch{
    throw new Error('Could not authenticate the backup. Check the key/passphrase or use an intact backup.');
  }finally{rawRecovery?.fill(0);dek?.fill(0);}
}
