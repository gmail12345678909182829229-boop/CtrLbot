//! The red number on the taskbar button, and the icon next to the clock.
use ctrlbot::{draw::*, *};
use std::cell::OnceCell;
use windows::{Win32::{Foundation::*, System::{Com::*, LibraryLoader::GetModuleHandleW}, UI::{Shell::*, WindowsAndMessaging::*}}, core::*};

pub const TRAY: u32 = WM_APP + 2;
thread_local! { static BAR: OnceCell<Option<ITaskbarList3>> = const { OnceCell::new() }; }

pub fn icon(size: i32) -> HICON {
    unsafe { LoadImageW(GetModuleHandleW(None).ok().map(Into::into), PCWSTR(1 as _), IMAGE_ICON, size, size, LR_DEFAULTCOLOR) }.map(|h| HICON(h.0)).unwrap_or_default()
}

pub fn badge(window: HWND, count: i64) {
    BAR.with(|b| {
        let Some(bar) = b.get_or_init(|| unsafe { CoCreateInstance::<_, ITaskbarList3>(&TaskbarList, None, CLSCTX_INPROC_SERVER) }.ok().filter(|b| unsafe { b.HrInit() }.is_ok())) else { return };
        if count <= 0 { let _ = unsafe { bar.SetOverlayIcon(window, HICON::default(), None) }; return }
        let text = if count > 9 { "9+".into() } else { count.to_string() };
        let picture = Picture::empty(32);
        let g = picture.canvas();
        g.disc(RED, 0.0, 0.0, 31.0);
        g.text(&text, if text.len() > 1 { 16.0 } else { 21.0 }, true, 0xFFFFFFFF, (-32.0, 0.0, 96.0, 32.0));
        drop(g);
        let icon = picture.icon();
        unsafe {
            let _ = bar.SetOverlayIcon(window, icon, &HSTRING::from(count.to_string()));
            let _ = DestroyIcon(icon);
        }
    });
}

fn data(window: HWND) -> NOTIFYICONDATAW { NOTIFYICONDATAW { cbSize: size_of::<NOTIFYICONDATAW>() as u32, hWnd: window, uID: 1, ..Default::default() } }

/// Puts the icon there, or brings it up to date.
pub fn tray(window: HWND, waiting: i64) {
    let size = unsafe { GetSystemMetrics(SM_CXSMICON) };
    let own = icon(size);
    let picture = Picture::empty(size);
    let g = picture.canvas();
    g.icon(own, size);
    // A red dot when something waits.
    if waiting > 0 { let d = size as f32 * 0.44; g.disc(RED, size as f32 - d, size as f32 - d, d) }
    drop(g);
    let drawn = picture.icon();
    let mut d = data(window);
    d.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
    d.uCallbackMessage = TRAY;
    d.hIcon = drawn;
    let tip = if waiting > 0 { format!("{NAME} ({waiting})") } else { NAME.into() };
    for (to, from) in d.szTip.iter_mut().zip(tip.encode_utf16()) { *to = from }
    unsafe {
        if !Shell_NotifyIconW(NIM_MODIFY, &d).as_bool() { let _ = Shell_NotifyIconW(NIM_ADD, &d); }
        let _ = DestroyIcon(drawn);
        let _ = DestroyIcon(own);
    }
}
pub fn no_tray(window: HWND) { let _ = unsafe { Shell_NotifyIconW(NIM_DELETE, &data(window)) }; }

/// The menu of that icon. 1: open, 2: quit.
pub fn menu(window: HWND) -> i32 {
    unsafe {
        let Ok(menu) = CreatePopupMenu() else { return 0 };
        let _ = AppendMenuW(menu, MF_STRING, 1, &HSTRING::from(t("Ouvrir CtrLbot", "Open CtrLbot")));
        let _ = AppendMenuW(menu, MF_STRING, 2, &HSTRING::from(t("Quitter", "Quit")));
        let _ = SetMenuDefaultItem(menu, 1, 0);
        let mut at = POINT::default();
        let _ = GetCursorPos(&mut at);
        // Without this the menu stays when the user clicks elsewhere.
        let _ = SetForegroundWindow(window);
        let chosen = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON, at.x, at.y, None, window, None);
        let _ = PostMessageW(Some(window), WM_NULL, WPARAM(0), LPARAM(0));
        let _ = DestroyMenu(menu);
        chosen.0
    }
}
