use printpdf::{BuiltinFont, Mm, PdfDocument};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::BufWriter;
use std::path::PathBuf;
use std::process::Command;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            generate_invoice_pdf,
            send_email_draft,
            reveal_file,
            open_mailto,
            open_pdf_folder,
            load_app_state,
            save_app_state,
            load_draft_status,
            set_draft_status
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InvoiceData {
    issuer_name: String,
    issuer_address: String,
    issuer_uid: String,
    invoice_number: String,
    contact_name: String,
    contact_address: String,
    contact_uid: String,
    contact_email: String,
    contact_phone: String,
    career_level: String,
    description: String,
    premium: String,
    vat: String,
    total: String,
    invoice_date: String,
    period: String,
    due_date: String,
    text: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Contact {
    id: i64,
    first_name: String,
    last_name: String,
    address: String,
    uid: String,
    email: String,
    phone: String,
    career_level: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CareerLevel {
    name: String,
    premium: String,
    vat: String,
    active: bool,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Settings {
    issuer_name: String,
    issuer_address: String,
    issuer_uid: String,
    invoice_text: String,
    email_text: String,
    invoice_vat: String,
    invoice_half_year: String,
    invoice_year: String,
    invoice_start_number: String,
    invoice_due_days: String,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct AppState {
    contacts: Vec<Contact>,
    career_levels: Vec<CareerLevel>,
    settings: Settings,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DraftStatus {
    contact_id: i64,
    completed: bool,
}

#[tauri::command]
fn generate_invoice_pdf(data: InvoiceData) -> Result<String, String> {
    let output_dir = pdf_dir()?;

    let file_name = format!(
        "rechnung_{}.pdf",
        sanitize_filename(&data.contact_name)
    );
    let mut file_path = output_dir.clone();
    file_path.push(file_name);

    let (doc, page1, layer1) =
        PdfDocument::new("Rechnung", Mm(210.0), Mm(297.0), "Layer 1");
    let current_layer = doc.get_page(page1).get_layer(layer1);
    let font = doc
        .add_builtin_font(BuiltinFont::TimesRoman)
        .map_err(|e| e.to_string())?;

    let mut y = 285.0;
    text(&current_layer, &font, 18.0, 20.0, y, &data.issuer_name);
    y -= 8.0;
    text(&current_layer, &font, 11.0, 20.0, y, &data.issuer_address);
    y -= 6.0;
    text(
        &current_layer,
        &font,
        11.0,
        20.0,
        y,
        &format!("UID: {}", fallback(&data.issuer_uid, "–")),
    );

    let meta_x = 120.0;
    let mut meta_y = 285.0;
    text(&current_layer, &font, 16.0, meta_x, meta_y, "Rechnung");
    meta_y -= 10.0;
    text(
        &current_layer,
        &font,
        11.0,
        meta_x,
        meta_y,
        &format!("Rechnungsdatum: {}", data.invoice_date),
    );
    meta_y -= 6.0;
    text(
        &current_layer,
        &font,
        11.0,
        meta_x,
        meta_y,
        &format!("Rechnungsnr.: {}", fallback(&data.invoice_number, "–")),
    );
    meta_y -= 6.0;
    text(
        &current_layer,
        &font,
        11.0,
        meta_x,
        meta_y,
        &format!("Leistungszeitraum: {}", data.period),
    );
    meta_y -= 6.0;
    text(
        &current_layer,
        &font,
        11.0,
        meta_x,
        meta_y,
        &format!("Fällig am: {}", data.due_date),
    );

    y = 250.0;
    text(&current_layer, &font, 12.0, 20.0, y, "Rechnung an");
    y -= 8.0;
    text(&current_layer, &font, 12.0, 20.0, y, &data.contact_name);
    y -= 6.0;
    text(&current_layer, &font, 11.0, 20.0, y, &data.contact_address);
    y -= 6.0;
    text(
        &current_layer,
        &font,
        11.0,
        20.0,
        y,
        &format!("UID: {}", fallback(&data.contact_uid, "–")),
    );
    y -= 6.0;
    text(
        &current_layer,
        &font,
        11.0,
        20.0,
        y,
        &format!("E-Mail: {}", fallback(&data.contact_email, "–")),
    );
    y -= 6.0;
    text(
        &current_layer,
        &font,
        11.0,
        20.0,
        y,
        &format!("Telefon: {}", fallback(&data.contact_phone, "–")),
    );

    y -= 14.0;
    text(
        &current_layer,
        &font,
        11.0,
        20.0,
        y,
        &format!("Karrierestufe: {}", fallback(&data.career_level, "–")),
    );

    y -= 16.0;
    text(&current_layer, &font, 12.0, 20.0, y, "Position");
    text(&current_layer, &font, 12.0, 60.0, y, "Beschreibung");
    text(&current_layer, &font, 12.0, 160.0, y, "Gesamt");
    y -= 8.0;
    text(&current_layer, &font, 11.0, 20.0, y, "1");
    text(
        &current_layer,
        &font,
        11.0,
        60.0,
        y,
        &fallback(&data.description, "Haftpflichtversicherungsprämie"),
    );
    text(
        &current_layer,
        &font,
        11.0,
        160.0,
        y,
        &normalize_currency(&data.total),
    );

    y -= 20.0;
    text(
        &current_layer,
        &font,
        11.0,
        120.0,
        y,
        &format!("Zwischensumme: {}", normalize_currency(&data.premium)),
    );
    y -= 6.0;
    text(
        &current_layer,
        &font,
        11.0,
        120.0,
        y,
        &format!("USt.: {}", normalize_currency(&data.vat)),
    );
    y -= 8.0;
    text(
        &current_layer,
        &font,
        12.0,
        120.0,
        y,
        &format!("Gesamtbetrag: {}", normalize_currency(&data.total)),
    );

    y -= 18.0;
    text(&current_layer, &font, 11.0, 20.0, y, "Rechnungstext");
    y -= 6.0;
    let text_value = fallback(&data.text, "Vielen Dank für Ihr Vertrauen.");
    let wrapped = wrap_text(&text_value, 90);
    for line in wrapped {
        text(&current_layer, &font, 10.5, 20.0, y, &line);
        y -= 5.5;
    }

    let mut writer = BufWriter::new(File::create(&file_path).map_err(|e| e.to_string())?);
    doc.save(&mut writer).map_err(|e| e.to_string())?;

    let full_path = file_path.to_string_lossy().to_string();
    reveal_path(&output_dir)?;
    Ok(full_path)
}

#[tauri::command]
fn send_email_draft(to: String, subject: String, body: String, attachment_path: String) -> Result<(), String> {
    if cfg!(target_os = "macos") {
        send_email_macos(&to, &subject, &body, &attachment_path)
    } else if cfg!(target_os = "windows") {
        send_email_windows(&to, &subject, &body, &attachment_path)
    } else {
        Err("Plattform wird nicht unterstützt.".to_string())
    }
}

#[tauri::command]
fn reveal_file(path: String) -> Result<(), String> {
    if cfg!(target_os = "macos") {
        let status = Command::new("open")
            .arg("-R")
            .arg(path)
            .status()
            .map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("Datei konnte nicht im Finder angezeigt werden.".to_string())
        }
    } else if cfg!(target_os = "windows") {
        let status = Command::new("explorer")
            .arg("/select,")
            .arg(path)
            .status()
            .map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("Datei konnte nicht im Explorer angezeigt werden.".to_string())
        }
    } else {
        Err("Plattform wird nicht unterstützt.".to_string())
    }
}

#[tauri::command]
fn open_mailto(url: String) -> Result<(), String> {
    if !url.to_lowercase().starts_with("mailto:") {
        return Err("Ungültige Mailto-URL.".to_string());
    }
    if cfg!(target_os = "macos") {
        let status = Command::new("open")
            .arg(url)
            .status()
            .map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("Mail-Client konnte nicht geöffnet werden.".to_string())
        }
    } else if cfg!(target_os = "windows") {
        let script = format!("Start-Process -FilePath \"{}\"", escape_powershell(&url));
        let status = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .status()
            .map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("Mail-Client konnte nicht geöffnet werden.".to_string())
        }
    } else {
        Err("Plattform wird nicht unterstützt.".to_string())
    }
}

#[tauri::command]
fn open_pdf_folder() -> Result<(), String> {
    let dir = pdf_dir()?;
    reveal_path(&dir)
}

#[tauri::command]
fn load_app_state(app: tauri::AppHandle) -> Result<AppState, String> {
    let conn = open_db(&app)?;
    let mut contacts = Vec::new();
    let mut stmt = conn
        .prepare(
            "SELECT id, first_name, last_name, address, uid, email, phone, career_level FROM contacts ORDER BY id",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(Contact {
                id: row.get(0)?,
                first_name: row.get(1)?,
                last_name: row.get(2)?,
                address: row.get(3)?,
                uid: row.get(4)?,
                email: row.get(5)?,
                phone: row.get(6)?,
                career_level: row.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;
    for row in rows {
        contacts.push(row.map_err(|e| e.to_string())?);
    }

    let mut career_levels = Vec::new();
    let mut stmt = conn
        .prepare(
            "SELECT name, premium, vat, active FROM career_levels ORDER BY position ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            let active: i64 = row.get(3)?;
            Ok(CareerLevel {
                name: row.get(0)?,
                premium: row.get(1)?,
                vat: row.get(2)?,
                active: active != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    for row in rows {
        career_levels.push(row.map_err(|e| e.to_string())?);
    }

    let mut settings = Settings::default();
    let mut stmt = conn
        .prepare("SELECT key, value FROM settings")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    for row in rows {
        let (key, value) = row.map_err(|e| e.to_string())?;
        match key.as_str() {
            "issuer_name" => settings.issuer_name = value,
            "issuer_address" => settings.issuer_address = value,
            "issuer_uid" => settings.issuer_uid = value,
            "invoice_text" => settings.invoice_text = value,
            "email_text" => settings.email_text = value,
            "invoice_vat" => settings.invoice_vat = value,
            "invoice_half_year" => settings.invoice_half_year = value,
            "invoice_year" => settings.invoice_year = value,
            "invoice_start_number" => settings.invoice_start_number = value,
            "invoice_due_days" => settings.invoice_due_days = value,
            _ => {}
        }
    }

    Ok(AppState {
        contacts,
        career_levels,
        settings,
    })
}

#[tauri::command]
fn load_draft_status(app: tauri::AppHandle, period: String) -> Result<Vec<DraftStatus>, String> {
    let conn = open_db(&app)?;
    let mut stmt = conn
        .prepare("SELECT contact_id, completed FROM draft_status WHERE period = ?1")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![period], |row| {
            let completed: i64 = row.get(1)?;
            Ok(DraftStatus {
                contact_id: row.get(0)?,
                completed: completed != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut result = Vec::new();
    for row in rows {
        result.push(row.map_err(|e| e.to_string())?);
    }
    Ok(result)
}

#[tauri::command]
fn set_draft_status(
    app: tauri::AppHandle,
    period: String,
    contact_id: i64,
    completed: bool,
) -> Result<(), String> {
    let conn = open_db(&app)?;
    conn.execute(
        "INSERT INTO draft_status (period, contact_id, completed)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(period, contact_id)
         DO UPDATE SET completed = excluded.completed",
        params![period, contact_id, if completed { 1 } else { 0 }],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn save_app_state(app: tauri::AppHandle, state: AppState) -> Result<(), String> {
    let mut conn = open_db(&app)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM contacts", [])
        .map_err(|e| e.to_string())?;
    for contact in state.contacts {
        tx.execute(
            "INSERT INTO contacts (id, first_name, last_name, address, uid, email, phone, career_level) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                contact.id,
                contact.first_name,
                contact.last_name,
                contact.address,
                contact.uid,
                contact.email,
                contact.phone,
                contact.career_level
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.execute("DELETE FROM career_levels", [])
        .map_err(|e| e.to_string())?;
    for (position, level) in state.career_levels.iter().enumerate() {
        tx.execute(
            "INSERT INTO career_levels (position, name, premium, vat, active) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                position as i64,
                level.name,
                level.premium,
                level.vat,
                if level.active { 1 } else { 0 }
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.execute("DELETE FROM settings", [])
        .map_err(|e| e.to_string())?;
    let settings = state.settings;
    let settings_pairs = vec![
        ("issuer_name", settings.issuer_name),
        ("issuer_address", settings.issuer_address),
        ("issuer_uid", settings.issuer_uid),
        ("invoice_text", settings.invoice_text),
        ("email_text", settings.email_text),
        ("invoice_vat", settings.invoice_vat),
        ("invoice_half_year", settings.invoice_half_year),
        ("invoice_year", settings.invoice_year),
        ("invoice_start_number", settings.invoice_start_number),
        ("invoice_due_days", settings.invoice_due_days),
    ];
    for (key, value) in settings_pairs {
        tx.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)",
            params![key, value],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

fn pdf_dir() -> Result<PathBuf, String> {
    let mut dir = std::env::temp_dir();
    dir.push("invoice-app");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn reveal_path(dir: &PathBuf) -> Result<(), String> {
    let path = dir.to_string_lossy().to_string();
    if cfg!(target_os = "macos") {
        let status = Command::new("open")
            .arg(path)
            .status()
            .map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("PDF-Ordner konnte nicht geöffnet werden.".to_string())
        }
    } else if cfg!(target_os = "windows") {
        let status = Command::new("explorer")
            .arg(path)
            .status()
            .map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("PDF-Ordner konnte nicht geöffnet werden.".to_string())
        }
    } else {
        Err("Plattform wird nicht unterstützt.".to_string())
    }
}

fn open_db(app: &tauri::AppHandle) -> Result<Connection, String> {
    let db_path = db_path(app)?;
    let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS contacts (
            id INTEGER PRIMARY KEY,
            first_name TEXT,
            last_name TEXT,
            address TEXT,
            uid TEXT,
            email TEXT,
            phone TEXT,
            career_level TEXT
        );
        CREATE TABLE IF NOT EXISTS career_levels (
            position INTEGER PRIMARY KEY,
            name TEXT,
            premium TEXT,
            vat TEXT,
            active INTEGER
        );
        CREATE TABLE IF NOT EXISTS draft_status (
            period TEXT NOT NULL,
            contact_id INTEGER NOT NULL,
            completed INTEGER NOT NULL,
            PRIMARY KEY (period, contact_id)
        );
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT
        );",
    )
    .map_err(|e| e.to_string())?;
    Ok(conn)
}

fn db_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("invoice-app.sqlite"))
}

fn send_email_macos(to: &str, subject: &str, body: &str, attachment: &str) -> Result<(), String> {
    let script = format!(
        "tell application \"Mail\"\n\
set newMessage to make new outgoing message with properties {{subject:\"{}\", content:\"{}\" & return & return}}\n\
tell newMessage\n\
make new to recipient at end of to recipients with properties {{address:\"{}\"}}\n\
make new attachment with properties {{file name:POSIX file \"{}\"}} at after the last paragraph\n\
set visible to true\n\
end tell\n\
activate\n\
end tell\n",
        escape_applescript(subject),
        escape_applescript(body),
        escape_applescript(to),
        attachment.replace('\\', "\\\\")
    );

    let output = Command::new("/usr/bin/osascript")
        .arg("-e")
        .arg(script)
        .output()
        .map_err(|e| e.to_string())?;

    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        Err(format!(
            "Apple Mail konnte nicht geöffnet werden. {}",
            stderr.trim()
        ))
    }
}

fn send_email_windows(to: &str, subject: &str, body: &str, attachment: &str) -> Result<(), String> {
    let script = format!(
        "$outlook = New-Object -ComObject Outlook.Application; \
$mail = $outlook.CreateItem(0); \
$mail.To = \"{}\"; \
$mail.Subject = \"{}\"; \
$mail.Body = \"{}\"; \
$mail.Attachments.Add(\"{}\"); \
$mail.Display();",
        escape_powershell(to),
        escape_powershell(subject),
        escape_powershell(body),
        attachment.replace('\\', "\\\\")
    );

    let status = Command::new("powershell")
        .arg("-NoProfile")
        .arg("-Command")
        .arg(script)
        .status()
        .map_err(|e| e.to_string())?;

    if status.success() {
        Ok(())
    } else {
        Err("Outlook konnte nicht geöffnet werden.".to_string())
    }
}

fn sanitize_filename(value: &str) -> String {
    let mut name = value
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '_' })
        .collect::<String>();
    if name.is_empty() {
        name.push_str("kontakt");
    }
    name
}

fn fallback(value: &str, fallback: &str) -> String {
    if value.trim().is_empty() {
        fallback.to_string()
    } else {
        value.to_string()
    }
}

fn normalize_currency(value: &str) -> String {
    let mut cleaned = value.replace('\u{00a0}', " ");
    if cleaned.contains('€') {
        cleaned = cleaned.replace("€", "€  ");
        cleaned = cleaned.replace("€   ", "€  ");
    }
    cleaned
}

fn wrap_text(value: &str, max_chars: usize) -> Vec<String> {
    let mut lines = Vec::new();
    for paragraph in value.split('\n') {
        let mut current = String::new();
        for word in paragraph.split_whitespace() {
            if current.is_empty() {
                current.push_str(word);
                continue;
            }
            if current.len() + word.len() + 1 > max_chars {
                lines.push(current);
                current = word.to_string();
            } else {
                current.push(' ');
                current.push_str(word);
            }
        }
        if !current.is_empty() {
            lines.push(current);
        }
        if paragraph.is_empty() {
            lines.push(String::new());
        }
    }
    lines
}

fn escape_applescript(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

fn escape_powershell(value: &str) -> String {
    value.replace('`', "``").replace('"', "`\"")
}

fn text(
    layer: &printpdf::PdfLayerReference,
    font: &printpdf::IndirectFontRef,
    size: f64,
    x: f64,
    y: f64,
    value: &str,
) {
    layer.use_text(value, size as f32, Mm(x as f32), Mm(y as f32), font);
}
