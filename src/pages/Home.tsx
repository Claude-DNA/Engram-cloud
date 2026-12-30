import { useNavigate } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { createPerson } from '../stores/engramService';
import { productionLoader } from '../stores/storeLoader';
import { clearTransformations, loadTransformationsForPerson } from '../stores/transformationService';
import { useEngramStore } from '../stores/engramStore';
import type { CloudType, ProfileKind } from '../types/engram';
import { VALID_CLOUD_TYPES } from '../types/engram';
import featuredPhoto from '../assets/telescope-memory.webp';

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

  const featured=engramItems.find(i=>demo&&i.title==='The broken telescope'&&active?.name==='Elias Reed (fictional)');
  return (
    <div className="eng-home">
      <header className="eng-welcome">
        <div><span className="eng-kicker"><span className="eng-live-dot"/> PRIVATE COLLECTION</span>
          <h1>{active ? (active.profile_kind==='ai' ? 'A lineage in context' : 'A life in context') : 'Begin your story'}</h1>
          <p>{active ? `What would you like to remember today?` : 'Create a local profile, then preserve what matters to you.'}</p>
        </div>
        <button className="eng-primary" onClick={()=>navigate('/talk')}><span aria-hidden="true">＋</span> Tell a story</button>
      </header>
      {featured&&<section className="eng-feature" aria-label="Featured fictional memory">
        <img src={featuredPhoto} alt="Illustration of a mother and teenage son using a telescope on a coastal deck"/>
        <div className="eng-feature-content"><span className="eng-feature-label">FROM THE ARCHIVE · FICTIONAL ILLUSTRATION</span>
          <h2>The night we found Saturn.</h2><p>Some moments are small when they happen, and enormous when we look back.</p>
          <button onClick={()=>navigate(`/experience/${featured.id}`)}>Revisit this experience</button>
        </div>
      </section>}
      <div className="eng-home-grid">
        <section className="eng-feed">
          <div className="eng-feed-heading"><div><span className="eng-kicker">YOUR STORY</span><h2>Recent experiences</h2></div><button className="eng-secondary" onClick={()=>navigate('/timeline')}>Timeline</button></div>
          {!isHydrated && <p>Loading your archive…</p>}
          {isHydrated && engramItems.length===0 && <div className="eng-story-card"><h3>Every life begins somewhere.</h3><p>Start with one moment you remember. Or import a source to preserve the original.</p><button className="eng-primary" onClick={()=>navigate('/import')}>Import a source</button></div>}
          {engramItems.slice(0,12).map(item=><article className="eng-story-card" key={item.id}>
            <div className="eng-story-meta"><span className="eng-type-pill" data-type={item.cloud_type}>{CLOUD_INFO[item.cloud_type].label}</span><span>{item.date||'Date not recorded'}</span><span className="eng-private"><span aria-hidden="true">◉</span> Private</span></div>
            <h3><button onClick={()=>navigate(`/experience/${item.id}`)}>{item.title}</button></h3>
            <p>{item.content.length>320?item.content.slice(0,320)+'…':item.content}</p>
            <div className="eng-story-actions"><button onClick={()=>navigate(`/experience/${item.id}`)}>Open experience →</button><button onClick={()=>navigate('/share')}>Select for sharing</button></div>
          </article>)}
          <button className="eng-secondary" onClick={()=>navigate('/graph')}>Explore connections</button>
        </section>
        <aside className="eng-context">
          <section className="eng-panel eng-profile-card"><div className="eng-profile-avatar" aria-hidden="true">{active?.name.split(' ').map(n=>n[0]).slice(0,2).join('')||'+'}</div><span className="eng-kicker">LOCAL PROFILE</span><h2>{active?.name||'No profile yet'}</h2><p>{active?.profile_kind==='ai'?'AI lineage':'Human archive'} · Private by default</p>
            <button className="eng-secondary" onClick={()=>setProfileForm(v=>!v)}>{profileForm?'Close':'Create another profile'}</button>
            {(profileForm||!active)&&<form onSubmit={createProfile} className="eng-profile-form">
              <input aria-label="Profile name" value={newName} onChange={e=>setNewName(e.target.value)} maxLength={120} placeholder="New profile name"/>
              <select aria-label="Profile type" value={kind} onChange={e=>setKind(e.target.value as ProfileKind)}><option value="human">Human</option><option value="ai">AI lineage</option></select>
              <button disabled={!newName.trim()||creating} className="eng-primary">{creating?'Creating…':'Create private profile'}</button>
            </form>}
            {error&&<p role="alert">{error}</p>}
          </section>
          <section className="eng-panel"><span className="eng-kicker">YOUR SEVEN CLOUDS</span>
            {VALID_CLOUD_TYPES.map(type=><button key={type} className="eng-cloud-row" onClick={()=>handleCloudClick(type)}><span>{CLOUD_INFO[type].label}</span><span>{counts[type]}</span></button>)}
            {engramItems.length>=50&&<p>Counts reflect loaded entries.</p>}
          </section>
          <section className="eng-panel"><h2>People & circles</h2><p>Choose exactly which experiences leave your private archive.</p><button onClick={()=>navigate('/share')} className="eng-secondary">Share selected experiences →</button></section>
        </aside>
      </div>
    </div>
  );
}
