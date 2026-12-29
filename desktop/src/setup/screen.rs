//! The black windows of the installer: the logo, a title, a line of text, a choice and one or two buttons.
use ctrlbot::{draw::*, *};
use std::cell::Cell;
use windows::{
    Win32::{Foundation::*, Graphics::Gdi::*, System::LibraryLoader::GetModuleHandleW, System::SystemServices::{SS_CENTER, SS_NOPREFIX, SS_NOTIFY}, UI::{Shell::{DefSubclassProc, SetWindowSubclass}, Controls::*, HiDpi::*, Input::KeyboardAndMouse::*, WindowsAndMessaging::*}},
    core::*,
};

const FRONT: u32 = 0xFFF4F4F5;
const DONE: u32 = WM_APP + 1;
const GO: i32 = 1;
const NO: i32 = 2;
const BOX: i32 = 3;
const BOX_TEXT: i32 = 4;

thread_local! {
    static LOGO: Picture = Picture::png(include_bytes!("../logo.png"));
    static HOT: Cell<isize> = const { Cell::new(0) };
    static LINE: Cell<HWND> = const { Cell::new(HWND(std::ptr::null_mut())) };
    static CHOSEN: Cell<Option<bool>> = const { Cell::new(None) };
    static INSTALLS: Cell<bool> = const { Cell::new(false) };
}

struct Card { title: &'static str, line: &'static str, choice: &'static str, chosen: bool, main: &'static str, other: Option<&'static str>, foot: String }

pub fn install() {
    INSTALLS.set(true);
    show(Card {
        title: NAME,
        line: t("Ton bot Discord, dans sa propre application.\nPour toi seulement, sans droits administrateur.", "Your Discord bot, in its own app.\nJust for you, no administrator rights."),
        choice: t("Mettre une icône sur le bureau", "Put an icon on the desktop"), chosen: true,
        main: t("Installer", "Install"), other: None, foot: format!("V{VERSION}"),
    });
}

/// None: keep the app. Some(true): erase what the user kept too.
pub fn ask_remove() -> Option<bool> {
    show(Card {
        title: t("Désinstaller ?", "Uninstall?"),
        line: t("L’application CtrLbot sera retirée de ce PC.\nRien ne change sur Discord.", "The CtrLbot app will be removed from this PC.\nNothing changes on Discord."),
        choice: t("Effacer aussi mes bots et mes réglages", "Also erase my bots and settings"), chosen: false,
        main: t("Désinstaller", "Uninstall"), other: Some(t("Annuler", "Cancel")), foot: String::new(),
    });
    CHOSEN.get()
}

fn show(card: Card) {
    let _ = unsafe { build(card) };
}

unsafe fn build(card: Card) -> Result<()> {
    unsafe {
        let module = GetModuleHandleW(None)?;
        let icon = LoadIconW(Some(module.into()), PCWSTR(1 as _))?;
        RegisterClassExW(&WNDCLASSEXW { cbSize: size_of::<WNDCLASSEXW>() as u32, lpfnWndProc: Some(told), hInstance: module.into(), lpszClassName: w!("CtrLbotSetup"), hIcon: icon, hIconSm: icon, hCursor: LoadCursorW(None, IDC_ARROW)?, hbrBackground: HBRUSH(GetStockObject(BLACK_BRUSH).0), ..Default::default() });
        let scale = GetDpiForSystem() as f32 / 96.0;
        let px = |n: i32| (n as f32 * scale).round() as i32;
        let height = if card.other.is_some() { 438 } else { 420 };
        let style = WS_CAPTION | WS_SYSMENU | WS_CLIPCHILDREN;
        let mut r = RECT { left: 0, top: 0, right: px(400), bottom: px(height) };
        AdjustWindowRectExForDpi(&mut r, style, false, WINDOW_EX_STYLE(0), GetDpiForSystem())?;
        let (w, h) = (r.right - r.left, r.bottom - r.top);
        let mut area = RECT::default();
        let _ = SystemParametersInfoW(SPI_GETWORKAREA, 0, Some((&raw mut area).cast()), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0));
        let window = CreateWindowExW(WS_EX_CONTROLPARENT, w!("CtrLbotSetup"), &HSTRING::from(NAME), style, (area.left + area.right - w) / 2, (area.top + area.bottom - h) / 2, w, h, None, None, Some(module.into()), None)?;
        blacken(window);
        let font = |size: i32, weight: i32| CreateFontW(-px(size), 0, 0, 0, weight, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, 0, w!("Segoe UI"));
        let (big, plain, strong, small) = (font(25, 600), font(14, 400), font(15, 600), font(12, 400));
        let put = |class: PCWSTR, text: &str, style: u32, (x, y, w, h): (i32, i32, i32, i32), id: i32, font: HFONT| -> Result<HWND> {
            let c = CreateWindowExW(WINDOW_EX_STYLE(0), class, &HSTRING::from(text), WS_CHILD | WS_VISIBLE | WINDOW_STYLE(style), px(x), px(y), px(w), px(h), Some(window), Some(HMENU(id as _)), Some(module.into()), None)?;
            SendMessageW(c, WM_SETFONT, Some(WPARAM(font.0 as usize)), Some(LPARAM(1)));
            Ok(c)
        };
        let center = SS_CENTER.0 | SS_NOPREFIX.0;
        put(w!("STATIC"), card.title, center, (20, 154, 360, 38), 0, big)?;
        LINE.set(put(w!("STATIC"), card.line, center, (24, 198, 352, 62), 5, plain)?);
        // The box and its words stand in the middle together.
        let dc = GetDC(Some(window));
        let old = SelectObject(dc, plain.into());
        let mut size = SIZE::default();
        let _ = GetTextExtentPoint32W(dc, &card.choice.encode_utf16().collect::<Vec<_>>(), &mut size);
        SelectObject(dc, old);
        ReleaseDC(Some(window), dc);
        let words = (size.cx as f32 / scale).ceil() as i32 + 2;
        let left = (400 - words - 26) / 2;
        let check = put(w!("BUTTON"), card.choice, BS_AUTOCHECKBOX as u32 | WS_TABSTOP.0, (left, 268, 18, 20), BOX, plain)?;
        darken(check);
        if card.chosen { SendMessageW(check, BM_SETCHECK, Some(WPARAM(1)), None); }
        put(w!("STATIC"), card.choice, SS_NOTIFY.0 | SS_NOPREFIX.0, (left + 26, 268, words, 22), BOX_TEXT, plain)?;
        let go = put(w!("BUTTON"), card.main, BS_OWNERDRAW as u32 | WS_TABSTOP.0, (50, 306, 300, 46), GO, strong)?;
        let _ = SetWindowSubclass(go, Some(button), 1, 0);
        if let Some(other) = card.other {
            let no = put(w!("BUTTON"), other, BS_OWNERDRAW as u32 | WS_TABSTOP.0, (50, 362, 300, 46), NO, strong)?;
            let _ = SetWindowSubclass(no, Some(button), 1, 0);
        } else { put(w!("STATIC"), &card.foot, center, (20, 370, 360, 20), 6, small)?; }
        let _ = SetFocus(Some(go));
        let _ = ShowWindow(window, SW_SHOWNORMAL);
        let _ = SetForegroundWindow(window);

        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            if !IsDialogMessageW(window, &m).as_bool() { let _ = TranslateMessage(&m); DispatchMessageW(&m); }
        }
        for f in [big, plain, strong, small] { let _ = DeleteObject(f.into()); }
    }
    Ok(())
}

