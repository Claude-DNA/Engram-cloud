use crate::vault::{self, Credential, Key, Keyring};
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct AuthData {
    hash: String,
    created_at: u64,
    /// Unix timestamps (seconds) of recent failed attempts
    failed_attempts: Vec<u64>,
    /// Unix timestamp when cooldown expires
    cooldown_until: Option<u64>,
    /// Hash of the 24 recovery words older versions handed out. It can only recognise
    /// the words, not decrypt anything, so it is kept solely to explain that.
    #[serde(default)]
    recovery_key_hash: Option<String>,
    /// Missing until the first unlock by a version with working recovery.
    #[serde(default)]
    pub keyring: Option<Keyring>,
    /// True until the archive file has been created for the first time.
    #[serde(default)]
    awaiting_archive: bool,
    #[serde(default)]
    recovery_confirmed: bool,
    #[serde(default)]
    last_backup_at: Option<u64>,
}

/// auth.json holds the wrapped archive key, so read-change-write must never interleave.
static AUTH_LOCK: Mutex<()> = Mutex::new(());

pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

pub fn read(dir: &Path) -> Result<AuthData, String> {
    let content = std::fs::read_to_string(dir.join(vault::AUTH_FILE))
        .map_err(|_| "No passphrase configured".to_string())?;
    serde_json::from_str(&content).map_err(|_| "The credentials file is damaged. Restore from a backup.".to_string())
}

fn write(dir: &Path, data: &AuthData) -> Result<(), String> {
    let content = serde_json::to_vec(data).map_err(|e| e.to_string())?;
    vault::write_atomic(&dir.join(vault::AUTH_FILE), &content)
}

/// Change auth.json under the lock.
pub fn update(dir: &Path, change: impl FnOnce(&mut AuthData) -> Result<(), String>) -> Result<(), String> {
    let _guard = AUTH_LOCK.lock().map_err(|e| e.to_string())?;
    let mut data = read(dir)?;
    change(&mut data)?;
    write(dir, &data)
}

fn hash(passphrase: &str) -> Result<String, String> {
    Argon2::default()
        .hash_password(vault::normalize(passphrase).as_bytes(), &SaltString::generate(&mut OsRng))
        .map(|h| h.to_string())
        .map_err(|e| e.to_string())
}

fn hash_matches(hash: &str, passphrase: &str) -> Result<bool, String> {
    let parsed = PasswordHash::new(hash).map_err(|e| e.to_string())?;
    let matches = |p: &str| Argon2::default().verify_password(p.as_bytes(), &parsed).is_ok();
    let normal = vault::normalize(passphrase);
    // Hashes from older versions were made from the exact bytes typed.
    Ok(matches(&normal) || (*normal != passphrase && matches(passphrase)))
}

/// Credentials for a new keyring, whether first launch or a restored backup.
pub fn new_auth(passphrase: &str, keyring: Keyring, awaiting_archive: bool) -> Result<AuthData, String> {
    Ok(AuthData {
        hash: hash(passphrase)?,
        created_at: now_secs(),
        failed_attempts: vec![],
        cooldown_until: None,
        recovery_key_hash: None,
        recovery_confirmed: keyring.has_recovery(),
        keyring: Some(keyring),
        awaiting_archive,
        last_backup_at: None,
    })
}

// ── Passphrase ────────────────────────────────────────────────────────────────

