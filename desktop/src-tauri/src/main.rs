#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod service;
mod windows;

use semver::Version;
use serde::Deserialize;
use service::{L10nStatus, LocalHttp, Paths, PobStatus, Service, ServiceExit, Settings};
use std::io;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::menu::{MenuBuilder, SubmenuBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, PhysicalPosition, RunEvent, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const POB_SETUP: &str = "https://github.com/exilemoulei/pob4agents#2-初始化本地-pob-引擎与语言";
const RELEASES: &str = "https://github.com/Rurumu0223/poe2_Web/releases";
const ASSETS_RELEASE: &str = "https://github.com/Rurumu0223/poe2_Web/releases/tag/assets-latest";
const OVERLAY_LABEL: &str = "game-item-overlay";
const OVERLAY_LOGICAL_W: f64 = 392.0;
const OVERLAY_LOGICAL_H: f64 = 536.0;
static OVERLAY_SEQ: AtomicU64 = AtomicU64::new(1);
static ACTIVE_OVERLAY: Mutex<Option<(u64, u32)>> = Mutex::new(None);

enum Action {
    Open,
    Restart,
    SetPobDirectory(Option<PathBuf>),
    Quit,
}

struct Launcher {
    actions: mpsc::Sender<Action>,
    origin: Arc<Mutex<Option<String>>>,
    http: LocalHttp,
    updating_l10n: Arc<AtomicBool>,
    checking_release: Arc<AtomicBool>,
}

fn inform(app: &AppHandle, title: &str, body: impl Into<String>) {
    app.dialog().message(body).title(title).show(|_| {});
}

fn fail(app: &AppHandle, title: &str, error: impl std::fmt::Display) {
    app.dialog()
        .message(error.to_string())
        .title(title)
        .kind(MessageDialogKind::Error)
        .show(|_| {});
}

fn open(app: &AppHandle, url: &str) {
    if let Err(error) = windows::open_url(url) {
        fail(app, "无法打开页面", format!("{error}\n{url}"));
    }
}

fn offer_link(app: &AppHandle, title: &str, body: String, url: &'static str) {
    let handle = app.clone();
    app.dialog()
        .message(body)
        .title(title)
        .buttons(MessageDialogButtons::OkCancel)
        .show(move |accepted| {
            if accepted {
                open(&handle, url);
            }
        });
}

fn serve(
    app: AppHandle,
    paths: Paths,
    http: LocalHttp,
    actions: mpsc::Receiver<Action>,
    origin: Arc<Mutex<Option<String>>>,
    capture_token: Arc<Mutex<Option<String>>>,
) {
    let mut settings = Settings::load(&paths.data).unwrap_or_else(|error| {
        paths.log(&format!("读取 launcher.json 失败：{error}"));
        fail(&app, "无法读取 PoB2 路径设置", error);
        Settings::default()
    });
    let mut service = start_service(&app, &paths, &settings, &origin, &capture_token, None);
    let mut last_crash = None;

    loop {
        let action = actions.recv_timeout(Duration::from_millis(500));
        let exit = match &action {
            Ok(Action::Open) | Err(mpsc::RecvTimeoutError::Timeout) => {
                service.as_mut().and_then(Service::poll_exit)
            }
            _ => None,
        };
        if exit.is_some() {
            hide_item_overlay(&app);
        }
        if let Some(ServiceExit::PlannedReload { preferred_port }) = exit {
            drop(service.take());
            paths.log(&format!("本体更新请求重启，优先复用端口 {preferred_port}"));
            service = start_service(
                &app,
                &paths,
                &settings,
                &origin,
                &capture_token,
                Some(preferred_port),
            );
            if let Some(service) = &service {
                if service.port != preferred_port || matches!(action, Ok(Action::Open)) {
                    open(&app, &format!("{}/", service.origin));
                }
            }
            continue;
        }

        match action {
            Ok(Action::Open) => {
                if exit.is_some() {
                    service = None;
                }
                if service.is_none() {
                    service = start_service(&app, &paths, &settings, &origin, &capture_token, None);
                }
                if let Some(service) = &service {
                    open(&app, &format!("{}/", service.origin));
                }
            }
            Ok(Action::Restart) => {
                hide_item_overlay(&app);
                stop_service(&mut service, &http, &paths, &origin, &capture_token);
                service = start_service(&app, &paths, &settings, &origin, &capture_token, None);
                last_crash = None;
                if let Some(service) = &service {
                    inform(&app, "本地服务已重启", &service.origin);
                }
            }
            Ok(Action::SetPobDirectory(directory)) => {
                let candidate = Settings {
                    pob4agents2_dir: directory,
                };
                if let Err(error) = candidate.save(&paths.data) {
                    fail(&app, "无法保存 PoB2 路径", error);
                    continue;
                }
                settings = candidate;
                hide_item_overlay(&app);
                stop_service(&mut service, &http, &paths, &origin, &capture_token);
                service = start_service(&app, &paths, &settings, &origin, &capture_token, None);
                last_crash = None;
                if service.is_some() {
                    show_pob_status(&app);
                }
            }
            Ok(Action::Quit) | Err(mpsc::RecvTimeoutError::Disconnected) => {
                hide_item_overlay(&app);
                stop_service(&mut service, &http, &paths, &origin, &capture_token);
                app.exit(0);
                return;
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if exit.is_none() {
                    continue;
                }
                service = None;
                *origin.lock().unwrap() = None;
                paths.log("检测到本地服务意外退出");
                if last_crash.is_some_and(|when: Instant| when.elapsed() < Duration::from_secs(60))
                {
                    inform(
                        &app,
                        "本地服务反复退出",
                        "请检查 server.log，或从托盘重启本地服务。",
                    );
                } else {
                    last_crash = Some(Instant::now());
                    service = start_service(&app, &paths, &settings, &origin, &capture_token, None);
                }
            }
        }
    }
}

fn start_service(
    app: &AppHandle,
    paths: &Paths,
    settings: &Settings,
    origin: &Mutex<Option<String>>,
    capture_token: &Mutex<Option<String>>,
    preferred_port: Option<u16>,
) -> Option<Service> {
    *origin.lock().unwrap() = None;
    *capture_token.lock().unwrap() = None;
    match Service::start(paths, settings, preferred_port) {
        Ok(service) => {
            *origin.lock().unwrap() = Some(service.origin.clone());
            *capture_token.lock().unwrap() = Some(service.capture_token().to_owned());
            Some(service)
        }
        Err(error) => {
            paths.log(&format!("启动失败：{error}"));
            fail(
                app,
                "本地服务启动失败",
                format!("{error}\n\n日志目录\n{}", paths.data.display()),
            );
            None
        }
    }
}

fn stop_service(
    service: &mut Option<Service>,
    http: &LocalHttp,
    paths: &Paths,
    origin: &Mutex<Option<String>>,
    capture_token: &Mutex<Option<String>>,
) {
    *origin.lock().unwrap() = None;
    *capture_token.lock().unwrap() = None;
    if let Some(service) = service.take() {
        service.stop(http, paths);
    }
}

fn conceal_overlay(window: &tauri::WebviewWindow) {
    // Never remove the DOM while a native window can still swallow clicks.
    let _ = window.set_ignore_cursor_events(true);
    if !windows::set_overlay_visible(window, false) {
        let _ = window.destroy();
    }
}

fn dismiss_overlay(app: &AppHandle, expected: Option<u64>) {
    let mut active = ACTIVE_OVERLAY.lock().unwrap();
    if expected.is_some() && expected != active.map(|(seq, _)| seq) {
        return;
    }
    *active = None;
    drop(active);
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if ACTIVE_OVERLAY.lock().unwrap().is_some() {
            return;
        }
        if let Some(window) = handle.get_webview_window(OVERLAY_LABEL) {
            conceal_overlay(&window);
            let _ = window.eval("window.__poe2OverlayClear && window.__poe2OverlayClear()");
        }
    });
}

