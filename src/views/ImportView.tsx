import { useEffect, useState } from 'react';
import { useEngramStore } from '../stores/engramStore';
import { originalArchive, MAX_ORIGINAL_BYTES, type ArchivedSource } from '../engine/archive/OriginalArchive';
import { createEngramItem } from '../stores/engramService';

export default function ImportView() {
  const profileId=useEngramStore(s=>s.activePersonId);
  return <ArchivePanel key={profileId??'none'} profileId={profileId}/>;
}

function ArchivePanel({profileId}:{profileId:number|null}) {
  const profile=useEngramStore(s=>s.persons.find(p=>p.id===profileId));
  const [file,setFile]=useState<File|null>(null);
  const [sources,setSources]=useState<ArchivedSource[]>([]);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [makeText,setMakeText]=useState(false);
  const [downloadTarget,setDownloadTarget]=useState<string|null>(null);
  useEffect(()=>{
    if(profileId===null)return;
    let active=true;
    originalArchive.list(profileId).then(rows=>{if(active)setSources(rows);}).catch(()=>{if(active)setStatus('Unable to load archive originals');});
    return()=>{active=false;};
  },[profileId]);
  async function save(){
    if(profileId===null||!file||busy)return;
    if(file.size>MAX_ORIGINAL_BYTES){setStatus('Choose a file of 10 MiB or less.');return;}
    setBusy(true);setStatus('');
    try{
      const source=await originalArchive.save(profileId,file);
      const rows=await originalArchive.list(profileId);
      setSources(rows);
      if(makeText&&/\.(txt|md)$/i.test(file.name)){
        try{
          const text=await file.text();
          if(text.trim()&&useEngramStore.getState().activePersonId===profileId)
            await createEngramItem({person_id:profileId,cloud_type:'memory',title:file.name,content:text});
        }catch{setStatus('Original preserved. The optional text entry could not be created.');setFile(null);return;}
      }
      setFile(null);setMakeText(false);
      setStatus(`Original preserved locally and verified: ${source.file_name}. Nothing was sent or published.`);
    }catch(e){setStatus(e instanceof Error?e.message:'Archive save failed');}
    finally{setBusy(false);}
  }
  async function download(uuid:string){
    if(profileId===null||downloadTarget!==uuid)return;
    setBusy(true);setStatus('');
    try{
      const {source,bytes}=await originalArchive.readOriginal(profileId,uuid);
      if(useEngramStore.getState().activePersonId!==profileId)return;
      const url=URL.createObjectURL(new Blob([bytes],{type:source.mime_type}));const a=document.createElement('a');a.href=url;a.download=source.file_name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setStatus('Original downloaded and checksum verified. The downloaded copy is not encrypted by Engram.');
    }catch(e){setStatus(e instanceof Error?e.message:'Download failed');}
    finally{setBusy(false);setDownloadTarget(null);}
  }
  return <main className="p-6 max-w-3xl mx-auto space-y-6">
    <header><h1 className="text-2xl font-bold text-text-primary">Preserve an original</h1><p className="text-sm text-text-secondary mt-1">The original file belongs to the private archive, independently from any later interpretation or AI extraction.</p></header>
    {!profile?<p className="text-text-secondary">Create or select a local profile first.</p>:<>
      <section className="bg-surface border border-border rounded-xl p-5 space-y-3">
        <p className="text-sm">Archive: <strong>{profile.name}</strong> · {profile.profile_kind==='ai'?'AI lineage':'Human'}</p>
        <label className="block text-sm">Choose one local file (10 MiB max)<input type="file" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setMakeText(false);setStatus('');}} className="block w-full text-sm mt-1"/></label>
        {file&&<div className="text-xs text-text-secondary">{file.name} · {file.size.toLocaleString()} bytes</div>}
        {file&&/\.(txt|md)$/i.test(file.name)&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={makeText} onChange={e=>setMakeText(e.target.checked)}/>Also create a searchable private text entry (no AI processing)</label>}
        <button disabled={!file||busy||file.size>MAX_ORIGINAL_BYTES} onClick={save} className="rounded p-2 bg-accent-gold text-black disabled:opacity-40 text-sm">{busy?'Working…':'Preserve original locally'}</button>
        <p className="text-xs text-text-secondary">Files are stored byte-for-byte inside the local archive and verified by SHA-256. Identical content in one profile is stored once. Automatic collection, URL scanning, social/account connections, and external AI processing are paused in this preview.</p>
      </section>
      <section><h2 className="font-medium mb-2">Preserved originals ({sources.length})</h2>
      {sources.map(s=><div key={s.uuid} className="p-3 mb-2 bg-surface border border-border rounded-lg flex flex-wrap justify-between gap-2">
        <div className="min-w-0"><p className="text-sm truncate">{s.file_name}</p><p className="text-xs text-text-secondary">{s.byte_size.toLocaleString()} bytes · {s.captured_at} · SHA-256 {s.sha256.slice(0,12)}…</p></div>
        {downloadTarget===s.uuid?<div><p className="text-xs text-amber-300">Save an unencrypted copy?</p><button disabled={busy} onClick={()=>download(s.uuid)} className="text-sm text-accent-gold">Download original</button> <button onClick={()=>setDownloadTarget(null)} className="text-xs">Cancel</button></div>:<button onClick={()=>setDownloadTarget(s.uuid)} className="text-sm text-accent-gold">Retrieve</button>}
      </div>)}
      {!sources.length&&<p className="text-sm text-text-secondary">Nothing preserved yet.</p>}</section>
    </>}
    {status&&<p role="status" className="text-sm text-text-secondary">{status}</p>}
  </main>;
}
