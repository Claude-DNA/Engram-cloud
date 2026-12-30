import { useState } from 'react';
import { errorText, recoveryApi } from '../../lib/recoveryApi';
import { dark, type RecoveryStyles } from './styles';

/** Shows the recovery key and checks that the owner really has it before moving on. */
export default function RecoveryKeyPanel({ recoveryKey, onDone, onLater, styles = dark }: {
  recoveryKey: string;
  onDone: () => void;
  onLater: () => void;
  styles?: RecoveryStyles;
}) {
  const { field, label, note, primary, problem, secondary } = styles;
  const [ending, setEnding] = useState('');
  const [error, setError] = useState('');

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (await recoveryApi.confirmKey(ending)) onDone();
      else setError('That does not match the last group of the key above.');
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <form onSubmit={confirm} className="space-y-3">
      <p aria-label="Recovery key" className={`${field} select-all break-words font-mono`}>
        {recoveryKey}
      </p>
      <p className={note}>
        Write it down or keep it in a password manager, away from this computer. It opens this archive and
        the backups you make from it. Anyone who has it can read them. If you lose both this key and your
        passphrase, nobody can open your archive.
      </p>
      <label className={label}>
        Type the last 8 characters from your saved copy
        <input className={`${field} font-mono`} autoComplete="off" spellCheck={false} maxLength={12}
          value={ending} onChange={(e) => setEnding(e.target.value)} />
      </label>
      {error && <p role="alert" className={problem}>{error}</p>}
      <button type="submit" disabled={ending.trim().length !== 8} className={primary}>I have saved it</button>
      <button type="button" onClick={onLater} className={secondary}>Do this later</button>
    </form>
  );
}
