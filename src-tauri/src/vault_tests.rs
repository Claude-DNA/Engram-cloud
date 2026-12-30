use super::*;
use crate::{auth, db::EncryptedDb};
use serde_json::Value;

const PASS: &str = "correct horse battery staple";
const NEW: &str = "a brand new passphrase";

/// The real migrations, so these archives have the layout the app creates.
fn migrations() -> Vec<(String, String)> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/migrations");
    let mut m: Vec<_> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .map(|p| (p.file_stem().unwrap().to_string_lossy().into(), fs::read_to_string(p).unwrap()))
        .collect();
    m.sort();
    m
}
fn known() -> Vec<String> {
    migrations().into_iter().map(|m| m.0).collect()
}

struct Dir(PathBuf);
impl Dir {
    fn new() -> Self {
        let d = std::env::temp_dir().join(format!("engram-test-{}", hex::encode(&random_key()[..8])));
        fs::create_dir_all(&d).unwrap();
        Dir(d)
    }
    fn files(&self) -> Vec<String> {
        let mut f: Vec<String> = fs::read_dir(&self.0).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into()).collect();
        f.sort();
        f
    }
}
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn fill(conn: &Connection, title: &str) {
    conn.execute_batch("CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, applied_at TEXT NOT NULL)").unwrap();
    for (name, sql) in migrations() {
        conn.execute_batch(&sql).unwrap_or_else(|e| panic!("{name}: {e}"));
        conn.execute("INSERT INTO _migrations (name, applied_at) VALUES (?1,'now')", [name]).unwrap();
    }
    conn.execute("INSERT INTO persons (name) VALUES ('Fictional Person')", []).unwrap();
    let person = conn.last_insert_rowid();
    conn.execute("INSERT INTO engram_items (person_id, cloud_type, title, content) VALUES (?1,'memory',?2,'naïve café 🌊')", (person, title)).unwrap();
}
fn title(conn: &Connection) -> String {
    conn.query_row("SELECT title FROM engram_items", [], |r| r.get(0)).unwrap()
}

/// A new archive made through the same calls as the app.
fn archive(dir: &Path, t: &str) -> EncryptedDb {
    auth::create(dir, PASS).unwrap();
    let mut db = EncryptedDb::new();
    db.open(dir, PASS).unwrap();
    fill(db.unlocked().unwrap().0, t);
    db
}
fn recovery_of(dir: &Path, db: &EncryptedDb) -> String {
    auth::recovery_key(dir, db.unlocked().unwrap().1, PASS).unwrap()
}
fn backup(dir: &Path, db: &EncryptedDb, to: &Path) -> Res<Summary> {
    let (conn, key) = db.unlocked().unwrap();
    create_backup(conn, auth::read(dir).unwrap().keyring.as_ref().unwrap(), key, PASS, dir, to, 1234)
}
fn auth_json(p: &str, k: Keyring) -> Res<Vec<u8>> {
    Ok(serde_json::to_vec(&auth::new_auth(p, k, false)?).unwrap())
}
fn opened(dir: &Path, pass: &str) -> Res<EncryptedDb> {
    let mut db = EncryptedDb::new();
    db.open(dir, pass)?;
    Ok(db)
}

#[test]
fn forgotten_passphrase_keeps_every_record() {
    let d = Dir::new();
    let mut db = archive(&d.0, "Kept");
    let key = recovery_of(&d.0, &db);
    assert_eq!(key, recovery_of(&d.0, &db), "showing the key again must not replace it");
    db.close();
    let before = fs::read(d.0.join(DB_FILE)).unwrap();

    auth::recover(&d.0, &key.to_lowercase().replace('-', " "), NEW).unwrap();
    assert_eq!(fs::read(d.0.join(DB_FILE)).unwrap(), before, "recovery only reads the archive");
    assert!(!auth::verify(&d.0, PASS).unwrap() && auth::verify(&d.0, NEW).unwrap());
    assert!(opened(&d.0, PASS).is_err());
    let db = opened(&d.0, NEW).unwrap();
    assert_eq!(title(db.unlocked().unwrap().0), "Kept");
    // The same recovery key keeps working after the change.
    drop(db);
    auth::recover(&d.0, &key, PASS).unwrap();
    opened(&d.0, PASS).unwrap();
}

