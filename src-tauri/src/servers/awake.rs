//! Machine gardée éveillée tant qu'un serveur tourne : une mise en veille couperait la partie des
//! amis connectés. Sur Mac, l'activité est aussi « sensible à la latence » : pas d'App Nap ni de
//! minuteries regroupées pour le launcher caché, où tourne l'agent playit.gg qui relaie les joueurs.

use std::sync::Mutex;

/// Compte des serveurs lancés ; la demande au système vit tant qu'il en reste un.
#[derive(Default)]
pub struct Awake(Mutex<(usize, Option<Token>)>);

impl Awake {
    pub fn acquire(&self) {
        let mut state = self.0.lock().expect("éveil");
        state.0 += 1;
        if state.1.is_none() {
            state.1 = Token::begin();
        }
    }

    pub fn release(&self) {
        let mut state = self.0.lock().expect("éveil");
        state.0 = state.0.saturating_sub(1);
        if state.0 == 0 {
            state.1 = None;
        }
    }
}

#[cfg(any(target_os = "macos", windows))]
const REASON: &str = "Serveur Minecraft lancé dans le Clover Launcher";

#[cfg(target_os = "macos")]
struct Token(objc2::rc::Retained<objc2::runtime::ProtocolObject<dyn objc2::runtime::NSObjectProtocol>>);

// SAFETY: NSProcessInfo est utilisable depuis n'importe quel fil ; le jeton ne sert qu'à `endActivity`.
#[cfg(target_os = "macos")]
unsafe impl Send for Token {}

#[cfg(target_os = "macos")]
impl Token {
    fn begin() -> Option<Self> {
        use objc2_foundation::{NSActivityOptions, NSProcessInfo, NSString};
        let options = NSActivityOptions::UserInitiated | NSActivityOptions::LatencyCritical;
        Some(Self(NSProcessInfo::processInfo().beginActivityWithOptions_reason(options, &NSString::from_str(REASON))))
    }
}

#[cfg(target_os = "macos")]
impl Drop for Token {
    fn drop(&mut self) {
        // SAFETY: jeton rendu par `beginActivityWithOptions:reason:`, terminé une seule fois.
        unsafe { objc2_foundation::NSProcessInfo::processInfo().endActivity(&self.0) }
    }
}

#[cfg(windows)]
struct Token(windows_sys::Win32::Foundation::HANDLE);

// SAFETY: une demande d'alimentation n'est pas liée au fil qui l'a créée (contrairement à
// `SetThreadExecutionState`).
#[cfg(windows)]
unsafe impl Send for Token {}

#[cfg(windows)]
impl Token {
    fn begin() -> Option<Self> {
        use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::System::Power::{PowerCreateRequest, PowerRequestSystemRequired, PowerSetRequest};
        use windows_sys::Win32::System::Threading::{POWER_REQUEST_CONTEXT_SIMPLE_STRING, REASON_CONTEXT, REASON_CONTEXT_0};
        // `POWER_REQUEST_CONTEXT_VERSION` (module SystemServices de windows-sys, non activé).
        const POWER_REQUEST_CONTEXT_VERSION: u32 = 0;
        let mut reason: Vec<u16> = REASON.encode_utf16().chain(std::iter::once(0)).collect();
        let context = REASON_CONTEXT { Version: POWER_REQUEST_CONTEXT_VERSION, Flags: POWER_REQUEST_CONTEXT_SIMPLE_STRING, Reason: REASON_CONTEXT_0 { SimpleReasonString: reason.as_mut_ptr() } };
        // SAFETY: `context` et sa chaîne vivent jusqu'au retour ; la poignée est fermée par `drop`.
        unsafe {
            let handle = PowerCreateRequest(&context);
            if handle.is_null() || handle == INVALID_HANDLE_VALUE {
                return None;
            }
            if PowerSetRequest(handle, PowerRequestSystemRequired) == 0 {
                CloseHandle(handle);
                return None;
            }
            Some(Self(handle))
        }
    }
}

#[cfg(windows)]
impl Drop for Token {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Power::{PowerClearRequest, PowerRequestSystemRequired};
        // SAFETY: poignée créée par `PowerCreateRequest`, fermée une seule fois.
        unsafe {
            PowerClearRequest(self.0, PowerRequestSystemRequired);
            CloseHandle(self.0);
        }
    }
}

/// shortcut: rien sous Linux (il faudrait logind par D-Bus), à faire si des joueurs le demandent.
#[cfg(not(any(target_os = "macos", windows)))]
struct Token;

#[cfg(not(any(target_os = "macos", windows)))]
impl Token {
    #[allow(clippy::unnecessary_wraps)]
    fn begin() -> Option<Self> {
        Some(Self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_request_lasts_while_a_server_runs() {
        let awake = Awake::default();
        awake.acquire();
        awake.acquire();
        awake.release();
        assert!(awake.0.lock().unwrap().1.is_some());
        awake.release();
        awake.release();
        let state = awake.0.lock().unwrap();
        assert_eq!(state.0, 0);
        assert!(state.1.is_none());
    }
}
