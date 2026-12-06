//! 同じファイルを開いているインスタンスの検出と前面化。
//!
//! 1ウィンドウ = 1プロセスなので、各プロセスが開いているファイルのパスを
//! `<app_local_data_dir>/instances/<pid>` に書いておく（台帳）。
//! 新しく開く前に台帳を見て、同じファイルを開いているプロセスがあれば
//! そのウィンドウを前面に出し、新しいウィンドウは作らない。
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn registry_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_local_data_dir().ok().map(|d| d.join("instances"))
}

/// 比較用のキー（正規化したフルパス。Windows は大文字小文字を区別しない）
fn key(path: &str) -> String {
    let p = Path::new(path);
    let p = std::fs::canonicalize(p)
        .or_else(|_| std::path::absolute(p))
        .unwrap_or_else(|_| p.to_path_buf());
    let s = p.to_string_lossy().into_owned();
    if cfg!(windows) {
        // canonicalize が付ける \\?\ 接頭辞を外す（存在しないパスとの比較のため）
        let s = match s.strip_prefix(r"\\?\UNC\") {
            Some(rest) => format!(r"\\{rest}"),
            None => s.strip_prefix(r"\\?\").map(str::to_owned).unwrap_or(s),
        };
        s.to_lowercase()
    } else {
        s
    }
}

/// このプロセスが開いているファイルを台帳に記録する（None なら記録を消す）
pub fn register(app: &AppHandle, path: Option<&str>) {
    let Some(dir) = registry_dir(app) else { return };
    let file = dir.join(std::process::id().to_string());
    match path {
        Some(p) => {
            let _ = std::fs::create_dir_all(&dir);
            let _ = std::fs::write(file, key(p));
        }
        None => {
            let _ = std::fs::remove_file(file);
        }
    }
}

pub fn unregister(app: &AppHandle) {
    register(app, None);
}

/// 同じファイルを開いている（生きている）インスタンスの PID。
/// ついでに、クラッシュや強制終了で残った記録を掃除する
fn find(app: &AppHandle, path: &str) -> Option<u32> {
    let dir = registry_dir(app)?;
    let target = key(path);
    let mut found = None;
    for entry in std::fs::read_dir(&dir).ok()?.flatten() {
        let Some(pid) = entry.file_name().to_str().and_then(|n| n.parse::<u32>().ok()) else {
            continue;
        };
        if pid == std::process::id() || platform::is_alive(pid) {
            if found.is_none() && std::fs::read_to_string(entry.path()).ok().as_deref() == Some(target.as_str()) {
                found = Some(pid);
            }
        } else {
            let _ = std::fs::remove_file(entry.path());
        }
    }
    found
}

/// 同じファイルを開いているウィンドウがあれば前面に出して true を返す
pub fn focus_existing_window(app: &AppHandle, path: &str) -> bool {
    find(app, path).is_some_and(|pid| platform::activate(app, pid))
}

#[tauri::command]
pub fn focus_existing(app: AppHandle, path: String) -> bool {
    focus_existing_window(&app, &path)
}

#[cfg(windows)]
mod platform {
    use std::ptr::null_mut;
    use tauri::AppHandle;
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindow, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow,
        ShowWindow, GW_OWNER, SW_RESTORE,
    };

    /// プロセスが生きていて、かつ mdo である（PID の再利用対策に実行ファイル名を比べる）
    pub fn is_alive(pid: u32) -> bool {
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h.is_null() {
                return false;
            }
            let mut code = 0u32;
            let ok = GetExitCodeProcess(h, &mut code) != 0
                && code == STILL_ACTIVE as u32
                && QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) != 0;
            CloseHandle(h);
            ok
        };
        if !ok {
            return false;
        }
        let exe = String::from_utf16_lossy(&buf[..len as usize]);
        let name = |p: &str| p.rsplit(['\\', '/']).next().unwrap_or("").to_lowercase();
        std::env::current_exe().is_ok_and(|me| name(&me.to_string_lossy()) == name(&exe))
    }

    struct Search {
        pid: u32,
        hwnd: HWND,
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let s = &mut *(lparam as *mut Search);
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        // そのプロセスの、表示中でオーナーのないトップレベルウィンドウ（= メインウィンドウ）
        if pid == s.pid && IsWindowVisible(hwnd) != 0 && GetWindow(hwnd, GW_OWNER).is_null() {
            s.hwnd = hwnd;
            return 0;
        }
        1
    }

    pub fn activate(_app: &AppHandle, pid: u32) -> bool {
        let mut s = Search { pid, hwnd: null_mut() };
        unsafe {
            EnumWindows(Some(enum_proc), &mut s as *mut Search as LPARAM);
            if s.hwnd.is_null() {
                return false;
            }
            if IsIconic(s.hwnd) != 0 {
                ShowWindow(s.hwnd, SW_RESTORE);
            }
            // エクスプローラーから起動されたプロセス / 前面のプロセスからなので前面化が許可される
            SetForegroundWindow(s.hwnd);
        }
        true
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use objc2::rc::Retained;
    use objc2::runtime::NSObjectProtocol;
    use objc2::{sel, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSApplicationActivationOptions, NSRunningApplication};
    use tauri::AppHandle;

    /// PID が mdo（同じバンドル ID）の実行中アプリならそれを返す
    fn running_app(pid: u32) -> Option<Retained<NSRunningApplication>> {
        let app = NSRunningApplication::runningApplicationWithProcessIdentifier(pid as i32)?;
        let me = NSRunningApplication::currentApplication();
        (!app.isTerminated() && app.bundleIdentifier() == me.bundleIdentifier()).then_some(app)
    }

    pub fn is_alive(pid: u32) -> bool {
        running_app(pid).is_some()
    }

    fn activate_now(pid: u32) {
        let Some(target) = running_app(pid) else { return };
        let options = NSApplicationActivationOptions::ActivateAllWindows;
        // macOS 14 以降は協調的アクティベーション: 自分が前面を譲ってから相手を前面に出す
        if let Some(mtm) = MainThreadMarker::new() {
            if target.respondsToSelector(sel!(activateFromApplication:options:)) {
                let me = NSRunningApplication::currentApplication();
                NSApplication::sharedApplication(mtm).yieldActivationToApplication(&target);
                target.activateFromApplication_options(&me, options);
                return;
            }
        }
        #[allow(deprecated)]
        target.activateWithOptions(options | NSApplicationActivationOptions::ActivateIgnoringOtherApps);
    }

    pub fn activate(app: &AppHandle, pid: u32) -> bool {
        if running_app(pid).is_none() {
            return false;
        }
        if MainThreadMarker::new().is_some() {
            activate_now(pid);
        } else {
            let _ = app.run_on_main_thread(move || activate_now(pid));
        }
        true
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod platform {
    use tauri::AppHandle;

    pub fn is_alive(_pid: u32) -> bool {
        false
    }

    pub fn activate(_app: &AppHandle, _pid: u32) -> bool {
        false
    }
}