#[test]
fn failed_recovery_changes_nothing() {
    let d = Dir::new();
    let mut db = archive(&d.0, "Kept");
    let key = recovery_of(&d.0, &db);
    db.close();
    let snapshot = || (fs::read(d.0.join(DB_FILE)).unwrap(), fs::read(d.0.join(AUTH_FILE)).unwrap());
    let before = snapshot();
    assert!(auth::recover(&d.0, &recovery_text(&random_key()), NEW).is_err());
    assert!(auth::recover(&d.0, "abandon abandon ability", NEW).is_err());
    assert!(auth::recover(&d.0, &key, "short").is_err());
    assert_eq!(snapshot(), before);

    // Right key, missing archive: say so, and do not create an empty one.
    fs::rename(d.0.join(DB_FILE), d.0.join("elsewhere")).unwrap();
    assert!(auth::recover(&d.0, &key, NEW).unwrap_err().contains("missing or damaged"));
    assert!(opened(&d.0, PASS).err().unwrap().contains("missing"));
    assert!(!d.0.join(DB_FILE).exists());
    assert!(auth::create(&d.0, NEW).is_err());
}

#[test]
fn confirming_needs_the_right_ending() {
    let d = Dir::new();
    let db = archive(&d.0, "x");
    let key = recovery_of(&d.0, &db);
    let raw = db.unlocked().unwrap().1;
    assert!(!auth::status(&d.0).confirmed);
    assert!(!auth::confirm_recovery_key(&d.0, raw, "00000000").unwrap());
    assert!(auth::confirm_recovery_key(&d.0, raw, &key[key.len() - 8..].to_lowercase()).unwrap());
    assert!(auth::status(&d.0).confirmed);
    assert!(auth::recovery_key(&d.0, raw, "wrong passphrase").is_err());
}

#[test]
fn archive_from_before_recovery_gains_it_without_being_rewritten() {
    let d = Dir::new();
    let salt = [7u8; 32];
    let legacy = |p: &str| argon2_key(p.as_bytes(), &salt);
    // Eight characters was the old minimum, and older versions used the exact bytes typed.
    let old_pass = "cafe\u{301}123";
    let key = legacy(old_pass).unwrap();
    {
        let conn = Connection::open(d.0.join(DB_FILE)).unwrap();
        conn.execute_batch(&format!("PRAGMA key = \"x'{}'\"; PRAGMA journal_mode=WAL;", hex::encode(&*key))).unwrap();
        fill(&conn, "Old archive");
    }
    let hash = {
        use argon2::password_hash::{PasswordHasher, SaltString};
        Argon2::default().hash_password(old_pass.as_bytes(), &SaltString::from_b64("c29tZXNhbHQ").unwrap()).unwrap().to_string()
    };
    // Exactly the file `main` writes.
    fs::write(d.0.join(AUTH_FILE), serde_json::json!({"hash":hash,"created_at":1,"failed_attempts":[],"cooldown_until":null,"recovery_key_hash":"old"}).to_string()).unwrap();
    let before = fs::read(d.0.join(DB_FILE)).unwrap();

    assert!(auth::status(&d.0).has_old_words);
    assert!(auth::recover(&d.0, &recovery_text(&random_key()), NEW).unwrap_err().contains("24 words"));
    assert!(auth::verify(&d.0, old_pass).unwrap());
    assert!(auth::unlock_key(&d.0, "wrong", legacy).is_err());
    assert!(auth::read(&d.0).unwrap().keyring.is_none(), "a wrong passphrase must not be enrolled");
    assert_eq!(*auth::unlock_key(&d.0, old_pass, legacy).unwrap(), *key);
    assert_eq!(fs::read(d.0.join(DB_FILE)).unwrap(), before);

    // From now on the keychain salt is no longer needed.
    let gone = |_: &str| -> Res<Key> { panic!("salt used again") };
    assert_eq!(*auth::unlock_key(&d.0, old_pass, gone).unwrap(), *key);
    let recovery = auth::recovery_key(&d.0, &key, old_pass).unwrap();
    auth::recover(&d.0, &recovery, NEW).unwrap();
    assert_eq!(title(opened(&d.0, NEW).unwrap().unlocked().unwrap().0), "Old archive");
}

