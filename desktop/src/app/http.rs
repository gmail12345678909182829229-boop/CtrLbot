//! Calls to the outside, with the network settings of Windows. It keeps and writes down nothing.
use std::{ffi::c_void, ptr::null, sync::LazyLock};
use windows::{
    Win32::Networking::WinHttp::*,
    core::{Error, HSTRING, PCWSTR, PWSTR, Result},
};

struct Net(*mut c_void);
unsafe impl Send for Net {}
unsafe impl Sync for Net {}
impl Net {
    fn new(handle: *mut c_void) -> Result<Self> { if handle.is_null() { Err(Error::from_thread()) } else { Ok(Net(handle)) } }
}
impl Drop for Net {
    fn drop(&mut self) { let _ = unsafe { WinHttpCloseHandle(self.0) }; }
}

static SESSION: LazyLock<Option<Net>> = LazyLock::new(|| unsafe {
    let s = Net::new(WinHttpOpen(None, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, None, None, 0)).ok()?;
    for (option, value) in [
        (WINHTTP_OPTION_DISABLE_FEATURE, WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_REDIRECTS),
        (WINHTTP_OPTION_DECOMPRESSION, WINHTTP_DECOMPRESSION_FLAG_GZIP | WINHTTP_DECOMPRESSION_FLAG_DEFLATE),
        (WINHTTP_OPTION_ENABLE_HTTP_PROTOCOL, WINHTTP_PROTOCOL_FLAG_HTTP2),
    ] { let _ = WinHttpSetOption(Some(s.0), option, Some(&value.to_ne_bytes())); }
    Some(s)
});

pub struct Answer { pub status: u32, pub reason: String, pub body: Vec<u8> }

/// One call. `headers`: "Name: value" lines. `most`: the largest answer to accept.
pub fn call(method: &str, address: &str, headers: &str, body: &[u8], seconds: i32, most: usize) -> Result<Answer> {
    let session = SESSION.as_ref().ok_or_else(Error::empty)?;
    let url = HSTRING::from(address);
    let mut parts = URL_COMPONENTS { dwStructSize: size_of::<URL_COMPONENTS>() as u32, dwHostNameLength: u32::MAX, dwUrlPathLength: u32::MAX, dwExtraInfoLength: u32::MAX, dwSchemeLength: u32::MAX, ..Default::default() };
    unsafe {
        WinHttpCrackUrl(&url, 0, &mut parts)?;
        let text = |p: PWSTR, n: u32| HSTRING::from_wide(std::slice::from_raw_parts(p.0, n as usize));
        let host = text(parts.lpszHostName, parts.dwHostNameLength);
        // The path and what follows the question mark are one piece of the address.
        let path = text(parts.lpszUrlPath, parts.dwUrlPathLength + parts.dwExtraInfoLength);
        let server = Net::new(WinHttpConnect(session.0, &host, parts.nPort, 0))?;
        let secure = if parts.nScheme == WINHTTP_INTERNET_SCHEME_HTTPS { WINHTTP_FLAG_SECURE } else { WINHTTP_OPEN_REQUEST_FLAGS(0) };
        let request = Net::new(WinHttpOpenRequest(server.0, &HSTRING::from(method), &path, None, None, null(), secure | WINHTTP_FLAG_ESCAPE_DISABLE | WINHTTP_FLAG_ESCAPE_DISABLE_QUERY))?;
        WinHttpSetTimeouts(request.0, 15_000, 15_000, seconds * 1000, seconds * 1000)?;
        let lines: Vec<u16> = headers.encode_utf16().collect();
        WinHttpSendRequest(request.0, if lines.is_empty() { None } else { Some(&lines) }, if body.is_empty() { None } else { Some(body.as_ptr().cast()) }, body.len() as u32, body.len() as u32, 0)?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut())?;

        let (mut status, mut size) = (0u32, 4u32);
        WinHttpQueryHeaders(request.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, None, Some((&raw mut status).cast()), &mut size, std::ptr::null_mut())?;
        let (mut words, mut size) = ([0u16; 100], 200u32);
        let reason = match WinHttpQueryHeaders(request.0, WINHTTP_QUERY_STATUS_TEXT, PCWSTR::null(), Some(words.as_mut_ptr().cast()), &mut size, std::ptr::null_mut()) {
            Ok(()) => String::from_utf16_lossy(&words[..size as usize / 2]),
            Err(_) => String::new(),
        };
        let mut all = Vec::new();
        let mut piece = vec![0u8; 65536];
        loop {
            let mut n = 0;
            WinHttpReadData(request.0, piece.as_mut_ptr().cast(), piece.len() as u32, &mut n)?;
            if n == 0 { break }
            all.extend_from_slice(&piece[..n as usize]);
            if all.len() > most { return Err(Error::empty()) }
        }
        Ok(Answer { status, reason, body: all })
    }
}

/// A file from the web, when it is there.
pub fn get(address: &str, seconds: i32, most: usize) -> Option<Vec<u8>> {
    call("GET", address, "Cache-Control: no-cache", &[], seconds, most).ok().filter(|a| a.status == 200).map(|a| a.body)
}

