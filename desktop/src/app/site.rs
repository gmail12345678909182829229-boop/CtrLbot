//! CtrLbot itself, kept in site.zip next to the app. The window asks for it at ORIGIN, but nothing goes to that
//! address: every request is answered here. Calls to Discord go straight to Discord.
use crate::{http, window::{post, text_of}};
use ctrlbot::*;
use std::{cell::{Cell, RefCell}, collections::HashMap, fs::File, io::Read, rc::Rc};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, WebResourceRequestedEventHandler};
use windows::{Win32::{Foundation::S_OK, System::Com::IStream, UI::Shell::SHCreateMemStream}, core::*};

type Asked = (ICoreWebView2WebResourceRequestedEventArgs, ICoreWebView2Deferral);

struct Reply { body: Option<Vec<u8>>, status: u32, reason: String, kind: &'static str, relayed: bool }

thread_local! { static LATER: RefCell<HashMap<u32, Asked>> = Default::default(); }

fn kind_of(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8", "js" => "text/javascript; charset=utf-8", "css" => "text/css; charset=utf-8", "json" => "application/json",
        "webmanifest" => "application/manifest+json", "svg" => "image/svg+xml", "png" => "image/png", "webp" => "image/webp", "woff2" => "font/woff2", "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn unpack() -> std::result::Result<HashMap<String, Vec<u8>>, Box<dyn std::error::Error>> {
    let mut zip = zip::ZipArchive::new(File::open(std::env::current_exe()?.with_file_name("site.zip"))?)?;
    let mut files = HashMap::new();
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i)?;
        if entry.is_dir() { continue }
        let mut bytes = Vec::with_capacity(entry.size() as usize);
        entry.read_to_end(&mut bytes)?;
        files.insert(format!("/{}", entry.name()?.replace('\\', "/")), bytes);
    }
    Ok(files)
}

pub fn serve(core: &ICoreWebView2, environment: ICoreWebView2Environment) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let files = Rc::new(unpack()?);
    let count = Cell::new(0u32);
    unsafe {
        core.cast::<ICoreWebView2_22>()?.AddWebResourceRequestedFilterWithRequestSourceKinds(&HSTRING::from(format!("{ORIGIN}/*")), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL)?;
        core.add_WebResourceRequested(&WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let request = args.Request()?;
            let uri = text_of(|p| request.Uri(p));
            let path = uri.strip_prefix(ORIGIN).unwrap_or("").split(['?', '#']).next().unwrap_or("");
            let path = if path == "/" { "/index.html" } else { path };
            let news = path == "/version.json" && !UPDATES.is_empty();
            if path != "/api.php" && !news {
                let reply = match files.get(path) {
                    Some(file) => Reply { body: Some(file.clone()), status: 200, reason: "OK".into(), kind: kind_of(path), relayed: false },
                    None => Reply { body: None, status: 404, reason: "Not Found".into(), kind: "text/plain", relayed: false },
                };
                return answer(&environment, &args, reply);
            }
            // The answer comes later, from another thread. The request can only be read now.
            let id = count.get();
            count.set(id.wrapping_add(1));
            let work: Box<dyn FnOnce() -> Reply + Send> = if news { Box::new(latest) } else {
                let headers = request.Headers()?;
                let read = |name: &str| text_of(|p| headers.GetHeader(&HSTRING::from(name), p));
                let call = Call { verb: text_of(|p| request.Method(p)), method: read("X-Relay-Method"), path: read("X-Relay-Path"), token: read("X-Relay-Token"), kind: read("X-Relay-Type"), reason: read("X-Relay-Reason"), body: request.Content().map(|c| content(&c)).unwrap_or_default() };
                Box::new(move || relay(call))
            };
            LATER.with_borrow_mut(|l| -> Result<()> { l.insert(id, (args.clone(), args.GetDeferral()?)); Ok(()) })?;
            let environment = id_only(&environment);
            std::thread::spawn(move || {
                let reply = work();
                post(move || {
                    let Some((args, deferral)) = LATER.with_borrow_mut(|l| l.remove(&id)) else { return };
                    // Whatever went wrong, the page gets an answer and the app stays open.
                    let _ = answer(environment.get(), &args, reply);
                    let _ = deferral.Complete();
                });
            });
            Ok(())
        })), &mut 0)?;
    }
    Ok(())
}

/// Carried through another thread, only used on the one of the window.
struct Kept(ICoreWebView2Environment);
unsafe impl Send for Kept {}
impl Kept { fn get(&self) -> &ICoreWebView2Environment { &self.0 } }
fn id_only(e: &ICoreWebView2Environment) -> Kept { Kept(e.clone()) }