/// Not on macOS, where this would consult the developer's own keychain.
#[cfg(not(target_os = "macos"))]
#[test]
fn unreadable_keychain_never_replaces_the_salt() {
    let d = Dir::new();
    let mut db = archive(&d.0, "x");
    db.close();
    let mut a: Value = serde_json::from_slice(&fs::read(d.0.join(AUTH_FILE)).unwrap()).unwrap();
    a["keyring"] = Value::Null;
    fs::write(d.0.join(AUTH_FILE), a.to_string()).unwrap();
    let chain = Dir::new();
    std::env::set_var("FAKE_KEYCHAIN", &chain.0);
    std::env::set_var("XDG_DATA_HOME", &chain.0);
    std::env::set_var("HOME", &chain.0);
    assert!(opened(&d.0, PASS).err().unwrap().contains("keychain"));
    assert!(chain.files().is_empty());
}

#[test]
fn backup_restores_on_a_new_device_with_either_credential() {
    let (a, usb) = (Dir::new(), Dir::new());
    let db = archive(&a.0, "Travelled");
    let file = usb.0.join("b.engram-backup");
    assert!(backup(&a.0, &db, &file).unwrap_err().contains("recovery key first"));
    let key = recovery_of(&a.0, &db);
    let made = backup(&a.0, &db, &file).unwrap();
    assert_eq!((made.profiles >= 1, made.experiences), (true, 1));
    assert_eq!(usb.files(), ["b.engram-backup"], "no partial files are left");
    assert_eq!(a.files().iter().filter(|f| f.contains("tmp")).count(), 0);
    let bytes = fs::read(&file).unwrap();
    for secret in ["Travelled", "Fictional Person", "SQLite format 3", PASS, &key] {
        assert!(!bytes.windows(secret.len()).any(|w| w == secret.as_bytes()), "{secret} is readable in the file");
    }

    let b = Dir::new();
    let s = Staged::open(&file, &b.0, Credential::Passphrase(PASS)).unwrap();
    assert_eq!(s.inspect(&known()).unwrap(), made);
    assert_eq!(s.restore(&b.0, None, 1, auth_json).unwrap(), None);
    drop(s);
    assert_eq!(b.files(), [AUTH_FILE, DB_FILE]);
    assert!(auth::verify(&b.0, PASS).unwrap());
    let db_b = opened(&b.0, PASS).unwrap();
    assert_eq!(title(db_b.unlocked().unwrap().0), "Travelled");
    assert_eq!(recovery_of(&b.0, &db_b), key, "the saved recovery key still works");

    let c = Dir::new();
    let s = Staged::open(&file, &c.0, Credential::Recovery(&key)).unwrap();
    assert!(s.needs_new_passphrase() && s.restore(&c.0, None, 1, auth_json).is_err());
    s.restore(&c.0, Some(NEW), 1, auth_json).unwrap();
    assert!(opened(&c.0, PASS).is_err());
    assert_eq!(title(opened(&c.0, NEW).unwrap().unlocked().unwrap().0), "Travelled");
    assert_eq!(fs::read(&file).unwrap(), bytes, "the backup file is never changed");
}

#[test]
fn search_and_all_tables_survive() {
    let (a, b) = (Dir::new(), Dir::new());
    let db = archive(&a.0, "Lighthouse");
    recovery_of(&a.0, &db);
    let file = a.0.join("b");
    backup(&a.0, &db, &file).unwrap();
    Staged::open(&file, &b.0, Credential::Passphrase(PASS)).unwrap().restore(&b.0, None, 1, auth_json).unwrap();
    let restored = opened(&b.0, PASS).unwrap();
    let schema = |c: &Connection| -> Vec<(String, Option<String>)> {
        c.prepare("SELECT name, sql FROM sqlite_master ORDER BY type, name").unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect()
    };
    let (x, y) = (db.unlocked().unwrap().0, restored.unlocked().unwrap().0);
    assert_eq!(schema(x), schema(y));
    let fts: String = y.query_row("SELECT name FROM sqlite_master WHERE sql LIKE '%fts5%'", [], |r| r.get(0)).unwrap();
    let hits: i64 = y.query_row(&format!("SELECT count(*) FROM {fts} WHERE {fts} MATCH 'Lighthouse'"), [], |r| r.get(0)).unwrap();
    assert_eq!(hits, 1);
}

