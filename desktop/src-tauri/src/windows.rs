use std::ffi::{c_void, OsStr};
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::process::Child;
use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::{GetLastError, GlobalFree, SetLastError, HWND, POINT};
use windows_sys::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTOPRIMARY,
};
use windows_sys::Win32::Networking::WinHttp::*;
use windows_sys::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData, GetClipboardFormatNameW, GetClipboardOwner,
    GetClipboardSequenceNumber, OpenClipboard, SetClipboardData,
};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK,
};
use windows_sys::Win32::System::Memory::{
    GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
};
use windows_sys::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, DispatchMessageW, GetCursorPos, GetForegroundWindow,
    GetWindowThreadProcessId, IsWindowVisible, PeekMessageW, ShowWindow, HWND_MESSAGE, MSG,
    PM_REMOVE, SW_HIDE, SW_SHOWNOACTIVATE, WM_HOTKEY,
};
use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};

pub const CREATE_NO_WINDOW: u32 = 0x08000000;
const CF_UNICODETEXT: u32 = 13;

fn wide(text: &str) -> Vec<u16> {
    OsStr::new(text).encode_wide().chain(Some(0)).collect()
}

pub fn open_url(url: &str) -> io::Result<()> {
    // Both strings remain alive throughout the synchronous shell call.
    let result = unsafe {
        ShellExecuteW(
            null_mut(),
            wide("open").as_ptr(),
            wide(url).as_ptr(),
            null(),
            null(),
            SW_SHOWNORMAL,
        )
    } as isize;
    if result <= 32 {
        return Err(io::Error::other(format!(
            "Windows 没能打开浏览器（代码 {result}）"
        )));
    }
    Ok(())
}

pub fn clipboard_sequence() -> u32 {
    unsafe { GetClipboardSequenceNumber() }
}

pub fn clipboard_text() -> io::Result<Option<String>> {
    if unsafe { OpenClipboard(null_mut()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    let result = unsafe { read_open_text() };
    unsafe { CloseClipboard() };
    result
}

unsafe fn read_open_text() -> io::Result<Option<String>> {
    unsafe {
        let data = GetClipboardData(CF_UNICODETEXT);
        if data.is_null() {
            Ok(None)
        } else {
            let pointer = GlobalLock(data);
            if pointer.is_null() {
                Err(io::Error::last_os_error())
            } else {
                let units = pointer.cast::<u16>();
                let slice = std::slice::from_raw_parts(units, (GlobalSize(data) / 2).min(64_001));
                let text = slice
                    .iter()
                    .position(|v| *v == 0)
                    .and_then(|n| String::from_utf16(&slice[..n]).ok())
                    .map(Some)
                    .ok_or_else(|| {
                        io::Error::new(io::ErrorKind::InvalidData, "剪贴板文本无效或过长")
                    });
                GlobalUnlock(data);
                text
            }
        }
    }
}

fn window_pid(window: HWND) -> u32 {
    let mut pid = 0;
    if !window.is_null() {
        unsafe { GetWindowThreadProcessId(window, &mut pid) };
    }
    pid
}

fn poe_executable(path: &str) -> bool {
    let file = path
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        file.as_str(),
        "pathofexile.exe"
            | "pathofexile_x64.exe"
            | "pathofexilesteam.exe"
            | "pathofexilesteam_x64.exe"
            | "pathofexilekg.exe"
            | "pathofexilekg_x64.exe"
            | "pathofexile2.exe"
            | "pathofexile2_x64.exe"
            | "pathofexile2steam.exe"
            | "pathofexile2steam_x64.exe"
    )
}

fn foreground_game() -> Option<u32> {
    unsafe {
        let pid = window_pid(GetForegroundWindow());
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return None;
        }
        let _guard = OwnedHandle::from_raw_handle(handle);
        let mut path = [0u16; 1024];
        let mut len = path.len() as u32;
        if QueryFullProcessImageNameW(handle, 0, path.as_mut_ptr(), &mut len) == 0 {
            return None;
        }
        poe_executable(&String::from_utf16_lossy(&path[..len as usize])).then_some(pid)
    }
}

pub fn foreground_pid() -> u32 {
    window_pid(unsafe { GetForegroundWindow() })
}

pub fn overlay_foreground(game: u32) -> bool {
    let pid = foreground_pid();
    (pid == game || pid == std::process::id()) && unsafe { GetAsyncKeyState(VK_ESCAPE as i32) >= 0 }
}

