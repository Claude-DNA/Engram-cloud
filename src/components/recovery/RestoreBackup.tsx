import { useEffect, useState } from 'react';
import { describeSummary, errorText, recoveryApi, type InspectedBackup } from '../../lib/recoveryApi';
import { useAuthStore } from '../../stores/authStore';
import NewPassphrase, { emptyPassphrase, isReady } from './NewPassphrase';
import { dark } from './styles';

const { field, label, note, primary, problem, secondary } = dark;

/** Choose a backup, open it, review what it holds, then install it as this device's archive. */
export default function RestoreBackup({ onCancel, onRestored }: { onCancel: () => void; onRestored: () => void }) {
  const [file, setFile] = useState('');
  const [method, setMethod] = useState<'passphrase' | 'recovery'>('passphrase');
  const [secret, setSecret] = useState('');
  const [found, setFound] = useState<InspectedBackup | null>(null);
  const [next, setNext] = useState(emptyPassphrase);
  const [done, setDone] = useState<{ aside: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const initialize = useAuthStore((s) => s.initialize);

  useEffect(() => () => void recoveryApi.cancelRestore().catch(() => {}), []);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const choose = () => run(async () => {
    const name = await recoveryApi.chooseBackup();
    if (name) {
      setFile(name);
      setFound(null);
    }
  });
  const inspect = () => run(async () => {
    setFound(await recoveryApi.inspectBackup(method, secret));
    setSecret('');
  });
  const restore = () => run(async () => {
    const aside = await recoveryApi.restoreBackup(found?.needs_new_passphrase ? next.passphrase : null);
    setNext(emptyPassphrase);
    setDone({ aside });
  });

  if (done) {
    return (
      <div className="space-y-3">
        <p role="status" className="text-sm text-emerald-400">Your archive has been restored.</p>
        {done.aside && (
          <p className={`${note} break-all`}>The archive that was here before is kept, still encrypted, in {done.aside}</p>
        )}
        <button type="button" className={primary} onClick={() => { void initialize(); onRestored(); }}>Continue to unlock</button>
      </div>
    );
  }

  if (found) {
    return (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void restore(); }}>
        <p className="text-sm text-white">
          Backup from {new Date(found.summary.created_at * 1000).toLocaleString()}: {describeSummary(found.summary)}.
        </p>
        {found.replaces_archive && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">
            This replaces the archive on this device. The current one is moved to a separate folder, not deleted.
          </p>
        )}
        {found.needs_new_passphrase
          ? <NewPassphrase value={next} onChange={setNext} disabled={busy} />
          : <p className={note}>You will unlock it with the backup&apos;s passphrase.</p>}
        {error && <p role="alert" className={problem}>{error}</p>}
        <button type="submit" className={primary} disabled={busy || (found.needs_new_passphrase && !isReady(next))}>
          {busy ? 'Restoring…' : 'Restore this backup'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={secondary}>Cancel</button>
      </form>
    );
  }

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void inspect(); }}>
      <button type="button" onClick={choose} disabled={busy} className={`${field} text-left`}>{file || 'Choose backup file…'}</button>
      <fieldset className="flex gap-4 text-sm text-slate-300">
        <legend className="sr-only">Open with</legend>
        {(['passphrase', 'recovery'] as const).map((m) => (
          <label key={m} className="flex items-center gap-2">
            <input type="radio" name="restore-method" checked={method === m} onChange={() => { setMethod(m); setSecret(''); }} />
            {m === 'passphrase' ? 'Passphrase' : 'Recovery key'}
          </label>
        ))}
      </fieldset>
      <label className={label}>
        {method === 'passphrase' ? 'Passphrase when the backup was made' : 'Recovery key'}
        <input type={method === 'passphrase' ? 'password' : 'text'} className={field} autoComplete="off" spellCheck={false}
          value={secret} disabled={busy} onChange={(e) => setSecret(e.target.value)} />
      </label>
      {error && <p role="alert" className={problem}>{error}</p>}
      <button type="submit" disabled={busy || !file || !secret} className={primary}>{busy ? 'Checking…' : 'Check backup'}</button>
      <button type="button" onClick={onCancel} disabled={busy} className={secondary}>Back</button>
    </form>
  );
}
