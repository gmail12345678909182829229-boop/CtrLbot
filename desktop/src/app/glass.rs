//! Liquid glass under the page. A thread of its own looks at what is behind the app, without the app itself,
//! and draws it back through each pane, bent at the edges. The picture never leaves the graphics card and this memory.
use ctrlbot::NAME;
use std::{cell::{Cell, RefCell}, ffi::c_void, sync::{Condvar, Mutex, mpsc}, time::{Duration, Instant}};
use windows::{
    Win32::{
        Foundation::*,
        Graphics::{
            Direct3D::{Fxc::D3DCompile, *}, Direct3D11::*, DirectComposition::*,
            Dxgi::{Common::*, *}, Gdi::HRGN,
        },
        System::LibraryLoader::GetModuleHandleW,
        UI::{Magnification::*, WindowsAndMessaging::*},
    },
    core::*,
};

const MOST: usize = 40;

#[derive(Default)]
struct Wanted { panes: Vec<[f32; 5]>, blur: f32, scale: f32, new: bool }
static WANTED: Mutex<Wanted> = Mutex::new(Wanted { panes: Vec::new(), blur: 0.0, scale: 1.0, new: false });
static CALL: Condvar = Condvar::new();

/// The panes: left, top, width, height and radius of the corners, in pixels.
pub fn panes(panes: Vec<[f32; 5]>, blur: f32, scale: f32) {
    *WANTED.lock().unwrap() = Wanted { panes: panes.into_iter().take(MOST).collect(), blur: blur.clamp(0.0, 40.0), scale: scale.clamp(0.5, 5.0), new: true };
    CALL.notify_one();
}

/// `window`: the whole app. `under`: the part of it where the glass is drawn. False when this computer cannot.
pub fn start(window: HWND, under: HWND) -> bool {
    let (window, under) = (window.0 as isize, under.0 as isize);
    let (say, hear) = mpsc::channel();
    std::thread::spawn(move || {
        let (window, under) = (HWND(window as _), HWND(under as _));
        let made = unsafe { Eye::new(window).and_then(|eye| Ok((eye, Brush::new(under)?))) };
        let _ = say.send(made.is_ok());
        if let Ok((eye, brush)) = made { work(window, eye, brush) }
    });
    hear.recv_timeout(Duration::from_secs(4)).unwrap_or(false)
}

fn work(window: HWND, eye: Eye, mut brush: Brush) {
    let mut last = (RECT::default(), Vec::new());
    let mut moved = Instant::now();
    loop {
        // Often while something moves behind, seldom while nothing does.
        let pause = Duration::from_millis(if moved.elapsed().as_millis() < 700 { 15 } else { 66 });
        let (panes, blur, scale, new) = {
            let mut wanted = CALL.wait_timeout(WANTED.lock().unwrap(), pause).unwrap().0;
            let new = std::mem::take(&mut wanted.new);
            (wanted.panes.clone(), wanted.blur, wanted.scale, new)
        };
        unsafe {
            let mut m = MSG::default();
            while PeekMessageW(&mut m, None, 0, 0, PM_REMOVE).as_bool() { DispatchMessageW(&m); }
            if !IsWindow(Some(window)).as_bool() { return }
            if !IsWindowVisible(window).as_bool() || IsIconic(window).as_bool() || (panes.is_empty() && !new) { eye.told.set(None); std::thread::sleep(Duration::from_millis(60)); continue }
            let mut r = RECT::default();
            if GetWindowRect(window, &mut r).is_err() || r.right - r.left < 8 || r.bottom - r.top < 8 { continue }
            if !panes.is_empty() { eye.look(r) }
            let same = SEEN.with_borrow(|seen| r == last.0 && seen.pixels == last.1);
            if same && !new { continue }
            if !same { moved = Instant::now(); SEEN.with_borrow(|seen| { last.0 = r; last.1.clone_from(&seen.pixels) }) }
            // A graphics card that was reset: start over with a new one.
            if brush.draw(r, &panes, blur, scale).is_err() {
                std::thread::sleep(Duration::from_millis(500));
                if let Ok(again) = Brush::new(brush.under) { brush = again }
            }
        }
    }
}

#[derive(Default)]
struct Seen { width: u32, height: u32, stride: u32, pixels: Vec<u8> }
thread_local! { static SEEN: RefCell<Seen> = RefCell::default(); }

