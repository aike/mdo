//! 最近開いたファイル（File > Open Recent）。全インスタンスで共有する
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

pub const FILE_NAME: &str = "recent.json";
const MAX: usize = 10;

fn recent_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join(FILE_NAME))
}

/// 読めない/壊れている場合は空
pub fn load(app: &AppHandle) -> Vec<String> {
    recent_path(app)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn store(app: &AppHandle, list: &[String]) -> Result<(), String> {
    let path = recent_path(app)?;
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    // 他インスタンスが書きかけを読まないよう、一時ファイル経由で置き換える
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(list).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

fn same(a: &str, b: &str) -> bool {
    if cfg!(windows) {
        a.to_lowercase() == b.to_lowercase()
    } else {
        a == b
    }
}

#[tauri::command]
pub fn get_recent(app: AppHandle) -> Vec<String> {
    load(&app)
}

/// 先頭に追加（重複は取り除く）して新しい一覧を返す
#[tauri::command]
pub fn add_recent(app: AppHandle, path: String) -> Result<Vec<String>, String> {
    let mut list = load(&app);
    list.retain(|p| !same(p, &path));
    list.insert(0, path);
    list.truncate(MAX);
    store(&app, &list)?;
    Ok(list)
}

#[tauri::command]
pub fn remove_recent(app: AppHandle, path: String) -> Result<Vec<String>, String> {
    let mut list = load(&app);
    list.retain(|p| !same(p, &path));
    store(&app, &list)?;
    Ok(list)
}

#[tauri::command]
pub fn clear_recent(app: AppHandle) -> Result<(), String> {
    store(&app, &[])
}

#[tauri::command]
pub fn file_exists(path: String) -> bool {
    std::path::Path::new(&path).is_file()
}
