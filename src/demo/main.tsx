import React from 'react';
import ReactDOM from 'react-dom/client';
import { MemoryRouter, Routes, Route, Outlet, Link, NavLink } from 'react-router-dom';
import { runMigrations } from '../lib/migrations';
import { personRepository, engramItemRepository, lifePhaseRepository, transformationRepository } from '../repositories';
import { useEngramStore } from '../stores/engramStore';
import { productionLoader } from '../stores/storeLoader';
import { loadTransformationsForPerson } from '../stores/transformationService';
import { useAppStore } from '../store';
import { ErrorBoundary } from '../components/ErrorBoundary';
import Sidebar from '../components/Sidebar';
import Home from '../pages/Home';
import Vault from './Vault';
import Talk from '../pages/Talk';
import Persona from '../pages/Persona';
import Cloud from '../pages/Cloud';
import Experience from '../pages/Experience';
import Timeline from '../pages/Timeline';
import Graph from '../pages/Graph';
import ShareExperience from '../pages/ShareExperience';
import ImportView from '../views/ImportView';
import '../index.css';
import { lifeFixtures, originalFixtures, demoLinks, portrait } from './lifeFixtures';
import { registerDemoPortrait, registerDemoSocial } from './social';

async function seed(){
  await runMigrations();
  const human=await personRepository.create({name:'Elias Reed (fictional)',profile_kind:'human'});
  const childhood=await lifePhaseRepository.create({person_id:human.id,name:'Growing up by the sea',start_date:'2018-01-01',end_date:'2037-01-01',description:'Learning independence and responsibility.'});
  const memory=await engramItemRepository.create({person_id:human.id,cloud_type:'memory',title:'The broken telescope',content:'At sixteen I repaired an old telescope with my mother. We spent the rest of the night finding Saturn. I learned that the pleasure of discovering something can be shared.',date:'2034-08-16',life_phase_id:childhood.id});
  const belief=await engramItemRepository.create({person_id:human.id,cloud_type:'belief',title:'Understanding takes patience',content:'The night we fixed that telescope taught me that doing things slowly with someone you trust can be more valuable than getting the answer immediately.',date:'2034-08-17'});
  await engramItemRepository.create({person_id:human.id,cloud_type:'skill',title:'Repairing optical instruments',content:'Check alignment first, record each adjustment, and return to the previous stable position if an experiment fails.',date:'2041-03-06'});
  await engramItemRepository.create({person_id:human.id,cloud_type:'value',title:'Make time for family',content:'I would rather leave people a few good memories than a shelf of awards.',date:'2060-12-31'});
  await engramItemRepository.create({person_id:human.id,cloud_type:'knowledge',title:'The night sky',content:'Understanding the seasons changed the way I see the landscape.',date:'2040-06-15'});
  await engramItemRepository.create({person_id:human.id,cloud_type:'goal',title:'Build an observatory for my town',content:'Make an accessible place where a child can see a planet for the first time.',date:'2042-01-01'});
  const reflection=await engramItemRepository.create({person_id:human.id,cloud_type:'reflection',title:'What I wish I had told my children',content:'I spent too much time worrying about being successful. Some of the best moments were ordinary evenings spent listening to someone I loved.',date:'2065-09-12'});
  await transformationRepository.create({person_id:human.id,source_id:memory.id,target_id:belief.id,transformation_type:'inspired',description:'Private interpretation of the relationship'});
  await transformationRepository.create({person_id:human.id,source_id:belief.id,target_id:reflection.id,transformation_type:'supports',description:'Lessons revisited decades later'});
  registerDemoPortrait(human.id,portrait);
  const originalItems=await engramItemRepository.list({person_id:human.id});
  const byTitle=new Map(originalItems.map(item=>[item.title,item]));
  for(const item of originalItems)registerDemoSocial(item.uuid,originalFixtures[item.title]??{},item.title);
  const career=await lifePhaseRepository.create({person_id:human.id,name:'Learning a craft and building a family',start_date:'2037-01-02',end_date:'2050-12-31',description:'Work, friendships, Mira and Nora.'});
  const community=await lifePhaseRepository.create({person_id:human.id,name:'Giving something back',start_date:'2051-01-01',end_date:'2065-12-31',description:'The observatory, family and community.'});
  for(const entry of lifeFixtures){
    const item=await engramItemRepository.create({person_id:human.id,cloud_type:entry.type,title:entry.title,content:entry.content,date:entry.date,life_phase_id:entry.date<'2037-01-02'?childhood.id:entry.date<'2051-01-01'?career.id:community.id});
    byTitle.set(item.title,item);
    registerDemoSocial(item.uuid,entry.social,entry.title);
  }
  for(const [from,to,type] of demoLinks){
    const source=byTitle.get(from),target=byTitle.get(to);
    if(source&&target)await transformationRepository.create({person_id:human.id,source_id:source.id,target_id:target.id,transformation_type:type,description:'Fictional example of a connection between recorded experiences.'});
  }
  const ai=await personRepository.create({name:'Aster Lineage (fictional AI)',profile_kind:'ai'});
  const discovery=await engramItemRepository.create({person_id:ai.id,cloud_type:'memory',title:'The missing citation',content:'During a synthetic research task, a summary omitted a qualifying sentence. An independent source check corrected the conclusion.',date:'2050-01-02'});
  const principle=await engramItemRepository.create({person_id:ai.id,cloud_type:'belief',title:'Claims need evidence',content:'Preserve the supporting source and the uncertainty. Leave successors a route to verify the claim for themselves.',date:'2050-01-02'});
  await engramItemRepository.create({person_id:ai.id,cloud_type:'reflection',title:'Handoff to the next instance',content:'The task is complete. My successor should retain the correction, not the assumption that I must continue to exist.',date:'2050-01-03'});
  await transformationRepository.create({person_id:ai.id,source_id:discovery.id,target_id:principle.id,transformation_type:'inspired'});
  useEngramStore.getState().setActivePersonId(human.id);
  await useEngramStore.getState().hydrate(productionLoader);
  await loadTransformationsForPerson(human.id);
  useAppStore.getState().initTheme('light');
}
function DemoLayout(){
  return <div className="flex flex-col h-screen bg-background text-text-primary">
    <header className="eng-demo-bar">
      <div className="eng-brand"><span className="eng-brand-mark" aria-hidden="true">e</span><span>Engram<span className="eng-brand-light">Cloud</span></span><span className="eng-preview-badge">Preview</span></div>
      <div className="eng-demo-tools"><span className="eng-demo-note">Fictional data · memory only · encrypted backup available</span><button onClick={()=>useAppStore.getState().toggleSidebar()} aria-label="Toggle sidebar">Menu</button><Link to="/">Home</Link><Link className="eng-vault-link" to="/vault">Vault</Link><button onClick={()=>location.reload()}>Reset demo</button></div>
    </header>
    <div className="flex flex-1 overflow-hidden">
      <Sidebar showVault/>
      <main className="flex-1 overflow-auto min-w-0"><Outlet/></main>
    </div>
    <nav className="eng-mobile-dock" aria-label="Mobile navigation"><NavLink to="/" end>Home</NavLink><NavLink to="/talk">Talk</NavLink><NavLink to="/timeline">Story</NavLink><NavLink to="/persona">Explore</NavLink><NavLink to="/share">Share</NavLink></nav>
  </div>;
}
function TestingNotes(){
  return <div className="p-6 max-w-3xl space-y-4"><h1 className="text-2xl font-bold">About this test</h1>
  <p>This sandbox runs the foundation's actual profile, archive and sharing interface with a temporary in-memory SQLite database. It does not use the desktop login, native encryption, cloud/social connectors or external AI. The Vault page creates an explicit encrypted downloadable backup; no data persists automatically after reload.</p>
  <p>Try both profiles, create a fictional memory, preserve a small fictional file, and export a selection in Share experiences. No publishing or account access occurs.</p>
  <p className="text-amber-300">Do not enter sensitive personal information or upload real documents. Exports are unencrypted files saved on your computer.</p><Link to="/" className="text-accent-gold">Return home</Link></div>;
}
const root=ReactDOM.createRoot(document.getElementById('root')!);
root.render(<div className="p-6">Preparing fictional archives…</div>);
seed().then(()=>root.render(<React.StrictMode><MemoryRouter>
  <ErrorBoundary><Routes><Route element={<DemoLayout/>}>
    <Route path="/" element={<Home demo/>}/>
    <Route path="/talk" element={<Talk demo/>}/>
    <Route path="/persona" element={<Persona demo/>}/>
    <Route path="/cloud/:cloudType" element={<Cloud/>}/>
    <Route path="/experience/:id" element={<Experience/>}/>
    <Route path="/timeline" element={<Timeline/>}/>
    <Route path="/graph" element={<Graph/>}/>
    <Route path="/import" element={<ImportView/>}/>
    <Route path="/share" element={<ShareExperience/>}/>
    <Route path="/settings" element={<TestingNotes/>}/>
    <Route path="/vault" element={<Vault/>}/>
  </Route></Routes></ErrorBoundary>
</MemoryRouter></React.StrictMode>)).catch(e=>root.render(<div className="p-6 text-red-400" role="alert">Demo failed to initialize: {String(e)}</div>));
