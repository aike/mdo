use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

/// 開いているファイルの監視（1プロセス1ファイルなので1つだけ保持）
#[derive(Default)]
pub struct FileWatch(Mutex<Option<RecommendedWatcher>>);

#[tauri::command]
pub fn watch_file(
    app: AppHandle,
    state: tauri::State<FileWatch>,
    path: Option<String>,
) -> Result<(), String> {
    // 開いているファイルが変わるたびに呼ばれるので、ここで台帳も更新する（開く・名前を付けて保存）
    crate::instances::register(&app, path.as_deref());
    let mut slot = state.0.lock().unwrap();
    *slot = None;
    let Some(path) = path else { return Ok(()) };
    let target = PathBuf::from(&path);
    let (Some(dir), Some(name)) = (target.parent(), target.file_name()) else {
        return Ok(());
    };
    let name = name.to_owned();
    // 保存時にリネーム置換するエディタもあるため、親ディレクトリを監視してファイル名で絞る
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(ev) = res else { return };
        if !matches!(
            ev.kind,
            EventKind::Modify(_) | EventKind::Create(_) | EventKind::Remove(_)
        ) {
            return;
        }
        if ev.paths.iter().any(|p| p.file_name() == Some(name.as_os_str())) {
            let _ = app.emit("file-changed", ());
        }
    })
    .map_err(|e| e.to_string())?;
    watcher
        .watch(dir, RecursiveMode::NonRecursive)
        .map_err(|e| e.to_string())?;
    *slot = Some(watcher);
    Ok(())
}
