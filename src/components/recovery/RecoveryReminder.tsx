import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { RECOVERY_CHANGED, recoveryApi, type RecoveryStatus } from '../../lib/recoveryApi';

/** Stays until the archive can actually be recovered. */
export default function RecoveryReminder() {
  const [status, setStatus] = useState<RecoveryStatus | null>(null);
  const { key } = useLocation();
  useEffect(() => {
    const refresh = () => void recoveryApi.status().then(setStatus).catch(() => {});
    refresh();
    window.addEventListener(RECOVERY_CHANGED, refresh);
    return () => window.removeEventListener(RECOVERY_CHANGED, refresh);
  }, [key]);
  if (!status || (status.confirmed && status.last_backup_at)) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-text-primary">
      <span>
        {status.confirmed
          ? 'You have no backup yet. If this computer is lost, your archive is lost too.'
          : 'Your recovery key is not saved yet. If you forget your passphrase, nobody can open this archive.'}
      </span>
      <Link className="font-medium underline" to="/settings?section=security">
        {status.confirmed ? 'Make a backup' : 'Save recovery key'}
      </Link>
    </div>
  );
}
