import { useNavigate } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { createPerson } from '../stores/engramService';
import { productionLoader } from '../stores/storeLoader';
import { clearTransformations, loadTransformationsForPerson } from '../stores/transformationService';
import { useEngramStore } from '../stores/engramStore';
import type { CloudType, ProfileKind } from '../types/engram';
import { VALID_CLOUD_TYPES } from '../types/engram';
import { demoPeople, getDemoPortrait, getDemoSocial } from '../demo/social';
import { DemoPhotoBlock, DemoReplies } from '../components/DemoStoryMeta';

const CLOUD_INFO: Record<CloudType, { icon: string; label: string; desc: string }> = {
  memory: { icon: '🧠', label: 'Memories', desc: 'Moments that shaped you' },
  knowledge: { icon: '📚', label: 'Knowledge', desc: 'What you\'ve learned' },
  belief: { icon: '✨', label: 'Beliefs', desc: 'What you hold true' },
  value: { icon: '💎', label: 'Values', desc: 'What matters most' },
  skill: { icon: '🛠', label: 'Skills', desc: 'What you can do' },
  goal: { icon: '🎯', label: 'Goals', desc: 'What you\'re reaching toward' },
  reflection: { icon: '🪞', label: 'Reflections', desc: 'What you\'re thinking about' },
};

