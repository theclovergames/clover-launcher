//! Stripe héberge la saisie de la carte. La fenêtre distante n'a aucune capacité Tauri.
//! Un retour n'est pas une preuve d'achat : seul le webhook du site déclenche la livraison.
use serde::Serialize;
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent}, AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;
use tokio::sync::{mpsc, oneshot, Mutex};
use url::Url;

const LABEL: &str = "shop-checkout";
static LOCK: Mutex<()> = Mutex::const_new(());

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Returned,
    Cancelled,
    Closed,
    Unsupported,
    Browser,
}

pub fn reserve(app: &AppHandle) -> Result<tokio::sync::MutexGuard<'static, ()>, String> {
    LOCK.try_lock().map_err(|_| {
        if let Some(window) = app.get_webview_window(LABEL) {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
        "Un paiement est déjà en cours.".to_owned()
    })
}

fn secure(url: &Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
}

fn session(url: &Url) -> Option<&str> {
    if !secure(url) || url.host_str() != Some("checkout.stripe.com") {
        return None;
    }
    // Le préfixe de routage de Stripe peut varier. Seul l’identifiant après
    // « pay » sert à reconnaître le retour de cette session.
    let mut path = url.path_segments()?;
    let prefix = path.next()?;
    if prefix.len() != 1 || !prefix.as_bytes()[0].is_ascii_alphanumeric() || path.next()? != "pay" {
        return None;
    }
    let id = path.next()?;
    let token = id.strip_prefix("cs_")?;
    (path.next().is_none()
        && !token.is_empty()
        && token
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_'))
    .then_some(id)
}

pub fn parse(value: &str) -> Result<Url, String> {
    // Le fragment de Checkout contient la configuration Stripe et peut dépasser 1 Ko.
    if value.len() <= 8192 && !value.contains(char::is_whitespace) {
        if let Ok(url) = Url::parse(value) {
            if session(&url).is_some() {
                return Ok(url);
            }
        }
    }
    Err("Paiement refusé : adresse de paiement inattendue.".into())
}

fn navigate(url: &Url, site: &Url, id: &str) -> Result<(), Outcome> {
    if matches!(url.as_str(), "about:blank" | "about:srcdoc") {
        return Ok(());
    }
    if !secure(url) {
        return Err(Outcome::Unsupported);
    }
    if url.origin() == site.origin() {
        return Err(match url.path() {
            "/shop" => Outcome::Cancelled,
            "/shop/success"
                if url
                    .query_pairs()
                    .any(|(key, value)| key == "session_id" && value == id) =>
            {
                Outcome::Returned
            }
            _ => Outcome::Unsupported,
        });
    }
    let host = url.host_str().unwrap_or_default();
    if [
        "stripe.com",
        "stripe.network",
        "stripecdn.com",
        "link.com",
        "hcaptcha.com",
    ]
    .iter()
    .any(|domain| {
        host == *domain
            || host
                .strip_suffix(domain)
                .is_some_and(|prefix| prefix.ends_with('.'))
    }) {
        return Ok(());
    }
    Err(Outcome::Unsupported)
}

/// WebKit (macOS, Linux) soumet aussi les iframes à `on_navigation`, sans les distinguer de la page :
/// le 3-D Secure d'une banque s'y affiche. La page elle-même est revérifiée à son chargement.
const FRAMES_FILTERED: bool = !cfg!(windows);

fn maybe_frame(url: &Url, outcome: &Outcome, frames_filtered: bool) -> bool {
    frames_filtered && *outcome == Outcome::Unsupported && url.scheme() == "https"
}

fn open_browser(app: &AppHandle, url: &Url) -> Result<Outcome, String> {
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|_| "Impossible d'ouvrir le navigateur.")?;
    Ok(Outcome::Browser)
}

// Une banque peut exiger une redirection ou une nouvelle fenêtre. Reprendre uniquement
// l'adresse Stripe initiale, jamais l'URL refusée, et conserver la même session de paiement.
async fn offer_browser(app: &AppHandle, url: &Url) -> Result<Outcome, String> {
    let (answer, response) = oneshot::channel();
    app.dialog()
        .message("Cette étape ne peut pas s’ouvrir dans Clover. Continuer le même paiement Stripe dans ton navigateur ?")
        .title("Paiement Stripe")
        .buttons(MessageDialogButtons::OkCancelCustom("Continuer".into(), "Fermer".into()))
        .show(move |accepted| { let _ = answer.send(accepted); });
    if response.await.unwrap_or(false) {
        open_browser(app, url)
    } else {
        Ok(Outcome::Closed)
    }
}

