//! Native desktop workbench commands: reachable session
//! targets, cached model catalogs, agent-to-agent exchanges and user sends.
mod project;

use crate::held::messages;
use agent_hud_messaging::UserTarget;
use serde_json::{json, Value};
use std::{
    sync::{Mutex, OnceLock, PoisonError},
    time::{Duration, Instant},
};

const MODELS_CACHE_TTL: Duration = Duration::from_secs(60);

struct ModelsCache {
    fetched_at: Instant,
    payload: Value,
}

fn models_cache() -> &'static Mutex<Option<ModelsCache>> {
    static CACHE: OnceLock<Mutex<Option<ModelsCache>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(None))
}

#[tauri::command]
pub(crate) async fn workbench_request(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    method: String,
    params: Value,
) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("仅主客户端窗口允许访问工作台接口".into());
    }
    tauri::async_runtime::spawn_blocking(move || answer(&app, &method, &params))
        .await
        .map_err(|_| "The workbench request worker stopped".to_owned())?
}

fn answer(app: &tauri::AppHandle, method: &str, params: &Value) -> Result<Value, String> {
    match method {
        "targets" => messages(app)?.as_user(|messaging, host| messaging.user_sessions(host)),
        "models" => models(app, params["force"].as_bool().unwrap_or(false)),
        "exchanges" => {
            let client = params["client"].as_str();
            let session_id = params["sessionId"].as_str().unwrap_or_default();
            messages(app)?.as_user(|messaging, _| messaging.user_exchanges(client, session_id))
        }
        "send" => send(app, params),
        "save_image" => save_image(params),
        "project_pick" | "project_list" | "project_preview" | "project_reveal" => {
            crate::demo::leaves_clients_alone(app)?;
            project::request(app, method, params)
        }
        _ => Err("Unknown workbench request".into()),
    }
}

fn models(app: &tauri::AppHandle, force: bool) -> Result<Value, String> {
    if !force {
        let guard = models_cache().lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(entry) = guard.as_ref() {
            if entry.fetched_at.elapsed() < MODELS_CACHE_TTL {
                return Ok(entry.payload.clone());
            }
        }
    }
    let fresh = messages(app)?.as_user(|messaging, host| messaging.user_models(host))??;
    let mut guard = models_cache().lock().unwrap_or_else(PoisonError::into_inner);
    *guard = Some(ModelsCache {
        fetched_at: Instant::now(),
        payload: fresh.clone(),
    });
    Ok(fresh)
}

fn send(app: &tauri::AppHandle, params: &Value) -> Result<Value, String> {
    crate::demo::leaves_clients_alone(app)?;
    let text = params["text"].as_str().unwrap_or_default();
    if text.trim().is_empty() {
        return Err(agent_hud_runtime::l10n::tr("There is nothing to send."));
    }
    let place: UserTarget = serde_json::from_value(params["target"].clone())
        .map_err(|_| "The workbench named no target to send to".to_owned())?;
    let now = chrono::Utc::now().timestamp_millis();
    messages(app)?.as_user(|messaging, host| messaging.user_send(&place, text, host, now))?
}

fn save_image(params: &Value) -> Result<Value, String> {
    use base64::Engine;
    let encoded = params["dataBase64"]
        .as_str()
        .ok_or_else(|| "Image data is missing".to_owned())?;
    let encoded = encoded
        .split_once(",")
        .map(|(_, data)| data)
        .unwrap_or(encoded);
    let data = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| "Invalid image data".to_owned())?;
    const MAX_BYTES: usize = 15 * 1024 * 1024;
    if data.len() > MAX_BYTES {
        return Err("Image exceeds the 15 MiB limit".to_owned());
    }
    let mime = params["mimeType"].as_str().unwrap_or_default().to_ascii_lowercase();
    let name = params["fileName"].as_str().unwrap_or_default().to_ascii_lowercase();
    let ext = if mime == "image/jpeg" || mime == "image/jpg" || name.ends_with(".jpg") || name.ends_with(".jpeg") {
        "jpg"
    } else if mime == "image/webp" || name.ends_with(".webp") {
        "webp"
    } else if mime == "image/gif" || name.ends_with(".gif") {
        "gif"
    } else {
        "png"
    };
    let dir = agent_hud_runtime::local_tools_directory()?.join("workbench-images");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{}.{}", uuid::Uuid::new_v4(), ext));
    let mut options = std::fs::OpenOptions::new();
    options.create_new(true).write(true);
    crate::system::private_output(&mut options);
    use std::io::Write;
    let mut file = options.open(&path).map_err(|e| e.to_string())?;
    file.write_all(&data).map_err(|e| e.to_string())?;
    Ok(json!({ "path": path.to_string_lossy() }))
}