fn hide_item_overlay(app: &AppHandle) {
    dismiss_overlay(app, None);
}

fn begin_overlay(app: &AppHandle, game: u32) -> u64 {
    let seq = OVERLAY_SEQ.fetch_add(1, Ordering::Relaxed);
    *ACTIVE_OVERLAY.lock().unwrap() = Some((seq, game));
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if ACTIVE_OVERLAY.lock().unwrap().map(|v| v.0) == Some(seq) {
            if let Some(window) = handle.get_webview_window(OVERLAY_LABEL) {
                conceal_overlay(&window);
            }
        }
    });
    seq
}

#[tauri::command]
fn overlay_visibility(window: tauri::WebviewWindow, seq: u64, visible: bool) {
    if window.label() != OVERLAY_LABEL {
        return;
    }
    if !visible {
        dismiss_overlay(window.app_handle(), Some(seq));
        return;
    }
    let win = window.clone();
    let _ = window.run_on_main_thread(move || {
        let active = *ACTIVE_OVERLAY.lock().unwrap();
        if let Some((current, game)) = active {
            if current == seq && windows::overlay_foreground(game) {
                let _ = win.set_ignore_cursor_events(false);
                if !windows::set_overlay_visible(&win, true) {
                    dismiss_overlay(win.app_handle(), Some(seq));
                }
            }
        }
    });
}

