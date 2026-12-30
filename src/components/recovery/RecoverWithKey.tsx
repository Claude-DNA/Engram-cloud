import { useEffect, useState } from 'react';
import { errorText, recoveryApi, type RecoveryStatus } from '../../lib/recoveryApi';
import { useAuthStore } from '../../stores/authStore';
import NewPassphrase, { emptyPassphrase, isReady } from './NewPassphrase';
import { dark } from './styles';

const { field, label, note, primary, problem, secondary } = dark;

export default function RecoverWithKey({ onCancel, onRestoreInstead }: {
  onCancel: () => void;
  onRestoreInstead: () => void;
}) {
  const [status, setStatus] = useState<RecoveryStatus | null>(null);
  const [key, setKey] = useState('');
  const [next, setNext] = useState(emptyPassphrase);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unlock = useAuthStore((s) => s.unlock);

  useEffect(() => {
    recoveryApi.status().then(setStatus).catch((e) => setError(errorText(e)));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !isReady(next)) return;
    setBusy(true);
    setError('');
    try {
      await recoveryApi.recover(key, next.passphrase);
      await unlock(next.passphrase);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  if (status && !status.has_recovery_key) {
    return (
      <div className="space-y-3">
        <p className={note}>
          {status.has_old_words
            ? 'The 24 recovery words from an older version cannot open this archive, so Engram will not use them. '
            : 'No recovery key was set up for this archive. '}
          Your archive has not been changed. If you remember the passphrase later it will still open, and you
          can then create a working recovery key in Settings.
        </p>
        <button type="button" onClick={onRestoreInstead} className={primary}>Restore from a backup</button>
        <button type="button" onClick={onCancel} className={secondary}>Back</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className={label}>
        Recovery key
        <textarea rows={3} className={`${field} font-mono`} autoComplete="off" spellCheck={false} placeholder="EGV1-…"
          value={key} disabled={busy} onChange={(e) => setKey(e.target.value)} />
      </label>
      <NewPassphrase value={next} onChange={setNext} disabled={busy} />
      <p className={note}>Everything in your archive is kept. Only the passphrase changes.</p>
      {error && <p role="alert" className={problem}>{error}</p>}
      <button type="submit" disabled={busy || !key.trim() || !isReady(next)} className={primary}>
        {busy ? 'Opening…' : 'Set new passphrase and open'}
      </button>
      <button type="button" onClick={onCancel} disabled={busy} className={secondary}>Back</button>
    </form>
  );
}
