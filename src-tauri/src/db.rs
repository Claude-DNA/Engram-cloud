use crate::{auth, vault};
use rusqlite::{
    types::{ToSql, ToSqlOutput, Value as SqlValue},
    Connection, Row,
};
use security_framework::passwords::get_generic_password;
use serde_json::{json, Value};
use std::path::Path;
use zeroize::{Zeroize, Zeroizing};

pub struct EncryptedDb {
    conn: Option<Connection>,
    key: Zeroizing<Vec<u8>>,
}

// ── Param helpers ─────────────────────────────────────────────────────────────

enum SqlParam {
    Text(String),
    Integer(i64),
    Real(f64),
    Null,
}

impl ToSql for SqlParam {
    fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> {
        match self {
            SqlParam::Text(s) => Ok(ToSqlOutput::Owned(SqlValue::Text(s.clone()))),
            SqlParam::Integer(i) => Ok(ToSqlOutput::Owned(SqlValue::Integer(*i))),
            SqlParam::Real(f) => Ok(ToSqlOutput::Owned(SqlValue::Real(*f))),
            SqlParam::Null => Ok(ToSqlOutput::Owned(SqlValue::Null)),
        }
    }
}

fn json_to_sql_param(v: &Value) -> SqlParam {
    match v {
        Value::String(s) => SqlParam::Text(s.clone()),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                SqlParam::Integer(i)
            } else if let Some(f) = n.as_f64() {
                SqlParam::Real(f)
            } else {
                SqlParam::Null
            }
        }
        Value::Bool(b) => SqlParam::Integer(if *b { 1 } else { 0 }),
        Value::Null => SqlParam::Null,
        _ => SqlParam::Text(v.to_string()),
    }
}

fn row_to_json(row: &Row, col_names: &[String]) -> rusqlite::Result<Value> {
    let mut map = serde_json::Map::new();
    for (i, name) in col_names.iter().enumerate() {
        let val: SqlValue = row.get(i)?;
        let json_val = match val {
            SqlValue::Null => Value::Null,
            SqlValue::Integer(n) => json!(n),
            SqlValue::Real(f) => json!(f),
            SqlValue::Text(s) => Value::String(s),
            SqlValue::Blob(b) => Value::String(b.iter().map(|byte| format!("{byte:02x}")).collect()),
        };
        map.insert(name.clone(), json_val);
    }
    Ok(Value::Object(map))
}

// ── EncryptedDb ───────────────────────────────────────────────────────────────

impl EncryptedDb {
    pub fn new() -> Self {
        Self {
            conn: None,
            key: Zeroizing::new(vec![]),
        }
    }

    // ── Salt / key derivation ─────────────────────────────────────────────────

    /// The key of an archive made before keyrings. Its salt is only ever read: replacing a
    /// salt that is temporarily unreadable would make the archive impossible to open.
    fn legacy_key(passphrase: &str) -> Result<Zeroizing<Vec<u8>>, String> {
        let salt = match get_generic_password("engram-cloud", "db-encryption-salt") {
            Ok(salt) => salt,
            Err(_) => {
                let path = dirs::data_dir()
                    .ok_or("No data directory")?
                    .join("cloud.engram.app")
                    .join("encryption.salt");
                std::fs::read(path).map_err(|_| {
                    "Engram could not read this archive's key from the system keychain. Nothing was changed. Allow keychain access and try again.".to_string()
                })?
            }
        };
        vault::argon2_key(passphrase.as_bytes(), &salt)
    }

    fn key_hex(key: &[u8]) -> String {
        key.iter().map(|b| format!("{b:02x}")).collect()
    }

    // ── DB open helpers ───────────────────────────────────────────────────────

    /// Returns true if the file looks like a plaintext SQLite database.
    fn is_unencrypted(db_path: &Path) -> bool {
        use std::io::Read;
        if let Ok(mut f) = std::fs::File::open(db_path) {
            let mut header = [0u8; 16];
            if f.read_exact(&mut header).is_ok() {
                return &header == b"SQLite format 3\0";
            }
        }
        false
    }

    fn open_connection(db_path: &Path, key: &[u8]) -> Result<Connection, String> {
        let conn = Connection::open(db_path)
            .map_err(|e| format!("Failed to open database: {e}"))?;

        let key_hex = Self::key_hex(key);
        conn.execute_batch(&format!("PRAGMA key = \"x'{key_hex}'\";"))
            .map_err(|e| format!("Failed to set database key: {e}"))?;

        conn.execute_batch("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;")
            .map_err(|e| format!("Failed to set journal mode: {e}"))?;

        // Verify the key is correct — wrong key causes garbled reads, not an error
        conn.execute_batch("SELECT count(*) FROM sqlite_master;")
            .map_err(|_| "Invalid passphrase or corrupted database".to_string())?;

        Ok(conn)
    }

