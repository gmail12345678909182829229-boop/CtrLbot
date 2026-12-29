//! The window of CtrLbot and the page inside it.
use crate::{choices::Choices, glass as panes, mark, notices, site, startup, updater};
use ctrlbot::*;
use serde_json::{Value, json};
use std::cell::{Cell, OnceCell, RefCell};
use std::sync::atomic::{AtomicIsize, Ordering::Relaxed};
use webview2_com::{
    AddScriptToExecuteOnDocumentCreatedCompletedHandler, ContainsFullScreenElementChangedEventHandler, ContextMenuRequestedEventHandler, CoreWebView2EnvironmentOptions, CreateCoreWebView2ControllerCompletedHandler,
    CreateCoreWebView2EnvironmentCompletedHandler, DocumentTitleChangedEventHandler, Microsoft::Web::WebView2::Win32::*, NavigationStartingEventHandler, NewWindowRequestedEventHandler, PermissionRequestedEventHandler,
    ProcessFailedEventHandler, WebMessageReceivedEventHandler,
};
use windows::{
    Win32::{Foundation::*, Graphics::{Dwm::*, Gdi::*}, System::{Com::CoTaskMemFree, LibraryLoader::{GetModuleHandleW, GetProcAddress, LoadLibraryW}, Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW}, Threading::*}, UI::{HiDpi::GetDpiForWindow, Input::KeyboardAndMouse::{ReleaseCapture, SetFocus}, WindowsAndMessaging::*}},
    core::*,
};

/// Not in the library yet.
const PERSISTENT_STORAGE: COREWEBVIEW2_PERMISSION_KIND = COREWEBVIEW2_PERMISSION_KIND(13);
const TASK: u32 = WM_APP + 1;
type Task = Box<dyn FnOnce() + Send>;

/// The window, for the other threads.
static WINDOW: AtomicIsize = AtomicIsize::new(0);

/// Runs something on the thread of the window.
pub fn post(task: impl FnOnce() + Send + 'static) {
    let window = HWND(WINDOW.load(Relaxed) as _);
    let boxed: *mut Task = Box::into_raw(Box::new(Box::new(task)));
    if unsafe { PostMessageW(Some(window), TASK, WPARAM(boxed as usize), LPARAM(0)) }.is_err() { drop(unsafe { Box::from_raw(boxed) }) }
}

pub fn text_of(read: impl FnOnce(*mut PWSTR) -> Result<()>) -> String {
    let mut p = PWSTR::null();
    if read(&mut p).is_err() || p.is_null() { return String::new() }
    unsafe {
        let text = String::from_utf16_lossy(p.as_wide());
        CoTaskMemFree(Some(p.0 as _));
        text
    }
}

