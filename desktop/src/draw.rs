//! A little drawing with GDI+, which every Windows has.
use std::ptr::null_mut;
use windows::{
    Win32::{Graphics::{Gdi::HDC, GdiPlus::*}, UI::{Shell::SHCreateMemStream, WindowsAndMessaging::HICON}},
    core::{HSTRING, PCWSTR, w},
};

const ARGB: i32 = 2498570;
pub const RED: u32 = 0xFFF23F43;

pub fn start() {
    let input = GdiplusStartupInput { GdiplusVersion: 1, ..Default::default() };
    let mut token = 0;
    unsafe { GdiplusStartup(&mut token, &input, null_mut()) };
}

pub struct Picture(*mut GpBitmap);
impl Drop for Picture {
    fn drop(&mut self) { unsafe { GdipDisposeImage(self.0.cast()) }; }
}

pub struct Canvas(*mut GpGraphics);
impl Drop for Canvas {
    fn drop(&mut self) { unsafe { GdipDeleteGraphics(self.0) }; }
}

impl Picture {
    pub fn empty(size: i32) -> Self {
        let mut p = null_mut();
        unsafe { GdipCreateBitmapFromScan0(size, size, 0, ARGB, None, &mut p) };
        Picture(p)
    }
    pub fn png(bytes: &[u8]) -> Self {
        let mut p = null_mut();
        unsafe { GdipCreateBitmapFromStream(SHCreateMemStream(Some(bytes)).as_ref(), &mut p) };
        Picture(p)
    }
    pub fn canvas(&self) -> Canvas {
        let mut g = null_mut();
        unsafe { GdipGetImageGraphicsContext(self.0.cast(), &mut g) };
        Canvas::good(g)
    }
    /// The caller destroys the icon.
    pub fn icon(&self) -> HICON {
        let mut i = HICON::default();
        unsafe { GdipCreateHICONFromBitmap(self.0, &mut i) };
        i
    }
}

impl Canvas {
    fn good(g: *mut GpGraphics) -> Self {
        unsafe {
            GdipSetSmoothingMode(g, SmoothingModeAntiAlias);
            GdipSetInterpolationMode(g, InterpolationModeHighQualityBicubic);
            GdipSetPixelOffsetMode(g, PixelOffsetModeHighQuality);
            GdipSetTextRenderingHint(g, TextRenderingHintAntiAliasGridFit);
        }
        Canvas(g)
    }
    pub fn on(dc: HDC) -> Self {
        let mut g = null_mut();
        unsafe { GdipCreateFromHDC(dc, &mut g) };
        Self::good(g)
    }
    fn brush(color: u32, use_it: impl FnOnce(*mut GpBrush)) {
        let mut b = null_mut();
        unsafe { GdipCreateSolidFill(color, &mut b) };
        use_it(b.cast());
        unsafe { GdipDeleteBrush(b.cast()) };
    }
    pub fn clear(&self, color: u32) { unsafe { GdipGraphicsClear(self.0, color) }; }
    pub fn disc(&self, color: u32, x: f32, y: f32, size: f32) {
        Self::brush(color, |b| { unsafe { GdipFillEllipse(self.0, b, x, y, size, size) }; });
    }
    pub fn round(&self, color: u32, (x, y, w, h): (f32, f32, f32, f32), r: f32) {
        let (mut path, d) = (null_mut(), r * 2.0);
        unsafe {
            GdipCreatePath(FillModeAlternate, &mut path);
            for (px, py, from) in [(x, y, 180.0), (x + w - d, y, 270.0), (x + w - d, y + h - d, 0.0), (x, y + h - d, 90.0)] { GdipAddPathArc(path, px, py, d, d, from, 90.0); }
            GdipClosePathFigure(path);
            Self::brush(color, |b| { GdipFillPath(self.0, b, path); });
            GdipDeletePath(path);
        }
    }
    pub fn icon(&self, icon: HICON, size: i32) {
        let mut p = null_mut();
        unsafe { GdipCreateBitmapFromHICON(icon, &mut p) };
        self.picture(&Picture(p), 0, 0, size);
    }
    pub fn picture(&self, p: &Picture, x: i32, y: i32, size: i32) { unsafe { GdipDrawImageRectI(self.0, p.0.cast(), x, y, size, size) }; }

    /// Text in the middle of a box.
    pub fn text(&self, text: &str, size: f32, bold: bool, color: u32, (x, y, w, h): (f32, f32, f32, f32)) {
        let (mut family, mut font, mut generic, mut format) = (null_mut(), null_mut(), null_mut(), null_mut());
        let text = HSTRING::from(text);
        unsafe {
            GdipCreateFontFamilyFromName(w!("Segoe UI"), null_mut(), &mut family);
            GdipCreateFont(family, size, if bold { 1 } else { 0 }, UnitPixel, &mut font);
            GdipStringFormatGetGenericTypographic(&mut generic);
            GdipCloneStringFormat(generic, &mut format);
            GdipSetStringFormatAlign(format, StringAlignmentCenter);
            GdipSetStringFormatLineAlign(format, StringAlignmentCenter);
            Self::brush(color, |b| { GdipDrawString(self.0, PCWSTR(text.as_ptr()), text.len() as i32, font, &RectF { X: x, Y: y, Width: w, Height: h }, format, b); });
            GdipDeleteStringFormat(format);
            GdipDeleteFont(font);
            GdipDeleteFontFamily(family);
        }
    }
}
