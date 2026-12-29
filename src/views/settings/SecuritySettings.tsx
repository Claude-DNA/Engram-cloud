import { useState, useEffect } from 'react';
import { settingsRepository } from '../../repositories';
import { useAuthStore } from '../../stores/authStore';

export default function SecuritySettings() {
  const [timeout,setTimeoutValue]=useState('5');
  const [status,setStatus]=useState('');
  useEffect(()=>{settingsRepository.get('lock_timeout_minutes').then(v=>{
    if(v && ['1','5','15','30'].includes(v))setTimeoutValue(v);
  }).catch(()=>{});},[]);
  async function setLock(value:string){
    try{await settingsRepository.set('lock_timeout_minutes',value);useAuthStore.setState({lockTimeoutMinutes:Number(value)});setTimeoutValue(value);setStatus('Saved.');}
    catch{setStatus('Unable to save timeout.');}
  }
  return <div className="space-y-4">
    <h2 className="text-lg font-semibold text-white">Security</h2>
    <p className="text-sm text-slate-400">The desktop archive uses SQLCipher. This technical preview is not yet validated for irreplaceable private information.</p>
    <label className="block text-sm">Auto-lock timeout<select value={timeout} onChange={e=>setLock(e.target.value)} className="block w-full bg-background rounded p-2 border border-border text-sm">
      {[1,5,15,30].map(n=><option key={n} value={n}>{n} minute{n===1?'':'s'}</option>)}
    </select></label>
    <button onClick={()=>useAuthStore.getState().lock()} className="bg-accent-gold text-black rounded p-2">Lock now</button>
    <p className="text-xs text-amber-300">Passphrase rotation, recovery words, biometrics and external account connections are paused until they are tested end to end. Engram will not clear an archive to recover access.</p>
    {status&&<p role="status" className="text-xs text-text-secondary">{status}</p>}
  </div>;
}
