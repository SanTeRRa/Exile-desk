// Native Win32 + Direct2D/DirectWrite tray + layered click-through overlay spike.
// Compiled in Phase 0(b) to measure baseline RAM, idle CPU, and cold-start latency.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::mem::{size_of, zeroed};
use std::ptr::null_mut;

use windows::core::{w, Error, Interface, Result, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HINSTANCE, HWND, LPARAM, LRESULT, POINT, SIZE, WPARAM};
use windows::Win32::Graphics::Direct2D::Common::{
    D2D1_ALPHA_MODE_PREMULTIPLIED, D2D1_COLOR_F, D2D1_PIXEL_FORMAT, D2D_RECT_F,
};
use windows::Win32::Graphics::Direct2D::{
    D2D1CreateFactory, ID2D1DCRenderTarget, ID2D1Factory, ID2D1RenderTarget,
    D2D1_FACTORY_TYPE_SINGLE_THREADED, D2D1_RENDER_TARGET_PROPERTIES,
    D2D1_RENDER_TARGET_TYPE_DEFAULT, D2D1_RENDER_TARGET_USAGE_NONE, D2D1_ROUNDED_RECT,
};
use windows::Win32::Graphics::DirectWrite::{
    DWriteCreateFactory, IDWriteFactory, IDWriteTextFormat, DWRITE_FACTORY_TYPE_SHARED,
    DWRITE_FONT_STRETCH_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_WEIGHT_NORMAL,
    DWRITE_FONT_WEIGHT_SEMI_BOLD,
};
use windows::Win32::Graphics::Dxgi::Common::DXGI_FORMAT_B8G8R8A8_UNORM;
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, ReleaseDC, SelectObject,
    BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP, HDC, HGDIOBJ,
};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Shell::{
    Shell_NotifyIconW, NIF_ICON, NIF_MESSAGE, NIF_TIP, NIM_ADD, NIM_DELETE, NOTIFYICONDATAW,
};
use windows::Win32::UI::WindowsAndMessaging::{
    AppendMenuW, CreatePopupMenu, CreateWindowExW, DefWindowProcW, DestroyMenu, DestroyWindow,
    DispatchMessageW, GetCursorPos, GetMessageW, GetWindowLongPtrW, LoadIconW, PostQuitMessage,
    RegisterClassW, SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, ShowWindow,
    TrackPopupMenu, TranslateMessage, UpdateLayeredWindow, CW_USEDEFAULT, GWL_EXSTYLE,
    IDI_APPLICATION, MF_CHECKED, MF_SEPARATOR, MF_STRING, MF_UNCHECKED, MSG, SWP_FRAMECHANGED,
    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SW_HIDE, SW_SHOWNOACTIVATE,
    TPM_BOTTOMALIGN, TPM_LEFTALIGN, ULW_ALPHA, WM_APP, WM_COMMAND, WM_DESTROY, WM_RBUTTONUP,
    WNDCLASSW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT,
    WS_POPUP,
};

use std::time::{Duration, Instant};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    KillTimer, SetTimer, HTCAPTION, WM_HOTKEY, WM_LBUTTONUP, WM_NCHITTEST, WM_TIMER,
};

const HOTKEY_ID: i32 = 1;
const TICK_ID: usize = 1;
const FOCUS_ID: usize = 2;
const WM_ROUTE_TOGGLE: u32 = 0x8000 + 51;

struct RouteTimer {
    zone: usize,
    started: Option<Instant>,
    elapsed: [Duration; 99],
}

impl RouteTimer {
    fn new() -> Self {
        Self {
            zone: 0,
            started: None,
            elapsed: [Duration::ZERO; 99],
        }
    }

    fn elapsed(&self) -> Duration {
        self.elapsed[self.zone] + self.started.map_or(Duration::ZERO, |start| start.elapsed())
    }

    fn stop(&mut self) {
        if let Some(start) = self.started.take() {
            self.elapsed[self.zone] += start.elapsed();
        }
    }

