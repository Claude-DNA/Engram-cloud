//! Recovery for the desktop archive. See docs/DESKTOP_RECOVERY.md.
//!
//! The archive is encrypted with a random key. That key is wrapped separately by the
//! passphrase and by a recovery key, so either one opens the same data. A backup file
//! carries its own key, wrapped the same way, followed by a complete SQLCipher database.
//!
//! Nothing here deletes an archive: a restore moves the previous one aside.
//! This module knows nothing about Tauri, so all of it can be tested directly.
use aes_gcm::{
    aead::{Aead, Payload},
    Aes256Gcm, KeyInit, Nonce,
};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use rand::{rngs::OsRng, RngCore};
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};
use unicode_normalization::UnicodeNormalization;
use zeroize::Zeroizing;

pub type Key = Zeroizing<Vec<u8>>;
type Res<T> = Result<T, String>;

pub const MIN_PASSPHRASE_CHARS: usize = 12;
const KEYRING_VERSION: u32 = 1;
const BACKUP_FORMAT: &str = "engram-desktop-backup/1";
const MAGIC: &[u8] = b"ENGRAM-DESKTOP-BACKUP\n";
const MAX_HEADER: usize = 64 * 1024;

pub const DB_FILE: &str = "engram.db";
pub const AUTH_FILE: &str = "auth.json";
const DB_NEW: &str = "engram.db.new";
const AUTH_NEW: &str = "auth.json.new";
const RESTORE_MARKER: &str = "restore.commit";
const ASIDE_DIR: &str = "replaced-archives";

fn err<E: std::fmt::Display>(what: &str) -> impl Fn(E) -> String + '_ {
    move |e| format!("{what}: {e}")
}

// ── Keys ──────────────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Kdf {
    name: String,
    memory_kib: u32,
    iterations: u32,
    parallelism: u32,
    salt: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Slot {
    nonce: String,
    data: String,
}

/// One archive key, wrapped once per credential.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Keyring {
    version: u32,
    id: String,
    kdf: Kdf,
    passphrase: Slot,
    recovery: Option<Slot>,
    /// The recovery key itself, encrypted with the archive key. It lets an unlocked
    /// archive make backups that open with the recovery key the owner already saved.
    recovery_sealed: Option<Slot>,
}

pub fn random_key() -> Key {
    let mut k = Zeroizing::new(vec![0u8; 32]);
    OsRng.fill_bytes(&mut k);
    k
}

fn random_b64(n: usize) -> String {
    let mut b = vec![0u8; n];
    OsRng.fill_bytes(&mut b);
    B64.encode(b)
}

/// The same characters can be typed as different bytes on different devices.
pub fn normalize(passphrase: &str) -> Zeroizing<String> {
    Zeroizing::new(passphrase.nfc().collect())
}

pub fn check_new_passphrase(passphrase: &str) -> Res<()> {
    if passphrase.chars().count() < MIN_PASSPHRASE_CHARS {
        return Err(format!("Passphrase must be at least {MIN_PASSPHRASE_CHARS} characters"));
    }
    Ok(())
}