pub async fn open(app: &AppHandle, url: Url, browser: bool) -> Result<Outcome, String> {
    if browser {
        return open_browser(app, &url);
    }
    let site = Url::parse(&crate::site::base()).map_err(|_| "Adresse du site invalide.")?;
    let id = session(&url)
        .ok_or("Session de paiement invalide.")?
        .to_owned();
    let (events, mut receiver) = mpsc::channel(1);
    let navigation = events.clone();
    let popup = events.clone();
    let loaded = events.clone();
    let (page_site, page_id) = (site.clone(), id.clone());
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url.clone()))
        .title("Clover · Paiement Stripe")
        .inner_size(1024., 760.)
        .min_inner_size(400., 480.)
        .prevent_overflow()
        .center()
        .incognito(true)
        .devtools(false)
        .disable_drag_drop_handler()
        .on_download(|_, _| false)
        .on_new_window(move |_, _| {
            let _ = popup.try_send(Outcome::Unsupported);
            NewWindowResponse::Deny
        })
        .on_navigation(move |url| match navigate(url, &site, &id) {
            Ok(()) => true,
            Err(outcome) if maybe_frame(url, &outcome, FRAMES_FILTERED) => true,
            Err(outcome) => {
                let _ = navigation.try_send(outcome);
                false
            }
        })
        .on_page_load(move |_, payload| {
            // Évènement de la page seule, jamais d'une iframe.
            if FRAMES_FILTERED && payload.event() == PageLoadEvent::Started {
                if let Err(outcome) = navigate(payload.url(), &page_site, &page_id) {
                    let _ = loaded.try_send(outcome);
                }
            }
        })
        .build()
        .map_err(|_| "Impossible d'ouvrir la fenêtre Stripe.")?;
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            let _ = events.try_send(Outcome::Closed);
        }
    });
    if app.get_webview_window(LABEL).is_none() {
        return Ok(Outcome::Closed);
    }
    let outcome = receiver.recv().await.unwrap_or(Outcome::Closed);
    if outcome != Outcome::Closed {
        window
            .destroy()
            .map_err(|_| "Ferme la fenêtre Stripe avant de continuer.")?;
    }
    if outcome == Outcome::Unsupported {
        return offer_browser(app, &url).await;
    }
    Ok(outcome)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checkout_route_prefix_does_not_change_the_session() {
        let id = format!("cs_live_{}", "a".repeat(58));
        for prefix in ["c", "g", "1"] {
            let value = format!("https://checkout.stripe.com/{prefix}/pay/{id}#configuration");
            let url = parse(&value).unwrap();
            assert_eq!(url.as_str(), value);
            assert_eq!(session(&url), Some(id.as_str()));
            let site = Url::parse("https://clovergames.fr").unwrap();
            let success = site
                .join(&format!("/shop/success?session_id={id}"))
                .unwrap();
            assert_eq!(
                navigate(&success, &site, session(&url).unwrap()),
                Err(Outcome::Returned)
            );
        }
    }

    #[test]
    fn only_checkout_sessions_can_be_opened() {
        let value = format!(
            "https://checkout.stripe.com/c/pay/cs_test_a1#{}",
            "a".repeat(1500)
        );
        assert_eq!(parse(&value).unwrap().as_str(), value);
        for invalid in [
            "https://checkout.stripe.com/other",
            "https://checkout.stripe.com/other/pay/cs_live_a1",
            "https://checkout.stripe.com/a/redirect/cs_live_a1",
            "https://checkout.stripe.com/a/pay/cs_",
            "https://checkout.stripe.com/a/pay/cs_live_a1%2Fmore",
            "https://checkout.stripe.com/a/pay/cs_live_a1/",
            "https://checkout.stripe.com.evil.example/a/pay/cs_live_a1",
            "https://checkout.stripe.com@evil.example/a/pay/cs_live_a1",
            "https://checkout.stripe.com:444/c/pay/cs_test_a1",
            "https://user@checkout.stripe.com/c/pay/cs_test_a1",
            "https://checkout.stripe.com/c/pay/cs_test_a1/extra",
            "http://checkout.stripe.com/c/pay/cs_test_a1",
        ] {
            assert!(parse(invalid).is_err());
        }
    }

    #[test]
    fn bank_frame_does_not_close_the_payment_on_webkit() {
        let site = Url::parse("https://clovergames.fr").unwrap();
        let blocked = |value: &str, frames_filtered: bool| {
            let url = Url::parse(value).unwrap();
            navigate(&url, &site, "cs_test_a1")
                .is_err_and(|outcome| !maybe_frame(&url, &outcome, frames_filtered))
        };
        for bank in [
            "https://acs.banque.example/3ds/challenge",
            "https://acs.banque.example:8443/3ds/challenge",
        ] {
            assert!(!blocked(bank, true));
            // WebView2 ne soumet que la page : la banque y reste refusée.
            assert!(blocked(bank, false));
        }
        for value in [
            "https://clovergames.fr/shop",
            "https://clovergames.fr/shop/success?session_id=cs_test_a1",
            "http://acs.banque.example/",
            "file:///etc/",
            "tauri://localhost/",
        ] {
            assert!(blocked(value, true));
        }
    }

    #[test]
    fn only_the_current_session_can_return_from_stripe() {
        let site = Url::parse("https://clovergames.fr").unwrap();
        let visit = |value: &str| navigate(&site.join(value).unwrap(), &site, "cs_test_a1");
        assert_eq!(
            visit("/shop/success?session_id=cs_test_a1"),
            Err(Outcome::Returned)
        );
        assert_eq!(visit("/shop"), Err(Outcome::Cancelled));
        assert!(visit("https://hooks.stripe.com/3d_secure_2").is_ok());
        for invalid in [
            "/shop/success?session_id=cs_test_other",
            "https://clovergames.fr.example.org/shop",
            "https://evilstripe.com/",
            "https://tauri.localhost/",
            "tauri://localhost/",
            "file:///etc/",
        ] {
            assert_eq!(visit(invalid), Err(Outcome::Unsupported));
        }
    }
}
