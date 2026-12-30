# Desktop recovery and backup

The desktop app applies the [portable vault](PORTABLE_VAULT.md) idea to the real archive: a random key encrypts the data, and that key is wrapped separately by the passphrase and by a recovery key. Either one opens the same data.

| Situation | What to do | What happens to the archive |
|---|---|---|
| Forgot the passphrase | Lock screen, "Forgot passphrase?", recovery key | Stays as it is. Only the passphrase changes. |
| Lost or broken computer | Setup screen, "Restore from a backup" | Rebuilt from the backup file. |
| Want an earlier version back | Lock screen, "Restore from a backup" | The current archive is moved to `replaced-archives/`, never deleted. |

Losing both the passphrase and the recovery key means the archive cannot be opened by anyone. There is one recovery key per archive. It opens the archive and every backup made since the key was created.

## Rules for changes

- No recovery path may delete or overwrite an archive. A restore moves the old one aside.
- Never generate a new key or salt because an existing one could not be read.
- `auth.json` holds the wrapped archive key. Write it only through `auth::update` or `vault::write_atomic`.
- Never edit a released migration. Backups are upgraded by running the later ones on unlock.
- New formats get a new version. Keep reading the old ones.

## Files

All in the app data folder.

- `engram.db`: SQLCipher 4 database, opened with a raw 32-byte key.
- `auth.json`: passphrase hash, attempt limits and the keyring.
- `replaced-archives/<time>-<id>/`: a previous `engram.db` and its `auth.json`. Put both back, with the app closed, to use it again.
- `restore.commit`, `*.new`: a restore in progress. If the app stops midway, the next start finishes it.

### Keyring

JSON, version 1. Binary values are standard base64. Each slot is AES-256-GCM with a random 12-byte nonce, and `data` ends with the 16-byte tag.

| Slot | Key | Contents | Associated data (compact JSON array) |
|---|---|---|---|
| `passphrase` | Argon2id, 64 MiB, 3 passes, 4 lanes, 32-byte salt, over the NFC form of the passphrase in UTF-8 | archive key | `[version, id, "passphrase", kdf.name, kdf.memory_kib, kdf.iterations, kdf.parallelism, kdf.salt]` |
| `recovery` | recovery key | archive key | `[version, id, "recovery"]` |
| `recovery_sealed` | archive key | recovery key | `[version, id, "recovery-sealed"]` |

The recovery key is 32 random bytes shown as `EGV1-` and eight groups of eight hexadecimal digits. `recovery_sealed` lets an unlocked archive show the key again and add it to new backups. It reveals nothing to someone who cannot already open the archive.

### Backup file (`.engram-backup`)

1. The 22 bytes `ENGRAM-DESKTOP-BACKUP\n`
2. Header length, 4 bytes, little-endian
3. Header, JSON: `format`, `created_at`, `app_version`, `keyring`, `seal`
4. A complete SQLCipher 4 database, to the end of the file

Each backup has its own random key and keyring. `seal` encrypts an empty message with that key, over the associated data `[format, created_at, app_version, keyring]` in the field order of the file, so an altered header is refused. SQLCipher authenticates every page. There is no fixed size limit, and nothing is written to disk unencrypted.

Before a backup gets its final name, the app reopens the finished file with both credentials, checks its integrity and compares its counts with the archive.

This differs from the browser demo's `.engram-vault` file, which must fit in memory and stops at about 18 MB of originals. Neither app opens the other's files.

## Archives from earlier versions

Earlier versions derived the archive key from the passphrase and a keychain salt. On the first unlock the app wraps that same key in a keyring. The data is not re-encrypted and the salt is no longer needed. The owner is then asked to save a recovery key.

The 24 recovery words from `main` were only ever stored as a hash. They cannot decrypt anything, so they are not accepted.

## Known limits

- Not tested on macOS yet, and not independently audited. Tests ran on Linux with a stand-in for the macOS keychain.
- For an archive made by an earlier version, the old passphrase together with the old keychain salt can still produce the archive key, even after recovery. Restoring from a fresh backup gives the archive a new key.
- Changing the passphrase does not change existing backups. They open with the passphrase they were made with, or the recovery key.
- Someone with the recovery key can open the archive and its backups. There is no way to replace the key yet.
- Backups are made by hand.
- A restore does not recheck each original's stored checksum. Damage to the file itself is detected.

## Tests

`cargo test --lib` in `src-tauri` on macOS. They cover recovery, upgrades from the old format, damaged and cut-off files, and a restore interrupted after each step. On Linux, `security-framework` does not build and must be replaced with a stand-in through a Cargo `patch`.
