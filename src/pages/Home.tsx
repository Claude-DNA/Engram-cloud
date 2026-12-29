import { useNavigate } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { createPerson } from '../stores/engramService';
import { productionLoader } from '../stores/storeLoader';
import { clearTransformations, loadTransformationsForPerson } from '../stores/transformationService';
import { useEngramStore } from '../stores/engramStore';
import type { CloudType, ProfileKind } from '../types/engram';
import { VALID_CLOUD_TYPES } from '../types/engram';

const CLOUD_INFO: Record<CloudType, { icon: string; label: string; desc: string }> = {
  memory: { icon: '🧠', label: 'Memories', desc: 'Moments that shaped you' },
  knowledge: { icon: '📚', label: 'Knowledge', desc: 'What you\'ve learned' },
  belief: { icon: '✨', label: 'Beliefs', desc: 'What you hold true' },
  value: { icon: '💎', label: 'Values', desc: 'What matters most' },
  skill: { icon: '🛠', label: 'Skills', desc: 'What you can do' },
  goal: { icon: '🎯', label: 'Goals', desc: 'What you\'re reaching toward' },
  reflection: { icon: '🪞', label: 'Reflections', desc: 'What you\'re thinking about' },
};

export default function Home() {
  const navigate = useNavigate();
  const [newName, setNewName] = useState('');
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
      setNewName('');
    } catch(e){setError(e instanceof Error?e.message:'Unable to create profile');} finally {setCreating(false);}
  }

  return (
    <div className="p-6">
      <div className="text-center mb-8 pt-4">
        <h1 className="text-3xl font-bold text-text-primary mb-2">
          Engram <span className="text-accent-gold">Cloud</span>
        </h1>
        <p className="text-text-secondary text-sm">
          {isHydrated
            ? `${engramItems.length} engram${engramItems.length !== 1 ? 's' : ''} stored`
            : 'Loading your engrams…'}
        </p>
      </div>

      <section className="max-w-3xl mx-auto mb-6 p-4 bg-surface border border-border rounded-xl space-y-3">
        <h2 className="text-sm font-medium">{active? `${active.name} · ${active.profile_kind==='ai'?'AI lineage':'Human archive'}`:'Create your first local profile'}</h2>
        <p className="text-xs text-text-secondary">Every profile starts private. Human lives and AI lineages can preserve their own experiences in separate local collections. No account or public posting is required.</p>
        <form onSubmit={createProfile} className="flex flex-wrap gap-2">
          <input aria-label="Profile name" value={newName} onChange={e=>setNewName(e.target.value)} maxLength={120} placeholder="New profile name" className="flex-1 min-w-32 rounded p-2 border border-border bg-background text-sm"/>
          <select aria-label="Profile type" value={kind} onChange={e=>setKind(e.target.value as ProfileKind)} className="rounded p-2 border border-border bg-background text-sm"><option value="human">Human</option><option value="ai">AI lineage</option></select>
          <button disabled={!newName.trim()||creating} className="rounded p-2 bg-accent-gold text-black disabled:opacity-40 text-sm">{creating?'Creating…':'Create private profile'}</button>
        </form>
        {error&&<p role="alert" className="text-xs text-red-400">{error}</p>}
        {active&&<button onClick={()=>navigate('/share')} className="text-sm text-accent-gold">Share selected experiences →</button>}
      </section>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-w-3xl mx-auto">
        {VALID_CLOUD_TYPES.map((type) => {
          const info = CLOUD_INFO[type];
          return (
            <button
              key={type}
              onClick={() => handleCloudClick(type)}
              className="bg-surface border border-border rounded-lg p-4 text-left hover:border-accent-gold/50 transition-all hover:shadow-lg hover:shadow-accent-gold/5 group"
            >
              <span className="text-2xl block mb-2">{info.icon}</span>
              <h3 className="text-text-primary text-sm font-medium group-hover:text-accent-gold transition-colors">
                {info.label}
              </h3>
              <p className="text-text-secondary/60 text-xs mt-0.5">{info.desc}</p>
              <span className="text-accent-gold text-xs font-medium mt-2 block">
                {counts[type]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