#[derive(Default)]
struct App {
    window: Cell<HWND>,
    /// The page lives in a window of its own inside: WebView2 gave it the full screen, and refused it to the main window.
    host: Cell<HWND>,
    /// Behind it, the glass.
    under: Cell<HWND>,
    controller: OnceCell<ICoreWebView2Controller>,
    core: OnceCell<ICoreWebView2>,
    choices: OnceCell<Choices>,
    script: RefCell<String>,
    waiting: Cell<i64>,
    quitting: Cell<bool>,
    again: Cell<bool>,
    updating: Cell<bool>,
    /// Whether the page floats over the desktop, without a frame.
    glass: Cell<bool>,
    /// How the window was before the page took the whole screen.
    before: Cell<Option<WINDOWPLACEMENT>>,
    taskbar_new: Cell<u32>,
    button_ready: Cell<u32>,
}
thread_local! { static APP: &'static App = Box::leak(Box::default()); }
fn app() -> &'static App { APP.with(|a| *a) }

pub fn again() -> bool { app().again.get() }

pub fn run(hidden: bool) -> Result<()> {
    let a = app();
    let choices = a.choices.get_or_init(Choices::read);
    unsafe {
        let module = GetModuleHandleW(None)?;
        a.taskbar_new.set(RegisterWindowMessageW(w!("TaskbarCreated")));
        a.button_ready.set(RegisterWindowMessageW(w!("TaskbarButtonCreated")));
        dark_menus();
        RegisterClassExW(&WNDCLASSEXW {
            cbSize: size_of::<WNDCLASSEXW>() as u32, lpfnWndProc: Some(told), hInstance: module.into(), lpszClassName: w!("CtrLbot"),
            hIcon: mark::icon(GetSystemMetrics(SM_CXICON)), hIconSm: mark::icon(GetSystemMetrics(SM_CXSMICON)), hCursor: LoadCursorW(None, IDC_ARROW)?, hbrBackground: HBRUSH(GetStockObject(BLACK_BRUSH).0), ..Default::default()
        });
        let r = place(choices);
        let window = CreateWindowExW(if can_be_glass() { WS_EX_NOREDIRECTIONBITMAP } else { WINDOW_EX_STYLE(0) }, w!("CtrLbot"), &HSTRING::from(NAME), WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN, r.left, r.top, r.right - r.left, r.bottom - r.top, None, None, Some(module.into()), None)?;
        a.window.set(window);
        RegisterClassExW(&WNDCLASSEXW { cbSize: size_of::<WNDCLASSEXW>() as u32, lpfnWndProc: Some(inner), hInstance: module.into(), lpszClassName: w!("CtrLbotPage"), hbrBackground: HBRUSH(GetStockObject(BLACK_BRUSH).0), ..Default::default() });
        a.host.set(CreateWindowExW(if can_be_glass() { WS_EX_NOREDIRECTIONBITMAP } else { WINDOW_EX_STYLE(0) }, w!("CtrLbotPage"), None, WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN, 0, 0, 10, 10, Some(window), None, Some(module.into()), None)?);
        WINDOW.store(window.0 as isize, Relaxed);
        if can_be_glass() {
            // The panes are drawn by a window of their own, under the page.
            a.under.set(CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP, w!("CtrLbotPage"), None, WS_CHILD | WS_VISIBLE | WS_DISABLED, 0, 0, 10, 10, Some(window), None, Some(module.into()), None)?);
            let _ = SetWindowPos(a.under.get(), Some(HWND_BOTTOM), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            a.glass.set(panes::start(window, a.under.get()));
        }
        frame_look(window);
        mark::tray(window, 0);
        listen(show_signal()?, reveal);
        listen(quit_signal()?, leave);
        let _ = register_name();
        load()?;
        if !hidden { let _ = ShowWindow(window, if choices.maximized() { SW_SHOWMAXIMIZED } else { SW_SHOWNORMAL }); }

        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&m);
            DispatchMessageW(&m);
        }
        mark::no_tray(window);
    }
    Ok(())
}

/// Dark menu next to the clock, on the versions of Windows that have it.
unsafe fn dark_menus() {
    unsafe {
        let Ok(theme) = LoadLibraryW(w!("uxtheme.dll")) else { return };
        if let Some(prefer) = GetProcAddress(theme, PCSTR(135 as _)) {
            let force_dark = 2;
            std::mem::transmute::<unsafe extern "system" fn() -> isize, unsafe extern "system" fn(i32) -> i32>(prefer)(force_dark);
        }
    }
}

/// Waits for a sign from another program.
fn listen(signal: Handle, act: fn()) {
    std::thread::spawn(move || {
        let signal = signal;
        while unsafe { WaitForSingleObject(signal.0, INFINITE) } == WAIT_OBJECT_0 { post(act) }
    });
}

/// Where it was the last time, unless that screen is gone.
unsafe fn place(choices: &Choices) -> RECT {
    unsafe {
        if let Some(r) = choices.bounds().filter(|r| r.right - r.left >= 300 && r.bottom - r.top >= 200) {
            let mut screen = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
            let _ = GetMonitorInfoW(MonitorFromRect(&r, MONITOR_DEFAULTTONEAREST), &mut screen);
            let s = screen.rcWork;
            if r.right.min(s.right) - r.left.max(s.left) > 120 && r.top >= s.top - 20 && r.top < s.bottom - 60 { return r }
        }
        let mut s = RECT::default();
        let _ = SystemParametersInfoW(SPI_GETWORKAREA, 0, Some((&raw mut s).cast()), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0));
        let (w, h) = (s.right - s.left, s.bottom - s.top);
        let (own_w, own_h) = ((w * 9 / 10).min(1500), (h * 9 / 10).min(940));
        let (x, y) = (s.left + (w - own_w) / 2, s.top + (h - own_h) / 2);
        RECT { left: x, top: y, right: x + own_w, bottom: y + own_h }
    }
}

