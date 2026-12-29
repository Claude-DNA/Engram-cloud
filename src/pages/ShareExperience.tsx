import { useEffect, useMemo, useState } from 'react';
import { useEngramStore } from '../stores/engramStore';
import { engramItemRepository, transformationRepository } from '../repositories';
import { AUDIENCES, buildExperiencePackage, type Audience } from '../engine/disclosure/ExperiencePackage';
import type { EngramItem, Transformation } from '../types/engram';

const labels: Record<Audience,string> = {
  public: 'Public',
  family: 'Family and descendants',
  'ai-partner': 'AI partner',
  lineage: 'AI lineage',
};

export default function ShareExperience() {
  const profileId = useEngramStore(s=>s.activePersonId);
  // Unmount and clear the entire selection when the profile changes.
  return <SharePanel key={profileId ?? 'none'} profileId={profileId} />;
}

function SharePanel({profileId}:{profileId:number|null}) {
  const profile = useEngramStore(s=>s.persons.find(p=>p.id===profileId));
  const [entries,setEntries]=useState<EngramItem[]>([]);
  const [links,setLinks]=useState<Transformation[]>([]);
  const [selected,setSelected]=useState<number[]>([]);
  const [name,setName]=useState('');
  const [audience,setAudience]=useState<Audience>('family');
  const [offset,setOffset]=useState(0);
  const [hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(true);
  const [checked,setChecked]=useState(false);
  const [snapshot,setSnapshot]=useState<ReturnType<typeof buildExperiencePackage>|null>(null);
  const [status,setStatus]=useState('');
  const [filter,setFilter]=useState('');
  useEffect(()=>{
    if (profileId===null) {setLoading(false); return;}
    let active=true;
    setLoading(true);
    Promise.all([engramItemRepository.list({person_id:profileId,limit:50,offset}),transformationRepository.listByPerson(profileId)]).then(([items,edges])=>{
      if (!active) return;
      setEntries(prev=>offset===0?items:[...prev,...items.filter(e=>!prev.some(p=>p.id===e.id))]);
      setLinks(edges);setHasMore(items.length===50);
    }).catch(()=>{if(active)setStatus('Could not load this local profile. No data was shared.');}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[profileId,offset]);
  const shown=useMemo(()=>entries.filter(e=>e.person_id===profileId&&!e.deleted_at&&[e.title,e.cloud_type].join(' ').toLowerCase().includes(filter.toLowerCase())),[entries,profileId,filter]);
  function invalidate(){setSnapshot(null);setChecked(false);setStatus('');}
  function toggle(id:number){invalidate();setSelected(prev=>prev.includes(id)?prev.filter(x=>x!==id):prev.length<100?[...prev,id]:prev);}
  function preview(){
    if(!profile)return;
    try{setSnapshot(buildExperiencePackage(profile,entries,links,selected,audience,name));setChecked(false);setStatus('');}
    catch(e){setStatus(e instanceof Error?e.message:'Could not build package');}
  }
  function download(){
    if(!snapshot||!checked)return;
    // Only the exact reviewed snapshot is saved; no background retrieval or upload.
    const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));
    const a=document.createElement('a'); a.href=url;a.download='engram-experience-package.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus('Package downloaded. Nothing has been published or sent.');
  }
  return <div className="p-6 max-w-4xl mx-auto space-y-5">
    <header><h1 className="text-2xl font-bold text-text-primary">Share an experience</h1><p className="text-sm text-text-secondary mt-1">Your archive is private by default. Create a deliberate, portable selection for someone else.</p></header>
    {!profile?<p className="text-text-secondary">Create or select a local human or AI profile on the home page first.</p>:<>
      <section className="bg-surface border border-border rounded-xl p-4 space-y-3">
        <p className="text-sm">Archive: <strong>{profile.name}</strong> · {profile.profile_kind==='ai'?'AI':'Human'}</p>
        <label className="block text-xs text-text-secondary">Display name to include<input value={name} onChange={e=>{invalidate();setName(e.target.value);}} maxLength={120} className="block w-full mt-1 p-2 bg-background border border-border rounded text-text-primary" placeholder="Name you want recipients to see"/></label>
        <label className="block text-xs text-text-secondary">Intended audience<select value={audience} onChange={e=>{invalidate();setAudience(e.target.value as Audience);}} className="block w-full mt-1 p-2 bg-background border border-border rounded text-text-primary">{AUDIENCES.map(a=><option key={a} value={a}>{labels[a]}</option>)}</select></label>
        <p className="text-xs text-amber-300">Audience labels express your intention, not enforceable permissions. The export is plaintext and can be copied by recipients. This preview does not publish anything.</p>
      </section>
      <section className="space-y-2">
        <div className="flex justify-between items-center"><h2 className="font-medium">Choose entries</h2><span className="text-xs text-accent-gold">{selected.length}/100 selected</span></div>
        <input aria-label="Filter experience titles" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Filter titles or clouds" className="w-full p-2 rounded bg-background border border-border text-sm"/>
        <div className="max-h-60 overflow-y-auto space-y-2">{shown.map(e=><label key={e.id} className="flex gap-3 bg-surface border border-border rounded-lg p-3 cursor-pointer">
          <input type="checkbox" checked={selected.includes(e.id)} onChange={()=>toggle(e.id)} className="accent-amber-500"/><span className="min-w-0"><span className="block text-sm">{e.title}</span><span className="block text-xs text-text-secondary">{e.cloud_type} {e.date??''}</span></span>
        </label>)}</div>
        {loading&&<p className="text-xs text-text-secondary">Loading local entries…</p>}
        {!loading&&!shown.length&&<p className="text-xs text-text-secondary">No matching entries in this profile.</p>}
        {hasMore&&<button type="button" disabled={loading} onClick={()=>setOffset(n=>n+50)} className="text-sm text-accent-gold">Load more</button>}
        <button disabled={!selected.length||!name.trim()||loading} onClick={preview} className="block w-full disabled:opacity-40 p-2 rounded bg-accent-gold text-black font-medium">Review exact package</button>
      </section>
      {snapshot&&<section className="space-y-3 bg-surface border border-border p-4 rounded-xl">
        <h2 className="font-medium">Exactly what will leave the archive</h2>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all bg-background p-3 rounded text-xs">{JSON.stringify(snapshot,null,2)}</pre>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>I reviewed this exact selection and understand this file is unencrypted.</label>
        <button disabled={!checked} onClick={download} className="disabled:opacity-40 bg-accent-gold text-black rounded p-2">Download selected experiences</button>
      </section>}
    </>}
    {status&&<p role="status" className="text-sm text-text-secondary">{status}</p>}
  </div>;
}