#[test]
fn damaged_files_are_refused_everywhere() {
    let (a, b) = (Dir::new(), Dir::new());
    let db = archive(&a.0, "x");
    recovery_of(&a.0, &db);
    let file = a.0.join("b");
    backup(&a.0, &db, &file).unwrap();
    let good = fs::read(&file).unwrap();
    let bad = a.0.join("bad");
    let rejects = |bytes: &[u8]| {
        fs::write(&bad, bytes).unwrap();
        Staged::open(&bad, &b.0, Credential::Passphrase(PASS)).and_then(|s| s.inspect(&known())).is_err()
    };
    let header_end = MAGIC.len() + 4 + u32::from_le_bytes(good[MAGIC.len()..MAGIC.len() + 4].try_into().unwrap()) as usize;
    // One changed byte: in the header, then in the first, a middle and the last page.
    let body = good.len() - header_end;
    for at in [0, MAGIC.len(), MAGIC.len() + 60, header_end - 40, header_end + 5, header_end + body / 2, good.len() - 100] {
        let mut b = good.clone();
        b[at] ^= 1;
        assert!(rejects(&b), "byte {at}");
    }
    for len in [0, 10, header_end - 1, header_end, header_end + 4096, good.len() - 4096, good.len() - 1] {
        assert!(rejects(&good[..len]), "cut to {len}");
    }
    let text = String::from_utf8_lossy(&good[..header_end]).replace("65536", "99999");
    let mut costly = text.into_bytes();
    costly.extend(&good[header_end..]);
    assert!(rejects(&costly));
    assert!(!rejects(&good));
    assert!(b.files().is_empty(), "nothing is left behind: {:?}", b.files());
}

#[test]
fn newer_and_foreign_backups_are_explained() {
    let (a, b) = (Dir::new(), Dir::new());
    let db = archive(&a.0, "x");
    recovery_of(&a.0, &db);
    let file = a.0.join("b");
    backup(&a.0, &db, &file).unwrap();
    let s = Staged::open(&file, &b.0, Credential::Passphrase(PASS)).unwrap();
    let k = known();
    assert!(s.inspect(&k[..k.len() - 1]).unwrap_err().contains("newer version"));
    let mut later = k.clone();
    later.push("999_future".into());
    s.inspect(&later).unwrap();
    assert!(s.inspect(&["other".into()]).is_err());
}

#[test]
fn restoring_over_an_archive_keeps_the_old_one_openable() {
    let (a, b) = (Dir::new(), Dir::new());
    let db = archive(&a.0, "From backup");
    recovery_of(&a.0, &db);
    let file = a.0.join("b");
    backup(&a.0, &db, &file).unwrap();
    archive(&b.0, "Was here").close();
    let s = Staged::open(&file, &b.0, Credential::Passphrase(PASS)).unwrap();
    let aside = s.restore(&b.0, None, 1, auth_json).unwrap().unwrap();
    assert_eq!(title(opened(&b.0, PASS).unwrap().unlocked().unwrap().0), "From backup");
    assert_eq!(title(opened(&aside, PASS).unwrap().unlocked().unwrap().0), "Was here");
}

/// Stop the swap after each file move, then "restart": the result is always complete.
#[test]
fn a_restore_interrupted_at_any_step_finishes_on_restart() {
    for wal in [false, true] {
        for stop in 0..6 {
            let d = Dir::new();
            archive(&d.0, "Was here").close();
            if wal {
                fs::write(d.0.join("engram.db-wal"), b"").unwrap();
            }
            // Prepared new files, as they stand when the marker is written.
            let n = Dir::new();
            archive(&n.0, "Restored").close();
            fs::copy(n.0.join(DB_FILE), d.0.join(DB_NEW)).unwrap();
            fs::copy(n.0.join(AUTH_FILE), d.0.join(AUTH_NEW)).unwrap();
            fs::write(d.0.join(RESTORE_MARKER), "aside").unwrap();

            let _ = finish_restore_steps(&d.0, stop);
            finish_restore(&d.0).unwrap();
            assert_eq!(title(opened(&d.0, PASS).unwrap().unlocked().unwrap().0), "Restored", "stop {stop}");
            let aside = d.0.join(ASIDE_DIR).join("aside");
            assert_eq!(title(opened(&aside, PASS).unwrap().unlocked().unwrap().0), "Was here", "stop {stop}");
        }
    }
}

