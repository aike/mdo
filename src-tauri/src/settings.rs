use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

const FILE_NAME: &str = "settings.json";

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
pub struct Settings {
    /// "light" | "dark" | None(OSに追従)
    pub theme: Option<String>,
}

struct SettingsWatcher(#[allow(dead_code)] Mutex<RecommendedWatcher>);

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join(FILE_NAME))
}

/// 読めない/壊れている場合は None
fn load(app: &AppHandle) -> Option<Settings> {
    let text = std::fs::read_to_string(settings_path(app).ok()?).ok()?;
    serde_json::from_str(&text).ok()
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Settings {
    load(&app).unwrap_or_default()
}

#[tauri::command]
pub fn set_theme(app: AppHandle, theme: String) -> Result<(), String> {
    let mut s = load(&app).unwrap_or_default();
    s.theme = Some(theme);
    let path = settings_path(&app)?;
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    // 他インスタンスが書きかけを読まないよう、一時ファイル経由で置き換える
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(&s).unwrap()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

/// 設定ファイルを監視し、変更されたら全インスタンスへ通知（テーマ・Open Recent の即時同期）
pub fn start_watch(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let path = settings_path(app)?;
    let dir = path.parent().unwrap().to_path_buf();
    std::fs::create_dir_all(&dir)?;
    let handle = app.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(ev) = res else { return };
        let touched = |name: &str| ev.paths.iter().any(|p| p.file_name().is_some_and(|n| n == name));
        if touched(FILE_NAME) {
            if let Some(s) = load(&handle) {
                let _ = handle.emit("settings-changed", s);
            }
        }
        // Open Recent の一覧も同じフォルダにあるので、ここで全インスタンスへ通知する
        if touched(crate::recent::FILE_NAME) {
            let _ = handle.emit("recent-changed", crate::recent::load(&handle));
        }
    })?;
    watcher.watch(&dir, RecursiveMode::NonRecursive)?;
    app.manage(SettingsWatcher(Mutex::new(watcher)));
    Ok(())
}