// Called on the window's UI thread. SW_SHOW would take focus from the game
// and prevent registration of the next in-game hotkey.
pub fn set_overlay_visible(window: &tauri::WebviewWindow, visible: bool) -> bool {
    let Ok(hwnd) = window.hwnd() else { return false };
    unsafe {
        ShowWindow(hwnd.0, if visible { SW_SHOWNOACTIVATE } else { SW_HIDE });
        (IsWindowVisible(hwnd.0) != 0) == visible
    }
}

fn plain_format(format: u32) -> bool {
    matches!(format, 1 | 7 | CF_UNICODETEXT | 16) // TEXT, OEMTEXT, UNICODETEXT, LOCALE
}

// Only replace a game copy that is still plain text.
unsafe fn plain_clipboard() -> Option<Option<String>> {
    let mut format = 0;
    let mut any = false;
    loop {
        unsafe {
            SetLastError(0);
            format = EnumClipboardFormats(format);
        }
        if format == 0 {
            if unsafe { GetLastError() } != 0 {
                return None;
            }
            break;
        }
        if !plain_format(format) {
            return None;
        }
        any = true;
    }
    if !any {
        return Some(None);
    }
    unsafe { read_open_text() }.ok().flatten().map(Some)
}

// Only copy formats with self-contained HGLOBAL payloads. A bitmap handle is
// not a byte buffer: Windows synthesizes it from DIB/DIBV5 when restored.
const MAX_BACKUP_BYTES: usize = 64 * 1024 * 1024;
const CF_BITMAP: u32 = 2;
const CF_DIB: u32 = 8;
const CF_DIBV5: u32 = 17;
const CF_HDROP: u32 = 15;

fn is_redundant_image_mime(name: &str) -> bool {
    matches!(
        name,
        "image/bmp"
            | "image/cur"
            | "image/gif"
            | "image/icns"
            | "image/ico"
            | "image/jpeg"
            | "image/jpg"
            | "image/pbm"
            | "image/pgm"
            | "image/ppm"
            | "image/tif"
            | "image/tiff"
            | "image/wbmp"
            | "image/webp"
            | "image/xbm"
            | "image/xpm"
    )
}

fn is_file_companion_metadata(name: &str) -> bool {
    matches!(
        name,
        "FileName"
            | "FileNameW"
            | "AsyncFlag"
            | "IsShowingLayered"
            | "UsingDefaultDragImage"
            | "DragImageBits"
            | "DragContext"
    )
}

fn backup_formats(formats: &[u32], name: impl Fn(u32) -> String) -> Option<Vec<u32>> {
    let entries: Vec<(u32, String)> = formats
        .iter()
        .map(|&format| {
            let label = if format >= 0xc000 { name(format) } else { String::new() };
            (format, label)
        })
        .collect();
    let has_image = entries.iter().any(|(format, label)| {
        matches!(*format, CF_BITMAP | CF_DIB | CF_DIBV5)
            || matches!(label.as_str(), "PNG" | "image/png")
    });
    let has_text = entries.iter().any(|(format, label)| {
        *format == CF_UNICODETEXT
            || matches!(
                label.as_str(),
                "HTML Format"
                    | "Rich Text Format"
                    | "Rich Text Format Without Objects"
                    | "text/html"
                    | "text/plain"
                    | "text/rtf"
            )
    });
    let has_files = entries.iter().any(|(format, _)| *format == CF_HDROP);
    let has_canonical = has_image || has_text || has_files;

    let mut result = Vec::new();
    for (format, label) in entries {
        if format == CF_BITMAP {
            if !formats.contains(&CF_DIB) && !formats.contains(&CF_DIBV5) {
                result.push(CF_DIB);
            }
            continue;
        }
        // Windows automatically makes ANSI/OEM text available from Unicode.
        if matches!(format, 1 | 7) && formats.contains(&CF_UNICODETEXT) {
            continue;
        }
        if format >= 0xc000 {
            if has_canonical && matches!(label.as_str(), "DataObject" | "Ole Private Data") {
                continue;
            }
            if has_image && is_redundant_image_mime(label.as_str()) {
                continue;
            }
            if has_files && is_file_companion_metadata(label.as_str()) {
                continue;
            }
            if has_text && label == "Chromium internal source URL" {
                continue;
            }
        }
        if !plain_format(format)
            && !matches!(format, CF_DIB | CF_DIBV5 | CF_HDROP)
            && !(format >= 0xc000 && matches!(label.as_str(),
                "HTML Format" | "Rich Text Format" | "Rich Text Format Without Objects"
                | "PNG" | "image/png" | "JFIF" | "Preferred DropEffect"
                | "Shell IDList Array" | "UniformResourceLocator" | "UniformResourceLocatorW"
                | "text/html" | "text/plain" | "text/rtf" | "Chromium Web Custom MIME Data Format"))
        {
            return None;
        }
        result.push(format);
    }
    Some(result)
}