#[test]
fn a_restore_not_yet_decided_is_forgotten() {
    let d = Dir::new();
    archive(&d.0, "Was here").close();
    fs::write(d.0.join(DB_NEW), b"half").unwrap();
    fs::write(d.0.join("backup-00.tmp"), b"half").unwrap();
    clean_scratch(&d.0);
    finish_restore(&d.0).unwrap();
    assert_eq!(d.files(), [AUTH_FILE, DB_FILE]);
    assert_eq!(title(opened(&d.0, PASS).unwrap().unlocked().unwrap().0), "Was here");
}

#[test]
fn backup_is_refused_mid_save_and_leaves_no_trace() {
    let (a, usb) = (Dir::new(), Dir::new());
    let db = archive(&a.0, "x");
    recovery_of(&a.0, &db);
    let conn = db.unlocked().unwrap().0;
    conn.execute_batch("BEGIN").unwrap();
    assert!(backup(&a.0, &db, &usb.0.join("b")).unwrap_err().contains("busy"));
    conn.execute_batch("ROLLBACK").unwrap();
    assert!(backup(&a.0, &db, Path::new("/nonexistent/b")).is_err());
    assert!(usb.files().is_empty());
    assert!(!a.files().iter().any(|f| f.contains("tmp")));
    backup(&a.0, &db, &usb.0.join("b")).unwrap();
}

#[test]
fn accented_passphrase_works_however_it_is_typed() {
    let d = Dir::new();
    auth::create(&d.0, "un café à Zürich").unwrap();
    let decomposed = "un cafe\u{301} a\u{300} Zu\u{308}rich";
    assert!(auth::verify(&d.0, decomposed).unwrap());
    opened(&d.0, decomposed).unwrap();
}

/// Well past the 18 MB that the browser vault could hold.
#[test]
fn large_archive_round_trips() {
    let (a, b) = (Dir::new(), Dir::new());
    let db = archive(&a.0, "Big");
    recovery_of(&a.0, &db);
    let conn = db.unlocked().unwrap().0;
    conn.execute_batch("CREATE TABLE filler (b BLOB); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<60) INSERT INTO filler SELECT randomblob(1000000) FROM n;").unwrap();
    let file = a.0.join("b");
    backup(&a.0, &db, &file).unwrap();
    assert!(fs::metadata(&file).unwrap().len() > 60_000_000);
    Staged::open(&file, &b.0, Credential::Passphrase(PASS)).unwrap().restore(&b.0, None, 1, auth_json).unwrap();
    let r = opened(&b.0, PASS).unwrap();
    let n: i64 = r.unlocked().unwrap().0.query_row("SELECT sum(length(b)) FROM filler", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 60_000_000);
}

/// A real backup saved by the first version with desktop recovery (fictional data, test
/// credentials). It must open forever: add newer fixtures beside it, never replace it.
#[test]
fn first_backup_format_still_restores() {
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("fixtures/v1-schema-007.engram-backup");
    let recovery = "EGV1-C6C38997-52C5406D-85C120F2-480C0B6C-17260910-102D05C9-741C346B-23463AA3";
    for credential in [Credential::Passphrase("five random words go here"), Credential::Recovery(recovery)] {
        let d = Dir::new();
        let s = Staged::open(&file, &d.0, credential).unwrap();
        assert_eq!(s.inspect(&known()).unwrap().experiences, 1);
        s.restore(&d.0, Some(NEW), 1, auth_json).unwrap();
        let pass = if s.needs_new_passphrase() { NEW } else { "five random words go here" };
        assert_eq!(title(opened(&d.0, pass).unwrap().unlocked().unwrap().0), "Lighthouse");
    }
}
