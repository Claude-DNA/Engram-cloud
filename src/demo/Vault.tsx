import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createSnapshot, prepareSnapshot, type PreparedSnapshot } from './vaultSnapshot';
import { MAX_ENVELOPE_BYTES, openVault, sealVault } from './vaultCrypto';
const button='rounded-lg px-4 py-2 bg-accent-gold text-white disabled:opacity-40 disabled:cursor-not-allowed font-medium text-sm';
const input='block w-full mt-1 rounded-lg border border-border bg-background text-text-primary px-3 py-2';
const card='bg-surface rounded-xl border border-border p-5 space-y-4';
type Backup = { file:string; recoveryKey:string };
function sameBytes(a:Uint8Array,b:Uint8Array){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
function download(text:string,name:string){
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function Vault(){
  const [passphrase,setPassphrase]=useState('');
  const [repeat,setRepeat]=useState('');
  const [backup,setBackup]=useState<Backup|null>(null);
  const [keySaved,setKeySaved]=useState(false);
  const [file,setFile]=useState<File|null>(null);
  const [method,setMethod]=useState<'passphrase'|'recovery'>('passphrase');
  const [secret,setSecret]=useState('');
  const [prepared,setPrepared]=useState<PreparedSnapshot|null>(null);
  const [replace,setReplace]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [downloadStarted,setDownloadStarted]=useState(false);
  const alive=useRef(true),stage=useRef<PreparedSnapshot|null>(null),working=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;stage.current?.dispose();stage.current=null;};},[]);
  function discardStage(){
    stage.current?.dispose();stage.current=null;setPrepared(null);setReplace(false);
  }
  function start(){if(working.current)return false;working.current=true;setBusy(true);setError('');setStatus('');return true;}
  function finish(){working.current=false;if(alive.current)setBusy(false);}
  async function create(){
    if(backup||passphrase!==repeat||passphrase.length<12||!start())return;
    let bytes:Uint8Array<ArrayBuffer>|undefined,verified:Uint8Array<ArrayBuffer>|undefined;
    try{
      bytes=await createSnapshot();
      // Check the real candidate archive and evidence before creating a downloadable file.
      const validated=await prepareSnapshot(bytes); validated.dispose();
      const result=await sealVault(bytes,passphrase);
      const text=JSON.stringify(result.envelope);
      // Self-check both credentials before making any encrypted file available.
      verified=await openVault(text,{method:'passphrase',secret:passphrase});
      if(!sameBytes(verified,bytes))throw new Error('Backup self-check failed');
      verified.fill(0);
      verified=await openVault(text,{method:'recovery',secret:result.recoveryKey});
      if(!sameBytes(verified,bytes))throw new Error('Recovery self-check failed');
      if(alive.current){
        setBackup({file:text,recoveryKey:result.recoveryKey});setKeySaved(false);setDownloadStarted(false);
        setStatus('Encrypted archive prepared. Both credentials passed an authentication check. Save the recovery key separately before downloading.');
      }
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Could not create backup');}
    finally{bytes?.fill(0);verified?.fill(0);if(alive.current){setPassphrase('');setRepeat('');}finish();}
  }
  function startDownload(){
    if(!backup||!keySaved||busy)return;
    download(backup.file,'Engram-private-preview.engram-vault');
    setDownloadStarted(true);
    setStatus('Encrypted download requested. Confirm the file exists in your Downloads, and keep the recovery key somewhere separate. No upload occurred.');
  }
  async function inspect(){
    if(!file||file.size>MAX_ENVELOPE_BYTES||!secret||!start())return;
    discardStage();
    let payload:Uint8Array<ArrayBuffer>|undefined;
    try{
      payload=await openVault(await file.text(),{method,secret});
      const candidate=await prepareSnapshot(payload);
      if(!alive.current){candidate.dispose();return;}
      stage.current=candidate;setPrepared(candidate);setReplace(false);
      setStatus('Backup authenticated, schema and original evidence checked. The current archive has not changed.');
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Backup could not be inspected');}
    finally{payload?.fill(0);if(alive.current)setSecret('');finish();}
  }
  async function restore(){
    const candidate=stage.current;
    if(!candidate||!replace||!start())return;
    try{
      await candidate.commit();stage.current=null;
      setPrepared(null);setReplace(false);setFile(null);
      setStatus(method==='recovery'?'Recovered successfully using the recovery key. All validated archive content restored in memory. Create a fresh encrypted backup with a new passphrase and recovery key. Existing backups remain unchanged.':'Archive restored in memory. The backup file itself was not modified.');
    }catch(e){discardStage();setError(e instanceof Error?e.message:'Restore failed');}
    finally{finish();}
  }
  return <div className="p-5 sm:p-8 max-w-4xl mx-auto space-y-5">
    <header><span className="eng-kicker">PORTABLE VAULT · EXPERIMENTAL</span><h1 className="text-3xl font-bold mt-1">Your archive, under your key</h1>
      <p className="text-text-secondary mt-2">Make a transferable encrypted file containing the entire fictional archive, then open it in another copy of this preview. Nothing is sent to a server.</p></header>
    <div className="rounded-xl border border-border bg-surface p-4 text-sm space-y-2">
      <p><strong>Preview only.</strong> Use fictional records and sample files. The open session is readable in memory and resets when you close or reload it. This is not a production vault, secure erase, automatic save, or cloud sync.</p>
      <p>Full backups include all local profiles, records, connections and preserved original bytes, including hidden/deleted records retained in the database. They are <strong>not for partners</strong>. For limited disclosure, use <Link className="underline font-medium" to="/share">Share experiences</Link>; its reviewed JSON files are plaintext and their audience labels do not enforce access.</p>
    </div>
    <section className={card} aria-label="Create an encrypted backup">
      <h2 className="text-xl font-semibold">1. Create an encrypted backup</h2>
      <p className="text-sm text-text-secondary">Use a unique passphrase (prefer five or more random words). A separate randomly generated recovery key can unlock this one file if you forget the passphrase. Both are required to remain private.</p>
      {!backup?<form className="space-y-3" onSubmit={e=>{e.preventDefault();void create();}}>
        <label className="block text-sm">Backup passphrase<input type="password" autoComplete="new-password" value={passphrase} disabled={busy} maxLength={1024} onChange={e=>setPassphrase(e.target.value)} className={input}/></label>
        <label className="block text-sm">Confirm backup passphrase<input type="password" autoComplete="new-password" value={repeat} disabled={busy} maxLength={1024} onChange={e=>setRepeat(e.target.value)} className={input}/></label>
        {repeat&&passphrase!==repeat&&<p className="text-sm text-text-secondary">Passphrases do not match.</p>}
        <button type="submit" disabled={busy||passphrase.length<12||passphrase!==repeat} className={button}>Prepare encrypted backup</button>
      </form>:<div className="space-y-3">
        <p className="text-sm font-medium">Recovery key for this backup (save separately)</p>
        <p className="rounded-lg p-3 border border-border bg-background font-mono font-medium text-sm break-all select-all" aria-label="Recovery key">{backup.recoveryKey}</p>
        <p className="text-sm text-text-secondary">Anyone with this recovery key or the passphrase can decrypt the entire file. Never send the key with the file, including to an AI partner. If both are lost, Engram cannot recover the encrypted file. A new backup does not revoke old copies.</p>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={keySaved} onChange={e=>setKeySaved(e.target.checked)}/> I have saved this recovery key separately.</label>
        <div className="flex flex-wrap gap-2">
          <button disabled={!keySaved||busy} onClick={startDownload} className={button}>Download encrypted backup</button>
          <button disabled={busy} onClick={()=>{setBackup(null);setKeySaved(false);setDownloadStarted(false);setStatus(downloadStarted?'Recovery key hidden. Existing downloaded backups are unchanged.':'Prepared backup discarded. The current archive is unchanged.');}} className="rounded-lg border border-border px-3 py-2 text-sm">{downloadStarted?'Hide recovery key / finish':'Discard prepared backup'}</button>
        </div>
      </div>}
      <p className="text-xs text-text-secondary">Format v1 · AES-256-GCM authenticated encryption · PBKDF2-SHA256, 600,000 iterations · 256-bit independently generated recovery key · up to 32 MiB serialized payload. This is an experimental format, not a security audit.</p>
    </section>
    <section className={card} aria-label="Restore or recover encrypted backup">
      <h2 className="text-xl font-semibold">2. Restore or recover on another copy</h2>
      <p className="text-sm text-text-secondary">Open the same offline preview on another device/browser. Select the encrypted file with its passphrase or recovery key. A verified backup is staged for review, not automatically applied.</p>
      <label className="block text-sm">Encrypted backup file<input type="file" accept=".engram-vault,application/json" aria-label="Encrypted backup file" disabled={busy} className={input} key={file===null?'empty':'chosen'} onChange={e=>{discardStage();setFile(e.target.files?.[0]??null);setStatus('');setError('');}}/></label>
      {file&&<p className="text-xs text-text-secondary">{file.name} · {Math.ceil(file.size/1024)} KiB{file.size>MAX_ENVELOPE_BYTES?' · exceeds preview limit':''}</p>}
      <label className="block text-sm">Unlock method<select value={method} disabled={busy} onChange={e=>{discardStage();setMethod(e.target.value as typeof method);setSecret('');setStatus('');setError('');}} className={input}><option value="passphrase">Use passphrase</option><option value="recovery">Use recovery key</option></select></label>
      <label className="block text-sm">{method==='passphrase'?'Backup unlock passphrase':'Backup recovery key'}<input type="password" aria-label={method==='passphrase'?'Backup unlock passphrase':'Backup recovery key'} autoComplete="off" value={secret} disabled={busy} onChange={e=>{discardStage();setSecret(e.target.value);}} className={input}/></label>
      <button disabled={busy||!file||file.size>MAX_ENVELOPE_BYTES||!secret} onClick={()=>void inspect()} className={button}>Authenticate and inspect backup</button>
      {prepared&&<div className="rounded-lg bg-background border border-border p-4 space-y-3">
        <h3 className="font-semibold">Verified backup contents</h3>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div><dt className="text-text-secondary">Profiles</dt><dd className="text-xl font-semibold">{prepared.summary.profiles}</dd></div>
          <div><dt className="text-text-secondary">Experiences</dt><dd className="text-xl font-semibold">{prepared.summary.experiences}</dd></div>
          <div><dt className="text-text-secondary">Connections</dt><dd className="text-xl font-semibold">{prepared.summary.connections}</dd></div>
          <div><dt className="text-text-secondary">Original files</dt><dd className="text-xl font-semibold">{prepared.summary.originals}</dd></div>
        </dl>
        {prepared.summary.upgraded&&<p className="text-sm"><strong>Made by an older version.</strong> This copy was upgraded in memory to match this version. Your backup file is unchanged; after restoring, create a new backup in the current format.</p>}
        <p className="text-sm">Restoring replaces the current temporary session, not the encrypted file on disk. Download a backup of current work first if needed. It does not merge the archives.</p>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/> Replace the current in-memory session with this verified backup.</label>
        <div className="flex flex-wrap gap-2"><button className={button} disabled={busy||!replace} onClick={()=>void restore()}>Restore verified archive</button><button className="rounded-lg border border-border px-3 py-2 text-sm" disabled={busy} onClick={()=>{discardStage();setStatus('Staged restore discarded. Current archive unchanged.');}}>Cancel restore</button></div>
      </div>}
      {busy&&<p role="status" className="text-sm">Working locally…</p>}
    </section>
    {status&&<p role="status" className="rounded-lg bg-surface border border-border px-4 py-3 text-sm" aria-live="polite">{status}</p>}
    {error&&<p role="alert" className="rounded-lg border border-red-500 bg-surface px-4 py-3 text-sm text-red-600">{error} The downloaded file was not changed.</p>}
    <p className="text-sm text-text-secondary">After restoring, <Link className="underline" to="/">return to your archive</Link> or create a new encrypted backup here. Keep multiple offline copies and verify recovery before trusting any future production version with personal data.</p>
  </div>;
}