struct BackupEntry {
    format: u32,
    memory: *mut c_void,
}

impl Drop for BackupEntry {
    fn drop(&mut self) {
        if !self.memory.is_null() {
            unsafe { GlobalFree(self.memory); }
        }
    }
}

// Allocate the complete backup before sending Ctrl+Alt+C. It stays on the
// clipboard thread, never enters HTTP, disk or Win+V through a side channel.
fn duplicate_format(format: u32, source: *mut c_void, budget: &mut usize) -> Option<BackupEntry> {
    unsafe {
        if source.is_null() {
            return None;
        }
        let size = GlobalSize(source);
        if size == 0 || size > *budget {
            return None;
        }
        let entry = BackupEntry { format, memory: GlobalAlloc(GMEM_MOVEABLE, size) };
        if entry.memory.is_null() {
            return None;
        }
        let src = GlobalLock(source);
        if src.is_null() {
            return None;
        }
        let dst = GlobalLock(entry.memory);
        if dst.is_null() {
            GlobalUnlock(source);
            return None;
        }
        std::ptr::copy_nonoverlapping(src.cast::<u8>(), dst.cast::<u8>(), size);
        GlobalUnlock(entry.memory);
        GlobalUnlock(source);
        *budget -= size;
        Some(entry)
    }
}

unsafe fn backup_open_clipboard() -> Option<Vec<BackupEntry>> {
    let mut formats = Vec::new();
    let mut format = 0;
    loop {
        SetLastError(0);
        format = EnumClipboardFormats(format);
        if format == 0 {
            if GetLastError() != 0 {
                return None;
            }
            break;
        }
        formats.push(format);
    }
    let mut budget = MAX_BACKUP_BYTES;
    backup_formats(&formats, |id| {
        let mut buf = [0u16; 256];
        let len = GetClipboardFormatNameW(id, buf.as_mut_ptr(), buf.len() as i32);
        String::from_utf16_lossy(&buf[..len as usize])
    })?.into_iter()
        .map(|id| duplicate_format(id, GetClipboardData(id), &mut budget))
        .collect()
}

pub enum HotkeyEvent {
    Copy(CopyRequest),
    ClipboardBlocked(u32, Option<ScreenPoint>),
}