fn watch_overlay_focus(app: AppHandle) {
    // Do not wait for parsing, clipboard history or the HTTP worker on Alt+Tab.
    thread::spawn(move || loop {
        let active = *ACTIVE_OVERLAY.lock().unwrap();
        if let Some((seq, game)) = active {
            if !windows::overlay_foreground(game) {
                dismiss_overlay(&app, Some(seq));
            }
        }
        thread::sleep(Duration::from_millis(if active.is_some() { 30 } else { 80 }));
    });
}

fn is_allowed_overlay_external_url(url: &Url, allowed_origin: &str) -> bool {
    match url.scheme() {
        "http" | "https" => {
            if url.origin().ascii_serialization() == allowed_origin {
                return true;
            }
            url.scheme() == "https" && matches!(url.host_str(), Some("poe2db.tw"))
        }
        _ => false,
    }
}

fn show_item_overlay(
    app: &AppHandle,
    seq: u64,
    origin: String,
    record_id: Option<String>,
    cursor: Option<windows::ScreenPoint>,
) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if ACTIVE_OVERLAY.lock().unwrap().map(|v| v.0) != Some(seq) {
            return;
        }
        let point = cursor.unwrap_or(windows::ScreenPoint { x: 120, y: 120 });
        let work = windows::monitor_work_area(point).unwrap_or(windows::WorkArea {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        });
        let existing = handle.get_webview_window(OVERLAY_LABEL);
        let scale = handle
            .monitor_from_point(point.x as f64, point.y as f64)
            .ok()
            .flatten()
            .map(|monitor| monitor.scale_factor())
            .or_else(|| existing.as_ref().and_then(|win| win.scale_factor().ok()))
            .or_else(|| handle.primary_monitor().ok().flatten().map(|m| m.scale_factor()))
            .unwrap_or(1.0);
        let width_px = (OVERLAY_LOGICAL_W * scale).round() as i32;
        let height_px = (OVERLAY_LOGICAL_H * scale).round() as i32;
        let margin_px = (12.0 * scale).round() as i32;
        let placement = windows::place_overlay(point, width_px, height_px, work, margin_px);
        let Ok(mut url) = Url::parse(&format!("{origin}/game-item-overlay.html")) else {
            return;
        };
        if let Some(id) = &record_id {
            url.query_pairs_mut().append_pair("recordId", id);
        } else {
            url.query_pairs_mut().append_pair("clipboardBlocked", "1");
        }
        url.query_pairs_mut()
            .append_pair("side", placement.side.as_str())
            .append_pair("seq", &seq.to_string());

        if let Some(window) = existing {
            let same_origin = window
                .url()
                .ok()
                .is_some_and(|current| current.origin().ascii_serialization() == url.origin().ascii_serialization());
            let _ = window.set_position(PhysicalPosition::new(placement.x, placement.y));
            if same_origin {
                let id_json = serde_json::to_string(&record_id).unwrap_or_else(|_| "\"\"".into());
                let side_json = serde_json::to_string(placement.side.as_str()).unwrap_or_else(|_| "\"right\"".into());
                let script = format!(
                    "if (window.__poe2OverlayLoad) window.__poe2OverlayLoad({id_json}, {side_json}, {seq}); else window.__poe2PendingOverlay = [{id_json}, {side_json}, {seq}]"
                );
                let _ = window.eval(&script);
            } else {
                let _ = window.navigate(url);
            }
            let _ = window.set_always_on_top(true);
            return;
        }

        let allowed_origin = url.origin().ascii_serialization();
        let navigation_host = handle.clone();
        if let Ok(window) = WebviewWindowBuilder::new(&handle, OVERLAY_LABEL, WebviewUrl::External(url))
            .title("PoE2 装备悬浮卡")
            .decorations(false)
            .visible(false)
            .transparent(false)
            .maximizable(false)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .focused(false)
            .inner_size(OVERLAY_LOGICAL_W, OVERLAY_LOGICAL_H)
            .position(placement.x as f64 / scale, placement.y as f64 / scale)
            .on_navigation(move |target| {
                target.path() == "/game-item-overlay.html"
                    && navigation_host.state::<Launcher>().origin.lock().unwrap().as_deref()
                        == Some(target.origin().ascii_serialization().as_str())
            })
            .on_new_window(move |target_url, _| {
                if is_allowed_overlay_external_url(&target_url, &allowed_origin) {
                    let _ = windows::open_url(target_url.as_str());
                }
                tauri::webview::NewWindowResponse::Deny
            })
            .build()
        {
            let _ = window.set_position(PhysicalPosition::new(placement.x, placement.y));
            let win = window.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    hide_item_overlay(win.app_handle());
                }
            });
        }
    });
}