fn act(window: HWND) {
    let checked = unsafe { SendDlgItemMessageW(window, BOX, BM_GETCHECK, WPARAM(0), LPARAM(0)) }.0 == 1;
    if !INSTALLS.get() {
        CHOSEN.set(Some(checked));
        let _ = unsafe { DestroyWindow(window) };
        return;
    }
    set(window, GO, t("Installation…", "Installing…"), false);
    let to = window.0 as isize;
    std::thread::spawn(move || {
        let problem = crate::install().err().map(|e| Box::into_raw(Box::new(e.to_string())) as isize).unwrap_or(0);
        let _ = unsafe { PostMessageW(Some(HWND(to as _)), DONE, WPARAM(checked as usize), LPARAM(problem)) };
    });
}

fn set(window: HWND, id: i32, text: &str, enabled: bool) {
    unsafe {
        let _ = SetDlgItemTextW(window, id, &HSTRING::from(text));
        for id in [id, BOX] { if let Ok(c) = GetDlgItem(Some(window), id) { let _ = EnableWindow(c, enabled); let _ = InvalidateRect(Some(c), None, true); } }
    }
}

/// Lights up under the mouse.
unsafe extern "system" fn button(c: HWND, message: u32, w: WPARAM, l: LPARAM, _: usize, _: usize) -> LRESULT {
    unsafe {
        match message {
            WM_MOUSEMOVE if HOT.get() != c.0 as isize => {
                HOT.set(c.0 as isize);
                let _ = TrackMouseEvent(&mut TRACKMOUSEEVENT { cbSize: size_of::<TRACKMOUSEEVENT>() as u32, dwFlags: TME_LEAVE, hwndTrack: c, dwHoverTime: 0 });
                let _ = InvalidateRect(Some(c), None, false);
            }
            WM_MOUSELEAVE => { HOT.set(0); let _ = InvalidateRect(Some(c), None, false); }
            WM_SETCURSOR => { if let Ok(hand) = LoadCursorW(None, IDC_HAND) { SetCursor(Some(hand)); return LRESULT(1) } }
            _ => {}
        }
        DefSubclassProc(c, message, w, l)
    }
}

