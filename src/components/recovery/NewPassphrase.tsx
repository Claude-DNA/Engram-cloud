import { MIN_PASSPHRASE } from '../../lib/recoveryApi';
import { dark } from './styles';

const { field, label, note } = dark;

export interface NewPassphraseValue {
  passphrase: string;
  repeat: string;
}
export const emptyPassphrase: NewPassphraseValue = { passphrase: '', repeat: '' };
export const isReady = (v: NewPassphraseValue) =>
  [...v.passphrase.normalize('NFC')].length >= MIN_PASSPHRASE && v.passphrase === v.repeat;

export default function NewPassphrase({ value, onChange, disabled }: {
  value: NewPassphraseValue;
  onChange: (v: NewPassphraseValue) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <label className={label}>
        New passphrase (at least {MIN_PASSPHRASE} characters)
        <input type="password" autoComplete="new-password" className={field} disabled={disabled}
          value={value.passphrase} onChange={(e) => onChange({ ...value, passphrase: e.target.value })} />
      </label>
      <label className={label}>
        Repeat new passphrase
        <input type="password" autoComplete="new-password" className={field} disabled={disabled}
          value={value.repeat} onChange={(e) => onChange({ ...value, repeat: e.target.value })} />
      </label>
      {value.repeat && value.passphrase !== value.repeat && <p className={note}>Passphrases do not match.</p>}
    </>
  );
}
