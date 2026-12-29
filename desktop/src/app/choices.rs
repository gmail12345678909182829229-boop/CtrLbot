//! The few settings of the window itself. Those of CtrLbot stay in the page.
use ctrlbot::*;
use std::{cell::RefCell, collections::BTreeMap, fs};
use windows::Win32::Foundation::RECT;

pub struct Choices(RefCell<BTreeMap<String, String>>);

impl Choices {
    pub fn read() -> Self {
        let text = fs::read_to_string(ROOT.join("window.txt")).unwrap_or_default();
        Choices(RefCell::new(text.trim_start_matches('\u{feff}').lines().filter_map(|l| l.split_once('=')).map(|(k, v)| (k.into(), v.into())).collect()))
    }
    fn get(&self, key: &str) -> String { self.0.borrow().get(key).cloned().unwrap_or_default() }
    fn set(&self, key: &str, value: String) {
        self.0.borrow_mut().insert(key.into(), value);
        let text: String = self.0.borrow().iter().map(|(k, v)| format!("{k}={v}\r\n")).collect();
        let _ = fs::create_dir_all(&*ROOT);
        let _ = fs::write(ROOT.join("window.txt"), text);
    }
    fn set_yes(&self, key: &str, on: bool) { self.set(key, if on { "1" } else { "0" }.into()) }

    /// The cross hides the window next to the clock instead of closing the app.
    pub fn tray(&self) -> bool { self.get("tray") != "0" }
    pub fn set_tray(&self, on: bool) { self.set_yes("tray", on) }
    pub fn tray_explained(&self) -> bool { self.get("explained") == "1" }
    pub fn explain_tray(&self) { self.set_yes("explained", true) }
    pub fn maximized(&self) -> bool { self.get("max") == "1" }
    pub fn set_maximized(&self, on: bool) { self.set_yes("max", on) }

    pub fn bounds(&self) -> Option<RECT> {
        let n: Vec<i32> = self.get("bounds").split(',').filter_map(|x| x.parse().ok()).collect();
        let &[x, y, w, h] = &n[..] else { return None };
        Some(RECT { left: x, top: y, right: x.checked_add(w)?, bottom: y.checked_add(h)? })
    }
    pub fn set_bounds(&self, r: RECT) { self.set("bounds", format!("{},{},{},{}", r.left, r.top, r.right - r.left, r.bottom - r.top)) }
}
