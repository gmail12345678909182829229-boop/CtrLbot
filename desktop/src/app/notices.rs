//! Windows notifications.
use crate::{http, window::post};
use ctrlbot::*;
use sha2::{Digest, Sha256};
use std::{cell::RefCell, collections::HashMap, env, fs, path::PathBuf};
use windows::{Data::Xml::Dom::XmlDocument, Foundation::TypedEventHandler, UI::Notifications::*, core::*};

thread_local! {
    // Kept, or their click would be forgotten with them.
    static SHOWN: RefCell<HashMap<String, ToastNotification>> = Default::default();
}

/// Called from any thread: fetches the picture, then shows.
pub fn show(id: String, title: String, body: String, icon: String) {
    std::thread::spawn(move || {
        let picture = picture(&icon);
        post(move || { let _ = put(id, &title, &body, picture); });
    });
}

fn put(id: String, title: &str, body: &str, picture: Option<PathBuf>) -> Result<()> {
    let image = picture.map(|p| format!(r#"<image placement="appLogoOverride" hint-crop="circle" src="file:///{}"/>"#, clean(&p.to_string_lossy().replace('\\', "/").replace('%', "%25").replace(' ', "%20").replace('#', "%23"), 500))).unwrap_or_default();
    let xml = XmlDocument::new()?;
    // The page already plays the sound chosen in the settings.
    xml.LoadXml(&HSTRING::from(format!(r#"<toast><visual><binding template="ToastGeneric">{image}<text>{}</text><text>{}</text></binding></visual><audio silent="true"/></toast>"#, clean(title, 100), clean(body, 300))))?;
    let toast = ToastNotification::CreateToastNotification(&xml)?;
    toast.SetTag(&tag(&id))?;
    toast.SetGroup(h!("m"))?;
    let target = id.clone();
    toast.Activated(&TypedEventHandler::new(move |_, _| {
        let id = target.clone();
        post(move || crate::window::open(id));
        Ok(())
    }))?;
    if STORE { ToastNotificationManager::CreateToastNotifier()? } else { ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))? }.Show(&toast)?;
    SHOWN.with_borrow_mut(|s| s.insert(id, toast));
    Ok(())
}

pub fn clear(id: &str) {
    if SHOWN.with_borrow_mut(|s| s.remove(id)).is_none() { return }
    let _ = ToastNotificationManager::History().and_then(|h| if STORE { h.RemoveGroupedTag(&tag(id), h!("m")) } else { h.RemoveGroupedTagWithId(&tag(id), h!("m"), &HSTRING::from(APP_ID)) });
}

fn tag(id: &str) -> HSTRING { HSTRING::from(id.chars().take(60).collect::<String>()) }

fn clean(text: &str, length: usize) -> String {
    let mut kept: String = text.chars().filter(|&c| (c >= ' ' || c == '\n') && !matches!(c, '\u{fffe}' | '\u{ffff}')).take(length + 1).collect();
    if kept.chars().count() > length { kept.pop(); kept.push('…') }
    kept.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// Windows only shows pictures that are on the disk.
fn picture(url: &str) -> Option<PathBuf> {
    if !url.starts_with("https://cdn.discordapp.com/") { return None }
    let name: String = Sha256::digest(url)[..12].iter().map(|b| format!("{b:02X}")).collect();
    let folder = if STORE { ROOT.join("pictures") } else { env::temp_dir().join(NAME) };
    let path = folder.join(name + ".img");
    if !path.exists() {
        let bytes = http::get(url, 4, 2_000_000)?;
        fs::create_dir_all(&folder).ok()?;
        fs::write(&path, bytes).ok()?;
    }
    Some(path)
}