fn content(stream: &IStream) -> Vec<u8> {
    let (mut all, mut piece) = (Vec::new(), vec![0u8; 65536]);
    loop {
        let mut n = 0;
        let done = unsafe { stream.Read(piece.as_mut_ptr().cast(), piece.len() as u32, Some(&mut n)) };
        all.extend_from_slice(&piece[..n as usize]);
        if n == 0 || (done != S_OK && done.is_err()) { return all }
    }
}

fn answer(environment: &ICoreWebView2Environment, args: &ICoreWebView2WebResourceRequestedEventArgs, r: Reply) -> Result<()> {
    let more = if r.relayed { "\r\nX-Relay: 1" } else { "" };
    let headers = format!("Content-Type: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\nPermissions-Policy: microphone=(self), camera=(), geolocation=(){more}", r.kind);
    let reason = if r.reason.is_empty() { "OK" } else { &r.reason };
    unsafe {
        let stream = r.body.and_then(|b| SHCreateMemStream(Some(&b)));
        args.SetResponse(&environment.CreateWebResourceResponse(stream.as_ref(), r.status as i32, &HSTRING::from(reason), &HSTRING::from(headers))?)
    }
}

struct Call { verb: String, method: String, path: String, token: String, kind: String, reason: String, body: Vec<u8> }

fn only(text: &str, more: &str, most: usize) -> bool { !text.is_empty() && text.len() <= most && text.chars().all(|c| c.is_ascii_alphanumeric() || more.contains(c)) }

fn good_path(path: &str) -> bool {
    let (place, query) = path.split_once('?').unwrap_or((path, ""));
    place.starts_with('/') && place.len() > 1 && !path.contains("..") && only(place, "_@/:%.~-", 2000) && (query.is_empty() || only(query, "_=&%.~+!'()*-", 4000))
}

fn refuse(status: u32, why: &str) -> Reply {
    Reply { body: Some(format!("{{\"code\":0,\"message\":\"{why}\"}}").into_bytes()), status, reason: why.into(), kind: "application/json", relayed: true }
}

/// Pages cannot send the User-Agent Discord asks bots to use: the app calls for them. It keeps and writes down nothing.
fn relay(c: Call) -> Reply {
    if c.verb != "POST" || !["GET", "POST", "PUT", "PATCH", "DELETE"].contains(&c.method.as_str()) || !good_path(&c.path) || !only(&c.token, "_.-", 200) { return refuse(400, "Bad request") }
    let mut headers = format!("Authorization: Bot {}\r\nUser-Agent: DiscordBot ({ORIGIN}, {VERSION})", c.token);
    if only(&c.reason, "_%.!~*'()-", 3000) { headers += &format!("\r\nX-Audit-Log-Reason: {}", c.reason) }
    let sends = c.method != "GET";
    if sends && !c.kind.is_empty() && c.kind.len() < 300 && c.kind.chars().all(|x| (' '..='~').contains(&x)) { headers += &format!("\r\nContent-Type: {}", c.kind) }
    match http::call(&c.method, &format!("{API}{}", c.path), &headers, if sends { &c.body } else { &[] }, 100, usize::MAX) {
        Ok(a) => Reply { body: (a.status != 204).then_some(a.body), status: a.status, reason: a.reason, kind: "application/json", relayed: true },
        Err(_) => refuse(502, "Discord unreachable"),
    }
}

/// What the update address has to offer.
fn latest() -> Reply {
    match http::get(&format!("{UPDATES}/version.json"), 30, 1_000_000) {
        Some(body) => Reply { body: Some(body), status: 200, reason: "OK".into(), kind: "application/json", relayed: false },
        None => refuse(502, "Unreachable"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_calls_that_look_right() {
        for good in ["/users/@me", "/channels/1/messages?limit=50&before=2", "/a/%F0%9F%91%8D/@me", "/webhooks/1/a-b_c?wait=true"] { assert!(good_path(good), "{good}") }
        for bad in ["", "/", "users", "/a/../b", "/a b", "/a\r\nX: 1", "/a?b=\n", "//e\\x", "/a#b"] { assert!(!good_path(bad), "{bad}") }
        let call = |method: &str, token: &str| Call { verb: "POST".into(), method: method.into(), path: "/x".into(), token: token.into(), kind: String::new(), reason: String::new(), body: vec![] };
        assert_eq!(relay(call("GET", "a\r\nb: c")).status, 400);
        assert_eq!(relay(call("TRACE", "abc")).status, 400);
        assert_eq!(relay(call("GET", "")).status, 400);
    }
}