fn ours(address: &str) -> bool { address.strip_prefix(ORIGIN).is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '?', '#'])) }

/// Links open in the browser of the user, never in here.
fn outside(address: &str) {
    if address.starts_with("https://") || address.starts_with("http://") { open_outside(address) }
}

fn load() -> Result<()> {
    let language = unsafe { let mut name = [0u16; 85]; let n = windows::Win32::Globalization::GetUserDefaultLocaleName(&mut name); String::from_utf16_lossy(&name[..(n as usize).saturating_sub(1)]) };
    let options = CoreWebView2EnvironmentOptions::default();
    unsafe {
        // The bot has to stay connected, and to ring, while the window is hidden.
        options.set_additional_browser_arguments("--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --autoplay-policy=no-user-gesture-required".into());
        options.set_language(language);
    }
    let options: ICoreWebView2EnvironmentOptions = options.into();
    let done = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(|status, environment| {
        if let Err(problem) = status.and_then(|_| environment.ok_or_else(Error::empty)).and_then(open_page) { broken(&problem.message()) }
        Ok(())
    }));
    unsafe { CreateCoreWebView2EnvironmentWithOptions(None, &HSTRING::from(data_dir().as_path()), &options, &done) }
}

fn open_page(environment: ICoreWebView2Environment) -> Result<()> {
    let made = environment.clone();
    let done = CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |status, controller| {
        match status.and_then(|_| controller.ok_or_else(Error::empty)) {
            Ok(c) => if let Err(problem) = furnish(c, made) { broken(&problem.to_string()) },
            Err(problem) => broken(&problem.message()),
        }
        Ok(())
    }));
    unsafe { environment.CreateCoreWebView2Controller(app().host.get(), &done) }
}

fn broken(why: &str) {
    say(&format!("{}{why}", t("CtrLbot n’a pas pu démarrer : ", "CtrLbot could not start: ")), MB_ICONERROR);
    leave();
}

