//! Surface temporaire du personnage. Seule la fenêtre principale pilote sa position.
//! La fenêtre fille ne reçoit que les textures de l’aperçu puis les poses du modèle.
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{
    ipc::Channel, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

pub const LABEL: &str = "desktop-avatar";
const UNAVAILABLE: &str = "Aperçu sur le bureau indisponible.";

#[derive(Clone, Deserialize, Serialize)]
pub struct Appearance {
    id: u32,
    skin: String,
    slim: bool,
    cape: Option<String>,
    elytra: bool,
}

#[derive(Serialize)]
pub struct Bounds {
    left: f64,
    top: f64,
    right: f64,
    bottom: f64,
}

#[derive(Clone, Copy)]
struct Placement {
    origin: PhysicalPosition<i32>,
    // Inclut le zoom de l'interface et la densité de l'écran.
    pixels_per_css: f64,
}

impl Placement {
    fn position(self, x: f64, y: f64) -> PhysicalPosition<i32> {
        PhysicalPosition::new(
            (self.origin.x as f64 + x * self.pixels_per_css).round() as i32,
            (self.origin.y as f64 + y * self.pixels_per_css).round() as i32,
        )
    }

    fn bounds(self, screen: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Bounds {
        let left = (screen.x as f64 - self.origin.x as f64) / self.pixels_per_css;
        let top = (screen.y as f64 - self.origin.y as f64) / self.pixels_per_css;
        Bounds {
            left,
            top,
            right: left + size.width as f64 / self.pixels_per_css,
            bottom: top + size.height as f64 / self.pixels_per_css,
        }
    }
}

struct Drag {
    appearance: Appearance,
    placement: Placement,
    frames: Option<Channel<Vec<f64>>>,
    visible: bool,
}

#[derive(Default)]
pub struct DesktopAvatar(Mutex<Option<Drag>>);

fn check(window: &WebviewWindow, label: &str) -> Result<(), &'static str> {
    if window.label() == label {
        Ok(())
    } else {
        Err(UNAVAILABLE)
    }
}

#[tauri::command]
pub async fn avatar_open(
    window: WebviewWindow,
    state: State<'_, DesktopAvatar>,
    appearance: Appearance,
    viewport: f64,
    width: f64,
    height: f64,
) -> Result<Bounds, &'static str> {
    check(&window, "main")?;
    // Wayland ne permet pas de positionner librement une fenêtre sur le bureau.
    #[cfg(target_os = "linux")]
    if std::env::var_os("WAYLAND_DISPLAY").is_some() {
        return Err(UNAVAILABLE);
    }
    let valid_png = |s: &str| s.starts_with("data:image/png;base64,") && s.len() <= 2_000_000;
    if !valid_png(&appearance.skin)
        || appearance.cape.as_deref().is_some_and(|s| !valid_png(s))
        || !(1.0..=2048.0).contains(&width)
        || !(1.0..=2048.0).contains(&height)
        || !viewport.is_finite()
        || viewport <= 0.0
    {
        return Err(UNAVAILABLE);
    }
    let screen = window.current_monitor().ok().flatten().ok_or(UNAVAILABLE)?;
    let placement = Placement {
        origin: window.inner_position().map_err(|_| UNAVAILABLE)?,
        pixels_per_css: window.inner_size().map_err(|_| UNAVAILABLE)?.width as f64 / viewport,
    };
    if !(0.5..=8.0).contains(&placement.pixels_per_css) {
        return Err(UNAVAILABLE);
    }
    let id = appearance.id;
    let zoom = placement.pixels_per_css / screen.scale_factor();
    let builder = WebviewWindowBuilder::new(
        window.app_handle(),
        LABEL,
        WebviewUrl::App("avatar.html".into()),
    )
    .title("Avatar Clover")
    .parent(&window)
    .map_err(|_| UNAVAILABLE)?
    .inner_size(width * zoom, height * zoom)
    .decorations(false)
    .transparent(true)
    .background_color(tauri::utils::config::Color(0, 0, 0, 0))
    .shadow(false)
    .resizable(false)
    .skip_taskbar(true)
    .focused(false)
    .focusable(false)
    .visible(false);
    {
        let mut current = state.0.lock().unwrap();
        if current.is_some() {
            return Err(UNAVAILABLE);
        }
        *current = Some(Drag {
            appearance,
            placement,
            frames: None,
            visible: false,
        });
    }
    let overlay = builder.build().map_err(|_| {
        let _ = dismiss(window.app_handle(), Some(id));
        UNAVAILABLE
    })?;
    // macOS peut rendre une fenêtre fille visible dès son rattachement.
    if overlay.set_ignore_cursor_events(true).is_err() || overlay.hide().is_err() {
        let _ = dismiss(window.app_handle(), Some(id));
        return Err(UNAVAILABLE);
    }
    // La page principale a pu être rechargée pendant la création de la WebView.
    if state
        .0
        .lock()
        .unwrap()
        .as_ref()
        .is_none_or(|d| d.appearance.id != id)
    {
        let _ = overlay.destroy();
        return Err(UNAVAILABLE);
    }
    Ok(placement.bounds(*screen.position(), *screen.size()))
}