fn watch_game_clipboard(
    app: AppHandle,
    settings: PathBuf,
    origin: Arc<Mutex<Option<String>>>,
    token: Arc<Mutex<Option<String>>>,
    http: LocalHttp,
) {
    thread::spawn(move || {
        let mut last_sequence = windows::clipboard_sequence();
        let mut hotkey = windows::ItemHotkey::new();
        let mut next_check = Instant::now();
        let mut foreground = 0;
        let mut request = None;
        loop {
            thread::sleep(Duration::from_millis(15));
            let now = Instant::now();
            let current = windows::foreground_pid();
            let check = now >= next_check || current != foreground;
            if check {
                foreground = current;
                let ready = origin.lock().unwrap().is_some() && token.lock().unwrap().is_some();
                hotkey.refresh(ready, &settings);
                next_check = now + Duration::from_millis(450);
            }
            // Finish restoring the previous copy before consuming the next WM_HOTKEY.
            match request.is_none().then(|| hotkey.poll()).flatten() {
                Some(windows::HotkeyEvent::Copy(copy)) => {
                    last_sequence = copy.before;
                    // Win+V initialization and backup can take time on the first press.
                    let seq = begin_overlay(&app, copy.game);
                    request = Some((copy, Instant::now() + Duration::from_millis(1500), seq));
                }
                Some(windows::HotkeyEvent::ClipboardBlocked(game, cursor)) => {
                    request = None;
                    if let Some(url) = origin.lock().unwrap().clone() {
                        show_item_overlay(&app, begin_overlay(&app, game), url, None, cursor);
                    }
                    continue;
                }
                None => {}
            }
            if request
                .as_ref()
                .is_some_and(|(_, deadline, _)| now >= *deadline)
            {
                request = None;
                hide_item_overlay(&app);
            }
            if !check && request.is_none() {
                continue;
            }
            let sequence = windows::clipboard_sequence();
            if sequence == last_sequence {
                continue;
            }
            let text = match windows::clipboard_text() {
                Ok(Some(text)) => text,
                Ok(None) if request.is_some() => continue,
                Ok(None) => {
                    last_sequence = sequence;
                    continue;
                }
                Err(_) => continue,
            };
            if windows::clipboard_sequence() != sequence {
                continue;
            }
            let cleanup = request.take();
            if !text.contains("--------") {
                if cleanup.is_some() {
                    hide_item_overlay(&app);
                }
                last_sequence = sequence;
                continue;
            }
            let (Some(origin), Some(token)) = (
                origin.lock().unwrap().clone(),
                token.lock().unwrap().clone(),
            ) else {
                if cleanup.is_some() {
                    hide_item_overlay(&app);
                }
                continue;
            };
            last_sequence = sequence;
            match http.capture_game_item(&origin, &token, &text) {
                Ok(captured) => {
                    if let Some((mut copy, _, seq)) = cleanup {
                        if let Some(restored) = hotkey.complete(&mut copy, sequence, &text) {
                            last_sequence = restored;
                        }
                        show_item_overlay(&app, seq, origin, Some(captured.id), copy.cursor);
                    }
                }
                Err(_) => {
                    if cleanup.is_some() {
                        hide_item_overlay(&app);
                    }
                }
            }
        }
    });
}