fn furnish(controller: ICoreWebView2Controller, environment: ICoreWebView2Environment) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let a = app();
    unsafe {
        let core = controller.CoreWebView2()?;
        let token = &mut 0;
        controller.cast::<ICoreWebView2Controller2>()?.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR { A: if a.glass.get() { 0 } else { 255 }, R: 0, G: 0, B: 0 })?;
        let s: ICoreWebView2Settings6 = core.Settings()?.cast()?;
        s.SetAreDevToolsEnabled(false)?;
        s.SetIsStatusBarEnabled(false)?;
        s.SetIsBuiltInErrorPageEnabled(false)?;
        s.SetIsGeneralAutofillEnabled(false)?;
        s.SetIsPasswordAutosaveEnabled(false)?;
        s.SetIsSwipeNavigationEnabled(false)?;
        s.SetAreHostObjectsAllowed(false)?;

        core.add_NavigationStarting(&NavigationStartingEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            let to = text_of(|p| args.Uri(p));
            if !ours(&to) { args.SetCancel(true)?; outside(&to) } else { full_screen(false) }
            Ok(())
        })), token)?;
        core.add_NewWindowRequested(&NewWindowRequestedEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            args.SetHandled(true)?;
            outside(&text_of(|p| args.Uri(p)));
            Ok(())
        })), token)?;
        core.add_PermissionRequested(&PermissionRequestedEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut kind = Default::default();
            args.PermissionKind(&mut kind)?;
            // The microphone is only opened by the "Join voice" button of CtrLbot.
            // The storage is what the user keeps in CtrLbot.
            if !ours(&text_of(|p| args.Uri(p))) { args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)? } else if kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE || kind == PERSISTENT_STORAGE { args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)? }
            Ok(())
        })), token)?;
        core.cast::<ICoreWebView2_11>()?.add_ContextMenuRequested(&ContextMenuRequestedEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            let useful = ["undo", "redo", "cut", "copy", "paste", "selectall", "spellcheck", "saveimageas"];
            let items = args.MenuItems()?;
            let mut n = 0;
            items.Count(&mut n)?;
            for i in (0..n).rev() {
                let item = items.GetValueAtIndex(i)?;
                let mut kind = Default::default();
                item.Kind(&mut kind)?;
                let name = text_of(|p| item.Name(p)).to_lowercase();
                if kind == COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_SEPARATOR || !useful.iter().any(|u| name.starts_with(u)) { items.RemoveValueAtIndex(i)? }
            }
            items.Count(&mut n)?;
            if n == 0 { args.SetHandled(true)? }
            Ok(())
        })), token)?;
        core.add_WebMessageReceived(&WebMessageReceivedEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            if !ours(&text_of(|p| args.Source(p))) { return Ok(()) }
            if let Ok(m) = serde_json::from_str(&text_of(|p| args.WebMessageAsJson(p))) { heard(&m) }
            Ok(())
        })), token)?;
        core.add_DocumentTitleChanged(&DocumentTitleChangedEventHandler::create(Box::new(|core, _| {
            let title = core.map(|c| text_of(|p| c.DocumentTitle(p))).unwrap_or_default();
            let _ = SetWindowTextW(app().window.get(), &HSTRING::from(if title.is_empty() || title.contains("://") { NAME } else { &title }));
            Ok(())
        })), token)?;
        core.add_ContainsFullScreenElementChanged(&ContainsFullScreenElementChangedEventHandler::create(Box::new(|core, _| {
            let mut on = BOOL(0);
            if let Some(core) = core { core.ContainsFullScreenElement(&mut on)? }
            full_screen(on.as_bool());
            Ok(())
        })), token)?;
        core.add_ProcessFailed(&ProcessFailedEventHandler::create(Box::new(|core, args| {
            let mut kind = Default::default();
            if let Some(args) = args { args.ProcessFailedKind(&mut kind)? }
            if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED { if let Some(core) = core { core.Reload()? } }
            else if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED && !app().quitting.get() { app().again.set(true); post(leave) }
            Ok(())
        })), token)?;
        site::serve(&core, environment)?;

        let _ = a.controller.set(controller);
        let _ = a.core.set(core);
        fit();
        let _ = a.controller.get().unwrap().SetIsVisible(IsWindowVisible(a.window.get()).as_bool());
        introduce(true);
    }
    Ok(())
}

/// Lets the page know which window it runs in. `first`: then opens it.
fn introduce(first: bool) {
    let (a, Some(core)) = (app(), app().core.get()) else { return };
    let choices = a.choices.get().unwrap();
    let old = a.script.take();
    if !old.is_empty() { let _ = unsafe { core.RemoveScriptToExecuteOnDocumentCreated(&HSTRING::from(old)) }; }
    let state = json!({ "version": VERSION, "startup": startup::on(), "tray": choices.tray(), "updates": !UPDATES.is_empty(), "store": STORE, "glass": can_be_glass() });
    let script = format!("if (window === top && location.origin === {}) window.ctrlbotPC = Object.freeze({state})", json!(ORIGIN));
    let done = AddScriptToExecuteOnDocumentCreatedCompletedHandler::create(Box::new(move |_, id| {
        app().script.replace(id);
        if first && let Some(core) = app().core.get() { unsafe { core.Navigate(&HSTRING::from(format!("{ORIGIN}/")))? } }
        Ok(())
    }));
    let _ = unsafe { core.AddScriptToExecuteOnDocumentCreated(&HSTRING::from(script), &done) };
}

fn tell(message: Value) {
    if let Some(core) = app().core.get() { let _ = unsafe { core.PostWebMessageAsJson(&HSTRING::from(message.to_string())) }; }
}

/// Shows what a notification was about.
pub fn open(id: String) {
    reveal();
    tell(json!({ "open": id }));
}

