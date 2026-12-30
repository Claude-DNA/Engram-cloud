//! Commands behind the recovery screens. File paths stay on this side: the web view
//! never sees or supplies one.
use crate::{
    auth::{self, data_dir, now_secs, RecoveryStatus},
    vault::{self, Credential, Staged, Summary},
    DbState,
};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

const EXTENSION: &str = "engram-backup";

#[derive(Default)]
struct Restore {
    file: Option<PathBuf>,
    staged: Option<Staged>,
}
#[derive(Default)]
pub struct RestoreState(Mutex<Restore>);

#[tauri::command]
pub fn recovery_status(app: AppHandle) -> Result<RecoveryStatus, String> {
    Ok(auth::status(&data_dir(&app)?))
}

#[tauri::command(async)]
pub fn show_recovery_key(app: AppHandle, db: State<'_, DbState>, passphrase: String) -> Result<String, String> {
    let db = db.0.lock().map_err(|e| e.to_string())?;
    auth::recovery_key(&data_dir(&app)?, db.unlocked()?.1, &passphrase)
}

#[tauri::command]
pub fn confirm_recovery_key(app: AppHandle, db: State<'_, DbState>, last_group: String) -> Result<bool, String> {
    let db = db.0.lock().map_err(|e| e.to_string())?;
    auth::confirm_recovery_key(&data_dir(&app)?, db.unlocked()?.1, &last_group)
}

#[tauri::command(async)]
pub fn recover_with_key(
    app: AppHandle, db: State<'_, DbState>, recovery_key: String, new_passphrase: String,
) -> Result<(), String> {
    let mut db = db.0.lock().map_err(|e| e.to_string())?;
    db.close();
    auth::recover(&data_dir(&app)?, &recovery_key, &new_passphrase)
}

#[derive(Serialize)]
pub struct BackupMade {
    file: String,
    summary: Summary,
}

/// Returns nothing if the owner cancels the save dialog.
#[tauri::command(async)]
pub fn create_backup(app: AppHandle, db: State<'_, DbState>, passphrase: String) -> Result<Option<BackupMade>, String> {
    let dir = data_dir(&app)?;
    // Refuse a wrong passphrase before asking where to save.
    auth::read(&dir)?
        .keyring
        .ok_or("Lock and unlock Engram once, then try again.")?
        .open(&Credential::Passphrase(&passphrase))?;
    let day = chrono::Local::now().format("%Y-%m-%d");
    let Some(dest) = app
        .dialog()
        .file()
        .set_title("Save encrypted backup")
        .set_file_name(format!("Engram {day}.{EXTENSION}"))
        .add_filter("Engram backup", &[EXTENSION])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let dest = dest.into_path().map_err(|e| e.to_string())?;
    let db = db.0.lock().map_err(|e| e.to_string())?;
    let (conn, key) = db.unlocked()?;
    let keyring = auth::read(&dir)?.keyring.ok_or("No credentials")?;
    let now = now_secs();
    let summary = vault::create_backup(conn, &keyring, key, &passphrase, &dir, &dest, now)?;
    auth::backup_made(&dir, now)?;
    Ok(Some(BackupMade { file: dest.display().to_string(), summary }))
}

/// Ask for a backup file; returns its name, or nothing if cancelled.
#[tauri::command(async)]
pub fn choose_backup(app: AppHandle, state: State<'_, RestoreState>) -> Result<Option<String>, String> {
    let Some(file) = app.dialog().file().set_title("Choose an Engram backup").add_filter("Engram backup", &[EXTENSION]).blocking_pick_file()
    else {
        return Ok(None);
    };
    let file = file.into_path().map_err(|e| e.to_string())?;
    let name = file.file_name().map(|n| n.to_string_lossy().into_owned());
    *state.0.lock().map_err(|e| e.to_string())? = Restore { file: Some(file), staged: None };
    Ok(name)
}

#[derive(Serialize)]
pub struct Inspected {
    summary: Summary,
    needs_new_passphrase: bool,
    replaces_archive: bool,
}

#[tauri::command(async)]
pub fn inspect_backup(
    app: AppHandle, state: State<'_, RestoreState>, method: String, secret: String, known_migrations: Vec<String>,
) -> Result<Inspected, String> {
    let dir = data_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut state = state.0.lock().map_err(|e| e.to_string())?;
    state.staged = None;
    let file = state.file.clone().ok_or("Choose a backup file first.")?;
    let credential = match method.as_str() {
        "passphrase" => Credential::Passphrase(&secret),
        "recovery" => Credential::Recovery(&secret),
        _ => return Err("Unknown unlock method".into()),
    };
    let staged = Staged::open(&file, &dir, credential)?;
    let summary = staged.inspect(&known_migrations)?;
    let needs_new_passphrase = staged.needs_new_passphrase();
    state.staged = Some(staged);
    Ok(Inspected { summary, needs_new_passphrase, replaces_archive: dir.join(vault::DB_FILE).exists() })
}

/// Install the inspected backup. Returns where the previous archive was moved, if any.
#[tauri::command(async)]
pub fn restore_backup(
    app: AppHandle, db: State<'_, DbState>, state: State<'_, RestoreState>, new_passphrase: Option<String>,
) -> Result<Option<String>, String> {
    let db = db.0.lock().map_err(|e| e.to_string())?;
    if db.is_open() {
        return Err("Lock Engram before restoring a backup.".into());
    }
    let mut state = state.0.lock().map_err(|e| e.to_string())?;
    let staged = state.staged.as_ref().ok_or("Check the backup first.")?;
    let aside = staged.restore(&data_dir(&app)?, new_passphrase.as_deref(), now_secs(), |passphrase, keyring| {
        serde_json::to_vec(&auth::new_auth(passphrase, keyring, false)?).map_err(|e| e.to_string())
    })?;
    *state = Restore::default();
    Ok(aside.map(|p| p.display().to_string()))
}

#[tauri::command]
pub fn cancel_restore(state: State<'_, RestoreState>) -> Result<(), String> {
    *state.0.lock().map_err(|e| e.to_string())? = Restore::default();
    Ok(())
}
