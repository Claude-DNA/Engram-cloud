import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useEngramStore } from '../stores/engramStore';
import { selectSources,localAnswer,validateGrounded,PERSONA_PROMPT,type GroundedAnswer,type Source } from '../engine/conversation/Personality';
import { runModel } from '../engine/conversation/Conversation';
import { settingsRepository } from '../repositories';
import { getApiKey } from '../lib/keychain';
import { createProvider,type ProviderName } from '../engine/ai/providerFactory';
export default function Persona({demo=false}:{demo?:boolean}){
 const id=useEngramStore(s=>s.activePersonId);
 return id===null?<div className="eng-page"><Link to="/">Create a profile first</Link></div>:<Reader key={id} id={id} demo={demo}/>;
}
function Reader({id,demo}:{id:number;demo:boolean}){
 const items=useEngramStore(s=>s.engramItems);
 const name=useEngramStore(s=>s.persons.find(p=>p.id===id)?.name);
 const [ids,setIds]=useState<number[]>([]),[question,setQuestion]=useState(''),[answer,setAnswer]=useState<GroundedAnswer[]|null>(null),[sources,setSources]=useState<Source[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[live,setLive]=useState(false),[consent,setConsent]=useState(false),[providerName,setProviderName]=useState<ProviderName>('openai');
 const guard=useRef(false);
 const reset=()=>{setAnswer(null);setConsent(false);setSources([])};
 const chosen=()=>selectSources(id,items,ids,question);
 async function ask(){
  if(guard.current||!question.trim()||!ids.length)return;
  guard.current=true;setBusy(true);setError('');setAnswer(null);
  try{
   const retrieved=chosen();setSources(retrieved);
   if(!retrieved.length){setAnswer([]);return;}
   if(!live){setAnswer(localAnswer(retrieved));return;}
   if(demo||!consent)throw new Error('Approve the selected source excerpts before using live AI.');
   if(await settingsRepository.get('ai_provider')!==providerName)throw new Error('Selected provider is not configured as active.');
   const key=await getApiKey(providerName);if(!key)throw new Error('Configure provider in Settings.');
   const provider=createProvider(providerName,key),model=await settingsRepository.get('ai_model_'+providerName)||provider.defaultModel;
   if(useEngramStore.getState().activePersonId!==id)throw new Error('Profile changed');
   const result=await runModel(provider,model,PERSONA_PROMPT,{question,sources:retrieved},1400);
   const parsed=validateGrounded(JSON.parse(result.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'')),retrieved);
   if(useEngramStore.getState().activePersonId===id)setAnswer(parsed);
  }catch(e){setError(e instanceof Error?e.message:'Unable to answer')}
  finally{setBusy(false);setConsent(false);guard.current=false;}
 }
 return <div className="eng-page"><span className="eng-kicker">EVIDENCE-BASED REPRESENTATION</span><h1>Explore {name}'s story</h1><p>Ask about a recorded experience. The archive is a representation of selected records, not the actual person or a living continuation.</p>
 <div className="eng-warning">{demo?'Fictional example: local keyword retrieval, not live AI. Try asking about the telescope.':'Choose only cards you want this session to use. No automatically shared memory. Local reading quotes records; optional AI interpretation requires explicit per-request consent.'}</div>
 <section className="eng-panel"><h2>Select authorized sources ({ids.length}/20)</h2>{items.filter(i=>i.person_id===id&&!i.deleted_at).map(i=><label key={i.id}><input type="checkbox" checked={ids.includes(i.id)} disabled={busy||(!ids.includes(i.id)&&ids.length>=20)} onChange={e=>{setIds(v=>e.target.checked?[...v,i.id]:v.filter(n=>n!==i.id));reset()}}/> {i.title} · {i.cloud_type}</label>)}</section>
 <section className="eng-panel"><textarea aria-label="Question about archive" className="eng-input" value={question} maxLength={600} onChange={e=>{setQuestion(e.target.value);reset()}} disabled={busy} placeholder="What did the telescope experience teach Elias?"/>
 {!demo&&<><label><input type="checkbox" checked={live} disabled={busy} onChange={e=>{setLive(e.target.checked);reset()}}/> Optional live AI interpretation</label>{live&&<><select aria-label="Selected AI provider" value={providerName} disabled={busy} onChange={e=>{setProviderName(e.target.value as ProviderName);setConsent(false)}}><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="gemini">Gemini</option></select><details><summary>Exact excerpts to be sent</summary>{chosen().map(s=><p key={s.ref}>{s.ref}: {s.title}: {s.content}</p>)}</details><label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> Approve sending this question and displayed excerpts to {providerName} (may incur charges).</label></>}</>}
 <button className="eng-primary" disabled={busy||!ids.length||!question.trim()||(live&&!consent)} onClick={()=>void ask()}>Ask the archive</button></section>
 {error&&<p role="alert" className="eng-warning">{error}</p>}
 {answer&&<section className="eng-panel" aria-live="polite"><h2>Archive response</h2>{answer.length===0?<p>There is not enough relevant evidence in the selected records to answer.</p>:answer.map((a,i)=><article key={i}><p>{a.text}</p><blockquote className="eng-evidence">{a.ref}: “{a.quote}”</blockquote><p>{sources.find(s=>s.ref===a.ref)?.title}</p></article>)}</section>}
 </div>;
}