/// What the page asks for.
fn heard(m: &Value) {
    let a = app();
    let choices = a.choices.get().unwrap();
    let text = |key: &str| m[key].as_str().unwrap_or("").to_string();
    match m["do"].as_str().unwrap_or("") {
        "notify" => notices::show(text("id"), text("title"), text("body"), text("icon")),
        "clear" => notices::clear(&text("id")),
        "badge" => { a.waiting.set(m["n"].as_i64().unwrap_or(0)); mark_all() }
        "set" => {
            if let Some(on) = m["startup"].as_bool() { startup::set(on) }
            if let Some(on) = m["tray"].as_bool() { choices.set_tray(on) }
            introduce(false);
        }
        "glass" => glass(m["on"].as_bool().unwrap_or(false)),
        "panes" => if a.glass.get() {
            let list: Vec<[f32; 5]> = m["list"].as_array().into_iter().flatten().take(40).map(|p| std::array::from_fn(|i| p[i].as_f64().unwrap_or(0.0) as f32)).collect();
            panes::panes(list, m["blur"].as_f64().unwrap_or(0.0) as f32, m["scale"].as_f64().unwrap_or(1.0) as f32);
        },
        "window" => window_does(m),
        "full" => full_screen(m["on"].as_bool().unwrap_or(false)),
        "update" => if !a.updating.replace(true) {
            std::thread::spawn(|| {
                let going = updater::run();
                post(move || { app().updating.set(false); if going { leave() } else { tell(json!({ "updateFailed": true })) } });
            });
        },
        _ => {}
    }
}

fn mark_all() {
    let a = app();
    if unsafe { IsWindowVisible(a.window.get()) }.as_bool() { mark::badge(a.window.get(), a.waiting.get()) }
    mark::tray(a.window.get(), a.waiting.get());
}

/// The page fills the window.
fn fit() {
    let (a, Some(c)) = (app(), app().controller.get()) else { return };
    let mut r = RECT::default();
    unsafe {
        let _ = GetClientRect(a.window.get(), &mut r);
        if r.right > 0 { for w in [a.under.get(), a.host.get()] { if !w.is_invalid() { let _ = MoveWindow(w, 0, 0, r.right, r.bottom, true); } } let _ = c.SetBounds(r); }
    }
}

fn reveal() {
    let (a, w) = (app(), app().window.get());
    let maximized = a.choices.get().is_some_and(Choices::maximized);
    unsafe {
        if !IsWindowVisible(w).as_bool() { let _ = ShowWindow(w, if maximized { SW_SHOWMAXIMIZED } else { SW_SHOW }); }
        if IsIconic(w).as_bool() { let _ = ShowWindow(w, SW_RESTORE); }
        let _ = SetForegroundWindow(w);
        let _ = BringWindowToTop(w);
    }
}

/// The page can float without a frame from Windows 11 on.
fn can_be_glass() -> bool {
    static BUILD: std::sync::LazyLock<u32> = std::sync::LazyLock::new(|| unsafe {
        let (mut text, mut size) = ([0u16; 16], 32);
        let _ = RegGetValueW(HKEY_LOCAL_MACHINE, w!("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion"), w!("CurrentBuildNumber"), RRF_RT_REG_SZ, None, Some(text.as_mut_ptr().cast()), Some(&mut size));
        String::from_utf16_lossy(&text).trim_end_matches('\0').parse().unwrap_or(0)
    });
    *BUILD >= 22000
}

/// On: no frame at all, the page is separate panes over the desktop. Off: an ordinary black window.
fn glass(on: bool) {
    let a = app();
    let on = on && can_be_glass();
    if a.glass.replace(on) == on { return }
    let alpha = if on { 0 } else { 255 };
    if let Some(c) = a.controller.get().and_then(|c| c.cast::<ICoreWebView2Controller2>().ok()) { let _ = unsafe { c.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR { A: alpha, R: 0, G: 0, B: 0 }) }; }
    if !on { panes::panes(Vec::new(), 0.0, 1.0) }
    frame_look(a.window.get());
}

