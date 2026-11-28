#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod file_io;
mod file_watch;
mod settings;

use std::path::PathBuf;
use tauri_plugin_window_state::StateFlags;

const CASCADE_ENV: &str = "MDV_CASCADE";

#[derive(serde::Serialize, Clone)]
struct LaunchInfo {
    /// 起動引数で渡されたファイルパス（絶対パス化済み）
    path: Option<String>,
    /// 別インスタンスから起動された（ウィンドウを少しずらして重なりを避ける）
    cascade: bool,
}

#[tauri::command]
fn launch_info(state: tauri::State<LaunchInfo>) -> LaunchInfo {
    state.inner().clone()
}

/// 自分自身を別プロセスとして起動する（1ウィンドウ = 1ファイル）
#[tauri::command]
fn open_new_instance(path: Option<String>) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut cmd = std::process::Command::new(exe);
    cmd.env(CASCADE_ENV, "1");
    if let Some(p) = path {
        cmd.arg(p);
    }
    cmd.spawn().map_err(|e| e.to_string())?;
    Ok(())
}

fn main() {
    let initial = std::env::args_os()
        .skip(1)
        .find(|a| !a.to_string_lossy().starts_with('-'))
        .map(PathBuf::from)
        .map(|p| std::path::absolute(&p).unwrap_or(p))
        .map(|p| p.to_string_lossy().into_owned());

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                // 表示はフロント側の初期化完了後に行う（テーマのちらつき防止）
                .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
                .build(),
        )
        .manage(LaunchInfo {
            path: initial,
            cascade: std::env::var_os(CASCADE_ENV).is_some(),
        })
        .manage(file_watch::FileWatch::default())
        .setup(|app| {
            settings::start_watch(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            launch_info,
            open_new_instance,
            file_io::read_text_file,
            file_io::write_text_file,
            file_watch::watch_file,
            settings::get_settings,
            settings::set_theme,
        ])
        .run(tauri::generate_context!())
        .expect("error while running mdv");
}