fn local_connection(app: &AppHandle) -> Option<(String, LocalHttp)> {
    let launcher = app.state::<Launcher>();
    let origin = launcher.origin.lock().unwrap().clone();
    if origin.is_none() {
        inform(app, "本地服务尚未就绪", "请稍候，或从托盘重启本地服务。");
    }
    origin.map(|origin| (origin, launcher.http.clone()))
}

fn show_pob_status(app: &AppHandle) {
    let Some((origin, http)) = local_connection(app) else {
        return;
    };
    let app = app.clone();
    thread::spawn(
        move || match http.get::<PobStatus>(&origin, "/api/status") {
            Ok(status) if status.service == "pob2-guide" => {
                if status.engine {
                    let version = status.version.unwrap_or_default();
                    inform(
                        &app,
                        "PoB2 状态",
                        format!("引擎已就绪\n{version}\n{origin}"),
                    );
                } else {
                    let detail = if status.installed {
                        status
                            .setup_message
                            .unwrap_or_else(|| "PoB2 引擎尚未就绪。".into())
                    } else {
                        "未找到 pob2.exe。已安装时可从托盘手动选择目录。".into()
                    };
                    offer_link(
                        &app,
                        "PoB2 状态",
                        format!("{detail}\n\n打开官方安装与初始化说明？"),
                        POB_SETUP,
                    );
                }
            }
            Ok(_) => fail(&app, "PoB2 状态", "响应来自未知的本地服务。"),
            Err(error) => fail(&app, "无法读取 PoB2 状态", error),
        },
    );
}