fn frame_look(w: HWND) {
    let on = app().glass.get();
    blacken(w);
    unsafe {
        if can_be_glass() {
            let set = |what, value: i32| { let _ = DwmSetWindowAttribute(w, what, (&raw const value).cast(), 4); };
            set(DWMWA_NCRENDERING_POLICY, if on { DWMNCRP_DISABLED.0 } else { DWMNCRP_USEWINDOWSTYLE.0 });
            set(DWMWA_WINDOW_CORNER_PREFERENCE, if on { DWMWCP_DONOTROUND.0 } else { DWMWCP_DEFAULT.0 });
            if on { set(DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE as i32) }
        }
        let _ = SetWindowPos(w, None, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
    }
    fit();
}

/// What the title bar and the frame do in an ordinary window.
fn window_does(m: &Value) {
    let w = app().window.get();
    let hold = |part: u32| unsafe {
        let mut at = POINT::default();
        let _ = GetCursorPos(&mut at);
        let _ = ReleaseCapture();
        let _ = PostMessageW(Some(w), WM_NCLBUTTONDOWN, WPARAM(part as usize), LPARAM(((at.y as u16 as isize) << 16) | at.x as u16 as isize));
    };
    unsafe {
        match m["what"].as_str().unwrap_or("") {
            "min" => { let _ = ShowWindow(w, SW_MINIMIZE); }
            "max" => { let _ = ShowWindow(w, if IsZoomed(w).as_bool() { SW_RESTORE } else { SW_MAXIMIZE }); }
            "close" => { let _ = PostMessageW(Some(w), WM_CLOSE, WPARAM(0), LPARAM(0)); }
            "drag" => hold(HTCAPTION),
            "size" => {
                let edge = m["edge"].as_u64().unwrap_or(0) as u32;
                if (HTLEFT..=HTBOTTOMRIGHT).contains(&edge) && !IsZoomed(w).as_bool() { hold(edge) }
            }
            _ => {}
        }
    }
}

fn full_screen(on: bool) {
    let (a, w) = (app(), app().window.get());
    unsafe {
        let style = GetWindowLongPtrW(w, GWL_STYLE);
        let frame = WS_OVERLAPPEDWINDOW.0 as isize;
        if on && a.before.get().is_none() {
            let mut p = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
            let _ = GetWindowPlacement(w, &mut p);
            a.before.set(Some(p));
            let mut screen = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
            let _ = GetMonitorInfoW(MonitorFromWindow(w, MONITOR_DEFAULTTONEAREST), &mut screen);
            let s = screen.rcMonitor;
            SetWindowLongPtrW(w, GWL_STYLE, style & !frame);
            let _ = SetWindowPos(w, Some(HWND_TOP), s.left, s.top, s.right - s.left, s.bottom - s.top, SWP_FRAMECHANGED | SWP_NOOWNERZORDER);
        } else if !on && let Some(p) = a.before.take() {
            SetWindowLongPtrW(w, GWL_STYLE, style | frame);
            let _ = SetWindowPlacement(w, &p);
            let _ = SetWindowPos(w, None, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER);
            frame_look(w);
        }
    }
}

/// Remembers where the window is.
fn remember() {
    let (a, w) = (app(), app().window.get());
    unsafe {
        if a.before.get().is_some() || !IsWindowVisible(w).as_bool() { return }
        let mut p = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
        if GetWindowPlacement(w, &mut p).is_err() { return }
        let choices = a.choices.get().unwrap();
        let small = IsIconic(w).as_bool();
        let maximized = if small { p.flags.contains(WPF_RESTORETOMAXIMIZED) } else { IsZoomed(w).as_bool() };
        choices.set_maximized(maximized);
        let mut r = p.rcNormalPosition;
        // That one is counted from the work area, not from the corner of the screen.
        let mut screen = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(MonitorFromRect(&r, MONITOR_DEFAULTTOPRIMARY), &mut screen);
        let (x, y) = (screen.rcWork.left - screen.rcMonitor.left, screen.rcWork.top - screen.rcMonitor.top);
        r = RECT { left: r.left + x, right: r.right + x, top: r.top + y, bottom: r.bottom + y };
        if !small && !maximized { let _ = GetWindowRect(w, &mut r); }
        choices.set_bounds(r);
    }
}

fn leave() {
    app().quitting.set(true);
    let _ = unsafe { SendMessageW(app().window.get(), WM_CLOSE, None, None) };
}

fn close() {
    let (a, w) = (app(), app().window.get());
    let choices = a.choices.get().unwrap();
    remember();
    if a.quitting.get() || !choices.tray() {
        a.quitting.set(true);
        if let Some(c) = a.controller.get() { let _ = unsafe { c.Close() }; }
        let _ = unsafe { DestroyWindow(w) };
        return;
    }
    let _ = unsafe { ShowWindow(w, SW_HIDE) };
    if !choices.tray_explained() {
        choices.explain_tray();
        notices::show("ctrlbot".into(), t("CtrLbot reste ouvert ici", "CtrLbot stays open here").into(), t("Ton bot reste connecté. Pour fermer vraiment : clic droit sur l’icône près de l’horloge, puis Quitter.", "Your bot stays connected. To really close it: right-click the icon next to the clock, then Quit.").into(), String::new());
    }
}

extern "system" fn inner(window: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT { unsafe { DefWindowProcW(window, message, w, l) } }

extern "system" fn told(window: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    let a = app();
    unsafe {
        match message {
            TASK => { (Box::from_raw(w.0 as *mut Task))(); return LRESULT(0) }
            mark::TRAY => {
                match l.0 as u32 & 0xffff {
                    WM_LBUTTONUP => reveal(),
                    WM_RBUTTONUP | WM_CONTEXTMENU => match mark::menu(window) { 1 => reveal(), 2 => leave(), _ => {} },
                    _ => {}
                }
                return LRESULT(0);
            }
            // Without a frame, the page takes the whole window; once maximized, the whole work area.
            WM_NCCALCSIZE if a.glass.get() && w.0 != 0 => {
                if IsZoomed(window).as_bool() {
                    let mut screen = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
                    if GetMonitorInfoW(MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST), &mut screen).as_bool() { (*(l.0 as *mut NCCALCSIZE_PARAMS)).rgrc[0] = screen.rcWork }
                }
                return LRESULT(0);
            }
            WM_NCACTIVATE if a.glass.get() => return DefWindowProcW(window, message, w, LPARAM(-1)),
            WM_NCPAINT if a.glass.get() => return LRESULT(0),
            WM_SIZE => {
                fit();
                if w.0 as u32 != SIZE_MINIMIZED { tell(json!({ "large": w.0 as u32 == SIZE_MAXIMIZED })) }
                return LRESULT(0);
            }
            WM_MOVE | WM_MOVING => if let Some(c) = a.controller.get() { let _ = c.NotifyParentWindowPositionChanged(); },
            WM_SHOWWINDOW => {
                if let Some(c) = a.controller.get() { let _ = c.SetIsVisible(w.0 != 0); }
            }
            WM_ACTIVATE if w.0 & 0xffff != 0 && w.0 >> 16 == 0 => { let _ = SetFocus(Some(window)); return LRESULT(0) }
            WM_SETFOCUS => { if let Some(c) = a.controller.get() { let _ = c.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC); } return LRESULT(0) }
            WM_GETMINMAXINFO => {
                let scale = GetDpiForWindow(window).max(96) as i32;
                (*(l.0 as *mut MINMAXINFO)).ptMinTrackSize = POINT { x: 420 * scale / 96, y: 520 * scale / 96 };
                return LRESULT(0);
            }
            WM_DPICHANGED => {
                let r = &*(l.0 as *const RECT);
                let _ = SetWindowPos(window, None, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE);
                return LRESULT(0);
            }
            WM_CLOSE => { close(); return LRESULT(0) }
            WM_ENDSESSION if w.0 != 0 => { a.quitting.set(true); close(); return LRESULT(0) }
            WM_DESTROY => { PostQuitMessage(0); return LRESULT(0) }
            // The clock area starts anew when the explorer of Windows does.
            _ if message == a.taskbar_new.get() && message != 0 => mark_all(),
            // The taskbar button is new after the window comes back.
            _ if message == a.button_ready.get() && message != 0 => if a.waiting.get() > 0 { mark::badge(window, a.waiting.get()) },
            _ => {}
        }
        DefWindowProcW(window, message, w, l)
    }
}
