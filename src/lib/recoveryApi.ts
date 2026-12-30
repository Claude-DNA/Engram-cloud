import { invoke } from '@tauri-apps/api/core';
import { getMigrations } from './migrations';

export const MIN_PASSPHRASE = 12;
/** Window event: a recovery key or backup was just made. */
export const RECOVERY_CHANGED = 'engram-recovery-changed';

export interface RecoveryStatus {
  has_recovery_key: boolean;
  confirmed: boolean;
  has_old_words: boolean;
  last_backup_at: number | null;
}
export interface BackupSummary {
  created_at: number;
  profiles: number;
  experiences: number;
  connections: number;
  originals: number;
}
export interface InspectedBackup {
  summary: BackupSummary;
  needs_new_passphrase: boolean;
  replaces_archive: boolean;
}

/** Desktop recovery. The native side owns keys and file paths; see docs/DESKTOP_RECOVERY.md. */
export const recoveryApi = {
  status: () => invoke<RecoveryStatus>('recovery_status'),
  showKey: (passphrase: string) => invoke<string>('show_recovery_key', { passphrase }),
  confirmKey: (lastGroup: string) => invoke<boolean>('confirm_recovery_key', { lastGroup }),
  recover: (recoveryKey: string, newPassphrase: string) =>
    invoke<void>('recover_with_key', { recoveryKey, newPassphrase }),
  createBackup: (passphrase: string) =>
    invoke<{ file: string; summary: BackupSummary } | null>('create_backup', { passphrase }),
  chooseBackup: () => invoke<string | null>('choose_backup'),
  inspectBackup: (method: 'passphrase' | 'recovery', secret: string) =>
    invoke<InspectedBackup>('inspect_backup', { method, secret, knownMigrations: getMigrations().map((m) => m.name) }),
  restoreBackup: (newPassphrase: string | null) =>
    invoke<string | null>('restore_backup', { newPassphrase }),
  cancelRestore: () => invoke<void>('cancel_restore'),
};

/** Native commands reject with plain strings. */
export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function describeSummary(s: BackupSummary): string {
  const n = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
  return [n(s.profiles, 'profile'), n(s.experiences, 'experience'), n(s.connections, 'connection'), n(s.originals, 'original file')].join(', ');
}