fn show_l10n(app: &AppHandle, update: bool) {
    let Some((origin, http)) = local_connection(app) else {
        return;
    };
    let pending = app.state::<Launcher>().updating_l10n.clone();
    if update && pending.swap(true, Ordering::AcqRel) {
        inform(app, "汉化词库", "正在更新，请稍候。");
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        let result: service::Result<L10nStatus> = if update {
            http.update_l10n(&origin)
        } else {
            http.get(&origin, "/api/l10n/status")
        };
        if update {
            pending.store(false, Ordering::Release);
        }
        match result {
            Ok(status) => {
                let title = if update {
                    "汉化词库已更新"
                } else {
                    "当前汉化版本"
                };
                let patch = status.patch.as_deref().unwrap_or("未知");
                let source = status.source.as_deref().unwrap_or("未知");
                let count = status
                    .slug_count
                    .map(|count| count.to_string())
                    .unwrap_or_else(|| "未知".into());
                inform(
                    &app,
                    title,
                    format!("版本 {patch}\n来源 {source}\n底材词库 {count} 项"),
                );
            }
            Err(error) => fail(&app, "汉化词库请求失败", error),
        }
    });
}

fn choose_pob_directory(app: &AppHandle) {
    let handle = app.clone();
    app.dialog()
        .file()
        .set_title("选择包含 bin/pob2.exe 或 pob2.exe 的目录")
        .pick_folder(move |folder| {
            let Some(folder) = folder else {
                return;
            };
            match folder.into_path() {
                Ok(path) if service::has_pob_executable(&path) => {
                    send(&handle, Action::SetPobDirectory(Some(path)));
                }
                _ => fail(
                    &handle,
                    "PoB2 路径无效",
                    "请选中包含 bin/pob2.exe 或 pob2.exe 的安装目录。",
                ),
            }
        });
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    assets: Vec<ReleaseAsset>,
}

#[derive(Deserialize)]
struct ReleaseAsset {
    name: String,
}

fn check_release(app: &AppHandle) {
    let pending = app.state::<Launcher>().checking_release.clone();
    if pending.swap(true, Ordering::AcqRel) {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        let result = release_message(&app.package_info().version);
        pending.store(false, Ordering::Release);
        match result {
            Ok((message, false)) => inform(&app, "客户端更新", message),
            Ok((message, true)) => offer_link(&app, "客户端更新", message, RELEASES),
            Err(error) => offer_link(
                &app,
                "客户端更新",
                format!("{error}\n\n在浏览器中查看发布页？"),
                RELEASES,
            ),
        }
    });
}

fn release_message(current: &Version) -> service::Result<(String, bool)> {
    let (status, body) = windows::github_release()?;
    if status == 404 {
        return Err("GitHub 未公开返回最新版。可以在浏览器登录后查看发布页。".into());
    }
    if status != 200 {
        return Err(format!("GitHub 发布检查返回 HTTP {status}。").into());
    }
    let release: Release = serde_json::from_slice(&body)?;
    let latest = Version::parse(release.tag_name.trim_start_matches('v'))?;
    if latest <= *current {
        return Ok((format!("当前客户端 {current} 已是最新版。"), false));
    }
    let has_installer = release.assets.iter().any(|asset| {
        let name = asset.name.to_ascii_lowercase();
        name.ends_with("-setup.exe") || name.ends_with(".msi") || name.ends_with("-portable.zip")
    });
    let detail = if has_installer {
        "打开发布页下载 Windows 版本？"
    } else {
        "该发布未列出 Windows 客户端。打开发布页查看？"
    };
    Ok((
        format!("当前客户端 {current}，最新发布 {latest}。\n{detail}"),
        true,
    ))
}

fn send(app: &AppHandle, action: Action) {
    if let Some(launcher) = app.try_state::<Launcher>() {
        let _ = launcher.actions.send(action);
    }
}