pub fn create(dir: &Path, passphrase: &str) -> Result<(), String> {
    vault::check_new_passphrase(passphrase)?;
    let _guard = AUTH_LOCK.lock().map_err(|e| e.to_string())?;
    // Never overwrite existing credentials or an archive with an unverified new key.
    if dir.join(vault::AUTH_FILE).exists() || dir.join(vault::DB_FILE).exists() {
        return Err("An archive already exists on this device but its credentials could not be read. Nothing was changed. Use \"Restore from a backup\" instead.".to_string());
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let keyring = Keyring::new(&vault::random_key(), passphrase, None)?;
    write(dir, &new_auth(passphrase, keyring, true)?)
}

/// The archive key for this passphrase. Archives from before keyrings derive it from the
/// passphrase; those get a keyring here, which wraps the same key and leaves the data alone.
pub fn unlock_key(
    dir: &Path,
    passphrase: &str,
    legacy_key: impl Fn(&str) -> Result<Key, String>,
) -> Result<Key, String> {
    let auth = read(dir)?;
    if let Some(keyring) = &auth.keyring {
        return keyring.open(&Credential::Passphrase(passphrase));
    }
    let key = legacy_key(passphrase)?;
    vault::open_existing(&dir.join(vault::DB_FILE), &key)?;
    let keyring = Keyring::new(&key, passphrase, None)?;
    update(dir, |a| {
        a.keyring = Some(keyring);
        Ok(())
    })?;
    Ok(key)
}

/// Whether the archive file still has to be created (first launch only).
pub fn awaiting_archive(dir: &Path) -> Result<bool, String> {
    Ok(read(dir)?.awaiting_archive)
}

pub fn archive_created(dir: &Path) -> Result<(), String> {
    update(dir, |a| {
        a.awaiting_archive = false;
        Ok(())
    })
}

pub fn verify(dir: &Path, passphrase: &str) -> Result<bool, String> {
    let _guard = AUTH_LOCK.lock().map_err(|e| e.to_string())?;
    let mut auth_data = read(dir)?;
    let now = now_secs();

    if let Some(cooldown_until) = auth_data.cooldown_until {
        if now < cooldown_until {
            return Err(format!(
                "Too many failed attempts. Try again in {} seconds.",
                cooldown_until - now
            ));
        }
        auth_data.cooldown_until = None;
        auth_data.failed_attempts.clear();
    }

    auth_data.failed_attempts.retain(|&t| now.saturating_sub(t) < 60);

    let ok = hash_matches(&auth_data.hash, passphrase)?;
    if ok {
        auth_data.failed_attempts.clear();
    } else {
        auth_data.failed_attempts.push(now);
        if auth_data.failed_attempts.len() >= 5 {
            auth_data.cooldown_until = Some(now + 30);
        }
    }

    write(dir, &auth_data)?;
    Ok(ok)
}

#[tauri::command(async)]
pub fn create_passphrase(app: tauri::AppHandle, passphrase: String) -> Result<(), String> {
    create(&data_dir(&app)?, &passphrase)
}

#[tauri::command(async)]
pub fn verify_passphrase(app: tauri::AppHandle, passphrase: String) -> Result<bool, String> {
    verify(&data_dir(&app)?, &passphrase)
}

#[tauri::command]
pub async fn has_passphrase(app: tauri::AppHandle) -> Result<bool, String> {
    Ok(read(&data_dir(&app)?).is_ok())
}

#[tauri::command]
pub async fn get_cooldown_remaining(app: tauri::AppHandle) -> Result<u64, String> {
    let until = read(&data_dir(&app)?).ok().and_then(|a| a.cooldown_until).unwrap_or(0);
    Ok(until.saturating_sub(now_secs()))
}

// ── Recovery ──────────────────────────────────────────────────────────────────

#[derive(Serialize, Debug, PartialEq)]
pub struct RecoveryStatus {
    /// A recovery key exists that can open this archive.
    pub has_recovery_key: bool,
    /// The owner has shown they saved it.
    pub confirmed: bool,
    /// Only the old, non-working 24 words were ever set up.
    pub has_old_words: bool,
    pub last_backup_at: Option<u64>,
}

pub fn status(dir: &Path) -> RecoveryStatus {
    let auth = read(dir).ok();
    let has_recovery_key = auth.as_ref().and_then(|a| a.keyring.as_ref()).is_some_and(|k| k.has_recovery());
    RecoveryStatus {
        has_recovery_key,
        confirmed: has_recovery_key && auth.as_ref().is_some_and(|a| a.recovery_confirmed),
        has_old_words: !has_recovery_key && auth.as_ref().is_some_and(|a| a.recovery_key_hash.is_some()),
        last_backup_at: auth.and_then(|a| a.last_backup_at),
    }
}

/// Show the recovery key, creating it the first time. `key` is the open archive's key.
pub fn recovery_key(dir: &Path, key: &[u8], passphrase: &str) -> Result<String, String> {
    let mut shown = None;
    update(dir, |a| {
        let keyring = a.keyring.as_mut().ok_or("Lock and unlock Engram once, then try again.")?;
        if *keyring.open(&Credential::Passphrase(passphrase))? != *key {
            return Err("Incorrect passphrase.".into());
        }
        let recovery = match keyring.recovery_key(key) {
            Some(r) => r,
            None => {
                let r = vault::random_key();
                keyring.set_recovery(key, &r)?;
                a.recovery_confirmed = false;
                a.recovery_key_hash = None;
                r
            }
        };
        shown = Some(vault::recovery_text(&recovery).to_string());
        Ok(())
    })?;
    shown.ok_or_else(|| "Could not read the recovery key".into())
}

/// The owner types back the last group to show that the key was saved.
pub fn confirm_recovery_key(dir: &Path, key: &[u8], last_group: &str) -> Result<bool, String> {
    let recovery = read(dir)?.keyring.and_then(|k| k.recovery_key(key)).ok_or("No recovery key was set up.")?;
    let text = vault::recovery_text(&recovery);
    let ok = text.rsplit('-').next() == Some(last_group.trim().to_uppercase().as_str());
    if ok {
        update(dir, |a| {
            a.recovery_confirmed = true;
            Ok(())
        })?;
    }
    Ok(ok)
}

pub fn backup_made(dir: &Path, at: u64) -> Result<(), String> {
    update(dir, |a| {
        a.last_backup_at = Some(at);
        Ok(())
    })
}

/// Forgotten passphrase: open the existing archive with the recovery key and give it a new
/// passphrase. The archive file itself is only read.
pub fn recover(dir: &Path, recovery: &str, new_passphrase: &str) -> Result<(), String> {
    vault::check_new_passphrase(new_passphrase)?;
    let new_hash = hash(new_passphrase)?;
    update(dir, |a| {
        let keyring = a.keyring.as_mut().ok_or("No recovery key was set up for this archive. The 24 words from older versions cannot open it. Nothing was changed.")?;
        let key = keyring.open(&Credential::Recovery(recovery))?;
        vault::open_existing(&dir.join(vault::DB_FILE), &key).map_err(|_| {
            "The recovery key is correct, but the archive file is missing or damaged. Nothing was changed. Restore from a backup instead."
        })?;
        keyring.set_passphrase(&key, new_passphrase)?;
        a.hash = new_hash;
        a.failed_attempts.clear();
        a.cooldown_until = None;
        a.recovery_confirmed = true;
        Ok(())
    })
}

// ── Biometric ─────────────────────────────────────────────────────────────────

/// Returns true if biometric auth is available on this device.
/// Currently returns false on desktop (Touch ID support requires entitlement signing).
#[tauri::command]
pub async fn check_biometric_availability() -> Result<bool, String> {
    Ok(false)
}

/// Trigger a biometric prompt. Currently unsupported on desktop.
#[tauri::command]
pub async fn biometric_authenticate() -> Result<(), String> {
    Err("Biometric authentication is not available on this platform".to_string())
}