pub struct ItemHotkey {
    runtime: bool,
    registered: bool,
    binding: Option<(u32, u32)>,
    game: Option<u32>,
    owner: HWND,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ScreenPoint {
    pub x: i32,
    pub y: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WorkArea {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OverlaySide {
    Right,
    Left,
}

impl OverlaySide {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Right => "right",
            Self::Left => "left",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OverlayPlacement {
    pub x: i32,
    pub y: i32,
    pub side: OverlaySide,
}

pub fn cursor_position() -> Option<ScreenPoint> {
    let mut point = POINT { x: 0, y: 0 };
    if unsafe { GetCursorPos(&mut point) } == 0 {
        return None;
    }
    Some(ScreenPoint {
        x: point.x,
        y: point.y,
    })
}

pub fn monitor_work_area(point: ScreenPoint) -> Option<WorkArea> {
    let monitor =
        unsafe { MonitorFromPoint(POINT { x: point.x, y: point.y }, MONITOR_DEFAULTTOPRIMARY) };
    if monitor.is_null() {
        return None;
    }
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if unsafe { GetMonitorInfoW(monitor, &mut info) } == 0 {
        return None;
    }
    Some(WorkArea {
        left: info.rcWork.left,
        top: info.rcWork.top,
        right: info.rcWork.right,
        bottom: info.rcWork.bottom,
    })
}

pub fn place_overlay(
    cursor: ScreenPoint,
    width: i32,
    height: i32,
    work: WorkArea,
    margin: i32,
) -> OverlayPlacement {
    let offset_x = 22;
    let offset_y = 28;
    let min_x = work.left + margin;
    let max_x = (work.right - margin - width).max(min_x);
    let min_y = work.top + margin;
    let max_y = (work.bottom - margin - height).max(min_y);

    let fits_right = cursor.x + offset_x + width <= work.right - margin;
    let (raw_x, side) = if fits_right {
        (cursor.x + offset_x, OverlaySide::Right)
    } else {
        (cursor.x - offset_x - width, OverlaySide::Left)
    };
    let x = raw_x.clamp(min_x, max_x);
    let y = (cursor.y - offset_y).clamp(min_y, max_y);
    OverlayPlacement { x, y, side }
}

pub struct CopyRequest {
    pub before: u32,
    pub cursor: Option<ScreenPoint>,
    started: i64,
    pub game: u32,
    previous: Vec<BackupEntry>,
    history: Option<Vec<::windows::core::HSTRING>>,
}

fn history_ticks() -> i64 {
    // WinRT DateTime uses 100 ns ticks since 1601-01-01.
    let elapsed = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    116_444_736_000_000_000 + (elapsed.as_nanos() / 100) as i64
}

use ::windows::ApplicationModel::DataTransfer::{
    Clipboard, ClipboardHistoryItem, ClipboardHistoryItemsResultStatus,
};
use ::windows::Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED};

// Win+V is independent of the current clipboard. Only collect opaque IDs
// before the copy. Never read the contents of older history entries.
fn previous_ids() -> Option<Vec<::windows::core::HSTRING>> {
    if !Clipboard::IsHistoryEnabled().ok()? {
        return None;
    }
    let result = Clipboard::GetHistoryItemsAsync().ok()?.join().ok()?;
    if result.Status().ok()? != ClipboardHistoryItemsResultStatus::Success {
        return None;
    }
    let items = result.Items().ok()?;
    (0..items.Size().ok()?)
        .map(|i| items.GetAt(i).ok()?.Id().ok())
        .collect()
}

fn new_history_item(
    request: &CopyRequest,
    sequence: u32,
    text: &str,
) -> Option<ClipboardHistoryItem> {
    let before = request.history.as_ref()?;
    for delay in [0, 40, 80] {
        std::thread::sleep(std::time::Duration::from_millis(delay));
        if clipboard_sequence() != sequence {
            return None;
        }
        let result = Clipboard::GetHistoryItemsAsync().ok()?.join().ok()?;
        if result.Status().ok()? != ClipboardHistoryItemsResultStatus::Success {
            return None;
        }
        let items = result.Items().ok()?;
        if items.Size().ok()? == 0 {
            continue;
        }
        let latest = items.GetAt(0).ok()?;
        if !recent_item(
            before,
            &latest.Id().ok()?,
            request.started,
            latest.Timestamp().ok()?.UniversalTime,
        ) {
            continue;
        }
        let value = latest.Content().ok()?.GetTextAsync().ok()?.join().ok()?;
        return (value == text && clipboard_sequence() == sequence).then_some(latest);
    }
    None
}

fn recent_item(
    before: &[::windows::core::HSTRING],
    id: &::windows::core::HSTRING,
    started: i64,
    timestamp: i64,
) -> bool {
    !id.is_empty() && !before.contains(id) && timestamp >= started
}

fn current_binding(binding: Option<(u32, u32)>, message: isize) -> bool {
    let bits = message as u32;
    binding.is_some_and(|(mods, key)| {
        key == bits >> 16 && (mods & !MOD_NOREPEAT) == (bits & 0xffff & !MOD_NOREPEAT)
    })
}

fn parse_binding(value: &str) -> Option<(u32, u32)> {
    let mut mods = 0;
    let key = if let Some(rest) = value.strip_prefix("Ctrl+") {
        mods |= MOD_CONTROL;
        rest
    } else {
        value
    };
    let key = if let Some(rest) = key.strip_prefix("Alt+") {
        mods |= MOD_ALT;
        rest
    } else {
        key
    };
    let vk = match key.as_bytes() {
        [k @ (b'A'..=b'B' | b'D'..=b'Z' | b'0'..=b'9')] if mods != 0 => *k as u32,
        _ => {
            let number = key.strip_prefix('F')?.parse::<u32>().ok()?;
            if !(1..=11).contains(&number) {
                return None;
            }
            VK_F1 as u32 + number - 1
        }
    };
    Some((mods | MOD_NOREPEAT, vk))
}

fn copy_keys(ctrl: bool, alt: bool) -> Vec<INPUT> {
    let mut keys = Vec::with_capacity(6);
    let mut push = |key, up| {
        let mut input = INPUT::default();
        input.r#type = INPUT_KEYBOARD;
        input.Anonymous.ki = KEYBDINPUT {
            wVk: key,
            dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
            ..Default::default()
        };
        keys.push(input);
    };
    if !ctrl {
        push(VK_CONTROL, false);
    }
    if !alt {
        push(VK_MENU, false);
    }
    push(VK_C, false);
    push(VK_C, true);
    if !alt {
        push(VK_MENU, true);
    }
    if !ctrl {
        push(VK_CONTROL, true);
    }
    keys
}

impl ItemHotkey {
    pub fn new() -> Self {
        // A message-only window is required to become the clipboard owner
        // when restoring text. It is never displayed or given focus.
        let owner = unsafe {
            CreateWindowExW(
                0,
                wide("STATIC").as_ptr(),
                null(),
                0,
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                null_mut(),
                null_mut(),
                null(),
            )
        };
        Self {
            runtime: unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok(),
            registered: false,
            binding: None,
            game: None,
            owner,
        }
    }

    pub fn refresh(&mut self, ready: bool, path: &std::path::Path) {
        self.game = if ready && !self.owner.is_null() {
            foreground_game()
        } else {
            None
        };
        let binding = self.game.and_then(|_| match std::fs::read_to_string(path) {
            Ok(value) => parse_binding(&value),
            Err(e) if e.kind() == io::ErrorKind::NotFound => parse_binding("Ctrl+Alt+F9"),
            _ => None,
        });
        if binding != self.binding && self.registered {
            unsafe {
                UnregisterHotKey(null_mut(), 1);
            }
            self.registered = false;
        }
        self.binding = binding;
        if let Some((modifiers, vk)) = binding {
            if !self.registered {
                self.registered = unsafe { RegisterHotKey(null_mut(), 1, modifiers, vk) } != 0;
            }
        }
    }

    pub fn poll(&self) -> Option<HotkeyEvent> {
        let mut msg = MSG::default();
        let mut pressed = false;
        unsafe {
            while PeekMessageW(&mut msg, null_mut(), 0, 0, PM_REMOVE) != 0 {
                if msg.message == WM_HOTKEY && msg.wParam == 1 {
                    pressed |= current_binding(self.binding, msg.lParam);
                } else {
                    DispatchMessageW(&msg);
                }
            }
            if !pressed || !self.registered {
                return None;
            }
            let game = self.game?;
            let history = if self.runtime { previous_ids() } else { None };
            if foreground_game() != Some(game) {
                return None;
            }
            let cursor = cursor_position();
            for attempt in 0..5 {
                if OpenClipboard(self.owner) != 0 {
                    break;
                }
                if attempt == 4 {
                    return Some(HotkeyEvent::ClipboardBlocked(game, cursor));
                }
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            let previous = backup_open_clipboard();
            let before = clipboard_sequence();
            CloseClipboard();
            let Some(previous) = previous else {
                return Some(HotkeyEvent::ClipboardBlocked(game, cursor));
            };
            if GetAsyncKeyState(VK_C as i32) < 0
                || GetAsyncKeyState(VK_SHIFT as i32) < 0
                || window_pid(GetForegroundWindow()) != game
                || clipboard_sequence() != before
            {
                return None;
            }
            let tap = copy_keys(
                GetAsyncKeyState(VK_CONTROL as i32) < 0,
                GetAsyncKeyState(VK_MENU as i32) < 0,
            );
            let started = history_ticks();
            if SendInput(tap.len() as u32, tap.as_ptr(), size_of::<INPUT>() as i32)
                != tap.len() as u32
            {
                return None;
            }
            Some(HotkeyEvent::Copy(CopyRequest {
                before,
                cursor,
                started,
                game,
                previous,
                history,
            }))
        }
    }

    pub fn complete(&self, request: &mut CopyRequest, sequence: u32, text: &str) -> Option<u32> {
        if same_copy(
            request,
            sequence,
            clipboard_sequence(),
            window_pid(unsafe { GetClipboardOwner() }),
        ) {
            let history = new_history_item(request, sequence, text);
            for _ in 0..4 {
                if clipboard_sequence() != sequence {
                    break;
                }
                if let Some(restored) = self.restore(request, sequence, text) {
                    if let Some(item) = history {
                        let _ = Clipboard::DeleteItemFromHistory(&item);
                    }
                    return Some(restored);
                }
                std::thread::sleep(std::time::Duration::from_millis(12));
            }
        }
        None
    }

    // Compare and restore under one clipboard lock. No network or parsing
    // occurs while holding the lock. A later copy always wins.
    fn restore(&self, request: &mut CopyRequest, sequence: u32, text: &str) -> Option<u32> {
        unsafe {
            if OpenClipboard(self.owner) == 0 {
                return None;
            }
            let result = (|| {
                if !same_copy(
                    request,
                    sequence,
                    clipboard_sequence(),
                    window_pid(GetClipboardOwner()),
                ) || plain_clipboard()?? != text
                {
                    return None;
                }
                if EmptyClipboard() == 0 {
                    return None;
                }
                let mut restored = true;
                for entry in &mut request.previous {
                    if !SetClipboardData(entry.format, entry.memory).is_null() {
                        entry.memory = null_mut(); // ownership transferred to Windows
                    } else {
                        restored = false;
                    }
                }
                restored.then(clipboard_sequence)
            })();
            CloseClipboard();
            result
        }
    }
}

fn same_copy(request: &CopyRequest, captured: u32, current: u32, owner: u32) -> bool {
    captured != request.before && captured == current && owner == request.game
}

impl Drop for ItemHotkey {
    fn drop(&mut self) {
        self.refresh(false, std::path::Path::new(""));
        if self.runtime {
            unsafe {
                RoUninitialize();
            }
        }
        if !self.owner.is_null() {
            unsafe {
                DestroyWindow(self.owner);
            }
        }
    }
}

#[cfg(test)]
mod item_hotkey_tests {
    use super::*;
    #[test]
    fn first_press_accepts_common_clipboards_without_a_plain_text_warmup() {
        let formats = |ids: &[u32]| backup_formats(ids, |id| match id {
            0xc001 => "HTML Format".into(),
            0xc002 => "PNG".into(),
            0xc003 => "Rich Text Format".into(),
            _ => "ExcludeClipboardContentFromMonitorProcessing".into(),
        });
        assert_eq!(formats(&[]), Some(vec![]));
        assert_eq!(formats(&[13, 16, 1, 7, 0xc001, 0xc003]), Some(vec![13, 16, 0xc001, 0xc003]));
        assert_eq!(formats(&[2, 8, 17, 0xc002]), Some(vec![8, 17, 0xc002]));
        assert_eq!(formats(&[2]), Some(vec![8]));
        assert_eq!(formats(&[15]), Some(vec![15]));
        assert_eq!(formats(&[13, 0xc004]), None);
        assert_eq!(formats(&[13, 0x200]), None);
    }

    #[test]
    fn screenshot_ole_and_redundant_image_mimes_backup_canonical_formats() {
        let name_of = |id: u32| -> String {
            match id {
                0xc009 => "DataObject",
                0xc013 => "Ole Private Data",
                0xc1bc => "image/png",
                0xc1bd => "image/bmp",
                0xc1b8 => "image/jpeg",
                0xc1a4 => "image/webp",
                0xc33b => "image/ico",
                0xc400 => "ExcludeClipboardContentFromMonitorProcessing",
                _ => "UnknownCustomFormat",
            }
            .into()
        };
        let screenshot = [0xc009, CF_DIB, 0xc1bc, 0xc1bd, 0xc1b8, 0xc1a4, 0xc33b, 0xc013, CF_BITMAP, CF_DIBV5];
        assert_eq!(backup_formats(&screenshot, name_of), Some(vec![CF_DIB, 0xc1bc, CF_DIBV5]));
        // OLE wrappers without canonical payload must still be rejected.
        assert_eq!(backup_formats(&[0xc009, 0xc013], name_of), None);
        // Privacy exclusion marker must still block backup even alongside a canonical image.
        assert_eq!(backup_formats(&[0xc009, CF_DIB, 0xc400], name_of), None);
    }

    #[test]
    fn snapshot_owns_a_bounded_copy_without_touching_the_system_clipboard() {
        unsafe {
            let original = BackupEntry { format: CF_DIB, memory: GlobalAlloc(GMEM_MOVEABLE, 128) };
            let size = GlobalSize(original.memory);
            assert!(size >= 128);
            let ptr = GlobalLock(original.memory).cast::<u8>();
            assert!(!ptr.is_null());
            *ptr = 71;
            GlobalUnlock(original.memory);
            let mut budget = size;
            let copy = duplicate_format(CF_DIB, original.memory, &mut budget).unwrap();
            assert_eq!(budget, 0);
            assert!(duplicate_format(CF_DIB, original.memory, &mut budget).is_none());
            drop(original);
            let ptr = GlobalLock(copy.memory).cast::<u8>();
            assert!(!ptr.is_null());
            assert_eq!(*ptr, 71);
            GlobalUnlock(copy.memory);
        }
    }
    #[test]
    fn stale_shortcut_and_preexisting_history_are_ignored() {
        let old = ((VK_F9 as u32) << 16 | MOD_CONTROL | MOD_ALT) as isize;
        assert!(current_binding(parse_binding("Ctrl+Alt+F9"), old));
        assert!(!current_binding(parse_binding("F9"), old));
        assert!(!current_binding(parse_binding("Ctrl+D"), old));
        assert!(!current_binding(parse_binding("off"), old));
        let ids = [::windows::core::HSTRING::from("old")];
        let new = ::windows::core::HSTRING::from("new");
        assert!(!recent_item(&ids, &ids[0], 15, 20));
        assert!(!recent_item(&ids, &new, 15, 10));
        assert!(recent_item(&ids, &new, 15, 20));
    }
    #[test]
    fn configurable_keys_preserve_physical_modifiers() {
        assert_eq!(
            parse_binding("Ctrl+Alt+F9"),
            Some((MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, VK_F9 as u32))
        );
        assert_eq!(parse_binding("F6"), Some((MOD_NOREPEAT, VK_F6 as u32)));
        assert_eq!(
            parse_binding("Ctrl+D"),
            Some((MOD_CONTROL | MOD_NOREPEAT, VK_D as u32))
        );
        for value in ["off", "C", "Ctrl+C", "Ctrl+Alt+C", "F12", "Q"] {
            assert!(parse_binding(value).is_none());
        }
        for (ctrl, alt, count) in [
            (true, true, 2),
            (true, false, 4),
            (false, true, 4),
            (false, false, 6),
        ] {
            let keys = copy_keys(ctrl, alt);
            assert_eq!(keys.len(), count);
            for i in 0..count / 2 {
                unsafe {
                    assert_eq!(
                        keys[i].Anonymous.ki.wVk,
                        keys[count - i - 1].Anonymous.ki.wVk
                    );
                    assert_eq!(keys[count - i - 1].Anonymous.ki.dwFlags, KEYEVENTF_KEYUP);
                }
            }
        }
    }
    #[test]
    fn cleanup_only_for_new_unchanged_game_copy() {
        let request = CopyRequest {
            before: 10,
            cursor: None,
            started: 0,
            game: 123,
            previous: Vec::new(),
            history: None,
        };
        assert!(same_copy(&request, 11, 11, 123));
        assert!(!same_copy(&request, 10, 10, 123));
        assert!(!same_copy(&request, 11, 12, 123));
        assert!(!same_copy(&request, 11, 11, 124));
    }
    #[test]
    fn overlay_placement_avoids_edges_and_negative_monitor_bounds() {
        let primary = WorkArea {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        };
        assert_eq!(
            place_overlay(ScreenPoint { x: 400, y: 300 }, 416, 560, primary, 12),
            OverlayPlacement {
                x: 422,
                y: 272,
                side: OverlaySide::Right,
            }
        );
        assert_eq!(
            place_overlay(ScreenPoint { x: 1700, y: 900 }, 416, 560, primary, 12),
            OverlayPlacement {
                x: 1262,
                y: 468,
                side: OverlaySide::Left,
            }
        );
        assert_eq!(
            place_overlay(ScreenPoint { x: 50, y: 10 }, 416, 560, primary, 12),
            OverlayPlacement {
                x: 72,
                y: 12,
                side: OverlaySide::Right,
            }
        );
        let secondary = WorkArea {
            left: -1920,
            top: 0,
            right: 0,
            bottom: 1040,
        };
        assert_eq!(
            place_overlay(ScreenPoint { x: -200, y: 200 }, 416, 560, secondary, 12),
            OverlayPlacement {
                x: -638,
                y: 172,
                side: OverlaySide::Left,
            }
        );
        let narrow = WorkArea {
            left: 0,
            top: 0,
            right: 360,
            bottom: 400,
        };
        assert_eq!(
            place_overlay(ScreenPoint { x: 180, y: 200 }, 416, 560, narrow, 12),
            OverlayPlacement {
                x: 12,
                y: 12,
                side: OverlaySide::Left,
            }
        );
    }
    #[test]
    fn only_plain_formats_and_game_executables() {
        assert!(poe_executable(r"C:\Games\PathOfExileSteam.exe"));
        assert!(!poe_executable("PathOfExileLauncher.exe"));
        assert!(plain_format(CF_UNICODETEXT));
        for format in [2, 8, 15, 0xc000] {
            assert!(!plain_format(format));
        }
    }
}

pub struct Job(OwnedHandle);

impl Job {
    pub fn new() -> io::Result<Self> {
        // Null attributes give the launcher the sole, non-inheritable job handle.
        let handle = unsafe { CreateJobObjectW(null(), null()) };
        if handle.is_null() {
            return Err(io::Error::last_os_error());
        }
        let handle = unsafe { OwnedHandle::from_raw_handle(handle) };
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        // PoB2 may keep a daemon shared with other clients. The job owns Node only.
        limits.BasicLimitInformation.LimitFlags =
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
        if unsafe {
            SetInformationJobObject(
                handle.as_raw_handle(),
                JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            )
        } == 0
        {
            return Err(io::Error::last_os_error());
        }
        Ok(Self(handle))
    }

    pub fn assign(&self, child: &Child) -> io::Result<()> {
        if unsafe { AssignProcessToJobObject(self.0.as_raw_handle(), child.as_raw_handle()) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
}

struct InternetHandle(*mut c_void);

impl InternetHandle {
    fn new(handle: *mut c_void) -> io::Result<Self> {
        if handle.is_null() {
            return Err(io::Error::last_os_error());
        }
        Ok(Self(handle))
    }
}

impl Drop for InternetHandle {
    fn drop(&mut self) {
        unsafe { WinHttpCloseHandle(self.0) };
    }
}

fn check(ok: i32) -> io::Result<()> {
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

pub fn github_release() -> io::Result<(u32, Vec<u8>)> {
    // WinHTTP resolves the system and per-user proxy, including automatic configuration.
    unsafe {
        let session = InternetHandle::new(WinHttpOpen(
            wide("PoE2-Web-Desktop").as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        check(WinHttpSetTimeouts(session.0, 5_000, 5_000, 5_000, 10_000))?;
        let connection = InternetHandle::new(WinHttpConnect(
            session.0,
            wide("api.github.com").as_ptr(),
            443,
            0,
        ))?;
        let request = InternetHandle::new(WinHttpOpenRequest(
            connection.0,
            wide("GET").as_ptr(),
            wide("/repos/Rurumu0223/poe2_Web/releases/latest").as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        check(WinHttpSendRequest(
            request.0,
            wide("Accept: application/vnd.github+json\r\n").as_ptr(),
            u32::MAX,
            null(),
            0,
            0,
            0,
        ))?;
        check(WinHttpReceiveResponse(request.0, null_mut()))?;
        let mut status = 0u32;
        let mut length = size_of::<u32>() as u32;
        check(WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&mut status as *mut u32).cast(),
            &mut length,
            null_mut(),
        ))?;
        let mut body = Vec::new();
        if status == 200 {
            let mut buffer = [0u8; 8192];
            loop {
                let mut count = 0;
                check(WinHttpReadData(
                    request.0,
                    buffer.as_mut_ptr().cast(),
                    buffer.len() as u32,
                    &mut count,
                ))?;
                if count == 0 {
                    break;
                }
                if body.len() + count as usize > 2_000_000 {
                    return Err(io::Error::other("GitHub 返回的发布数据过大"));
                }
                body.extend_from_slice(&buffer[..count as usize]);
            }
        }
        Ok((status, body))
    }
}
