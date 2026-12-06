#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod file_io;
mod file_watch;
mod instances;
mod recent;
mod settings;

use std::path::PathBuf;
use std::sync::Mutex;
use tauri_plugin_window_state::StateFlags;

const CASCADE_ENV: &str = "MDO_CASCADE";

#[derive(serde::Serialize, Clone)]
struct LaunchInfo {
    /// 起動引数で渡されたファイルパス（絶対パス化済み）
    path: Option<String>,
    /// 別インスタンスから起動された（ウィンドウを少しずらして重なりを避ける）
    cascade: bool,
}

/// macOS では Finder 等からのファイルオープンが起動引数ではなく
/// Apple Event（RunEvent::Opened）で届く。フロントの準備前に届いた分を溜めておく。
#[derive(Default)]
struct PendingOpens {
    ready: bool,
    paths: Vec<String>,
}

#[tauri::command]
fn launch_info(state: tauri::State<LaunchInfo>) -> LaunchInfo {
    state.inner().clone()
}

/// フロントの準備完了を通知し、それまでに届いたファイルオープン要求を受け取る
#[tauri::command]
fn take_pending_opens(state: tauri::State<Mutex<PendingOpens>>) -> Vec<String> {
    let mut s = state.lock().unwrap();
    s.ready = true;
    std::mem::take(&mut s.paths)
}

/// 自分自身を別プロセスとして起動する（1ウィンドウ = 1ファイル）
/// 同じファイルを開いているウィンドウがあれば、新しく起動せずにそれを前面に出す
#[tauri::command]
fn open_new_instance(app: tauri::AppHandle, path: Option<String>) -> Result<(), String> {
    if path.as_deref().is_some_and(|p| instances::focus_existing_window(&app, p)) {
        return Ok(());
    }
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
    // macOS の古い Finder 起動では -psn_... が付くため '-' 始まりは無視する
    let initial = std::env::args_os()
        .skip(1)
        .find(|a| !a.to_string_lossy().starts_with('-'))
        .map(PathBuf::from)
        .map(|p| std::path::absolute(&p).unwrap_or(p))
        .map(|p| p.to_string_lossy().into_owned());

    let initial_for_setup = initial.clone();
    let app = tauri::Builder::default()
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
        .manage(Mutex::new(PendingOpens::default()))
        .manage(file_watch::FileWatch::default())
        .setup(move |app| {
            let handle = app.handle();
            // Windows のダブルクリック等: 同じファイルを開いているウィンドウがあれば前面に出して終了
            if let Some(p) = &initial_for_setup {
                if instances::focus_existing_window(handle, p) {
                    std::process::exit(0);
                }
            }
            // フロントの読み込みを待たずに登録し、続けて開かれた場合の重複を防ぐ
            instances::register(handle, initial_for_setup.as_deref());
            settings::start_watch(handle)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            launch_info,
            take_pending_opens,
            open_new_instance,
            instances::focus_existing,
            file_io::read_text_file,
            file_io::write_text_file,
            file_watch::watch_file,
            settings::get_settings,
            settings::set_theme,
            recent::get_recent,
            recent::add_recent,
            recent::remove_recent,
            recent::clear_recent,
            recent::file_exists,
        ])
        .build(tauri::generate_context!())
        .expect("error while building mdo");

    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            instances::unregister(app);
        }
        #[cfg(target_os = "macos")]
        macos::handle_run_event(app, event);
    });
}

#[cfg(target_os = "macos")]
mod macos {
    use super::PendingOpens;
    use std::sync::Mutex;
    use tauri::{AppHandle, Emitter, Manager, RunEvent};

    pub fn handle_run_event(app: &AppHandle, event: RunEvent) {
        match event {
            // Finder の「このアプリケーションで開く」やドックへのドロップ
            RunEvent::Opened { urls } => {
                let paths: Vec<String> = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect();
                if paths.is_empty() {
                    return;
                }
                let state = app.state::<Mutex<PendingOpens>>();
                let mut s = state.lock().unwrap();
                if s.ready {
                    drop(s);
                    let _ = app.emit("open-files", paths);
                } else {
                    s.paths.extend(paths);
                }
            }
            // Cmd+Q（アプリメニューの Quit）: いきなり終了せず、ウィンドウを閉じる処理
            // （未保存確認）を通す。ウィンドウが閉じれば改めて終了する。
            RunEvent::ExitRequested { code: None, api, .. } => {
                if let Some(w) = app.get_webview_window("main") {
                    api.prevent_exit();
                    let _ = w.close();
                }
            }
            _ => {}
        }
    }
}
