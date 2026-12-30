import { useState, useEffect } from 'react';
import { settingsRepository } from '../../repositories';
import { useAuthStore } from '../../stores/authStore';
import RecoverySettings from './RecoverySettings';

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
    <p className="text-sm text-slate-400">The desktop archive uses SQLCipher. This technical preview has not had an independent security audit.</p>
    <label className="block text-sm">Auto-lock timeout<select value={timeout} onChange={e=>setLock(e.target.value)} className="block w-full bg-background rounded p-2 border border-border text-sm">
      {[1,5,15,30].map(n=><option key={n} value={n}>{n} minute{n===1?'':'s'}</option>)}
    </select></label>
    <button onClick={()=>useAuthStore.getState().lock()} className="bg-accent-gold text-black rounded p-2">Lock now</button>
    <RecoverySettings />
    <p className="text-xs text-text-secondary">Changing your passphrase from here, Touch ID and external account connections are not available yet.</p>
    {status&&<p role="status" className="text-xs text-text-secondary">{status}</p>}
  </div>;
}