pub fn argon2_key(passphrase: &[u8], salt: &[u8]) -> Res<Key> {
    let params = Params::new(65536, 3, 4, Some(32)).map_err(err("Argon2 params error"))?;
    let mut key = Zeroizing::new(vec![0u8; 32]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(passphrase, salt, &mut key)
        .map_err(err("Key derivation failed"))?;
    Ok(key)
}

fn seal(key: &[u8], aad: &str, plain: &[u8]) -> Res<Slot> {
    let mut nonce = [0u8; 12];
    OsRng.fill_bytes(&mut nonce);
    let data = Aes256Gcm::new_from_slice(key)
        .map_err(err("Key error"))?
        .encrypt(Nonce::from_slice(&nonce), Payload { msg: plain, aad: aad.as_bytes() })
        .map_err(|_| "Encryption failed".to_string())?;
    Ok(Slot { nonce: B64.encode(nonce), data: B64.encode(data) })
}

fn unseal(key: &[u8], aad: &str, slot: &Slot) -> Option<Key> {
    let nonce = B64.decode(&slot.nonce).ok().filter(|n| n.len() == 12)?;
    let data = B64.decode(&slot.data).ok()?;
    Aes256Gcm::new_from_slice(key)
        .ok()?
        .decrypt(Nonce::from_slice(&nonce), Payload { msg: &data, aad: aad.as_bytes() })
        .ok()
        .map(Zeroizing::new)
}

/// Same text form as the portable vault: EGV1- and eight groups of eight hex digits.
pub fn recovery_text(key: &[u8]) -> Zeroizing<String> {
    let hex = Zeroizing::new(hex::encode_upper(key));
    let groups: Vec<&str> = (0..hex.len()).step_by(8).map(|i| &hex[i..i + 8]).collect();
    Zeroizing::new(format!("EGV1-{}", groups.join("-")))
}

fn recovery_bytes(text: &str) -> Res<Key> {
    let compact = Zeroizing::new(
        text.chars().filter(|c| !c.is_whitespace() && *c != '-').collect::<String>().to_uppercase(),
    );
    compact
        .strip_prefix("EGV1")
        .filter(|h| h.len() == 64)
        .and_then(|h| hex::decode(h).ok())
        .map(Zeroizing::new)
        .ok_or_else(|| "That is not a complete recovery key. It starts with EGV1- and has eight groups of eight characters.".into())
}

pub enum Credential<'a> {
    Passphrase(&'a str),
    Recovery(&'a str),
}

impl Keyring {
    pub fn new(key: &[u8], passphrase: &str, recovery: Option<&[u8]>) -> Res<Self> {
        let empty = Slot { nonce: String::new(), data: String::new() };
        let mut k = Keyring {
            version: KEYRING_VERSION,
            id: random_b64(16),
            kdf: Kdf { name: "argon2id".into(), memory_kib: 65536, iterations: 3, parallelism: 4, salt: String::new() },
            passphrase: empty,
            recovery: None,
            recovery_sealed: None,
        };
        k.set_passphrase(key, passphrase)?;
        if let Some(r) = recovery {
            k.set_recovery(key, r)?;
        }
        Ok(k)
    }

    fn aad(&self, slot: &str) -> String {
        if slot == "passphrase" {
            let d = &self.kdf;
            serde_json::json!([self.version, self.id, slot, d.name, d.memory_kib, d.iterations, d.parallelism, d.salt]).to_string()
        } else {
            serde_json::json!([self.version, self.id, slot]).to_string()
        }
    }

    /// Refuse unknown parameters, so a crafted file cannot demand unbounded memory.
    fn check(&self) -> Res<()> {
        let d = &self.kdf;
        if self.version != KEYRING_VERSION || d.name != "argon2id" || (d.memory_kib, d.iterations, d.parallelism) != (65536, 3, 4) {
            return Err("This was protected by a different version of Engram. Update Engram and try again.".into());
        }
        Ok(())
    }

    fn passphrase_key(&self, passphrase: &str) -> Res<Key> {
        let salt = B64.decode(&self.kdf.salt).map_err(err("Invalid key data"))?;
        argon2_key(normalize(passphrase).as_bytes(), &salt)
    }

    pub fn set_passphrase(&mut self, key: &[u8], passphrase: &str) -> Res<()> {
        self.kdf.salt = random_b64(32);
        self.passphrase = seal(&*self.passphrase_key(passphrase)?, &self.aad("passphrase"), key)?;
        Ok(())
    }

    pub fn set_recovery(&mut self, key: &[u8], recovery: &[u8]) -> Res<()> {
        self.recovery = Some(seal(recovery, &self.aad("recovery"), key)?);
        self.recovery_sealed = Some(seal(key, &self.aad("recovery-sealed"), recovery)?);
        Ok(())
    }

    pub fn has_recovery(&self) -> bool {
        self.recovery.is_some()
    }

    pub fn recovery_key(&self, key: &[u8]) -> Option<Key> {
        unseal(key, &self.aad("recovery-sealed"), self.recovery_sealed.as_ref()?)
    }

    pub fn open(&self, credential: &Credential) -> Res<Key> {
        self.check()?;
        match credential {
            Credential::Passphrase(p) => unseal(&*self.passphrase_key(p)?, &self.aad("passphrase"), &self.passphrase)
                .ok_or_else(|| "Incorrect passphrase.".into()),
            Credential::Recovery(r) => {
                let slot = self.recovery.as_ref().ok_or("No recovery key was set up for this archive.")?;
                unseal(&*recovery_bytes(r)?, &self.aad("recovery"), slot)
                    .ok_or_else(|| "This recovery key does not match. Nothing was changed.".into())
            }
        }
    }
}

// ── Files ─────────────────────────────────────────────────────────────────────

fn sync_dir(dir: &Path) {
    #[cfg(unix)]
    if let Ok(d) = File::open(dir) {
        let _ = d.sync_all();
    }
    #[cfg(not(unix))]
    let _ = dir;
}

/// Replace a file in one step: a crash leaves either the old or the new content.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Res<()> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    let mut f = File::create(&tmp).map_err(err("Could not write file"))?;
    f.write_all(bytes).and_then(|_| f.sync_all()).map_err(err("Could not write file"))?;
    drop(f);
    fs::rename(&tmp, path).map_err(err("Could not write file"))?;
    if let Some(d) = path.parent() {
        sync_dir(d);
    }
    Ok(())
}

fn remove_db(path: &Path) {
    for suffix in ["", "-wal", "-shm", "-journal"] {
        let mut p = path.as_os_str().to_owned();
        p.push(suffix);
        let _ = fs::remove_file(p);
    }
}

/// Our own scratch copy (always encrypted). Removed however the work ends.
struct Scratch(PathBuf);
impl Scratch {
    fn new(dir: &Path, name: &str) -> Self {
        let s = Scratch(dir.join(format!("{name}-{}.tmp", hex::encode(&random_key()[..8]))));
        remove_db(&s.0);
        s
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        remove_db(&self.0);
    }
}

// ── SQLCipher ─────────────────────────────────────────────────────────────────

/// Open an existing database. Unlike a plain open, this never creates one.
pub fn open_existing(path: &Path, key: &[u8]) -> Res<Connection> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX)
        .map_err(err("Could not open the archive file"))?;
    let pragma = Zeroizing::new(format!("PRAGMA key = \"x'{}'\";", hex::encode(key)));
    conn.execute_batch(&pragma).map_err(err("Could not set the archive key"))?;
    conn.query_row("SELECT count(*) FROM sqlite_master", [], |_| Ok(()))
        .map_err(|_| "The archive file is damaged or does not belong to this key.".to_string())?;
    Ok(conn)
}