/// The magnifier of Windows, at its real size and never shown: it can leave a window out of what it sees.
struct Eye { window: HWND, host: HWND, glass: HWND, size: RefCell<(i32, i32)>, told: Cell<Option<Instant>> }
impl Eye {
    unsafe fn new(window: HWND) -> Result<Self> {
        unsafe {
            MagInitialize().ok()?;
            let module = GetModuleHandleW(None)?;
            let host = CreateWindowExW(WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, w!("STATIC"), &HSTRING::from(NAME), WS_POPUP, 0, 0, 10, 10, None, None, Some(module.into()), None)?;
            let glass = CreateWindowExW(WINDOW_EX_STYLE(0), WC_MAGNIFIER, None, WS_CHILD | WS_VISIBLE, 0, 0, 10, 10, Some(host), None, Some(module.into()), None)?;
            MagSetImageScalingCallback(glass, Some(saw)).ok()?;
            Ok(Self { window, host, glass, size: RefCell::default(), told: Cell::new(None) })
        }
    }
    unsafe fn look(&self, r: RECT) {
        let size = (r.right - r.left, r.bottom - r.top);
        unsafe {
            if self.size.replace(size) != size {
                let _ = SetWindowPos(self.host, None, 0, 0, size.0, size.1, SWP_NOZORDER | SWP_NOACTIVATE);
                let _ = SetWindowPos(self.glass, None, 0, 0, size.0, size.1, SWP_NOZORDER | SWP_NOACTIVATE);
            }
            // Only counts for a window that is on the screen: said again after it was hidden, and now and then.
            if self.told.get().is_none_or(|t| t.elapsed().as_millis() > 400) {
                if !MagSetWindowFilterList(self.glass, MW_FILTERMODE_EXCLUDE, 1, &mut [self.window] as *mut HWND).as_bool() { return }
                self.told.set(Some(Instant::now()));
            }
            let _ = MagSetWindowSource(self.glass, r);
        }
    }
}

unsafe extern "system" fn saw(_: HWND, pixels: *mut c_void, about: MAGIMAGEHEADER, _: *mut c_void, _: MAGIMAGEHEADER, _: RECT, _: RECT, _: HRGN) -> BOOL {
    if pixels.is_null() || about.stride < about.width * 4 || about.cbSize < (about.stride * about.height) as usize { return FALSE }
    SEEN.with_borrow_mut(|seen| {
        (seen.width, seen.height, seen.stride) = (about.width, about.height, about.stride);
        seen.pixels.clear();
        seen.pixels.extend_from_slice(unsafe { std::slice::from_raw_parts((pixels as *const u8).add(about.offset as usize), (about.stride * about.height) as usize) });
    });
    TRUE
}

#[repr(C)]
struct Stage { size: [f32; 2], count: f32, scale: f32, blur: f32, unused: [f32; 3], boxes: [[f32; 4]; MOST], round: [[f32; 4]; MOST] }

struct Brush {
    under: HWND,
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    chain: IDXGISwapChain1,
    stage: ID3D11Buffer,
    size: (u32, u32),
    view: Option<ID3D11RenderTargetView>,
    behind: Option<(u32, u32, ID3D11Texture2D, ID3D11ShaderResourceView)>,
    _scene: (IDCompositionDevice, IDCompositionTarget, IDCompositionVisual),
}

unsafe fn compile(entry: PCSTR, kind: PCSTR) -> Result<ID3DBlob> {
    let code = include_str!("glass.hlsl");
    let mut out = None;
    unsafe { D3DCompile(code.as_ptr().cast(), code.len(), None, None, None, entry, kind, 0, 0, &mut out, None)? };
    out.ok_or_else(Error::empty)
}

