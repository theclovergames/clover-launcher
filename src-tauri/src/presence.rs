//! Discord Rich Presence : « Joue à Clover Games », ou à Minecraft avec le serveur rejoint.
//!
//! L'identifiant d'application est public (il figure dans tout statut Discord) ; aucun secret.
//! Discord fermé ou absent n'est jamais une erreur : on réessaie discrètement au changement
//! d'état suivant et toutes les 30 s. Le nom affiché après « Joue à » est celui de
//! l'application Discord.

use std::sync::{
    mpsc::{self, Receiver, RecvTimeoutError, SyncSender},
    Arc, Mutex,
};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use discord_rich_presence::{
    activity::{Activity, Assets, Button, Timestamps},
    DiscordIpc,
};

#[cfg(windows)]
use discord_rich_presence::DiscordIpcClient;
#[cfg(unix)]
mod unix;
#[cfg(unix)]
use unix::DiscordIpcClient;

use crate::game::quick_play::Joined;

const APPLICATION_ID: &str = "1556616919925268480";
/// Clé de l'image téléversée dans Rich Presence → Art Assets de l'application Discord.
const LOGO_KEY: &str = "logo";
const SERVER_HOST: &str = "play.clovergames.fr";
const DISCORD_URL: &str = "https://discord.gg/theclovergames";
const SITE_URL: &str = "https://clovergames.fr";
/// Tête du skin, rendue par Minotar ; Discord accepte une URL comme image. Pas Crafatar : il
/// renvoie le robot de Discord vers une page d'erreur (crafatar/crafatar#322).
const HEAD_URL: &str = "https://minotar.net/helm";
/// Délai entre deux tentatives de connexion quand Discord est fermé ou absent.
const RETRY: Duration = Duration::from_secs(30);
/// Discord refuse un état de plus de 128 caractères.
const MAX_ADDRESS: usize = 100;

/// Compte actif, en petite image : sa tête et son pseudo au survol.
#[derive(Debug, Clone, PartialEq)]
pub struct Player {
    pub uuid: String,
    pub name: String,
}

/// Ce que voient les amis Discord.
#[derive(Debug, Clone, PartialEq)]
pub enum State {
    /// Launcher ouvert, pas de partie.
    Launcher,
    /// Minecraft tourne depuis `since` (secondes Unix).
    Playing { since: i64, place: Place },
}

/// Où en est la partie.
#[derive(Debug, Clone, PartialEq)]
pub enum Place {
    /// Lieu inconnu : partie que le journal Quick Play ne nomme pas (avant 1.20), ou jeu dont le
    /// titre ne dit pas quand il quitte le menu (avant 1.15).
    Unknown,
    /// Menu du jeu, sur aucun serveur ni monde.
    Menu,
    /// Sur Clover Games (`play.clovergames.fr` ou un de ses modes).
    Clover,
    /// Sur un autre serveur, par son nom de domaine public.
    Server(String),
    /// Sur un autre serveur, sans son adresse : IP (souvent celle d'un particulier) ou nom local.
    PrivateServer,
    World,
    Realms,
}

impl State {
    pub fn playing_now(place: Place) -> Self {
        let since = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |elapsed| elapsed.as_secs() as i64);
        Self::Playing { since, place }
    }
}

pub struct Presence {
    desired: Arc<Mutex<Desired>>,
    changed: SyncSender<()>,
}

#[derive(Clone, Default, PartialEq)]
struct Desired {
    enabled: bool,
    state: Option<State>,
    player: Option<Player>,
}

impl Presence {
    pub fn start() -> Self {
        let desired = Arc::new(Mutex::new(Desired::default()));
        // Une notification en attente suffit : le thread publie l'état le plus récent.
        let (changed, changes) = mpsc::sync_channel(1);
        let state = Arc::clone(&desired);
        if let Err(error) = std::thread::Builder::new().name("discord-presence".into()).spawn(move || publish_changes(&state, changes)) {
            eprintln!("[discord] {error}");
        }
        Self { desired, changed }
    }

    fn update(&self, change: impl FnOnce(&mut Desired)) {
        let mut desired = self.desired.lock().expect("état Discord");
        let previous = desired.clone();
        change(&mut desired);
        if *desired != previous {
            let _ = self.changed.try_send(());
        }
    }

    /// Active ou désactive le statut (réglage « Afficher mon activité sur Discord »).
    pub fn set_enabled(&self, enabled: bool) {
        self.update(|desired| desired.enabled = enabled);
    }

    pub fn set_state(&self, state: State) {
        self.update(|desired| desired.state = Some(state));
    }

    /// Suit la partie en cours (`Place::follow`). Relu toutes les 2 s : ne republie que si le lieu
    /// change, et garde l'heure de début.
    pub fn follow(&self, in_world: Option<bool>, joined: Option<&Joined>) {
        self.update(|desired| {
            if let Some(State::Playing { place, .. }) = &mut desired.state {
                *place = place.follow(in_world, joined);
            }
        });
    }