    fn move_zone(&mut self, zone: usize) {
        if zone != self.zone {
            self.stop();
            self.zone = zone;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switching_zones_pauses_and_preserves_elapsed_time() {
        let mut timer = RouteTimer::new();
        timer.started = Some(Instant::now() - Duration::from_secs(3));
        timer.move_zone(1);
        assert!(timer.started.is_none());
        assert_eq!(timer.elapsed(), Duration::ZERO);
        timer.move_zone(0);
        assert!(timer.elapsed() >= Duration::from_secs(3));
        let stopped = timer.elapsed();
        timer.stop();
        assert_eq!(timer.elapsed(), stopped);
    }
}

const WM_TRAY_ICON: u32 = WM_APP + 1;
const CMD_TOGGLE_OVERLAY: usize = 1001;
const CMD_TOGGLE_CLICK_THROUGH: usize = 1002;
const CMD_EXIT: usize = 1003;

const OVERLAY_X: i32 = 32;
const OVERLAY_Y: i32 = 32;
const OVERLAY_W: i32 = 320;
const OVERLAY_H: i32 = 140;

struct AppState {
    tray_hwnd: HWND,
    overlay_hwnd: HWND,
    overlay_visible: bool,
    game_visible: bool,
    click_through: bool,
    timer: RouteTimer,
    background_alpha: f32,
    position_file: Option<std::path::PathBuf>,
    d2d_factory: ID2D1Factory,
    dwrite_factory: IDWriteFactory,
    title_format: IDWriteTextFormat,
    body_format: IDWriteTextFormat,
}

impl AppState {
    fn render_overlay(&self) -> Result<()> {
        if !self.game_visible {
            return Ok(());
        }

        // SAFETY: Win32 GDI + Direct2D DC render target scoped to this function.
        unsafe {
            let screen_dc = GetDC(None);
            let mem_dc = CreateCompatibleDC(screen_dc);
            if mem_dc.is_invalid() {
                let _ = ReleaseDC(None, screen_dc);
                return Err(Error::from_win32());
            }

            let mut bmi: BITMAPINFO = zeroed();
            bmi.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
            bmi.bmiHeader.biWidth = OVERLAY_W;
            bmi.bmiHeader.biHeight = -OVERLAY_H; // top-down DIB
            bmi.bmiHeader.biPlanes = 1;
            bmi.bmiHeader.biBitCount = 32;
            bmi.bmiHeader.biCompression = BI_RGB.0;

            let mut bits: *mut std::ffi::c_void = null_mut();
            let dib: HBITMAP =
                match CreateDIBSection(mem_dc, &bmi, DIB_RGB_COLORS, &mut bits, None, 0) {
                    Ok(bitmap) => bitmap,
                    Err(error) => {
                        let _ = DeleteDC(mem_dc);
                        let _ = ReleaseDC(None, screen_dc);
                        return Err(error);
                    }
                };
            let old_obj: HGDIOBJ = SelectObject(mem_dc, HGDIOBJ(dib.0));

            let render_result = self.draw_d2d_to_dc(mem_dc).and_then(|()| {
                let pt_src = POINT { x: 0, y: 0 };
                let _pt_dst = POINT {
                    x: OVERLAY_X,
                    y: OVERLAY_Y,
                };
                let size = SIZE {
                    cx: OVERLAY_W,
                    cy: OVERLAY_H,
                };
                let blend = windows::Win32::Graphics::Gdi::BLENDFUNCTION {
                    BlendOp: 0, // AC_SRC_OVER
                    BlendFlags: 0,
                    SourceConstantAlpha: 255,
                    AlphaFormat: 1, // AC_SRC_ALPHA
                };
                UpdateLayeredWindow(
                    self.overlay_hwnd,
                    screen_dc,
                    None,
                    Some(&size),
                    mem_dc,
                    Some(&pt_src),
                    COLORREF(0),
                    Some(&blend),
                    ULW_ALPHA,
                )
            });

            SelectObject(mem_dc, old_obj);
            let _ = DeleteObject(HGDIOBJ(dib.0));
            let _ = DeleteDC(mem_dc);
            let _ = ReleaseDC(None, screen_dc);
            render_result
        }
    }

    fn draw_d2d_to_dc(&self, mem_dc: HDC) -> Result<()> {
        unsafe {
            let props = D2D1_RENDER_TARGET_PROPERTIES {
                r#type: D2D1_RENDER_TARGET_TYPE_DEFAULT,
                pixelFormat: D2D1_PIXEL_FORMAT {
                    format: DXGI_FORMAT_B8G8R8A8_UNORM,
                    alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED,
                },
                dpiX: 96.0,
                dpiY: 96.0,
                usage: D2D1_RENDER_TARGET_USAGE_NONE,
                minLevel: Default::default(),
            };
            let dc_rt: ID2D1DCRenderTarget = self.d2d_factory.CreateDCRenderTarget(&props)?;
            let rc = windows::Win32::Foundation::RECT {
                left: 0,
                top: 0,
                right: OVERLAY_W,
                bottom: OVERLAY_H,
            };
            dc_rt.BindDC(mem_dc, &rc)?;
            let rt: ID2D1RenderTarget = dc_rt.cast()?;
            rt.BeginDraw();
            rt.Clear(Some(&D2D1_COLOR_F {
                r: 0.0,
                g: 0.0,
                b: 0.0,
                a: 0.0,
            }));

            // Design tokens from spikes/design-tokens.json (#171b22 @ 0.78, #424d5d border, #e6ebf2 text, #a4c4ef accent)
            let bg_brush = rt.CreateSolidColorBrush(
                &D2D1_COLOR_F {
                    r: 0x17 as f32 / 255.0,
                    g: 0x1b as f32 / 255.0,
                    b: 0x22 as f32 / 255.0,
                    a: self.background_alpha,
                },
                None,
            )?;
            let border_brush = rt.CreateSolidColorBrush(
                &D2D1_COLOR_F {
                    r: 0x42 as f32 / 255.0,
                    g: 0x4d as f32 / 255.0,
                    b: 0x5d as f32 / 255.0,
                    a: 0.90,
                },
                None,
            )?;
            let accent_brush = rt.CreateSolidColorBrush(
                &D2D1_COLOR_F {
                    r: 0xa4 as f32 / 255.0,
                    g: 0xc4 as f32 / 255.0,
                    b: 0xef as f32 / 255.0,
                    a: 1.0,
                },
                None,
            )?;
            let text_brush = rt.CreateSolidColorBrush(
                &D2D1_COLOR_F {
                    r: 0xe6 as f32 / 255.0,
                    g: 0xeb as f32 / 255.0,
                    b: 0xf2 as f32 / 255.0,
                    a: 1.0,
                },
                None,
            )?;

            let panel = D2D1_ROUNDED_RECT {
                rect: D2D_RECT_F {
                    left: 1.0,
                    top: 1.0,
                    right: OVERLAY_W as f32 - 1.0,
                    bottom: OVERLAY_H as f32 - 1.0,
                },
                radiusX: 8.0,
                radiusY: 8.0,
            };
            rt.FillRoundedRectangle(&panel, &bg_brush);
            rt.DrawRoundedRectangle(&panel, &border_brush, 1.0, None);

            let title: Vec<u16> = "Route timer".encode_utf16().collect();
            let title_rect = D2D_RECT_F {
                left: 14.0,
                top: 12.0,
                right: OVERLAY_W as f32 - 14.0,
                bottom: 38.0,
            };
            rt.DrawText(
                &title,
                &self.title_format,
                &title_rect,
                &accent_brush,
                Default::default(),
                Default::default(),
            );

            let seconds = self.timer.elapsed().as_secs();
            let status = format!(
                "Zone {}   {:02}:{:02}",
                self.timer.zone + 1,
                seconds / 60,
                seconds % 60
            );
            let body: Vec<u16> = status.encode_utf16().collect();
            let body_rect = D2D_RECT_F {
                left: 14.0,
                top: 44.0,
                right: OVERLAY_W as f32 - 14.0,
                bottom: OVERLAY_H as f32 - 12.0,
            };
            rt.DrawText(
                &body,
                &self.body_format,
                &body_rect,
                &text_brush,
                Default::default(),
                Default::default(),
            );
            for (index, label) in ["Prev", "Next", "Start", "Stop", "Hide"].iter().enumerate() {
                let left = [10.0, 61.0, 111.0, 165.0, 216.0][index];
                let button = D2D_RECT_F {
                    left,
                    top: 82.0,
                    right: left + 47.0,
                    bottom: 125.0,
                };
                rt.DrawText(
                    &label.encode_utf16().collect::<Vec<_>>(),
                    &self.body_format,
                    &button,
                    &accent_brush,
                    Default::default(),
                    Default::default(),
                );
            }

            rt.EndDraw(None, None)
        }
    }

    fn set_overlay_visible(&mut self, visible: bool) -> Result<()> {
        self.overlay_visible = visible;
        unsafe {
            if visible {
                SetTimer(self.tray_hwnd, FOCUS_ID, 150, None);
            } else {
                let _ = KillTimer(self.tray_hwnd, FOCUS_ID);
            }
        }
        self.sync_game_visibility()
    }

    fn sync_game_visibility(&mut self) -> Result<()> {
        use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW};
        let visible = if self.overlay_visible {
            let mut title = [0; 128];
            let length = unsafe { GetWindowTextW(GetForegroundWindow(), &mut title) };
            String::from_utf16_lossy(&title[..length as usize]).starts_with("Path of Exile 2")
        } else {
            false
        };
        if visible == self.game_visible {
            return Ok(());
        }
        self.game_visible = visible;
        unsafe {
            if visible {
                let _ = ShowWindow(self.overlay_hwnd, SW_SHOWNOACTIVATE);
                self.render_overlay()?;
                SetTimer(self.tray_hwnd, TICK_ID, 1000, None);
            } else {
                let _ = KillTimer(self.tray_hwnd, TICK_ID);
                let _ = ShowWindow(self.overlay_hwnd, SW_HIDE);
            }
        }
        Ok(())
    }
    fn toggle_click_through(&mut self) -> Result<()> {
        self.click_through = !self.click_through;
        unsafe {
            let mut ex_style = GetWindowLongPtrW(self.overlay_hwnd, GWL_EXSTYLE);
            if self.click_through {
                ex_style |= WS_EX_TRANSPARENT.0 as isize;
            } else {
                ex_style &= !(WS_EX_TRANSPARENT.0 as isize);
            }
            SetWindowLongPtrW(self.overlay_hwnd, GWL_EXSTYLE, ex_style);
            let _ = SetWindowPos(
                self.overlay_hwnd,
                None,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
        self.render_overlay()
    }
}

unsafe extern "system" fn tray_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let state_ptr = GetWindowLongPtrW(hwnd, windows::Win32::UI::WindowsAndMessaging::GWLP_USERDATA)
        as *mut AppState;

    match msg {
        WM_TRAY_ICON => {
            if lparam.0 as u32 == WM_RBUTTONUP {
                if let Some(state) = state_ptr.as_ref() {
                    if let Ok(menu) = CreatePopupMenu() {
                        let vis_flag = if state.overlay_visible {
                            MF_CHECKED
                        } else {
                            MF_UNCHECKED
                        };
                        let ct_flag = if state.click_through {
                            MF_CHECKED
                        } else {
                            MF_UNCHECKED
                        };
                        let _ = AppendMenuW(
                            menu,
                            MF_STRING | vis_flag,
                            CMD_TOGGLE_OVERLAY,
                            w!("Overlay Visible"),
                        );
                        let _ = AppendMenuW(
                            menu,
                            MF_STRING | ct_flag,
                            CMD_TOGGLE_CLICK_THROUGH,
                            w!("Click-Through"),
                        );
                        let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
                        let _ = AppendMenuW(menu, MF_STRING, CMD_EXIT, w!("Exit"));

                        let mut pt = POINT::default();
                        let _ = GetCursorPos(&mut pt);
                        let _ = SetForegroundWindow(hwnd);
                        let _ = TrackPopupMenu(
                            menu,
                            TPM_LEFTALIGN | TPM_BOTTOMALIGN,
                            pt.x,
                            pt.y,
                            0,
                            hwnd,
                            None,
                        );
                        let _ = DestroyMenu(menu);
                    }
                }
            }
            LRESULT(0)
        }
        WM_HOTKEY if wparam.0 == HOTKEY_ID as usize => {
            if let Some(state) = state_ptr.as_mut() {
                let _ = state.set_overlay_visible(!state.overlay_visible);
            }
            LRESULT(0)
        }
        WM_ROUTE_TOGGLE => {
            if let Some(state) = state_ptr.as_mut() {
                let _ = state.set_overlay_visible(!state.overlay_visible);
            }
            LRESULT(0)
        }
        WM_TIMER if wparam.0 == FOCUS_ID => {
            if let Some(state) = state_ptr.as_mut() {
                let _ = state.sync_game_visibility();
            }
            LRESULT(0)
        }
        WM_TIMER if wparam.0 == TICK_ID => {
            if let Some(state) = state_ptr.as_ref() {
                if state.timer.started.is_some() {
                    let _ = state.render_overlay();
                }
            }
            LRESULT(0)
        }
        WM_COMMAND => {
            let cmd = wparam.0 & 0xFFFF;
            if let Some(state) = state_ptr.as_mut() {
                match cmd {
                    CMD_TOGGLE_OVERLAY => {
                        let next = !state.overlay_visible;
                        let _ = state.set_overlay_visible(next);
                    }
                    CMD_TOGGLE_CLICK_THROUGH => {
                        let _ = state.toggle_click_through();
                    }
                    CMD_EXIT => {
                        let _ = DestroyWindow(state.overlay_hwnd);
                        let _ = DestroyWindow(hwnd);
                    }
                    _ => {}
                }
            }
            LRESULT(0)
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            LRESULT(0)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

unsafe extern "system" fn overlay_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let state_ptr = GetWindowLongPtrW(hwnd, windows::Win32::UI::WindowsAndMessaging::GWLP_USERDATA)
        as *mut AppState;
    if msg == WM_NCHITTEST {
        let mut point = POINT {
            x: lparam.0 as i16 as i32,
            y: (lparam.0 >> 16) as i16 as i32,
        };
        let _ = windows::Win32::Graphics::Gdi::ScreenToClient(hwnd, &mut point);
        if point.y < 42 {
            return LRESULT(HTCAPTION as isize);
        }
    }
    if msg == windows::Win32::UI::WindowsAndMessaging::WM_EXITSIZEMOVE {
        if let Some(path) = state_ptr
            .as_ref()
            .and_then(|state| state.position_file.as_ref())
        {
            let mut rect = windows::Win32::Foundation::RECT::default();
            if windows::Win32::UI::WindowsAndMessaging::GetWindowRect(hwnd, &mut rect).is_ok() {
                let _ = std::fs::write(path, format!("{},{}", rect.left, rect.top));
            }
        }
    }
    if msg == WM_LBUTTONUP {
        if let Some(state) = state_ptr.as_mut() {
            let x = lparam.0 as i16 as i32;
            let y = (lparam.0 >> 16) as i16 as i32;
            if (82..125).contains(&y) {
                match x {
                    10..=60 => state.timer.move_zone(state.timer.zone.saturating_sub(1)),
                    61..=110 => state.timer.move_zone((state.timer.zone + 1).min(98)),
                    111..=164 => {
                        state.timer.started.get_or_insert_with(Instant::now);
                    }
                    165..=215 => state.timer.stop(),
                    216..=290 => {
                        let _ = state.set_overlay_visible(false);
                    }
                    _ => {}
                }
                let _ = state.render_overlay();
            }
        }
        return LRESULT(0);
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}

fn add_tray_icon(hwnd: HWND) -> Result<()> {
    unsafe {
        let mut nid: NOTIFYICONDATAW = zeroed();
        nid.cbSize = size_of::<NOTIFYICONDATAW>() as u32;
        nid.hWnd = hwnd;
        nid.uID = 1;
        nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
        nid.uCallbackMessage = WM_TRAY_ICON;
        nid.hIcon = LoadIconW(None, IDI_APPLICATION)?;
        let tip: Vec<u16> = "Exile Desk Spike (Win32+D2D)".encode_utf16().collect();
        let copy_len = tip.len().min(nid.szTip.len().saturating_sub(1));
        nid.szTip[..copy_len].copy_from_slice(&tip[..copy_len]);
        if !Shell_NotifyIconW(NIM_ADD, &nid).as_bool() {
            return Err(Error::from_win32());
        }
        Ok(())
    }
}

fn remove_tray_icon(hwnd: HWND) {
    unsafe {
        let mut nid: NOTIFYICONDATAW = zeroed();
        nid.cbSize = size_of::<NOTIFYICONDATAW>() as u32;
        nid.hWnd = hwnd;
        nid.uID = 1;
        let _ = Shell_NotifyIconW(NIM_DELETE, &nid);
    }
}

fn run() -> Result<()> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }

    let result = (|| -> Result<()> {
        let args: Vec<_> = std::env::args_os().collect();
        let start_visible = args.iter().any(|arg| arg == "--overlay");
        let value = |key| {
            args.windows(2)
                .find(|pair| pair[0] == key)
                .map(|pair| &pair[1])
        };
        let key = value("--key")
            .and_then(|value| value.to_str())
            .filter(|value| value.len() == 1 && value.as_bytes()[0].is_ascii_uppercase())
            .map_or(b'T', |value| value.as_bytes()[0]);
        let background_alpha = value("--opacity")
            .and_then(|value| value.to_str())
            .and_then(|value| value.parse::<u8>().ok())
            .filter(|value| *value <= 100)
            .map_or(0.78, |value| f32::from(value) / 100.0);
        let position_file = value("--position-file").map(std::path::PathBuf::from);
        let position = position_file
            .as_ref()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| {
                let (x, y) = text.split_once(',')?;
                Some(POINT {
                    x: x.parse().ok()?,
                    y: y.parse().ok()?,
                })
            })
            .filter(|point| {
                use windows::Win32::Graphics::Gdi::{MonitorFromPoint, MONITOR_DEFAULTTONULL};
                !unsafe { MonitorFromPoint(*point, MONITOR_DEFAULTTONULL) }.is_invalid()
            });

        let hinstance: HINSTANCE = unsafe { GetModuleHandleW(None)? }.into();
        let tray_class = w!("ExileDeskSpikeTrayClass");
        let overlay_class = w!("ExileDeskSpikeOverlayClass");

        let wc_tray = WNDCLASSW {
            lpfnWndProc: Some(tray_wnd_proc),
            hInstance: hinstance,
            lpszClassName: tray_class,
            ..Default::default()
        };
        let wc_overlay = WNDCLASSW {
            lpfnWndProc: Some(overlay_wnd_proc),
            hInstance: hinstance,
            lpszClassName: overlay_class,
            ..Default::default()
        };

        unsafe {
            RegisterClassW(&wc_tray);
            RegisterClassW(&wc_overlay);
        }

        let tray_hwnd = unsafe {
            CreateWindowExW(
                Default::default(),
                tray_class,
                w!("Exile Desk Spike Tray"),
                Default::default(),
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                0,
                0,
                None,
                None,
                hinstance,
                None,
            )?
        };

        let overlay_ex_style = WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
        let overlay_hwnd = unsafe {
            CreateWindowExW(
                overlay_ex_style,
                overlay_class,
                w!("Exile Desk Spike Overlay"),
                WS_POPUP,
                position.map_or(OVERLAY_X, |point| point.x),
                position.map_or(OVERLAY_Y, |point| point.y),
                OVERLAY_W,
                OVERLAY_H,
                None,
                None,
                hinstance,
                None,
            )?
        };

        let d2d_factory: ID2D1Factory =
            unsafe { D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None)? };
        let dwrite_factory: IDWriteFactory =
            unsafe { DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)? };

        let title_format: IDWriteTextFormat = unsafe {
            dwrite_factory.CreateTextFormat(
                w!("Segoe UI"),
                None,
                DWRITE_FONT_WEIGHT_SEMI_BOLD,
                DWRITE_FONT_STYLE_NORMAL,
                DWRITE_FONT_STRETCH_NORMAL,
                14.0,
                w!("en-US"),
            )?
        };
        let body_format: IDWriteTextFormat = unsafe {
            dwrite_factory.CreateTextFormat(
                w!("Segoe UI"),
                None,
                DWRITE_FONT_WEIGHT_NORMAL,
                DWRITE_FONT_STYLE_NORMAL,
                DWRITE_FONT_STRETCH_NORMAL,
                12.0,
                w!("en-US"),
            )?
        };

        let mut state = Box::new(AppState {
            tray_hwnd,
            overlay_hwnd,
            overlay_visible: false,
            game_visible: false,
            click_through: false,
            timer: RouteTimer::new(),
            background_alpha,
            position_file,
            d2d_factory,
            dwrite_factory,
            title_format,
            body_format,
        });

        unsafe {
            SetWindowLongPtrW(
                tray_hwnd,
                windows::Win32::UI::WindowsAndMessaging::GWLP_USERDATA,
                (&mut *state as *mut AppState) as isize,
            );
        }

        unsafe {
            SetWindowLongPtrW(
                overlay_hwnd,
                windows::Win32::UI::WindowsAndMessaging::GWLP_USERDATA,
                (&mut *state as *mut AppState) as isize,
            );
            let _ = RegisterHotKey(
                tray_hwnd,
                HOTKEY_ID,
                MOD_CONTROL | MOD_ALT | MOD_NOREPEAT,
                u32::from(key),
            );
        }
        add_tray_icon(tray_hwnd)?;
        if start_visible {
            state.set_overlay_visible(true)?;
        }

        let mut msg = MSG::default();
        unsafe {
            while GetMessageW(&mut msg, None, 0, 0).into() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }

        let _ = unsafe { UnregisterHotKey(state.tray_hwnd, HOTKEY_ID) };
        remove_tray_icon(state.tray_hwnd);
        let _ = state.tray_hwnd;
        let _ = state.dwrite_factory;
        Ok(())
    })();

    unsafe {
        CoUninitialize();
    }
    result
}

fn main() {
    if let Err(err) = run() {
        eprintln!("spike-win32-d2d failed: {err}");
        std::process::exit(1);
    }
}
