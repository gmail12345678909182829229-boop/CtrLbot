#![windows_subsystem = "windows"]
mod choices;
mod glass;
mod http;
mod mark;
mod notices;
mod site;
mod startup;
mod updater;
mod window;

use ctrlbot::*;
use std::{env, time::Duration};
use webview2_com::Microsoft::Web::WebView2::Win32::GetAvailableCoreWebView2BrowserVersionString;
use windows::{Win32::{System::{Com::*, Threading::*}, UI::{Shell::SetCurrentProcessExplicitAppUserModelID, WindowsAndMessaging::*}}, core::*};

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut only = only_one();
    // Started again by the app itself: the one before is closing.
    for _ in 0..100 {
        if only.is_some() || !args.iter().any(|a| a == "--again") { break }
        std::thread::sleep(Duration::from_millis(100));
        only = only_one();
    }
    let Some(only) = only else {
        // Already open: bring that window forward.
        unsafe { let _ = AllowSetForegroundWindow(ASFW_ANY); }
        if let Ok(show) = show_signal() { let _ = unsafe { SetEvent(show.0) }; }
        return;
    };
    unsafe {
        if !STORE { let _ = SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(APP_ID)); }
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }
    draw::start();

    let mut found = PWSTR::null();
    if unsafe { GetAvailableCoreWebView2BrowserVersionString(None, &mut found) }.is_err() || found.is_null() {
        let go = say(t("Il manque un composant gratuit de Microsoft : WebView2. Ouvrir la page de téléchargement de Microsoft ?", "A free Microsoft component is missing: WebView2. Open Microsoft’s download page?"), MB_YESNO | MB_ICONINFORMATION);
        if go == IDYES { open_outside("https://go.microsoft.com/fwlink/p/?LinkId=2124703") }
        return;
    }
    if let Err(problem) = window::run(args.iter().any(|a| a == "--hidden") || startup::opened_by_windows()) {
        say(&format!("{}{}", t("CtrLbot n’a pas pu démarrer : ", "CtrLbot could not start: "), problem.message()), MB_ICONERROR);
    }
    drop(only);
    if window::again() { let _ = env::current_exe().and_then(|me| std::process::Command::new(me).arg("--again").spawn()); }
}