/// Copy a whole open database into a new file encrypted with another key.
fn export(conn: &Connection, to: &Path, key: &[u8]) -> Res<()> {
    if !conn.is_autocommit() {
        return Err("The archive is busy saving. Try again in a moment.".into());
    }
    // Our connections never create databases, so give ATTACH an empty file to fill.
    fs::OpenOptions::new().write(true).create_new(true).open(to).map_err(err("Could not create the copy"))?;
    let hex_key = Zeroizing::new(format!("x'{}'", hex::encode(key)));
    conn.execute("ATTACH DATABASE ?1 AS engram_copy KEY ?2", (to.to_string_lossy(), hex_key.as_str()))
        .map_err(err("Could not create the copy"))?;
    let copied = conn.query_row("SELECT sqlcipher_export('engram_copy')", [], |_| Ok(()));
    let detached = conn.execute_batch("DETACH DATABASE engram_copy");
    copied.map_err(err("Could not copy the archive"))?;
    detached.map_err(err("Could not finish the copy"))?;
    File::open(to).and_then(|f| f.sync_all()).map_err(err("Could not save the copy"))
}

/// Every page must authenticate and the database structure must be sound.
fn check_integrity(conn: &Connection) -> Res<()> {
    let damaged = "The archive failed its integrity check.";
    for (pragma, healthy) in [("cipher_integrity_check", None), ("integrity_check", Some("ok"))] {
        let mut stmt = conn.prepare(&format!("PRAGMA {pragma}")).map_err(|_| damaged)?;
        let found: Vec<String> = stmt
            .query_map([], |r| r.get(0))
            .and_then(|rows| rows.collect())
            .map_err(|_| damaged)?;
        let ok = match healthy {
            None => found.is_empty(),
            Some(h) => found == [h],
        };
        if !ok {
            return Err(damaged.into());
        }
    }
    Ok(())
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Summary {
    pub created_at: u64,
    pub profiles: i64,
    pub experiences: i64,
    pub connections: i64,
    pub originals: i64,
}

fn summarize(conn: &Connection, created_at: u64) -> Res<Summary> {
    // Archives from before a table existed simply have none of it.
    let count = |table: &str| -> Res<i64> {
        let exists: i64 = conn
            .query_row("SELECT count(*) FROM sqlite_master WHERE type='table' AND name=?1", [table], |r| r.get(0))
            .map_err(err("Could not read the archive"))?;
        if exists == 0 {
            return Ok(0);
        }
        conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
            .map_err(err("Could not read the archive"))
    };
    Ok(Summary {
        created_at,
        profiles: count("persons")?,
        experiences: count("engram_items")?,
        connections: count("transformations")?,
        originals: count("archive_sources")?,
    })
}

/// The backup may be older than this build (it is upgraded on unlock), never newer.
fn check_migrations(conn: &Connection, known: &[String]) -> Res<()> {
    let applied: Vec<String> = conn
        .prepare("SELECT name FROM _migrations ORDER BY name")
        .and_then(|mut s| s.query_map([], |r| r.get(0))?.collect())
        .map_err(|_| "This file does not contain an Engram archive.".to_string())?;
    if applied.is_empty() {
        return Err("This file does not contain an Engram archive.".into());
    }
    if applied.len() > known.len() && applied.starts_with(known) {
        return Err("This backup was made by a newer version of Engram. Update Engram, then restore it.".into());
    }
    if !known.starts_with(&applied) {
        return Err("This backup does not match any version of Engram that this app knows.".into());
    }
    Ok(())
}

// ── Backup files ──────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize)]
struct Header {
    format: String,
    created_at: u64,
    app_version: String,
    keyring: Keyring,
    /// Authenticates every field above with the backup's own key.
    seal: Option<Slot>,
}

impl Header {
    /// Serialized straight from the struct: going through `json!` would order the keyring's
    /// fields by a Cargo feature that any dependency can switch, breaking old backups.
    fn aad(&self) -> Res<String> {
        serde_json::to_string(&(&self.format, self.created_at, &self.app_version, &self.keyring)).map_err(err("Invalid backup"))
    }
}

/// Write a complete encrypted backup of the open archive, then reopen the finished file
/// with both credentials before giving it its final name.
pub fn create_backup(
    conn: &Connection, keyring: &Keyring, key: &[u8], passphrase: &str, scratch_dir: &Path, dest: &Path, now: u64,
) -> Res<Summary> {
    if *keyring.open(&Credential::Passphrase(passphrase))? != *key {
        return Err("Incorrect passphrase.".into());
    }
    let recovery = keyring.recovery_key(key).ok_or("Create your recovery key first, so this backup can be opened with it.")?;

    let backup_key = random_key();
    let copy = Scratch::new(scratch_dir, "backup");
    export(conn, &copy.0, &backup_key)?;

    let mut header = Header {
        format: BACKUP_FORMAT.into(),
        created_at: now,
        app_version: env!("CARGO_PKG_VERSION").into(),
        keyring: Keyring::new(&backup_key, passphrase, Some(&recovery))?,
        seal: None,
    };
    header.seal = Some(seal(&backup_key, &header.aad()?, b"")?);
    let json = serde_json::to_vec(&header).map_err(err("Could not write the backup"))?;

    let dest_dir = dest.parent().ok_or("Choose a folder for the backup")?;
    let partial = Scratch::new(dest_dir, ".engram-backup");
    let mut out = File::create(&partial.0).map_err(err("Could not write to that folder"))?;
    out.write_all(MAGIC)
        .and_then(|_| out.write_all(&(json.len() as u32).to_le_bytes()))
        .and_then(|_| out.write_all(&json))
        .and_then(|_| std::io::copy(&mut File::open(&copy.0)?, &mut out).map(|_| ()))
        .and_then(|_| out.sync_all())
        .map_err(err("Could not write the backup"))?;
    drop(out);

    let recovery = recovery_text(&recovery);
    let expected = summarize(conn, now)?;
    let staged = Staged::open(&partial.0, scratch_dir, Credential::Passphrase(passphrase))?;
    let by_recovery = staged.keyring.open(&Credential::Recovery(&recovery))?;
    if *by_recovery != *staged.key || staged.verify()? != expected {
        return Err("The finished backup did not match the archive, so it was discarded.".into());
    }
    fs::rename(&partial.0, dest).map_err(err("Could not save the backup"))?;
    sync_dir(dest_dir);
    Ok(expected)
}

/// An opened backup, held as an encrypted scratch copy until restored or dropped.
pub struct Staged {
    file: Scratch,
    key: Key,
    keyring: Keyring,
    passphrase: Option<Zeroizing<String>>,
    created_at: u64,
}

impl Staged {
    pub fn open(file: &Path, scratch_dir: &Path, credential: Credential) -> Res<Self> {
        let unreadable = "This is not an Engram desktop backup, or it is damaged.";
        let mut f = File::open(file).map_err(err("Could not open that file"))?;
        let mut magic = vec![0u8; MAGIC.len()];
        let mut len = [0u8; 4];
        f.read_exact(&mut magic).and_then(|_| f.read_exact(&mut len)).map_err(|_| unreadable)?;
        let len = u32::from_le_bytes(len) as usize;
        if magic != MAGIC || len > MAX_HEADER {
            return Err(unreadable.into());
        }
        let mut json = vec![0u8; len];
        f.read_exact(&mut json).map_err(|_| unreadable)?;
        let header: Header = serde_json::from_slice(&json).map_err(|_| unreadable)?;
        if header.format != BACKUP_FORMAT {
            return Err("This backup was made by a newer version of Engram. Update Engram, then restore it.".into());
        }
        let key = header.keyring.open(&credential)?;
        let aad = header.aad()?;
        header.seal.as_ref().and_then(|s| unseal(&key, &aad, s)).ok_or(unreadable)?;

        let copy = Scratch::new(scratch_dir, "restore");
        let mut out = File::create(&copy.0).map_err(err("Could not prepare the restore"))?;
        std::io::copy(&mut f, &mut out).and_then(|_| out.sync_all()).map_err(err("Could not prepare the restore"))?;
        Ok(Staged {
            file: copy,
            key,
            keyring: header.keyring,
            passphrase: match credential {
                Credential::Passphrase(p) => Some(Zeroizing::new(p.to_string())),
                Credential::Recovery(_) => None,
            },
            created_at: header.created_at,
        })
    }

    pub fn needs_new_passphrase(&self) -> bool {
        self.passphrase.is_none()
    }

    fn verify(&self) -> Res<Summary> {
        let conn = open_existing(&self.file.0, &self.key)?;
        check_integrity(&conn)?;
        summarize(&conn, self.created_at)
    }

    pub fn inspect(&self, known_migrations: &[String]) -> Res<Summary> {
        let summary = self.verify()?;
        check_migrations(&open_existing(&self.file.0, &self.key)?, known_migrations)?;
        Ok(summary)
    }

    /// Install this backup as the archive in `dir`. Any previous archive is moved to
    /// the returned folder. `auth` builds the credentials file for the new keyring.
    /// The caller must have closed the current archive.
    pub fn restore(
        &self, dir: &Path, new_passphrase: Option<&str>, now: u64, auth: impl Fn(&str, Keyring) -> Res<Vec<u8>>,
    ) -> Res<Option<PathBuf>> {
        let passphrase = match (&self.passphrase, new_passphrase) {
            (Some(p), _) => p.as_str(),
            (None, Some(p)) => {
                check_new_passphrase(p)?;
                p
            }
            (None, None) => return Err("Choose a new passphrase.".into()),
        };
        finish_restore(dir)?;
        let recovery = self.keyring.recovery_key(&self.key).ok_or("This backup is missing its recovery key.")?;
        let key = random_key();
        let keyring = Keyring::new(&key, passphrase, Some(&recovery))?;

        let new_db = dir.join(DB_NEW);
        remove_db(&new_db);
        export(&open_existing(&self.file.0, &self.key)?, &new_db, &key)?;
        {
            let copy = open_existing(&new_db, &keyring.open(&Credential::Passphrase(passphrase))?)?;
            check_integrity(&copy)?;
            if summarize(&copy, self.created_at)? != self.verify()? {
                return Err("The restored copy did not match the backup. Nothing was changed.".into());
            }
        }
        write_atomic(&dir.join(AUTH_NEW), &auth(passphrase, keyring)?)?;

        let had_archive = old_files(dir).iter().any(|p| p.exists());
        let aside = format!("{now}-{}", hex::encode(&random_key()[..4]));
        // From here on the restore is decided: a crash is completed on the next start.
        write_atomic(&dir.join(RESTORE_MARKER), aside.as_bytes())?;
        finish_restore(dir)?;
        Ok(had_archive.then(|| dir.join(ASIDE_DIR).join(aside)))
    }
}

fn old_files(dir: &Path) -> [PathBuf; 4] {
    [DB_FILE, "engram.db-wal", "engram.db-shm", AUTH_FILE].map(|n| dir.join(n))
}

/// Complete a restore that was interrupted after it was decided, or clear away one that
/// was not. Safe to call at any time while the archive is closed.
pub fn finish_restore(dir: &Path) -> Res<()> {
    finish_restore_steps(dir, usize::MAX)
}

fn finish_restore_steps(dir: &Path, mut steps: usize) -> Res<()> {
    let marker = dir.join(RESTORE_MARKER);
    let (new_db, new_auth) = (dir.join(DB_NEW), dir.join(AUTH_NEW));
    let Ok(aside) = fs::read_to_string(&marker) else {
        remove_db(&new_db);
        let _ = fs::remove_file(&new_auth);
        return Ok(());
    };
    let mut mv = |from: &Path, to: &Path| -> Res<()> {
        if steps == 0 {
            return Err("interrupted".into()); // only reached in tests
        }
        steps -= 1;
        fs::rename(from, to).map_err(err("Could not finish the restore. Your files are intact; restart Engram to continue"))
    };
    // Both new files present means the previous archive may still be in place.
    if new_db.exists() && new_auth.exists() {
        let aside = dir.join(ASIDE_DIR).join(Path::new(&aside).file_name().ok_or("Invalid restore state")?);
        for old in old_files(dir).iter().filter(|p| p.exists()) {
            fs::create_dir_all(&aside).map_err(err("Could not set the previous archive aside"))?;
            mv(old, &aside.join(old.file_name().unwrap()))?;
        }
        sync_dir(&aside);
    }
    if new_auth.exists() {
        mv(&new_auth, &dir.join(AUTH_FILE))?;
    }
    if new_db.exists() {
        mv(&new_db, &dir.join(DB_FILE))?;
    }
    sync_dir(dir);
    fs::remove_file(&marker).map_err(err("Could not finish the restore"))?;
    sync_dir(dir);
    Ok(())
}

/// Remove scratch copies left by a crash. Call only at startup, before any are in use.
pub fn clean_scratch(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if (name.starts_with("backup-") || name.starts_with("restore-")) && name.contains(".tmp") {
            let _ = fs::remove_file(e.path());
        }
    }
}

#[cfg(test)]
#[path = "vault_tests.rs"]
mod tests;