    // ── Public API ────────────────────────────────────────────────────────────

    /// Open the archive in `dir` with its passphrase.
    pub fn open(&mut self, dir: &Path, passphrase: &str) -> Result<(), String> {
        self.close();
        vault::finish_restore(dir)?;
        let db_path = dir.join(vault::DB_FILE);
        if db_path.exists() && Self::is_unencrypted(&db_path) {
            return Err("Existing plaintext archive needs a deliberate, data-preserving migration. No changes were made.".to_string());
        }
        let creating = auth::awaiting_archive(dir)?;
        if !creating && !db_path.exists() {
            return Err(format!(
                "The archive file is missing from {}. Nothing was changed. Put it back, or restore from a backup.",
                dir.display()
            ));
        }
        let key = auth::unlock_key(dir, passphrase, Self::legacy_key)?;
        self.conn = Some(Self::open_connection(&db_path, &key)?);
        self.key = key;
        if creating {
            auth::archive_created(dir)?;
        }
        Ok(())
    }

    /// The open connection and its key, for backup and recovery key commands.
    pub fn unlocked(&self) -> Result<(&Connection, &[u8]), String> {
        let conn = self.conn.as_ref().ok_or("Unlock the archive first.")?;
        Ok((conn, &self.key))
    }

    pub fn is_open(&self) -> bool {
        self.conn.is_some()
    }

    /// Open using a raw key retrieved from keychain (biometric path).
    pub fn open_with_key(&mut self, db_path: &Path, key: Zeroizing<Vec<u8>>) -> Result<(), String> {
        let conn = Self::open_connection(db_path, &key)?;
        self.key = key;
        self.conn = Some(conn);
        Ok(())
    }

    /// Retrieve cached key from keychain and open the DB (biometric unlock).
    pub fn open_biometric(&mut self, db_path: &Path) -> Result<(), String> {
        let raw_key = get_generic_password("engram-cloud", "db-key")
            .map_err(|_| {
                "No cached key found. Please unlock with your passphrase at least once.".to_string()
            })?;
        self.open_with_key(db_path, Zeroizing::new(raw_key))
    }

    /// Zero the key and drop the connection (app lock).
    pub fn close(&mut self) {
        self.conn = None;
        self.key = Zeroizing::new(vec![]);
    }

    // ── SQL operations ────────────────────────────────────────────────────────

    pub fn execute_sql(&self, sql: &str, params: &[Value]) -> Value {
        let result: Result<Value, String> = (|| {
            let conn = self
                .conn
                .as_ref()
                .ok_or("Database is locked. Please unlock the app first.")?;

            let sql_params: Vec<SqlParam> = params.iter().map(json_to_sql_param).collect();
            let param_refs: Vec<&dyn ToSql> =
                sql_params.iter().map(|p| p as &dyn ToSql).collect();

            let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
            let rows_affected = stmt
                .execute(param_refs.as_slice())
                .map_err(|e| e.to_string())?;

            Ok(json!({
                "ok": true,
                "data": { "rows_affected": rows_affected },
                "error": null
            }))
        })();

        match result {
            Ok(v) => v,
            Err(e) => json!({ "ok": false, "data": null, "error": e }),
        }
    }

    pub fn query_sql(&self, sql: &str, params: &[Value]) -> Value {
        let result: Result<Value, String> = (|| {
            let conn = self
                .conn
                .as_ref()
                .ok_or("Database is locked. Please unlock the app first.")?;

            let sql_params: Vec<SqlParam> = params.iter().map(json_to_sql_param).collect();
            let param_refs: Vec<&dyn ToSql> =
                sql_params.iter().map(|p| p as &dyn ToSql).collect();

            let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;

            let col_count = stmt.column_count();
            let col_names: Vec<String> = (0..col_count)
                .map(|i| stmt.column_name(i).unwrap_or("").to_string())
                .collect();

            let mapped = stmt
                .query_map(param_refs.as_slice(), |row| row_to_json(row, &col_names))
                .map_err(|e| e.to_string())?;

            let rows: Vec<Value> = mapped
                .collect::<rusqlite::Result<Vec<_>>>()
                .map_err(|e| e.to_string())?;

            Ok(json!({
                "ok": true,
                "data": rows,
                "error": null
            }))
        })();

        match result {
            Ok(v) => v,
            Err(e) => json!({ "ok": false, "data": null, "error": e }),
        }
    }
}

impl Drop for EncryptedDb {
    fn drop(&mut self) {
        self.conn = None;
        self.key.zeroize();
    }
}