impl Brush {
    unsafe fn new(under: HWND) -> Result<Self> {
        unsafe {
            let (mut device, mut context) = (None, None);
            D3D11CreateDevice(None, D3D_DRIVER_TYPE_HARDWARE, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT, None, D3D11_SDK_VERSION, Some(&mut device), None, Some(&mut context))?;
            let (device, context) = (device.ok_or_else(Error::empty)?, context.ok_or_else(Error::empty)?);
            let card: IDXGIDevice = device.cast()?;
            let factory: IDXGIFactory2 = card.GetAdapter()?.GetParent()?;
            let chain = factory.CreateSwapChainForComposition(&device, &DXGI_SWAP_CHAIN_DESC1 {
                Width: 8, Height: 8, Format: DXGI_FORMAT_B8G8R8A8_UNORM, SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT, BufferCount: 2,
                Scaling: DXGI_SCALING_STRETCH, SwapEffect: DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL, AlphaMode: DXGI_ALPHA_MODE_PREMULTIPLIED, ..Default::default()
            }, None)?;
            let scene: IDCompositionDevice = DCompositionCreateDevice(&card)?;
            let target = scene.CreateTargetForHwnd(under, true)?;
            let visual = scene.CreateVisual()?;
            visual.SetContent(&chain)?;
            target.SetRoot(&visual)?;
            scene.Commit()?;

            let (points, colours) = (compile(s!("vs"), s!("vs_5_0"))?, compile(s!("ps"), s!("ps_5_0"))?);
            let bytes = |b: &ID3DBlob| std::slice::from_raw_parts(b.GetBufferPointer() as *const u8, b.GetBufferSize());
            let (mut vs, mut ps, mut stage, mut soft) = (None, None, None, None);
            device.CreateVertexShader(bytes(&points), None, Some(&mut vs))?;
            device.CreatePixelShader(bytes(&colours), None, Some(&mut ps))?;
            device.CreateBuffer(&D3D11_BUFFER_DESC { ByteWidth: size_of::<Stage>() as u32, Usage: D3D11_USAGE_DEFAULT, BindFlags: D3D11_BIND_CONSTANT_BUFFER.0 as u32, ..Default::default() }, None, Some(&mut stage))?;
            device.CreateSamplerState(&D3D11_SAMPLER_DESC { Filter: D3D11_FILTER_MIN_MAG_MIP_LINEAR, AddressU: D3D11_TEXTURE_ADDRESS_CLAMP, AddressV: D3D11_TEXTURE_ADDRESS_CLAMP, AddressW: D3D11_TEXTURE_ADDRESS_CLAMP, MaxLOD: f32::MAX, ..Default::default() }, Some(&mut soft))?;
            let stage = stage.ok_or_else(Error::empty)?;
            context.VSSetShader(vs.as_ref(), None);
            context.PSSetShader(ps.as_ref(), None);
            context.PSSetConstantBuffers(0, Some(&[Some(stage.clone())]));
            context.PSSetSamplers(0, Some(&[soft]));
            context.IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
            Ok(Self { under, device, context, chain, stage, size: (8, 8), view: None, behind: None, _scene: (scene, target, visual) })
        }
    }

    unsafe fn draw(&mut self, r: RECT, panes: &[[f32; 5]], blur: f32, scale: f32) -> Result<()> {
        let size = ((r.right - r.left) as u32, (r.bottom - r.top) as u32);
        unsafe {
            if self.size != size || self.view.is_none() {
                self.view = None;
                self.context.OMSetRenderTargets(None, None);
                self.chain.ResizeBuffers(0, size.0, size.1, DXGI_FORMAT_UNKNOWN, DXGI_SWAP_CHAIN_FLAG(0))?;
                self.size = size;
                self.device.CreateRenderTargetView(&self.chain.GetBuffer::<ID3D11Texture2D>(0)?, None, Some(&mut self.view))?;
                self.context.RSSetViewports(Some(&[D3D11_VIEWPORT { Width: size.0 as f32, Height: size.1 as f32, MaxDepth: 1.0, ..Default::default() }]));
            }
            SEEN.with_borrow(|seen| -> Result<()> {
                if seen.pixels.is_empty() { return Ok(()) }
                if self.behind.as_ref().is_none_or(|b| (b.0, b.1) != (seen.width, seen.height)) {
                    let (mut texture, mut view) = (None, None);
                    self.device.CreateTexture2D(&D3D11_TEXTURE2D_DESC { Width: seen.width, Height: seen.height, MipLevels: 1, ArraySize: 1, Format: DXGI_FORMAT_B8G8R8A8_UNORM, SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_DEFAULT, BindFlags: D3D11_BIND_SHADER_RESOURCE.0 as u32, ..Default::default() }, None, Some(&mut texture))?;
                    let texture = texture.ok_or_else(Error::empty)?;
                    self.device.CreateShaderResourceView(&texture, None, Some(&mut view))?;
                    self.behind = Some((seen.width, seen.height, texture, view.ok_or_else(Error::empty)?));
                }
                self.context.UpdateSubresource(&self.behind.as_ref().unwrap().2, 0, None, seen.pixels.as_ptr().cast(), seen.stride, 0);
                Ok(())
            })?;
            let mut stage = Stage { size: [size.0 as f32, size.1 as f32], count: panes.len() as f32, scale, blur, unused: [0.0; 3], boxes: [[0.0; 4]; MOST], round: [[0.0; 4]; MOST] };
            for (i, [x, y, w, h, round]) in panes.iter().enumerate() { stage.boxes[i] = [*x, *y, *w, *h]; stage.round[i][0] = *round }
            self.context.UpdateSubresource(&self.stage, 0, None, (&raw const stage).cast(), 0, 0);
            self.context.OMSetRenderTargets(Some(&[self.view.clone()]), None);
            self.context.ClearRenderTargetView(self.view.as_ref().unwrap(), &[0.0; 4]);
            if let (Some(behind), false) = (&self.behind, panes.is_empty()) {
                self.context.PSSetShaderResources(0, Some(&[Some(behind.3.clone())]));
                self.context.Draw(3, 0);
            }
            self.chain.Present(1, DXGI_PRESENT(0)).ok()
        }
    }
}