    /// Changement de compte actif (`None` : plus aucun compte connecté).
    pub fn set_player(&self, player: Option<Player>) {
        self.update(|desired| desired.player = player);
    }
}

fn publish_changes(desired: &Mutex<Desired>, changes: Receiver<()>) {
    let mut client: Option<DiscordIpcClient> = None;
    loop {
        match changes.recv_timeout(RETRY) {
            Ok(()) => {}
            Err(RecvTimeoutError::Timeout) if client.is_none() => {}
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => return,
        }

        let snapshot = desired.lock().expect("état Discord").clone();
        if !snapshot.enabled {
            if let Some(mut client) = client.take() {
                let _ = client.clear_activity();
                let _ = client.close();
            }
        } else if snapshot.state.is_some() {
            publish(desired, &mut client);
        }
    }
}

fn publish(desired: &Mutex<Desired>, connection: &mut Option<DiscordIpcClient>) {
    // Une connexion coupée (Discord redémarré) échoue à l'envoi : on repart de zéro une fois.
    for _ in 0..2 {
        if connection.is_none() {
            let mut client = DiscordIpcClient::new(APPLICATION_ID);
            if client.connect().is_err() {
                return;
            }
            *connection = Some(client);
        }
        // Le réglage ou le compte actif peut avoir changé pendant la connexion.
        let snapshot = desired.lock().expect("état Discord").clone();
        let Some(state) = snapshot.state.filter(|_| snapshot.enabled) else { return };
        let client = connection.as_mut().expect("client connecté");
        if client.set_activity(activity(state, snapshot.player.as_ref())).is_ok() {
            return;
        }
        *connection = None;
    }
}

impl Place {
    /// Lieu d'une partie sur ce serveur.
    pub fn server(address: &str) -> Self {
        if is_clover_address(address) {
            Self::Clover
        } else if is_public_name(address) {
            Self::Server(address.chars().take(MAX_ADDRESS).collect())
        } else {
            Self::PrivateServer
        }
    }

    /// Lieu qui suit celui-ci, d'après la fenêtre du jeu (`in_world` : une partie y est ouverte,
    /// `None` si son titre ne le dit pas) et la dernière connexion de la partie (`joined`).
    pub fn follow(&self, in_world: Option<bool>, joined: Option<&Joined>) -> Self {
        match (in_world, joined) {
            // Menu du jeu : plus sur aucun serveur, même si le journal garde le dernier rejoint.
            (Some(false), _) => Self::Menu,
            (_, Some(Joined::Server(server))) => Self::server(&server.address),
            (_, Some(Joined::World)) => Self::World,
            (_, Some(Joined::Realms)) => Self::Realms,
            // Partie ouverte depuis le menu, sans connexion notée : avant 1.20, ou journal pas
            // encore écrit.
            (Some(true), None) if *self == Self::Menu => Self::Unknown,
            _ => self.clone(),
        }
    }
}

/// Adresse d'un serveur Clover Games : `play.clovergames.fr` ou un mode
/// (`bedwars.play.clovergames.fr`), avec ou sans port.
fn is_clover_address(address: &str) -> bool {
    let host = host(address);
    host == "clovergames.fr" || host.ends_with(".clovergames.fr")
}

/// Nom de domaine public, qu'on peut montrer aux amis Discord : ni adresse IP (IPv4, IPv6), ni nom
/// local (`localhost`, nom sans point, `.local`, `.lan`…).
fn is_public_name(address: &str) -> bool {
    const LOCAL_SUFFIXES: &[&str] = &[".local", ".lan", ".home", ".internal", ".localhost", ".localdomain"];
    let host = host(address);
    !host.contains([':', '[', ']']) && host.parse::<std::net::IpAddr>().is_err() && host.contains('.') && !LOCAL_SUFFIXES.iter().any(|suffix| host.ends_with(suffix))
}

/// Hôte d'une adresse de serveur, sans port ni point final, en minuscules.
fn host(address: &str) -> String {
    address.rsplit_once(':').map_or(address, |(host, _)| host).trim_end_matches('.').to_ascii_lowercase()
}

