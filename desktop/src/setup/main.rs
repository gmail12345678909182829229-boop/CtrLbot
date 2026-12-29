#![windows_subsystem = "windows"]
//! Installs, updates and removes CtrLbot. For this user only: no administrator rights.
mod screen;

use ctrlbot::*;
use std::{env, fs, io::{self, Cursor}, path::{Path, PathBuf}, process::Command, time::Duration};
use windows::{Win32::{Storage::EnhancedStorage::PKEY_AppUserModel_ID, System::Com::{StructuredStorage::PROPVARIANT, *}, UI::{Shell::{PropertiesSystem::IPropertyStore, *}, WindowsAndMessaging::*}}, core::*};

/// The app, packed by build.mjs.
static FILES: &[u8] = include_bytes!(env!("CTRLBOT_FILES"));
/// What the app was made of before it was written in Rust.
const OLD: [&str; 4] = ["CtrLbot.exe.config", "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll"];

type Done<T = ()> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

fn uninstall_key() -> String { format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\CtrLbot{SPACE}") }
fn remover() -> PathBuf { app_dir().join("Uninstall.exe") }
fn links() -> [PathBuf; 2] { [FOLDERID_Programs, FOLDERID_Desktop].map(|f| folder(&f).join(format!("CtrLbot{SPACE}.lnk"))) }

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let has = |what: &str| args.iter().any(|a| a == what);
    let quiet = has("--silent");
    let _ = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    draw::start();
    let done = if has("--update") {
        // The shortcuts stay as the user left them.
        install().and_then(|_| start())
    } else if has("--remove") {
        remove(has("--data"), quiet)
    } else if has("--uninstall") && quiet {
        hand_over(false, true)
    } else if has("--uninstall") {
        match screen::ask_remove() { Some(everything) => hand_over(everything, false), None => Ok(()) }
    } else if quiet {
        // For package managers such as WinGet: no window, and the shortcuts only the first time.
        let first = !exe().exists();
        install().and_then(|_| if first { Ok(write_links(true)?) } else { Ok(()) })
    } else {
        screen::install();
        Ok(())
    };
    if let Err(problem) = done {
        if !quiet { say(&problem.to_string(), MB_ICONERROR); }
        // A failed update must not leave the user without the app.
        if has("--update") && exe().exists() { let _ = start(); }
        std::process::exit(1);
    }
}

pub fn start() -> Done { Ok(Command::new(exe()).current_dir(app_dir()).spawn().map(|_| ())?) }

fn still_open() -> Done { Err(t("CtrLbot est encore ouvert. Ferme-le (clic droit sur l’icône près de l’horloge, puis Quitter) et réessaie.", "CtrLbot is still open. Close it (right-click the icon next to the clock, then Quit) and try again.").into()) }

pub fn install() -> Done {
    if !ask_to_quit(15) { return still_open() }
    let dir = app_dir();
    fs::create_dir_all(&dir)?;
    let mut zip = zip::ZipArchive::new(Cursor::new(FILES))?;
    let mut names = Vec::new();
    // Everything is unpacked before anything is replaced: a full disk cannot leave half an app.
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i)?;
        let name = Path::new(&*entry.name()?).file_name().ok_or("files.zip")?.to_string_lossy().into_owned();
        io::copy(&mut entry, &mut fs::File::create(dir.join(format!("{name}.new")))?)?;
        names.push(name);
    }
    for name in &names { patiently(|| fs::rename(dir.join(format!("{name}.new")), dir.join(name)))? }
    for old in OLD { let _ = fs::remove_file(dir.join(old)); }
    let me = env::current_exe()?;
    if me != remover() { patiently(|| fs::copy(&me, remover()).map(|_| ()))? }
    register_name()?;
    let key = uninstall_key();
    for (name, value) in [("DisplayName", NAME.to_string()), ("DisplayVersion", VERSION.into()), ("Publisher", NAME.into()), ("DisplayIcon", exe().display().to_string()), ("InstallLocation", dir.display().to_string()), ("UninstallString", format!("\"{}\" --uninstall", remover().display())), ("QuietUninstallString", format!("\"{}\" --uninstall --silent", remover().display()))] { reg_text(&key, name, &value)? }
    let size: u64 = fs::read_dir(&dir)?.flatten().filter_map(|f| f.metadata().ok()).map(|m| m.len()).sum();
    for (name, value) in [("EstimatedSize", (size / 1024) as u32), ("NoModify", 1), ("NoRepair", 1)] { reg_number(&key, name, value)? }
    Ok(())
}

/// The app may need a moment to let go of its files.
fn patiently(mut act: impl FnMut() -> io::Result<()>) -> io::Result<()> {
    let mut tries = 0;
    loop {
        match act() {
            Err(_) if tries < 60 => { tries += 1; std::thread::sleep(Duration::from_millis(200)) }
            done => return done,
        }
    }
}

pub fn write_links(desktop: bool) -> Result<()> {
    for link in &links()[..if desktop { 2 } else { 1 }] { shortcut(link)? }
    Ok(())
}

/// Writes a .lnk that carries the identity of the app, so that a pinned icon and the window are one button.
fn shortcut(link: &Path) -> Result<()> {
    unsafe {
        let shell: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let target = HSTRING::from(exe().as_path());
        shell.SetPath(&target)?;
        shell.SetWorkingDirectory(&HSTRING::from(app_dir().as_path()))?;
        shell.SetIconLocation(&target, 0)?;
        shell.SetDescription(&HSTRING::from(NAME))?;
        let store: IPropertyStore = shell.cast()?;
        store.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from(APP_ID))?;
        store.Commit()?;
        shell.cast::<IPersistFile>()?.Save(&HSTRING::from(link), true)
    }
}

/// A program cannot delete its own file: a copy does the work.
fn hand_over(everything: bool, quiet: bool) -> Done {
    let copy = env::temp_dir().join("CtrLbot-Uninstall.exe");
    fs::copy(env::current_exe()?, &copy)?;
    let mut run = Command::new(copy);
    run.arg("--remove").current_dir(env::temp_dir());
    if everything { run.arg("--data"); }
    if quiet { run.arg("--silent"); }
    run.spawn()?;
    Ok(())
}

fn remove(data: bool, quiet: bool) -> Done {
    if !ask_to_quit(15) { return still_open() }
    for link in links() { let _ = fs::remove_file(link); }
    reg_forget(RUN_KEY, NAME);
    reg_forget_all(&format!(r"Software\Classes\AppUserModelId\{APP_ID}"));
    for folder in if data { vec![ROOT.clone()] } else { vec![app_dir(), ROOT.join("update")] } {
        patiently(|| if folder.exists() { fs::remove_dir_all(&folder) } else { Ok(()) })?;
    }
    reg_forget_all(&uninstall_key());
    if !quiet { say(t("CtrLbot est désinstallé.", "CtrLbot is uninstalled."), MB_OK); }
    Ok(())
}
