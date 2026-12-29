//! What the app and its installer both need to know.
pub mod draw;

use std::{ffi::c_void, path::PathBuf, sync::LazyLock, time::Duration};
use windows::{
    Storage::ApplicationData,
    Win32::{
        Foundation::*, Globalization::GetUserDefaultUILanguage, Graphics::Dwm::*, System::{Com::CoTaskMemFree, Registry::*, Threading::*},
        UI::{Controls::SetWindowTheme, Shell::*, WindowsAndMessaging::*},
    },
    core::*,
};

pub const NAME: &str = "CtrLbot";
pub const VERSION: &str = env!("CTRLBOT_VERSION");
/// The name CtrLbot has inside its window. Nothing is sent there. Changing it logs everyone out once.
pub const ORIGIN: &str = env!("CTRLBOT_ORIGIN");
/// Where CtrLbot-Update.exe and version.json are. Empty: no automatic updates.
pub const UPDATES: &str = env!("CTRLBOT_UPDATES");
pub const API: &str = env!("CTRLBOT_API");
/// For trials: a copy with its own folder, next to the installed one.
pub const SPACE: &str = env!("CTRLBOT_SPACE");
/// The Microsoft Store’s copy: Windows gives it its identity and its folder, and the Store updates it.
pub const STORE: bool = !env!("CTRLBOT_STORE").is_empty();
pub const APP_ID: &str = concat!("CtrLbot.App", env!("CTRLBOT_SPACE"));
pub const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

pub fn folder(id: &GUID) -> PathBuf {
    unsafe {
        let found = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).unwrap_or(PWSTR::null());
        let path = if found.is_null() { String::new() } else { found.to_string().unwrap_or_default() };
        CoTaskMemFree(Some(found.0 as *const c_void));
        PathBuf::from(path)
    }
}

/// Everything lives here: the app in \app, what the user keeps in \data.
pub static ROOT: LazyLock<PathBuf> = LazyLock::new(|| {
    let own = || ApplicationData::Current()?.LocalFolder()?.Path();
    if STORE && let Ok(path) = own() { return PathBuf::from(path.to_os_string()) }
    folder(&FOLDERID_LocalAppData).join(format!("{NAME}{SPACE}"))
});
pub fn app_dir() -> PathBuf { ROOT.join("app") }
pub fn data_dir() -> PathBuf { ROOT.join("data") }
pub fn exe() -> PathBuf { app_dir().join("CtrLbot.exe") }

static FRENCH: LazyLock<bool> = LazyLock::new(|| unsafe { GetUserDefaultUILanguage() } & 0x3ff == 0x0c);
pub fn t(fr: &'static str, en: &'static str) -> &'static str { if *FRENCH { fr } else { en } }

pub fn say(text: &str, style: MESSAGEBOX_STYLE) -> MESSAGEBOX_RESULT {
    unsafe { MessageBoxW(None, &HSTRING::from(text), &HSTRING::from(NAME), style | MB_SETFOREGROUND) }
}

pub fn open_outside(address: &str) {
    unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(address), None, None, SW_SHOWNORMAL) };
}

// One app at a time

fn named(what: &str) -> HSTRING { HSTRING::from(format!(r"Local\CtrLbot{SPACE}.{what}")) }

pub struct Handle(pub HANDLE);
unsafe impl Send for Handle {}
impl Drop for Handle {
    fn drop(&mut self) { let _ = unsafe { CloseHandle(self.0) }; }
}

/// None when the app is already open.
pub fn only_one() -> Option<Handle> {
    let held = Handle(unsafe { CreateMutexW(None, true, &named("Running")) }.ok()?);
    if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS { None } else { Some(held) }
}
pub fn show_signal() -> Result<Handle> { unsafe { CreateEventW(None, false, false, &named("Show")) }.map(Handle) }
pub fn quit_signal() -> Result<Handle> { unsafe { CreateEventW(None, false, false, &named("Quit")) }.map(Handle) }

pub fn running() -> bool { unsafe { OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, false, &named("Running")) }.map(Handle).is_ok() }

/// Asks the open app to close and waits for it.
pub fn ask_to_quit(seconds: u32) -> bool {
    for i in 0..seconds * 10 {
        if !running() { return true }
        if i % 10 == 0 && let Ok(quit) = quit_signal() { let _ = unsafe { SetEvent(quit.0) }; std::thread::sleep(Duration::from_millis(100)); continue }
        std::thread::sleep(Duration::from_millis(100));
    }
    !running()
}

// Registry of the user

pub fn reg_text(key: &str, name: &str, value: &str) -> Result<()> {
    let wide: Vec<u16> = value.encode_utf16().chain([0]).collect();
    unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(key), &HSTRING::from(name), REG_SZ.0, Some(wide.as_ptr().cast()), wide.len() as u32 * 2) }.ok()
}
pub fn reg_number(key: &str, name: &str, value: u32) -> Result<()> {
    unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(key), &HSTRING::from(name), REG_DWORD.0, Some((&raw const value).cast()), 4) }.ok()
}
pub fn reg_has(key: &str, name: &str) -> bool {
    unsafe { RegGetValueW(HKEY_CURRENT_USER, &HSTRING::from(key), &HSTRING::from(name), RRF_RT_ANY, None, None, None) }.is_ok()
}
pub fn reg_forget(key: &str, name: &str) { let _ = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, &HSTRING::from(key), &HSTRING::from(name)) }; }
pub fn reg_forget_all(key: &str) { let _ = unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, &HSTRING::from(key)) }; }

/// Tells Windows the name and icon to show on notifications.
pub fn register_name() -> Result<()> {
    let key = format!(r"Software\Classes\AppUserModelId\{APP_ID}");
    reg_text(&key, "DisplayName", NAME)?;
    reg_text(&key, "IconUri", &app_dir().join("logo.png").to_string_lossy())
}

/// Black title bar. Older Windows ignores what it does not know.
pub fn blacken(window: HWND) {
    for (what, value) in [(DWMWA_USE_IMMERSIVE_DARK_MODE, 1u32), (DWMWA_CAPTION_COLOR, 0), (DWMWA_TEXT_COLOR, 0xF5F4F4), (DWMWA_BORDER_COLOR, 0x242424)] {
        let _ = unsafe { DwmSetWindowAttribute(window, what, (&raw const value).cast(), 4) };
    }
}

/// Dark look for the few parts Windows draws itself.
pub fn darken(control: HWND) { let _ = unsafe { SetWindowTheme(control, w!("DarkMode_Explorer"), None) }; }
