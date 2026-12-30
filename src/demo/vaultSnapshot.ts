import { fromBase64, toBase64, MAX_PAYLOAD_BYTES } from './vaultCrypto';
import { snapshotDb, prepareDatabaseRestore, type ArchiveSummary } from './db';
import { clearDemoMetadata, getFixtureBindings, registerDemoPortrait, registerDemoSocial } from './social';
import { originalFixtures, lifeFixtures, portrait } from './lifeFixtures';
import { useEngramStore } from '../stores/engramStore';
import { productionLoader } from '../stores/storeLoader';
import { clearTransformations, loadTransformationsForPerson } from '../stores/transformationService';
const fixtureLookup=new Map([...Object.entries(originalFixtures),...lifeFixtures.map(e=>[e.title,e.social] as const)]);

export async function createSnapshot():Promise<Uint8Array<ArrayBuffer>>{
  const bytes=await snapshotDb();
  try{
    const record={format:'engram-fictional-archive/1',sqlite:toBase64(bytes),fixtures:getFixtureBindings()};
    const payload=new TextEncoder().encode(JSON.stringify(record));
    if(payload.byteLength>MAX_PAYLOAD_BYTES)throw new Error('Full archive exceeds the 32 MiB preview limit');
    return payload;
  }finally{bytes.fill(0);}
}
export interface PreparedSnapshot{
  summary:ArchiveSummary;
  dispose:()=>void;
  commit:()=>Promise<void>;
}
function invalid():never{throw new Error('Invalid backup fixture metadata');}
export async function prepareSnapshot(payload:Uint8Array):Promise<PreparedSnapshot>{
  const json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(payload)) as unknown;
  if(!json||typeof json!=='object'||Array.isArray(json))throw new Error('Invalid archive snapshot');
  const record=json as Record<string,unknown>;
  if(record.format!=='engram-fictional-archive/1'||Object.keys(record).length!==3)throw new Error('Incompatible archive snapshot');
  const bindings=record.fixtures as {posts:unknown;portraits:unknown};
  if(!bindings||Object.keys(bindings).length!==2||!Array.isArray(bindings.posts)||!Array.isArray(bindings.portraits)||
      bindings.posts.length>30||bindings.portraits.length>1)invalid();
  const keyPairs=new Map<string,string>();
  const usedKeys=new Set<string>();
  for(const pair of bindings.posts){
    if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||typeof pair[1]!=='string'||
      keyPairs.has(pair[0])||usedKeys.has(pair[1]))invalid();
    usedKeys.add(pair[1]);
    // Older backups can name a sample photo this build no longer bundles; drop the decoration only.
    if(fixtureLookup.has(pair[1]))keyPairs.set(pair[0],pair[1]);
  }
  const portraitId=bindings.portraits[0];
  if(portraitId!==undefined&&(!Number.isSafeInteger(portraitId)||portraitId<1))invalid();
  const bytes=fromBase64(record.sqlite,MAX_PAYLOAD_BYTES);
  try{
    const candidate=await prepareDatabaseRestore(bytes);
    try{
      // Bind only to UUIDs in the restored synthetic human profile, never titles or external URLs.
      for(const uuid of keyPairs.keys()){
        // Removed fixture records may no longer exist; drop their decorative binding.
        const row=candidate.fixtureRows.find(r=>r.uuid===uuid);
        if(!row){keyPairs.delete(uuid);continue;}
        if(row.profile_kind!=='human'||row.person_id!==portraitId)invalid();
      }
      if(portraitId!==undefined&&!candidate.fixtureRows.some(r=>r.person_id===portraitId&&r.profile_kind==='human')){
        if(keyPairs.size)invalid();
      }
      return {summary:candidate.summary,dispose:candidate.dispose,commit:async()=>{
        candidate.commit();
        clearDemoMetadata();
        if(portraitId!==undefined&&candidate.fixtureRows.some(r=>r.person_id===portraitId&&r.profile_kind==='human'))
          registerDemoPortrait(portraitId,portrait);
        for(const [uuid,key] of keyPairs)registerDemoSocial(uuid,fixtureLookup.get(key)!,key);
        clearTransformations();
        useEngramStore.getState().reset();
        await useEngramStore.getState().hydrate(productionLoader);
        const selected=useEngramStore.getState().activePersonId;
        if(selected!==null)await loadTransformationsForPerson(selected);
      }};
    }catch(error){candidate.dispose();throw error;}
  }finally{bytes.fill(0);}
}
