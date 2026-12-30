import { useCallback, useEffect, useState } from 'react';
import RecoveryKeyPanel from '../../components/recovery/RecoveryKeyPanel';
import { themed } from '../../components/recovery/styles';
import { describeSummary, errorText, MIN_PASSPHRASE, RECOVERY_CHANGED, recoveryApi, type RecoveryStatus } from '../../lib/recoveryApi';

const { field, label, note, primary, problem } = themed;

export default function RecoverySettings() {
  const [status, setStatus] = useState<RecoveryStatus | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [shownKey, setShownKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(() => {
    recoveryApi.status().then(setStatus).catch((e) => setError(errorText(e)));
  }, []);
  useEffect(refresh, [refresh]);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setResult('');
    try {
      await work();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPassphrase('');
      setBusy(false);
      refresh();
      window.dispatchEvent(new Event(RECOVERY_CHANGED));
    }
  }

  const showKey = () => run(async () => setShownKey(await recoveryApi.showKey(passphrase)));
  const backUp = () => run(async () => {
    const weak = passphrase.length < MIN_PASSPHRASE;
    const made = await recoveryApi.createBackup(passphrase);
    if (made) {
      setResult(`Backup saved and checked: ${describeSummary(made.summary)}. File: ${made.file}.${
        weak ? ' Your passphrase is short, so keep this file somewhere private.' : ''}`);
    }
  });

  if (shownKey) {
    const close = () => { setShownKey(''); refresh(); window.dispatchEvent(new Event(RECOVERY_CHANGED)); };
    return (
      <section className="space-y-3 rounded-lg border border-border p-4" aria-label="Recovery key">
        <h3 className="font-semibold">Your recovery key</h3>
        <RecoveryKeyPanel recoveryKey={shownKey} onDone={close} onLater={close} styles={themed} />
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-lg border border-border p-4" aria-label="Recovery and backup">
      <h3 className="font-semibold">Recovery and backup</h3>
      <p className={note}>
        {!status ? 'Checking…'
          : status.confirmed ? 'Recovery key: saved.'
          : status.has_recovery_key ? 'Recovery key: created, but not confirmed as saved.'
          : status.has_old_words ? 'The 24 recovery words you were given by an older version cannot open your archive. Create a recovery key to replace them.'
          : 'Recovery key: not set up.'}
        {status && ` Last backup: ${status.last_backup_at ? new Date(status.last_backup_at * 1000).toLocaleString() : 'never'}.`}
      </p>
      <label className={label}>
        Current passphrase
        <input type="password" autoComplete="current-password" className={field} value={passphrase} disabled={busy}
          onChange={(e) => setPassphrase(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button type="button" className={primary} disabled={busy || !passphrase} onClick={showKey}>
          {status?.has_recovery_key ? 'Show recovery key' : 'Create recovery key'}
        </button>
        <button type="button" className={primary} disabled={busy || !passphrase || !status?.has_recovery_key} onClick={backUp}>
          {busy ? 'Working…' : 'Back up now'}
        </button>
      </div>
      {error && <p role="alert" className={problem}>{error}</p>}
      {result && <p role="status" className="break-all text-sm text-text-primary font-medium">{result}</p>}
      <p className="text-xs text-text-secondary">
        A backup is one encrypted file with your whole archive. Keep a copy off this computer. It opens with
        today&apos;s passphrase or your recovery key. To restore one, lock Engram and choose &quot;Restore from a backup&quot;.
      </p>
    </section>
  );
}
