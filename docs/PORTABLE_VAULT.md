# Engram portable vault — experimental milestone

The v3 living demo now includes **Portable vault** in its sidebar and **Vault** in its header. This is a separate offline browser build, not an encrypted native desktop release or cloud account system. Use synthetic data only.

## Try it

1. Open the self-contained HTML file in a recent desktop Chrome or Edge browser. No installer, login, internet, server or live AI is needed.
2. Explore either fictional profile. Try adding a clearly fictional experience or small sample file and preserving its original source.
3. Open Vault. Enter and confirm a unique passphrase (at least 12 characters; five or more random words are recommended). Prepare an encrypted backup. The browser verifies decryption with both credentials before enabling the download.
4. Save the displayed independent recovery key somewhere separate and private, then confirm and download the `.engram-vault` file. Verify the file actually exists. The browser does not automatically persist anything.
5. Open a fresh copy of the same preview (different browser profile or another device with a supported recent browser). On Vault, choose the file and passphrase, authenticate and inspect the counts. Confirm replacement of that temporary session only when ready. The encrypted file on disk is never rewritten by restore.
6. Repeat using the recovery key instead of the passphrase. After recovering, create a new encrypted backup with a fresh passphrase and generated recovery key. Keep the old file until you have independently opened the new one. A newer backup does not revoke old copies or erase old keys.
7. Use **Share experiences** for a limited AI-partner, family or lineage selection. Review the exact snapshot and explicitly authorize its download. **The selected package is still plaintext**, not the encrypted full vault; its audience label is only an advisory statement. No recipient permissions can be enforced after download.

A complete backup contains **all** local human and AI profiles, all SQLite tables (including soft-deleted data retained in the database), relations, original bytes and checksums, conversation source records and seed-only presentation bindings. Never send a full vault to an AI as a context package. Fictional photo/reply assets are bundled with the preview, referenced by validated seed IDs, and still excluded from selective exports.

## Cryptographic envelope

Only browser Web Crypto is used for production-format encryption; no custom cipher or key derivation.
- `format`: `engram-portable-vault/1`; `kind`: `full-private-preview`; opaque 16-byte random identifier.
- Fresh 256-bit data-encryption key (DEK), generated using `crypto.getRandomValues`.
- Passphrase slot: PBKDF2 with SHA-256, fixed 600,000 iterations, 32-byte independently random salt; AES-256-GCM wraps the DEK. Passphrases are encoded exactly as UTF-8, not silently normalized.
- Recovery slot: independent random 256-bit key, presented as `EGV1-XXXXXXXX-…` (eight groups of eight hexadecimal digits). AES-256-GCM separately wraps the same DEK.
- Both key-wrap slots and payload use independent 96-bit random IVs and 128-bit GCM authentication tags. The encrypted payload authenticates both wrapped keys and all public envelope parameters. Editing any authenticated field fails authentication.
- JSON binary values use canonical standard base64. The encrypted snapshot contains format `engram-fictional-archive/1`, the entire current SQLite database image encoded in base64 and a trusted seed fixture mapping. Public envelope contains format, parameters, ciphertext and approximate size, not profile names, filenames, actual archive items or recovery key.
- Canonical associated data is UTF-8 JSON compact array encoding. For a wrapped slot: `[format, kind, id, kdf.name, kdf.iterations, kdf.salt, slot]` with slot `passphrase` or `recovery`. Payload associated data: `[format, kind, id, kdf.name, kdf.iterations, kdf.salt, passphrase.iv, passphrase.wrapped, recovery.iv, recovery.wrapped, payload.iv]`.
- Bounded parser rejects unknown fields/version/type and noncanonical base64, wrong-sized fixed fields and unsupported KDF parameters before expensive derivation. Serialized payload limit 32 MiB; envelope input limit 45 MiB. Individual original file limit 10 MiB and total serialized-cap may be reached sooner due to encoding overhead.

## Restore and disclosure boundaries

Authentication is necessary but insufficient. A decrypted SQLite candidate is opened in isolation and compared against the exact schema for the migrations it records, subjected to SQLite integrity and foreign-key checks, cross-profile connection/life-phase/source ownership checks and every original's SHA-256 and byte-length verification. No candidate is applied until an explicit UI confirmation and a current-session revision check. Failing verification leaves the existing session unchanged. An independent Python implementation tested cross-language decryption and deliberately authenticated invalid schemas, source checksums and cross-profile relationships.

The backup does not merge archives. It preserves the prior downloaded file untouched. A replacement discards the current temporary decrypted session. Keep and verify a separate backup first if that session matters.

The selective sharing path deliberately builds a distinct snapshot from one active profile, chosen entries only and links where both endpoints were selected. It excludes full archive, original file contents and internal source/evidence references, unselected entries, private relationship descriptions, seed photos and replies. This milestone does not add encrypted recipient packages, network publishing, revocable cross-device grants or automatic AI context delivery.

### Backups from older versions

A backup records which migrations its database had. If this build knows more, the restore rebuilds the older version's schema from the same migration files, requires the backup to match it exactly, then applies the missing migrations to the isolated copy. All integrity, ownership and checksum checks run on the upgraded result before anything can be restored. The file on disk is never rewritten. A backup from a newer build is refused with a message to update Engram.

This only works while released migrations stay fixed: add a new numbered file for every schema change and never edit, rename or remove an existing one. `src/demo/fixtures/v1-schema-007.engram-vault` is a real backup from the first vault build, with fictional data and its test credentials in `vaultUpgrade.test.ts`; the tests fail if it stops restoring. Add another fixture whenever the envelope or schema changes, and keep the old ones.

## What this does not establish

- Encryption is experimental and has not undergone an independent security audit or formal verification. Weak passphrases remain vulnerable to offline guesses; use long unique random words. A copied file plus either valid credential decrypts every profile.
- The active browser session is plaintext in memory. JavaScript cannot guarantee secure erasure, prevent memory dumps, malicious extensions or malware, or eliminate OS/browser disk caches, downloads, swap, or history. The preview does not write records or keys to LocalStorage, SessionStorage, IndexedDB or a server, and uses an offline Content Security Policy; owner must still protect the local device.
- Recovery does not depend on a vendor and cannot recover a file if the owner loses both credentials. Keep multiple independent encrypted backups and recovery keys separately.
- A file's size and format remain visible. Portable archive compression/size performance, external storage durability, different OS/browser implementations, upgrades across real future releases (tested with simulated schema changes), keychain/biometrics, key rotation of native database, native SQLCipher, recovery after device loss, and malicious-user/browser security boundaries are not production-tested. Transfer between four independent browser contexts on one cloud machine was tested, not a second physical computer.
- Real personal data, actual cloud/social APIs, native macOS/Windows app encryption, externally audited security, and live providers remain out of scope. Public-facing Engram v3 is unchanged. No private-data migration or public deployment is performed.

## Reproduce

Build: `npm ci`, `npm run build`, `npm run build:demo`; use the generated single-file HTML. Unit tests: `npx vitest run`. Browser tests: install Python Playwright, compatible Chromium, and Python cryptography; run `BROWSER_EXECUTABLE=<path> python scripts/test-portable-vault.py` in the checkout. Tests use only synthetic data and temporary files. No keys or real personal files are bundled.