#[tauri::command]
pub fn avatar_connect(
    window: WebviewWindow,
    state: State<'_, DesktopAvatar>,
    frames: Channel<Vec<f64>>,
) -> Result<Appearance, &'static str> {
    check(&window, LABEL)?;
    let mut current = state.0.lock().unwrap();
    let drag = current.as_mut().ok_or(UNAVAILABLE)?;
    drag.frames = Some(frames);
    Ok(drag.appearance.clone())
}

#[tauri::command]
pub fn avatar_frame(
    window: WebviewWindow,
    state: State<'_, DesktopAvatar>,
    id: u32,
    x: f64,
    y: f64,
    pose: Vec<f64>,
) -> Result<bool, &'static str> {
    check(&window, "main")?;
    let (placement, frames, visible) = {
        let current = state.0.lock().unwrap();
        let drag = current
            .as_ref()
            .filter(|d| d.appearance.id == id)
            .ok_or(UNAVAILABLE)?;
        (drag.placement, drag.frames.clone(), drag.visible)
    };
    let Some(frames) = frames else {
        return Ok(false);
    };
    let overlay = window.get_webview_window(LABEL).ok_or(UNAVAILABLE)?;
    overlay
        .set_position(placement.position(x, y))
        .map_err(|_| UNAVAILABLE)?;
    frames.send(pose).map_err(|_| UNAVAILABLE)?;
    Ok(visible)
}

/// Tauri active la fenêtre en l'affichant, même sans `focusable` : la fenêtre principale perdrait le
/// focus, ce qui annule la prise en cours.
#[cfg(windows)]
fn show(window: &WebviewWindow) -> Result<(), &'static str> {
    use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
    let hwnd = window.hwnd().map_err(|_| UNAVAILABLE)?;
    // SAFETY: la fenêtre vient de Tauri et vit pendant l'appel.
    unsafe { ShowWindow(hwnd.0 as _, SW_SHOWNOACTIVATE) };
    Ok(())
}

#[cfg(not(windows))]
fn show(window: &WebviewWindow) -> Result<(), &'static str> {
    window.show().map_err(|_| UNAVAILABLE)
}

#[tauri::command]
pub fn avatar_show(
    window: WebviewWindow,
    state: State<'_, DesktopAvatar>,
    id: u32,
) -> Result<(), &'static str> {
    check(&window, LABEL)?;
    if state
        .0
        .lock()
        .unwrap()
        .as_ref()
        .is_none_or(|d| d.appearance.id != id)
    {
        return Err(UNAVAILABLE);
    }
    show(&window)?;
    if let Some(drag) = state
        .0
        .lock()
        .unwrap()
        .as_mut()
        .filter(|d| d.appearance.id == id)
    {
        drag.visible = true;
    }
    Ok(())
}

#[tauri::command]
pub fn avatar_close(window: WebviewWindow, id: u32) -> Result<(), &'static str> {
    check(&window, "main")?;
    dismiss(window.app_handle(), Some(id))
}

pub fn dismiss(app: &tauri::AppHandle, id: Option<u32>) -> Result<(), &'static str> {
    {
        let state = app.state::<DesktopAvatar>();
        let mut current = state.0.lock().unwrap();
        if current
            .as_ref()
            .is_none_or(|d| id.is_some_and(|id| d.appearance.id != id))
        {
            return Ok(());
        }
        current.take();
    }
    if let Some(overlay) = app.get_webview_window(LABEL) {
        let _ = overlay.hide();
        overlay.destroy().map_err(|_| UNAVAILABLE)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn drag_preserves_zoom_and_negative_monitor_coordinates() {
        let place = Placement {
            origin: (-2500, 200).into(),
            pixels_per_css: 2.5,
        };
        assert_eq!(
            place.position(-40.0, 32.0),
            PhysicalPosition::new(-2600, 280)
        );
        let b = place.bounds((-3000, 0).into(), (3000, 2000).into());
        assert_eq!(
            [b.left, b.top, b.right, b.bottom],
            [-200.0, -80.0, 1000.0, 720.0]
        );
    }
}