export default function Home({demo=false}:{demo?:boolean}) {
  const navigate = useNavigate();
  const [newName, setNewName] = useState('');
  const [profileForm, setProfileForm] = useState(false);
  const [kind, setKind] = useState<ProfileKind>('human');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const active = useEngramStore(s=>s.persons.find(p=>p.id===s.activePersonId));
  const engramItems = useEngramStore((s) => s.engramItems);
  const isHydrated = useEngramStore((s) => s.isHydrated);
  const setActiveCloudType = useEngramStore((s) => s.setActiveCloudType);

  // Single pass to count all types (batch instead of 7 separate filters)
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const type of VALID_CLOUD_TYPES) c[type] = 0;
    for (const item of engramItems) {
      if (c[item.cloud_type] !== undefined) c[item.cloud_type]++;
    }
    return c as Record<CloudType, number>;
  }, [engramItems]);

  const handleCloudClick = (type: CloudType) => {
    setActiveCloudType(type);
    navigate(`/cloud/${type}`);
  };

  async function createProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!newName.trim() || creating) return;
    setCreating(true);setError('');
    try {
      const p=await createPerson({name:newName.trim(),profile_kind:kind});
      const store=useEngramStore.getState();
      store.setActivePersonId(p.id);
      clearTransformations();
      await store.hydrate(productionLoader);
      if(useEngramStore.getState().activePersonId===p.id) await loadTransformationsForPerson(p.id);
      setNewName(''); setProfileForm(false);
    } catch(e){setError(e instanceof Error?e.message:'Unable to create profile');} finally {setCreating(false);}
  }

  const [filter,setFilter]=useState<string>('all');
  const [query,setQuery]=useState('');
  const [visible,setVisible]=useState(8);
  const avatar=demo&&active?getDemoPortrait(active.id):undefined;
  const living=Boolean(avatar);
  useEffect(()=>{setFilter('all');setQuery('');setVisible(8);},[active?.id]);
  const feed=useMemo(()=>{
    const data=engramItems.filter(i=>i.person_id===active?.id&&!i.deleted_at);
    if(!living)return data;
    const q=query.trim().toLowerCase();
    return data.filter(i=>{
      const meta=getDemoSocial(i.uuid);
      const matches=filter==='all'||(filter==='photos'&&Boolean(meta?.photo))||filter===i.cloud_type||meta?.people?.includes(filter as 'Mira'|'Nora'|'Ruth'|'Leon');
      return matches&&(!q||[i.title,i.content,meta?.place,...(meta?.people??[])].join(' ').toLowerCase().includes(q));
    }).sort((a,b)=>{
      // New entries appear ahead of the fictional archive; seed records by their event date.
      const aa=Boolean(getDemoSocial(a.uuid)),bb=Boolean(getDemoSocial(b.uuid));
      return aa!==bb?Number(aa)-Number(bb):aa?(b.date??'').localeCompare(a.date??''):b.id-a.id;
    });
  },[engramItems,active?.id,living,filter,query]);
  const highlights=useMemo(()=>{
    if(!living)return [];
    return ['The broken telescope','The ferry was late again','The day the flour won','We finally got the dome open'].flatMap(title=>{
      const item=engramItems.find(i=>i.title===title&&i.person_id===active?.id&&getDemoSocial(i.uuid)?.photo);
      return item?[item]:[];
    });
  },[living,engramItems,active?.id]);
  const dateLabel=(date:string|null)=>date?new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'Date not recorded';
  function chooseFilter(value:string){setFilter(value);setVisible(8);}
  return (
    <div className={`eng-home ${living?'eng-living-home':''}`}>
      <header className="eng-welcome">
        <div><span className="eng-kicker"><span className="eng-live-dot"/> PRIVATE COLLECTION</span>
          <h1>{active ? (active.profile_kind==='ai' ? 'A lineage in context' : 'A life in context') : 'Begin your story'}</h1>
          <p>{active ? `What would you like to remember today?` : 'Create a local profile, then preserve what matters to you.'}</p>
        </div>
        <button className="eng-primary" onClick={()=>navigate('/talk')}><span aria-hidden="true">＋</span> Tell a story</button>
      </header>
      {living&&<section className="eng-archive-strip" aria-label="Fictional life highlights">
        <div className="eng-strip-heading"><div><span className="eng-kicker">A FICTIONAL LIFE · 2034–2065</span><h2>Through the years</h2></div><span className="eng-mini-label">AI-generated imagery</span></div>
        <div className="eng-highlight-grid">
        {highlights.map(item=>{const photo=getDemoSocial(item.uuid)!.photo!;return <button className="eng-highlight" key={item.id} onClick={()=>navigate(`/experience/${item.id}`)}><img src={photo.src} alt={photo.alt}/><div className="eng-highlight-caption"><span>{item.date?.slice(0,4)}</span><h3>{item.title}</h3></div></button>})}
        </div>
      </section>}
      <div className="eng-home-grid">
        <section className="eng-feed">
          <div className="eng-feed-heading"><div><span className="eng-kicker">{living?'FICTIONAL SOCIAL ARCHIVE':'YOUR STORY'}</span><h2>{living?'Life feed':'Recent experiences'}</h2></div>{living&&<span className="eng-results-count" aria-live="polite">{feed.length} {feed.length===1?'experience':'experiences'}</span>}<button className="eng-secondary" onClick={()=>navigate('/timeline')}>Timeline</button></div>
          {living&&<div className="eng-feed-controls"><input aria-label="Search the life feed" value={query} onChange={e=>{setQuery(e.target.value);setVisible(8);}} placeholder="Search memories, people, places…"/><div className="eng-filter-row" aria-label="Filter experiences">
            {[['all','All'],['photos','Photos'],...VALID_CLOUD_TYPES.map(t=>[t,CLOUD_INFO[t].label])].map(([value,label])=><button type="button" key={value} aria-pressed={filter===value} onClick={()=>chooseFilter(value)}>{label}</button>)}
          </div>{demoPeople.some(p=>p.name===filter)&&<button className="eng-person-filter" onClick={()=>chooseFilter('all')}>With {filter} · Clear filter ×</button>}</div>}
          {!isHydrated && <p>Loading your archive…</p>}
          {isHydrated && engramItems.length===0 && <div className="eng-story-card"><h3>Every life begins somewhere.</h3><p>Start with one moment you remember. Or import a source to preserve the original.</p><button className="eng-primary" onClick={()=>navigate('/import')}>Import a source</button></div>}
          {feed.slice(0,living?visible:12).map(item=>{
             const meta=demo?getDemoSocial(item.uuid):undefined;
             return <article className={`eng-story-card ${living?'eng-social-card':''}`} key={item.id}>
               {living&&<div className="eng-post-head"><img className="eng-post-avatar" src={avatar} alt="Fictional Elias Reed portrait"/><div><b>Elias Reed</b><div className="eng-post-byline">{dateLabel(item.date)}{meta?.place&&<> · {meta.place}</>}</div></div><span className="eng-private">◉ Private example</span></div>}
               <div className="eng-story-meta"><span className="eng-type-pill" data-type={item.cloud_type}>{CLOUD_INFO[item.cloud_type].label}</span>{!living&&<><span>{dateLabel(item.date)}</span><span className="eng-private">◉ Private</span></>}</div>
               <h3><button onClick={()=>navigate(`/experience/${item.id}`)}>{item.title}</button></h3>
               <p>{living?item.content:item.content.length>320?item.content.slice(0,320)+'…':item.content}</p>
               {meta?.people?.length?<div className="eng-people-tags">{meta.people.map(name=><button key={name} onClick={()=>chooseFilter(name)}>{name}</button>)}</div>:null}
               {meta?.photo&&<DemoPhotoBlock uuid={item.uuid}/>}
               {meta?.comments?.length? <DemoReplies uuid={item.uuid}/>:null}
               <div className="eng-story-actions"><button onClick={()=>navigate(`/experience/${item.id}`)}>Open experience</button><button onClick={()=>navigate('/share')}>Select for sharing</button></div>
             </article>;
          })}
          {living&&feed.length===0&&<p className="eng-panel">No matching experiences. Try another search or filter.</p>}
          {living&&feed.length>visible&&<button className="eng-secondary" onClick={()=>setVisible(v=>v+8)}>Load more experiences ({feed.length-visible} remaining)</button>}
          <button className="eng-secondary" onClick={()=>navigate('/graph')}>Explore connections</button>
        </section>
        <aside className="eng-context">
          <section className="eng-panel eng-profile-card"><div className="eng-profile-avatar" aria-hidden="true">{avatar?<img src={avatar} alt=""/>:active?.name.split(' ').map(n=>n[0]).slice(0,2).join('')||'+'}</div><span className="eng-kicker">LOCAL PROFILE</span><h2>{active?.name||'No profile yet'}</h2><p>{active?.profile_kind==='ai'?'AI lineage':'Human archive'} · Private by default</p>{living&&<><p className="eng-profile-bio">Coastal town · Repair technician, father, amateur astronomer.</p><div className="eng-profile-stats"><div><b>{engramItems.length}</b><span>Experiences</span></div><div><b>7</b><span>Clouds</span></div></div></>}
            <button className="eng-secondary" onClick={()=>setProfileForm(v=>!v)}>{profileForm?'Close':'Create another profile'}</button>
            {(profileForm||!active)&&<form onSubmit={createProfile} className="eng-profile-form">
              <input aria-label="Profile name" value={newName} onChange={e=>setNewName(e.target.value)} maxLength={120} placeholder="New profile name"/>
              <select aria-label="Profile type" value={kind} onChange={e=>setKind(e.target.value as ProfileKind)}><option value="human">Human</option><option value="ai">AI lineage</option></select>
              <button disabled={!newName.trim()||creating} className="eng-primary">{creating?'Creating…':'Create private profile'}</button>
            </form>}
            {error&&<p role="alert">{error}</p>}
          </section>
          <section className="eng-panel eng-cloud-panel"><span className="eng-kicker">YOUR SEVEN CLOUDS</span>
            {VALID_CLOUD_TYPES.map(type=><button key={type} className="eng-cloud-row" onClick={()=>handleCloudClick(type)}><span>{CLOUD_INFO[type].label}</span><span>{counts[type]}</span></button>)}
            {engramItems.length>=50&&<p>Counts reflect loaded entries.</p>}
          </section>
          <section className="eng-panel eng-people-panel"><h2>People & circles</h2>{living&&<><p>People in Elias’s fictional story</p>{demoPeople.map(person=><button className="eng-person-row" key={person.name} aria-pressed={filter===person.name} onClick={()=>chooseFilter(person.name)}><span className="eng-small-avatar" style={{background:person.color}}>{person.initials}</span><span><b>{person.name}</b><small>{person.role}</small></span><span className="eng-person-number">{engramItems.filter(i=>getDemoSocial(i.uuid)?.people?.includes(person.name)).length}</span></button>)}</>}<p>Choose exactly which experiences leave your private archive.</p><button onClick={()=>navigate('/share')} className="eng-secondary">Share selected experiences →</button></section>
        </aside>
      </div>
    </div>
  );
}