fn activity(state: State, player: Option<&Player>) -> Activity<'static> {
    let mut assets = Assets::new().large_image(LOGO_KEY).large_text(concat!("Clover Launcher v", env!("CARGO_PKG_VERSION")));
    if let Some(player) = player {
        assets = assets.small_image(format!("{HEAD_URL}/{}/64.png", player.uuid.replace('-', ""))).small_text(player.name.clone());
    }
    let base = Activity::new()
        .assets(assets)
        .buttons(vec![Button::new("Rejoindre le Discord", DISCORD_URL), Button::new("Site", SITE_URL)]);
    let State::Playing { since, place } = state else {
        return base.details("Dans le launcher").state("Prépare sa partie");
    };
    let (details, place) = match place {
        Place::Clover => ("Joue à Clover Games", Some(format!("Sur {SERVER_HOST}"))),
        Place::Server(address) => ("Joue à Minecraft", Some(format!("Sur {address}"))),
        Place::PrivateServer => ("Joue à Minecraft", Some("Sur un autre serveur".into())),
        Place::World => ("Joue à Minecraft", Some("En solo".into())),
        Place::Realms => ("Joue à Minecraft", Some("Sur Realms".into())),
        Place::Menu => ("Joue à Minecraft", Some("Dans le menu".into())),
        Place::Unknown => ("Joue à Minecraft", None),
    };
    let activity = base.details(details).timestamps(Timestamps::new().start(since));
    match place {
        Some(place) => activity.state(place),
        None => activity,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn playing_state_carries_start_time() {
        let State::Playing { since, .. } = State::playing_now(Place::Clover) else { panic!("attendu : Playing") };
        assert!(since > 1_700_000_000);
    }

    #[test]
    fn logo_shows_launcher_version_in_every_activity() {
        let player = Player { uuid: "069a79f4-44e9-4726-a5be-fca90e38aaf5".into(), name: "Notch".into() };
        let expected = format!("Clover Launcher v{}", env!("CARGO_PKG_VERSION"));
        let launcher = serde_json::to_value(activity(State::Launcher, None)).unwrap();
        assert_eq!(launcher["assets"]["large_text"], expected);
        for place in [Place::Unknown, Place::Menu, Place::Clover, Place::Server("mc.hypixel.net".into()), Place::PrivateServer, Place::World, Place::Realms] {
            let playing = serde_json::to_value(activity(State::Playing { since: 1_790_000_000, place }, Some(&player))).unwrap();
            assert_eq!(playing["assets"]["large_text"], expected);
            assert_eq!(playing["assets"]["small_text"], player.name);
        }
    }

    #[test]
    fn recognises_clover_addresses() {
        assert_eq!(Place::server("play.clovergames.fr"), Place::Clover);
        assert_eq!(Place::server("Bedwars.Play.CloverGames.fr:25565"), Place::Clover);
        assert_eq!(Place::server("mc.hypixel.net"), Place::Server("mc.hypixel.net".into()));
        assert_eq!(Place::server("clovergames.fr.example.com"), Place::Server("clovergames.fr.example.com".into()));
        assert_eq!(Place::server("notclovergames.fr"), Place::Server("notclovergames.fr".into()));
        let long = format!("{}.example.com", "a".repeat(300));
        assert_eq!(Place::server(&long), Place::Server("a".repeat(MAX_ADDRESS)));
    }

    #[test]
    fn keeps_ip_and_local_addresses_private() {
        for address in ["192.168.1.20", "86.75.30.9:25565", "[2001:db8::1]:25565", "2001:db8::1", "::1", "localhost", "localhost:25565", "minecraft", "serveur.local", "mc.lan:25565", "box.home", "LOCALHOST."] {
            assert_eq!(Place::server(address), Place::PrivateServer, "{address}");
        }
        assert_eq!(Place::server("mc.hypixel.net:25565"), Place::Server("mc.hypixel.net:25565".into()));
    }

    #[test]
    fn follows_the_current_connection() {
        let server = |address: &str| Joined::Server(crate::store::RecentServer { address: address.into(), name: String::new() });
        let clover = server("play.clovergames.fr");
        assert_eq!(Place::Menu.follow(Some(true), Some(&clover)), Place::Clover);
        // Revenu au menu après Clover Games.
        assert_eq!(Place::Clover.follow(Some(false), Some(&clover)), Place::Menu);
        assert_eq!(Place::Menu.follow(None, Some(&server("mc.hypixel.net"))), Place::Server("mc.hypixel.net".into()));
        assert_eq!(Place::Menu.follow(Some(true), Some(&Joined::World)), Place::World);
        // Partie ouverte que le journal ne nomme pas : plus au menu, lieu inconnu.
        assert_eq!(Place::Menu.follow(Some(true), None), Place::Unknown);
        // Lancé vers Clover Games, connexion pas encore notée : on garde la destination.
        assert_eq!(Place::Clover.follow(Some(true), None), Place::Clover);
        assert_eq!(Place::Unknown.follow(None, None), Place::Unknown);
    }

    #[test]
    fn joined_server_updates_the_game_state_only() {
        let presence = Presence::start();
        presence.follow(Some(false), None);
        assert_eq!(presence.desired.lock().unwrap().state, None);
        presence.set_state(State::Playing { since: 1_790_000_000, place: Place::Clover });
        presence.follow(Some(false), None);
        assert_eq!(presence.desired.lock().unwrap().state, Some(State::Playing { since: 1_790_000_000, place: Place::Menu }));
    }

    #[test]
    fn pending_changes_coalesce_to_the_latest_activity() {
        let (changed, changes) = mpsc::sync_channel(1);
        let presence = Presence { desired: Arc::default(), changed };
        presence.set_state(State::Launcher);
        presence.set_state(State::playing_now(Place::Clover));
        presence.set_enabled(true);
        assert_eq!(changes.try_iter().count(), 1);
        let desired = presence.desired.lock().unwrap();
        assert!(desired.enabled);
        assert!(matches!(desired.state, Some(State::Playing { place: Place::Clover, .. })));
    }
}