unsafe fn paint_button(d: &DRAWITEMSTRUCT) {
    unsafe {
        let (w, h) = (d.rcItem.right as f32, d.rcItem.bottom as f32);
        let scale = h / 46.0;
        let main = d.CtlID == GO as u32;
        let (hot, off, down, focus) = (HOT.get() == d.hwndItem.0 as isize, d.itemState.0 & ODS_DISABLED.0 != 0, d.itemState.0 & ODS_SELECTED.0 != 0, d.itemState.0 & ODS_FOCUS.0 != 0 && d.itemState.0 & ODS_NOFOCUSRECT.0 == 0);
        let g = Canvas::on(d.hDC);
        g.clear(0xFF000000);
        let (edge, r) = (3.0 * scale, 11.0 * scale);
        if focus { g.round(0xFF8A8A93, (0.0, 0.0, w, h), r + edge); g.round(0xFF000000, (edge / 2.0, edge / 2.0, w - edge, h - edge), r + edge / 2.0) }
        let color = match (main, off, down, hot) { (true, true, ..) => 0xFF6A6A72, (true, _, true, _) => 0xFFD0D0D4, (true, _, _, true) => 0xFFFFFFFF, (true, ..) => FRONT, (_, _, true, _) => 0xFF333338, (_, _, _, true) => 0xFF29292D, _ => 0xFF1B1B1E };
        g.round(color, (edge, edge, w - edge * 2.0, h - edge * 2.0), r);
        let mut text = [0u16; 64];
        let n = GetWindowTextW(d.hwndItem, &mut text);
        g.text(&String::from_utf16_lossy(&text[..n as usize]), 15.0 * scale, true, if main { 0xFF000000 } else { FRONT }, (0.0, 0.0, w, h));
    }
}

extern "system" fn told(window: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    unsafe {
        match message {
            WM_PAINT => {
                let mut p = PAINTSTRUCT::default();
                let dc = BeginPaint(window, &mut p);
                let scale = GetDpiForWindow(window) as f32 / 96.0;
                let size = (112.0 * scale) as i32;
                LOGO.with(|logo| Canvas::on(dc).picture(logo, ((400.0 * scale) as i32 - size) / 2, (30.0 * scale) as i32, size));
                let _ = EndPaint(window, &p);
                return LRESULT(0);
            }
            WM_CTLCOLORSTATIC | WM_CTLCOLORBTN => {
                let (dc, c) = (HDC(w.0 as _), HWND(l.0 as _));
                let color = match GetDlgCtrlID(c) { 5 => 0xA39B9B, 6 => 0x797171, _ => 0xF5F4F4 };
                SetTextColor(dc, COLORREF(color));
                SetBkColor(dc, COLORREF(0));
                return LRESULT(GetStockObject(BLACK_BRUSH).0 as isize);
            }
            WM_DRAWITEM => { paint_button(&*(l.0 as *const DRAWITEMSTRUCT)); return LRESULT(1) }
            WM_COMMAND => {
                match (w.0 & 0xffff) as i32 {
                    GO => if GetDlgItem(Some(window), GO).is_ok_and(|b| IsWindowEnabled(b).as_bool()) { act(window) },
                    NO => { let _ = PostMessageW(Some(window), WM_CLOSE, WPARAM(0), LPARAM(0)); }
                    BOX_TEXT => { SendDlgItemMessageW(window, BOX, BM_CLICK, WPARAM(0), LPARAM(0)); }
                    _ => {}
                }
                return LRESULT(0);
            }
            DONE => {
                let problem = if l.0 != 0 { Some(*Box::from_raw(l.0 as *mut String)) } else { crate::write_links(w.0 != 0).map_err(|e| e.message()).err().or_else(|| crate::start().err().map(|e| e.to_string())) };
                match problem {
                    None => { let _ = DestroyWindow(window); }
                    Some(why) => {
                        let _ = SetWindowTextW(LINE.get(), &HSTRING::from(why));
                        set(window, GO, t("Réessayer", "Try again"), true);
                    }
                }
                return LRESULT(0);
            }
            // Not in the middle of the work.
            WM_CLOSE if GetDlgItem(Some(window), GO).is_ok_and(|b| !IsWindowEnabled(b).as_bool()) => return LRESULT(0),
            WM_DESTROY => { PostQuitMessage(0); return LRESULT(0) }
            _ => {}
        }
        DefWindowProcW(window, message, w, l)
    }
}
