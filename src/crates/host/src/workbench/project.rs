//! Read-only desktop project browser. Resolve paths in the host, never in a web URL.
use base64::Engine;
use serde_json::{json, Value};
use std::{
    fs,
    io::Read,
    path::{Component, Path, PathBuf},
    sync::Mutex,
};

static CHOSEN: Mutex<Option<PathBuf>> = Mutex::new(None);
const TEXT_LIMIT: usize = 256 * 1024;
const IMAGE_LIMIT: usize = 8 * 1024 * 1024;
const MAX_ENTRIES: usize = 2000;

pub(super) fn request(app: &tauri::AppHandle, method: &str, params: &Value) -> Result<Value, String> {
    if method == "project_pick" {
        let choice = crate::system::pick_agent_path(app, "directory")?;
        if let Some(path) = choice.as_str() {
            let root = fs::canonicalize(path).map_err(|e| e.to_string())?;
            *CHOSEN.lock().map_err(|_| "Folder unavailable")? = Some(root.clone());
            return Ok(json!(root));
        }
        return Ok(Value::Null);
    }
    let raw = params["root"].as_str().ok_or("Missing folder")?;
    let root = Path::new(raw);
    if !root.is_absolute() {
        return Err("Expected an absolute project folder".into());
    }
    // An arbitrary renderer-supplied directory is not authority to read it.
    let picked = CHOSEN.lock().map_err(|_| "Folder unavailable")?.as_deref() == Some(root);
    if !picked {
        let known = super::messages(app)?.as_user(|_, host| {
            host.snapshot["sessions"].as_array().is_some_and(|rows| {
                rows.iter().any(|s| s["cwd"].as_str() == Some(raw) || s["project"].as_str() == Some(raw))
            })
        })?;
        if !known || root.parent().is_none() || root == agent_hud_runtime::home_directory()? {
            return Err("Choose this folder in the file picker first".into());
        }
    }
    let path = resolve(root, params["path"].as_str().ok_or("Missing path")?)?;
    match method {
        "project_list" => list(&path),
        "project_preview" => preview(&path),
        "project_reveal" => {
            agent_hud_runtime::reveal_project_item(&path)?;
            Ok(Value::Null)
        }
        _ => Err("Unknown project action".into()),
    }
}

fn resolve(root: &Path, relative: &str) -> Result<PathBuf, String> {
    let root = fs::canonicalize(root).map_err(|e| e.to_string())?;
    let mut path = root.clone();
    for part in Path::new(relative).components() {
        let Component::Normal(name) = part else {
            return Err("Invalid project path".into());
        };
        path.push(name);
        if fs::symlink_metadata(&path).map_err(|e| e.to_string())?.is_symlink() {
            return Err("Symbolic links cannot be previewed".into());
        }
    }
    let path = fs::canonicalize(path).map_err(|e| e.to_string())?;
    if !path.starts_with(root) {
        return Err("Not in project".into());
    }
    Ok(path)
}

fn list(path: &Path) -> Result<Value, String> {
    let mut entries = fs::read_dir(path).map_err(|e| e.to_string())?
        .filter_map(|entry| {
            let entry = entry.ok()?;
            let kind = entry.file_type().ok()?;
            if !kind.is_dir() && !kind.is_file() { return None; }
            let name = entry.file_name().into_string().ok()?;
            Some((!kind.is_dir(),name))
        })
        .take(MAX_ENTRIES + 1)
        .collect::<Vec<_>>();
    let truncated = entries.len() > MAX_ENTRIES;
    entries.truncate(MAX_ENTRIES);
    entries.sort_by_cached_key(|(file, name)| (*file, name.to_lowercase()));
    let entries = entries.into_iter().map(|(file, name)| json!({"name":name,"directory":!file})).collect::<Vec<_>>();
    Ok(json!({"entries":entries,"truncated":truncated}))
}

fn preview(path: &Path) -> Result<Value, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() { return Err("Not a regular file".into()); }
    let binary = json!({"kind":"binary","content":"","truncated":false});
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
    let mime = match ext.as_str() {
        "png" => Some("image/png"),
        "jpeg" | "jpg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "avif" => Some("image/avif"),
        _ => None,
    };
    let limit = if mime.is_some() { IMAGE_LIMIT } else { TEXT_LIMIT };
    let mut bytes = Vec::new();
    fs::File::open(path).map_err(|e| e.to_string())?
        .take(limit as u64 + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    let truncated = bytes.len() > limit;
    if let Some(mime) = mime {
        if truncated {return Ok(binary);}
        let data = base64::engine::general_purpose::STANDARD.encode(bytes);
        return Ok(json!({"kind":"image","content":format!("data:{mime};base64,{data}"),"truncated":false}));
    }
    bytes.truncate(limit);
    if bytes.contains(&0) {return Ok(binary);}
    let text = match std::str::from_utf8(&bytes) {
        Ok(s) => s,
        Err(e) if truncated && e.error_len().is_none() => std::str::from_utf8(&bytes[..e.valid_up_to()]).unwrap_or_default(),
        _ => return Ok(binary),
    };
    Ok(json!({"kind":"text","content":text,"truncated":truncated}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn browse_only_regular_files_in_project() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("project");
        fs::create_dir_all(root.join("src")).unwrap();
        fs::write(root.join("a.txt"), "中文内容").unwrap();
        assert!(resolve(&root,"..").is_err());
        assert!(resolve(&root,root.to_str().unwrap()).is_err());
        #[cfg(unix)] {
            std::os::unix::fs::symlink(temp.path(), root.join("escape")).unwrap();
            assert!(resolve(&root,"escape/project").is_err());
        }
        let items = list(&root).unwrap();
        assert_eq!(items["entries"].as_array().unwrap().len(),2);
        assert_eq!(items["entries"][0]["name"],"src");
        assert_eq!(preview(&resolve(&root,"a.txt").unwrap()).unwrap()["content"],"中文内容");
        assert!(preview(&root).is_err());
    }

    #[test]
    fn bounds_and_classifies_previews() {
        let temp = tempfile::tempdir().unwrap();
        let text = temp.path().join("test.txt");
        fs::write(&text,"中".repeat(TEXT_LIMIT/3+1)).unwrap();
        let value = preview(&text).unwrap();
        assert_eq!(value["truncated"],true);
        assert_eq!(value["content"].as_str().unwrap().len(),TEXT_LIMIT-1);
        fs::write(&text,[0,1,2]).unwrap();
        assert_eq!(preview(&text).unwrap()["kind"],"binary");
        let png = temp.path().join("photo.png");
        fs::write(&png,b"abc").unwrap();
        assert_eq!(preview(&png).unwrap()["content"],"data:image/png;base64,YWJj");
        fs::write(&png,vec![0;IMAGE_LIMIT+1]).unwrap();
        assert_eq!(preview(&png).unwrap()["kind"],"binary");
    }
}
