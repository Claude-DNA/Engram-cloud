mod ai;
mod auth;
mod db;
mod deeplink;
mod keychain;
mod oauth;
mod spotlight;
mod recovery;
mod url_fetch;
mod vault;
mod folder_scan;

use db::EncryptedDb;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use tauri::Manager;

pub(crate) struct DbState(pub(crate) Arc<Mutex<EncryptedDb>>);

fn get_db_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(app_data_dir.join("engram.db"))
}

// ── Core DB commands (interface unchanged for frontend) ───────────────────────

#[tauri::command]
fn db_execute(
    state: tauri::State<'_, DbState>,
    sql: String,
    params: Vec<Value>,
) -> Result<Value, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    Ok(db.execute_sql(&sql, &params))
}

#[tauri::command]
fn db_query(
    state: tauri::State<'_, DbState>,
    sql: String,
    params: Vec<Value>,
) -> Result<Value, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    Ok(db.query_sql(&sql, &params))
}

#[tauri::command]
fn db_get_path(app: tauri::AppHandle) -> Result<Value, String> {
    let db_path = get_db_path(&app)?;
    Ok(json!({
        "ok": true,
        "data": db_path.to_string_lossy(),
        "error": null
    }))
}

// ── Encryption lifecycle commands ─────────────────────────────────────────────

/// Called after successful passphrase verification. Unwraps the archive key and opens it.
#[tauri::command(async)]
fn unlock_database(
    state: tauri::State<'_, DbState>,
    app: tauri::AppHandle,
    passphrase: String,
) -> Result<Value, String> {
    let mut db = state.0.lock().map_err(|e| e.to_string())?;
    db.open(&auth::data_dir(&app)?, &passphrase)?;
    Ok(json!({ "ok": true, "data": null, "error": null }))
}

/// Called when the app locks. Zeros the key and closes the connection.
#[tauri::command]
fn lock_database(state: tauri::State<'_, DbState>) -> Result<Value, String> {
    let mut db = state.0.lock().map_err(|e| e.to_string())?;
    db.close();
    Ok(json!({ "ok": true, "data": null, "error": null }))
}

/// Called after biometric authentication succeeds. Retrieves the key that was
/// cached in the keychain when the user last unlocked with their passphrase.
#[tauri::command]
fn unlock_database_biometric(
    state: tauri::State<'_, DbState>,
    app: tauri::AppHandle,
) -> Result<Value, String> {
    let db_path = get_db_path(&app)?;
    let mut db = state.0.lock().map_err(|e| e.to_string())?;
    db.open_biometric(&db_path)?;
    Ok(json!({ "ok": true, "data": null, "error": null }))
}

// ── App entry point ───────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir().expect("No app data directory");
            std::fs::create_dir_all(&app_data_dir)?;

            // DB starts locked; opened lazily via unlock_database after auth
            app.manage(DbState(Arc::new(Mutex::new(EncryptedDb::new()))));
            app.manage(recovery::RestoreState::default());
            vault::clean_scratch(&app_data_dir);
            // Before the first screen asks whether an archive exists.
            if let Err(e) = vault::finish_restore(&app_data_dir) {
                eprintln!("{e}");
            }

            #[cfg(debug_assertions)]
            {
                let window = app.get_webview_window("main").unwrap();
                window.open_devtools();
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_execute,
            db_query,
            db_get_path,
            unlock_database,
            lock_database,
            auth::create_passphrase,
            auth::verify_passphrase,
            auth::has_passphrase,
            auth::get_cooldown_remaining,
            auth::check_biometric_availability,
            auth::biometric_authenticate,
            recovery::recovery_status,
            recovery::show_recovery_key,
            recovery::confirm_recovery_key,
            recovery::recover_with_key,
            recovery::create_backup,
            recovery::choose_backup,
            recovery::inspect_backup,
            recovery::restore_backup,
            recovery::cancel_restore,
            keychain::store_api_key,
            keychain::get_api_key,
            keychain::delete_api_key,
            keychain::has_api_key,
            deeplink::handle_deeplink_url,
            spotlight::spotlight_remove,
            spotlight::spotlight_get_indexed_ids,
            oauth::oauth_revoke,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