fn main() {
    let app = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![overlay_visibility])
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            send(app, Action::Open)
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let local_data = app.path().app_local_data_dir().ok();
            let roaming_data = app.path().app_data_dir().ok();
            let fallback_data_dirs = [local_data, roaming_data]
                .into_iter()
                .flatten()
                .collect::<Vec<_>>();
            let paths = Paths::new(&app.path().resource_dir()?, &fallback_data_dirs)
                .map_err(io::Error::other)?;
            let http = LocalHttp::new().map_err(io::Error::other)?;
            let origin = Arc::new(Mutex::new(None));
            let capture_token = Arc::new(Mutex::new(None));
            let (tx, rx) = mpsc::channel();
            app.manage(Launcher {
                actions: tx,
                origin: origin.clone(),
                http: http.clone(),
                updating_l10n: Arc::new(AtomicBool::new(false)),
                checking_release: Arc::new(AtomicBool::new(false)),
            });

            let pob = SubmenuBuilder::new(app, "PoB2")
                .text("status", "查看 PoB2 状态")
                .text("choose-pob", "选择 pob4agents2 目录…")
                .text("auto-pob", "恢复自动查找")
                .text("pob-setup", "安装与初始化说明")
                .build()?;
            let updates = SubmenuBuilder::new(app, "版本与更新")
                .text("check-release", "检查客户端新版")
                .text("assets", "查看资源包发布")
                .text("l10n-status", "当前汉化版本")
                .text("l10n-update", "更新汉化词库")
                .build()?;
            let menu = MenuBuilder::new(app)
                .text("open", "打开配装查看器")
                .separator()
                .item(&pob)
                .item(&updates)
                .separator()
                .text("restart", "重启本地服务")
                .text("quit", "退出")
                .build()?;
            let icon = app
                .default_window_icon()
                .cloned()
                .ok_or_else(|| io::Error::other("找不到托盘图标"))?;
            TrayIconBuilder::new()
                .icon(icon)
                .tooltip("PoE2 配装查看器")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        send(tray.app_handle(), Action::Open);
                    }
                })
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => send(app, Action::Open),
                    "status" => show_pob_status(app),
                    "choose-pob" => choose_pob_directory(app),
                    "auto-pob" => send(app, Action::SetPobDirectory(None)),
                    "pob-setup" => open(app, POB_SETUP),
                    "check-release" => check_release(app),
                    "assets" => offer_link(
                        app,
                        "资源包更新",
                        "在浏览器中查看最新版资源包？\n\n安装版的天赋图集随客户端安装包更新。"
                            .into(),
                        ASSETS_RELEASE,
                    ),
                    "l10n-status" => show_l10n(app, false),
                    "l10n-update" => show_l10n(app, true),
                    "restart" => send(app, Action::Restart),
                    "quit" => send(app, Action::Quit),
                    _ => {}
                })
                .build(app)?;
            let handle = app.handle().clone();
            watch_overlay_focus(handle.clone());
            watch_game_clipboard(
                handle.clone(),
                paths.data.join(".game-item-hotkey"),
                origin.clone(),
                capture_token.clone(),
                http.clone(),
            );
            thread::spawn(move || serve(handle, paths, http, rx, origin, capture_token));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("启动 PoE2 配装查看器托盘失败");

    app.run(|_, event| {
        if let RunEvent::ExitRequested {
            code: None, api, ..
        } = event
        {
            api.prevent_exit();
        }
    });
}

#[cfg(test)]
mod overlay_tests {
    use super::*;

    #[test]
    fn overlay_external_url_filter_allows_local_origin_and_poe2db_only() {
        let local = Url::parse("http://127.0.0.1:4387/?page=game-items&recordId=abc").unwrap();
        assert!(is_allowed_overlay_external_url(&local, "http://127.0.0.1:4387"));
        assert!(!is_allowed_overlay_external_url(&local, "http://127.0.0.1:4399"));
        let db = Url::parse("https://poe2db.tw/tw/Staves#ModifiersCalc").unwrap();
        assert!(is_allowed_overlay_external_url(&db, "http://127.0.0.1:4387"));
        for blocked in [
            "http://poe2db.tw/tw/Staves",
            "https://example.com/",
            "javascript:alert(1)",
            "file:///C:/Windows/win.ini",
        ] {
            let parsed = Url::parse(blocked).unwrap();
            assert!(!is_allowed_overlay_external_url(&parsed, "http://127.0.0.1:4387"), "{blocked}");
        }
    }
}
