import { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useEngramStore } from '../stores/engramStore';
import { settingsRepository } from '../repositories';
import { getApiKey } from '../lib/keychain';
import { createProvider, type ProviderName } from '../engine/ai/providerFactory';
import { GUIDE, EXTRACTOR, runModel, parseModelCandidates, demoReply, demoCandidates, possibleDuplicate, type Turn, type Candidate } from '../engine/conversation/Conversation';
import { saveConversationSelection } from '../engine/conversation/Capture';
export default function Talk({demo=false}:{demo?:boolean}){
  const id=useEngramStore(s=>s.activePersonId);
  return id===null?<div className="eng-page"><h1>Tell a story</h1><Link to="/">Create a local profile first</Link></div>:<Interview key={id} id={id} demo={demo}/>;
}
function Interview({id,demo}:{id:number;demo:boolean}){
  const [turns,setTurns]=useState<Turn[]>([{role:'guide',text:'What is a moment you would like to preserve?'}]);
  const [input,setInput]=useState(''),[capture,setCapture]=useState(false),[consent,setConsent]=useState(false),[live,setLive]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
  const [cards,setCards]=useState<Candidate[]>([]),[selected,setSelected]=useState<number[]>([]);
  const [providerName,setProviderName]=useState<ProviderName>('openai');const guard=useRef(false);
  const items=useEngramStore(s=>s.engramItems);
  const invalidate=()=>{setCards([]);setSelected([]);setSaved('')};
  async function external(system:string,history:Turn[],max:number){
    if(!live||!consent||demo)throw new Error('External processing is not approved');
    const configured=await settingsRepository.get('ai_provider');
    if(configured!==providerName)throw new Error('Provider differs from approved selection; configure it in Settings first.');
    const key=await getApiKey(providerName);if(!key)throw new Error('Configure an API key in Settings first.');
    const provider=createProvider(providerName,key);
    const model=await settingsRepository.get('ai_model_'+providerName)||provider.defaultModel;
    if(useEngramStore.getState().activePersonId!==id)throw new Error('Profile changed');
    return runModel(provider,model,system,history,max);
  }
  async function send(){
    if(!input.trim()||busy||guard.current||turns.length>=21)return;
    if(live&&!consent){setError('Approve the exact provider before sending.');return;}
    guard.current=true;setBusy(true);setError('');invalidate();
    const next=[...turns,{role:'user' as const,text:input.trim()}];
    setInput('');setTurns(next);
    try{const answer=live?await external(GUIDE,next,260):demoReply(next);
      if(useEngramStore.getState().activePersonId===id)setTurns([...next,{role:'guide',text:answer}]);
    }catch(e){setError(e instanceof Error?e.message:'Unable to respond');}
    finally{setBusy(false);guard.current=false;setConsent(false);}
  }
  async function extract(){
    if(!capture||busy||guard.current)return;guard.current=true;setBusy(true);setError('');invalidate();
    try{const result=live?parseModelCandidates(await external(EXTRACTOR,turns,1800),turns):demoCandidates(turns);
      if(useEngramStore.getState().activePersonId===id)setCards(result);
      if(!result.length)setSaved('No supported experiences found.');
    }catch(e){setError(e instanceof Error?e.message:'Unable to extract');}
    finally{setBusy(false);guard.current=false;setConsent(false);}
  }
  async function approve(){
    if(!capture||!selected.length||busy||guard.current)return;guard.current=true;setBusy(true);setError('');
    try{const picked=selected.map(i=>cards[i]).filter(c=>!possibleDuplicate(c,useEngramStore.getState().engramItems));
      if(!picked.length)throw new Error('Selected cards match existing entries; no duplicates saved.');
      const result=await saveConversationSelection(id,turns,picked);invalidate();setSaved(`${result.length} selected experience(s) saved with original conversation evidence.`);
    }catch(e){setError(e instanceof Error?e.message:'Save failed');}
    finally{setBusy(false);guard.current=false;}
  }
  return <div className="eng-page"><span className="eng-kicker">PRIVATE CONVERSATION</span><h1>Talk to Engram</h1><p>One meaningful moment at a time. Nothing is archived until you choose to save it.</p>
    <div className="eng-warning">{demo?'Fictional demo. A local rule-based example, not a live AI. No personal data. Reload clears the session.':'Local guided mode is rule-based. Optional live AI sends the exact current conversation to the configured provider and may incur charges. Provider retention policies still apply.'}</div>
    <section className="eng-panel"><label><input type="checkbox" checked={capture} disabled={busy} onChange={e=>{setCapture(e.target.checked);invalidate()}}/> Capture suggestions (off by default)</label>
      {!demo&&<><label><input type="checkbox" checked={live} disabled={busy} onChange={e=>{setLive(e.target.checked);setConsent(false);invalidate()}}/> Use live AI for this session</label>{live&&<><select aria-label="Selected AI provider" value={providerName} disabled={busy} onChange={e=>{setProviderName(e.target.value as ProviderName);setConsent(false)}}><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="gemini">Gemini</option></select><label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I approve sending the displayed conversation (including my next entered message, if sending) to {providerName} for this one action.</label></>}</>}
      <button className="eng-secondary" disabled={busy} onClick={()=>{setTurns([{role:'guide',text:'What is a moment you would like to preserve?'}]);invalidate();setInput('');setConsent(false)}}>Clear unsaved conversation</button>
    </section>
    <div aria-live="polite">{turns.map((t,i)=><div key={i} className={'eng-turn '+t.role}>{t.text}</div>)}</div>
    <form className="eng-panel" onSubmit={e=>{e.preventDefault();void send()}}><textarea className="eng-input" aria-label="Your story" value={input} maxLength={1200} rows={3} onChange={e=>{setInput(e.target.value);setConsent(false)}} disabled={busy} placeholder={demo?'Write a fictional memory…':'Tell your story…'}/><button className="eng-primary" disabled={busy||!input.trim()||turns.length>=21}>Send</button></form>
    <button className="eng-secondary" disabled={busy||!capture||!turns.some(t=>t.role==='user')} onClick={()=>void extract()}>Review suggested experiences</button>
    {error&&<p role="alert" className="eng-warning">{error}</p>}{saved&&<p role="status">{saved} <Link to="/">Return home</Link></p>}
    {cards.length>0&&<section className="eng-panel"><h2>Review proposed experiences</h2><p>Only selected cards and the full source conversation will be saved privately. No cards are preselected.</p>{cards.map((c,i)=><article className="eng-story-card" key={i}><label><input type="checkbox" disabled={busy||!!possibleDuplicate(c,items)} checked={selected.includes(i)} onChange={e=>setSelected(v=>e.target.checked?[...v,i]:v.filter(n=>n!==i))}/> {c.cloud} {possibleDuplicate(c,items)?'(Possible duplicate: skipped)':''}</label><input aria-label={`Title ${i+1}`} className="eng-input" value={c.title} maxLength={120} disabled={busy} onChange={e=>setCards(v=>v.map((x,n)=>n===i?{...x,title:e.target.value}:x))}/><textarea className="eng-input" aria-label={`Content ${i+1}`} value={c.content} maxLength={2000} disabled={busy} onChange={e=>setCards(v=>v.map((x,n)=>n===i?{...x,content:e.target.value}:x))}/><blockquote className="eng-evidence">Source turn {c.turn+1}: “{c.quote}”</blockquote></article>)}<button className="eng-primary" disabled={busy||!selected.length} onClick={()=>void approve()}>Save selected ({selected.length})</button></section>}
  </div>;
}
