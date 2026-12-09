use serde::Deserialize;
use tauri::{Manager, PhysicalRect, WebviewWindow};
use tauri_plugin_window_state::{AppHandleExt, StateFlags, WindowExt};

pub const FLAGS: StateFlags = StateFlags::SIZE
    .union(StateFlags::POSITION)
    .union(StateFlags::MAXIMIZED);

#[derive(Deserialize)]
struct SavedWindows {
    main: Bounds,
}

// Champs enregistrés en pixels physiques par tauri-plugin-window-state.
#[derive(Deserialize)]
struct Bounds {
    width: u32,
    height: u32,
    x: i32,
    y: i32,
    prev_x: i32,
    prev_y: i32,
    maximized: bool,
}

impl Bounds {
    fn fits(&self, area: &PhysicalRect<i32, u32>) -> bool {
        let (x, y) = if self.maximized {
            (self.prev_x, self.prev_y)
        } else {
            (self.x, self.y)
        };
        let dx = i64::from(x) - i64::from(area.position.x);
        let dy = i64::from(y) - i64::from(area.position.y);
        // Sur macOS, une fenêtre sans cadre peut enregistrer sa taille agrandie comme taille normale.
        let saved_as_maximized =
            self.maximized && (self.width, self.height) == (area.size.width, area.size.height);
        !saved_as_maximized
            && self.width > 0
            && self.height > 0
            && dx >= 0
            && dy >= 0
            && dx + i64::from(self.width) <= i64::from(area.size.width)
            && dy + i64::from(self.height) <= i64::from(area.size.height)
    }
}

pub fn restore(window: &WebviewWindow) -> tauri::Result<()> {
    let app = window.app_handle();
    let file = app.path().app_config_dir()?.join(app.filename());
    let saved = std::fs::File::open(file)
        .ok()
        .and_then(|f| serde_json::from_reader::<_, SavedWindows>(f).ok());
    let flags = if let Some(saved) = saved {
        let screens = window.available_monitors()?;
        if screens
            .iter()
            .any(|screen| saved.main.fits(screen.work_area()))
        {
            FLAGS
        } else {
            StateFlags::MAXIMIZED
        }
    } else {
        FLAGS
    };
    window.restore_state(flags)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restores_normal_bounds_only_when_usable_on_the_monitor() {
        let screen = PhysicalRect {
            position: (0, 66).into(),
            size: (3024, 1730).into(),
        };
        let mut saved = Bounds {
            x: 0,
            y: 66,
            prev_x: 0,
            prev_y: -670,
            width: 3024,
            height: 1730,
            maximized: true,
        };
        assert!(!saved.fits(&screen));
        saved.prev_y = 66;
        assert!(!saved.fits(&screen));
        saved.width = 2200;
        saved.height = 1360;
        assert!(saved.fits(&screen));
        saved.maximized = false;
        saved.x = -1920;
        assert!(!saved.fits(&screen));
        let left = PhysicalRect {
            position: (-2560, 0).into(),
            size: (2560, 1600).into(),
        };
        saved.width = 1280;
        assert!(saved.fits(&left));
    }
}
