//! Serveurs en pair à pair : quand la box n'ouvre pas le port, les
//! launchers de l'hôte et de l'ami se connectent l'un à l'autre (ICE : adresses locales, puis
//! adresses publiques trouvées par STUN), et la partie passe dans un canal de données WebRTC.
//! Le relais du launcher (`relay/p2p.js`) ne fait que les présenter : l'hôte y garde une WebSocket
//! ouverte sous son code d'invitation, l'ami y poste son offre et reçoit la réponse de l'hôte.
//!
//! Côté ami, Minecraft rejoint `localhost` : chaque connexion du jeu ouvre un canal vers l'hôte,
//! dont le launcher la passe au serveur. Si la connexion directe échoue (deux box strictes),
//! l'ami demande au relais un accès au TURN de Cloudflare, qui relaie la partie.

use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use bytes::BytesMut;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, watch};
use tokio::task::JoinSet;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::Message;
use webrtc::data_channel::{DataChannel, DataChannelEvent};
use webrtc::peer_connection::{
    PeerConnection, PeerConnectionBuilder, PeerConnectionEventHandler, RTCConfigurationBuilder, RTCIceGatheringState, RTCIceServer, RTCPeerConnectionState,
    RTCSessionDescription,
};

use super::Kind;

const RELAY: &str = "https://curseforge.clovergames.fr";
const USER_AGENT: &str = concat!("CloverLauncher/", env!("CARGO_PKG_VERSION"), " (+https://clovergames.fr)");
const STUN: &str = "stun:stun.cloudflare.com:3478";
/// Alphabet de Crockford, sans I, L, O ni U : un code se dicte sans ambiguïté.
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/// Candidats rassemblés avant d'envoyer l'offre ou la réponse : au-delà, STUN ne répond pas.
const GATHER_TIMEOUT: Duration = Duration::from_secs(5);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
/// Canal qui ne s'ouvre pas dans ce délai : la connexion est connectée, mais rien n'y passe.
const OPEN_TIMEOUT: Duration = Duration::from_secs(5);
/// Au-delà, le journal repart de zéro au lancement suivant.
const LOG_MAX: u64 = 1024 * 1024;
/// Le relais coupe une WebSocket muette au bout de 100 s.
const PING: Duration = Duration::from_secs(30);
const RECONNECT: Duration = Duration::from_secs(5);
const CHUNK: usize = 16 * 1024;
const FLUSH_TIMEOUT: Duration = Duration::from_secs(5);
/// Octets en attente dans un canal avant que la lecture du jeu ne patiente.
const SEND_BUFFER: usize = 1024 * 1024;
/// Canal ouvert avec l'offre : sans lui, elle ne négocie aucun transport de données.
const BOOTSTRAP: &str = "clover";
const GAME: &str = "minecraft";

static LOG: OnceLock<PathBuf> = OnceLock::new();

/// Journal du pair à pair (`logs/p2p.log`) : sous Windows, la sortie d'erreur du launcher ne va
/// nulle part, et c'est le seul moyen de savoir quelle étape a échoué chez un ami.
pub fn log_to(path: PathBuf) {
    if std::fs::metadata(&path).is_ok_and(|meta| meta.len() > LOG_MAX) {
        let _ = std::fs::remove_file(&path);
    }
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = LOG.set(path);
}

fn note(message: String) {
    eprintln!("[serveurs] {message}");
    let Some(path) = LOG.get() else { return };
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{secs} {message}");
    }
}

/// Code d'invitation d'un serveur, gardé dans sa fiche : les amis le gardent d'une partie à l'autre.
/// `key` prouve au relais que le code est à ce serveur.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Invite {
    pub code: String,
    key: String,
}

impl Invite {
    pub fn new() -> Self {
        let code = (0..8).map(|_| ALPHABET[rand::random_range(0..ALPHABET.len())] as char).collect();
        Self { code, key: format!("{:032x}{:032x}", rand::random::<u128>(), rand::random::<u128>()) }
    }
}

/// Fiche du serveur, lue par l'ami pour choisir son instance.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub name: String,
    pub kind: Kind,
    pub minecraft: String,
    pub loader: Option<String>,
    pub modpack: Option<String>,
}

/// Code tapé par l'ami : majuscules, espaces et tirets retirés, et les lettres que l'alphabet
/// exclut lues comme les chiffres qu'elles imitent.
pub fn normalize(code: &str) -> Option<String> {
    let code: String = code
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| match c.to_ascii_uppercase() {
            'O' => '0',
            'I' | 'L' => '1',
            c => c,
        })
        .collect();
    (code.len() == 8 && code.bytes().all(|b| ALPHABET.contains(&b))).then_some(code)
}

/// Serveur hébergé en pair à pair : ouvert tant que la valeur vit.
pub struct Host(tauri::async_runtime::JoinHandle<()>);

impl Drop for Host {
    fn drop(&mut self) {
        self.0.abort();
    }
}

pub fn host(invite: Invite, info: Info, port: u16) -> Host {
    Host(tauri::async_runtime::spawn(async move {
        // Les parties en cours survivent à une coupure de la WebSocket.
        let mut peers = JoinSet::new();
        loop {
            if let Err(error) = welcome(&invite, &info, port, &mut peers).await {
                note(format!("rencontre pair à pair coupée : {error}"));
            }
            tokio::time::sleep(RECONNECT).await;
        }
    }))
}

#[derive(Deserialize)]
struct Offer {
    id: String,
    sdp: String,
}

/// Une session de la WebSocket de l'hôte : chaque offre reçue devient une connexion dans `peers`.
async fn welcome(invite: &Invite, info: &Info, port: u16, peers: &mut JoinSet<()>) -> Result<(), String> {
    let mut request = format!("{}/p2p/rooms/{}/host", relay().replacen("http", "ws", 1), invite.code).into_client_request().map_err(|e| e.to_string())?;
    let headers = request.headers_mut();
    headers.insert("authorization", format!("Bearer {}", invite.key).parse().map_err(|_| "clé invalide")?);
    headers.insert("user-agent", USER_AGENT.parse().expect("en-tête ASCII"));
    // Deux fournisseurs de chiffrement sont compilés (ring, aws-lc) : rustls attend qu'on en choisisse un.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let (socket, _) = tokio_tungstenite::connect_async(request).await.map_err(|e| e.to_string())?;
    let (mut sink, mut stream) = socket.split();
    let hello = serde_json::json!({ "type": "info", "name": info.name, "kind": info.kind, "minecraft": info.minecraft, "loader": info.loader, "modpack": info.modpack });
    sink.send(Message::text(hello.to_string())).await.map_err(|e| e.to_string())?;
    let (answers, mut answered) = mpsc::channel::<String>(8);
    let mut ping = tokio::time::interval(PING);
    loop {
        tokio::select! {
            _ = ping.tick() => sink.send(Message::text("ping")).await.map_err(|e| e.to_string())?,
            Some(answer) = answered.recv() => sink.send(Message::text(answer)).await.map_err(|e| e.to_string())?,
            Some(_) = peers.join_next(), if !peers.is_empty() => {}
            message = stream.next() => match message {
                Some(Ok(Message::Text(text))) => {
                    if let Ok(offer) = serde_json::from_str::<Offer>(&text) {
                        note("offre d'un ami reçue".into());
                        peers.spawn(serve(offer, port, answers.clone()));
                    }
                }
                Some(Ok(Message::Close(_))) | None => return Err("fermée par le relais".into()),
                Some(Err(error)) => return Err(error.to_string()),
                Some(Ok(_)) => {}
            },
        }
    }
}

/// Répond à l'offre d'un ami, puis garde sa connexion jusqu'à ce qu'elle tombe : chaque canal
/// qu'il ouvre est passé au serveur local.
async fn serve(Offer { id, sdp }: Offer, port: u16, answers: mpsc::Sender<String>) {
    let result = async {
        let (peer, mut states) = connection(vec![stun()], Some(port)).await?;
        let offer = RTCSessionDescription::offer(sdp).map_err(|e| e.to_string())?;
        peer.connection.set_remote_description(offer).await.map_err(|e| e.to_string())?;
        let answer = peer.connection.create_answer(None).await.map_err(|e| e.to_string())?;
        let sdp = peer.local(answer).await?;
        let _ = answers.send(serde_json::json!({ "type": "answer", "id": id, "sdp": sdp }).to_string()).await;
        let _ = states.wait_for(|state| matches!(state, RTCPeerConnectionState::Failed | RTCPeerConnectionState::Closed)).await;
        let _ = peer.connection.close().await;
        Ok::<_, String>(())
    };
    if let Err(error) = result.await {
        note(format!("connexion pair à pair refusée : {error}"));
    }
}

/// Relais du launcher ; un test le remplace par un `wrangler dev` local (`CLOVER_RELAY`).
fn relay() -> String {
    #[cfg(test)]
    if let Ok(relay) = std::env::var("CLOVER_RELAY") {
        return relay;
    }
    RELAY.to_owned()
}

fn stun() -> RTCIceServer {
    RTCIceServer { urls: vec![STUN.into()], ..Default::default() }
}

/// Connexion WebRTC et son état ; `port` : celle d'un hôte, qui passe les canaux du jeu au serveur.
struct Peer {
    connection: Arc<dyn PeerConnection>,
    gathered: tokio::sync::Mutex<mpsc::Receiver<()>>,
}

impl Peer {
    /// Pose la description locale et la renvoie avec ses candidats (pas d'envoi au fil de l'eau).
    async fn local(&self, description: RTCSessionDescription) -> Result<String, String> {
        self.connection.set_local_description(description).await.map_err(|e| e.to_string())?;
        let _ = tokio::time::timeout(GATHER_TIMEOUT, self.gathered.lock().await.recv()).await;
        self.connection.local_description().await.map(|description| description.sdp).ok_or_else(|| "description locale absente".into())
    }
}

struct Handler {
    gathered: mpsc::Sender<()>,
    states: watch::Sender<RTCPeerConnectionState>,
    port: Option<u16>,
}

#[async_trait::async_trait]
impl PeerConnectionEventHandler for Handler {
    async fn on_ice_gathering_state_change(&self, state: RTCIceGatheringState) {
        if state == RTCIceGatheringState::Complete {
            let _ = self.gathered.try_send(());
        }
    }

    async fn on_connection_state_change(&self, state: RTCPeerConnectionState) {
        note(format!("{} : connexion {state}", if self.port.is_some() { "hôte" } else { "ami" }));
        let _ = self.states.send(state);
    }

    async fn on_data_channel(&self, channel: Arc<dyn DataChannel>) {
        let Some(port) = self.port else { return };
        if channel.label().await.ok().as_deref() != Some(GAME) {
            return;
        }
        tokio::spawn(async move {
            if !opened(&channel).await {
                note("hôte : canal du jeu fermé avant de s'ouvrir".into());
                return;
            }
            match TcpStream::connect(("127.0.0.1", port)).await {
                Ok(stream) => pipe(channel, stream).await,
                Err(error) => {
                    note(format!("hôte : serveur injoignable sur le port {port} : {error}"));
                    let _ = channel.close().await;
                }
            }
        });
    }
}

async fn connection(ice: Vec<RTCIceServer>, port: Option<u16>) -> Result<(Peer, watch::Receiver<RTCPeerConnectionState>), String> {
    let (gathered, gathered_rx) = mpsc::channel(1);
    let (states, states_rx) = watch::channel(RTCPeerConnectionState::New);
    let connection = PeerConnectionBuilder::new()
        .with_configuration(RTCConfigurationBuilder::new().with_ice_servers(ice).build())
        .with_handler(Arc::new(Handler { gathered, states, port }))
        .with_udp_addrs(vec!["0.0.0.0:0"])
        .with_data_channel_send_buffer_limit(SEND_BUFFER)
        .build()
        .await
        .map_err(|e| e.to_string())?;
    Ok((Peer { connection: Arc::new(connection), gathered: tokio::sync::Mutex::new(gathered_rx) }, states_rx))
}

/// Attend l'ouverture d'un canal : `false` s'il se ferme avant.
async fn opened(channel: &Arc<dyn DataChannel>) -> bool {
    loop {
        match channel.poll().await {
            Some(DataChannelEvent::OnOpen) => return true,
            Some(DataChannelEvent::OnClose) | None => return false,
            Some(_) => {}
        }
    }
}

/// Passe une connexion du jeu dans un canal ouvert, dans les deux sens, jusqu'à ce que l'un des
/// deux côtés ferme.
async fn pipe(channel: Arc<dyn DataChannel>, stream: TcpStream) {
    let (mut read, mut write) = stream.into_split();
    let upload = async {
        let mut buffer = vec![0; CHUNK];
        while let Ok(read @ 1..) = read.read(&mut buffer).await {
            if channel.send(BytesMut::from(&buffer[..read])).await.is_err() {
                return;
            }
        }
        // Le dernier envoi (message de déconnexion du serveur) part avant que le canal ne ferme.
        let deadline = tokio::time::Instant::now() + FLUSH_TIMEOUT;
        while channel.outstanding_bytes().await.unwrap_or(0) > 0 && tokio::time::Instant::now() < deadline {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    };
    let download = async {
        while let Some(event) = channel.poll().await {
            match event {
                DataChannelEvent::OnMessage(message) => {
                    if write.write_all(&message.data).await.is_err() {
                        break;
                    }
                }
                DataChannelEvent::OnClose => break,
                _ => {}
            }
        }
        let _ = write.shutdown().await;
    };
    tokio::select! {
        () = upload => {}
        () = download => {}
    }
    let _ = channel.close().await;
}

/// Ami connecté à un serveur en pair à pair : Minecraft le rejoint sur `localhost:port`.
pub struct Guest {
    pub port: u16,
    task: tauri::async_runtime::JoinHandle<()>,
}

impl Drop for Guest {
    fn drop(&mut self) {
        self.task.abort();
    }
}

fn client() -> reqwest::Client {
    reqwest::Client::builder().user_agent(USER_AGENT).timeout(Duration::from_secs(30)).build().expect("client HTTP")
}

/// Fiche du serveur derrière `code`, `None` s'il n'est pas lancé.
pub async fn info(code: &str) -> Result<Option<Info>, String> {
    let response = client().get(format!("{}/p2p/rooms/{code}", relay())).send().await.map_err(|e| e.to_string())?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    response.error_for_status().map_err(|e| e.to_string())?.json().await.map(Some).map_err(|e| e.to_string())
}

/// Ouvre un port local pour Minecraft vers le serveur `code`. La connexion à l'hôte se fait au
/// premier joueur : une entrée de la liste Multijoueur ne coûte rien tant qu'on ne la rejoint pas.
pub async fn join(code: String) -> Result<Guest, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let task = tauri::async_runtime::spawn(async move {
        let mut reached: Option<(Peer, watch::Receiver<RTCPeerConnectionState>)> = None;
        while let Ok((stream, _)) = listener.accept().await {
            let mut stale = false;
            // Un essai, puis un second sur une connexion refaite : le jeu attend 30 s.
            for _ in 0..2 {
                // Pas encore connecté, connexion tombée depuis (box redémarrée, hôte relancé), ou canal resté fermé : on la refait.
                let dropped = reached.as_ref().is_none_or(|(_, states)| matches!(*states.borrow(), RTCPeerConnectionState::Failed | RTCPeerConnectionState::Closed | RTCPeerConnectionState::Disconnected));
                if stale || dropped {
                    if let Some((peer, _)) = reached.take() {
                        let _ = peer.connection.close().await;
                    }
                    match reach(&code).await {
                        Ok(connected) => reached = Some(connected),
                        Err(error) => {
                            note(format!("serveur {code} injoignable : {error}"));
                            break;
                        }
                    }
                }
                let Some((peer, _)) = &reached else { break };
                match peer.connection.create_data_channel(GAME, None).await {
                    Ok(channel) if tokio::time::timeout(OPEN_TIMEOUT, opened(&channel)).await == Ok(true) => {
                        tokio::spawn(pipe(channel, stream));
                        break;
                    }
                    Ok(_) => note(format!("canal vers {code} resté fermé, connexion refaite")),
                    Err(error) => note(format!("canal vers {code} refusé : {error}")),
                }
                stale = true;
            }
        }
    });
    Ok(Guest { port, task })
}

/// Connexion à l'hôte : directe d'abord, par le TURN de Cloudflare si elle échoue.
async fn reach(code: &str) -> Result<(Peer, watch::Receiver<RTCPeerConnectionState>), String> {
    match attempt(code, vec![stun()]).await {
        Ok(reached) => Ok(reached),
        Err(direct) => {
            note(format!("connexion directe à {code} impossible ({direct}), passage par le relais TURN"));
            let reached = attempt(code, turn().await?).await;
            if let Err(error) = &reached {
                note(format!("connexion à {code} par le relais TURN impossible : {error}"));
            }
            reached
        }
    }
}

async fn attempt(code: &str, ice: Vec<RTCIceServer>) -> Result<(Peer, watch::Receiver<RTCPeerConnectionState>), String> {
    let (peer, mut states) = connection(ice, None).await?;
    let result = async {
        let bootstrap = peer.connection.create_data_channel(BOOTSTRAP, None).await.map_err(|e| e.to_string())?;
        let offer = peer.connection.create_offer(None).await.map_err(|e| e.to_string())?;
        let sdp = peer.local(offer).await?;
        let response = client()
            .post(format!("{}/p2p/rooms/{code}/join", relay()))
            .json(&serde_json::json!({ "type": "offer", "sdp": sdp }))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        match response.status() {
            reqwest::StatusCode::NOT_FOUND => return Err("Ce serveur n'est pas lancé.".to_owned()),
            status if !status.is_success() => return Err(format!("le relais a répondu {status}")),
            _ => {}
        }
        let answer: Answer = response.json().await.map_err(|e| e.to_string())?;
        let answer = RTCSessionDescription::answer(answer.sdp).map_err(|e| e.to_string())?;
        peer.connection.set_remote_description(answer).await.map_err(|e| e.to_string())?;
        let connected = tokio::time::timeout(CONNECT_TIMEOUT, states.wait_for(|state| matches!(state, RTCPeerConnectionState::Connected | RTCPeerConnectionState::Failed | RTCPeerConnectionState::Closed)))
            .await
            .is_ok_and(|state| state.is_ok_and(|state| *state == RTCPeerConnectionState::Connected));
        if !connected {
            return Err("pas de chemin entre les deux box".to_owned());
        }
        // « Connectée » ne prouve pas que les données passent : le canal d'amorce doit s'ouvrir.
        match tokio::time::timeout(OPEN_TIMEOUT, opened(&bootstrap)).await {
            Ok(true) => Ok(()),
            _ => Err("connectées, mais aucune donnée ne passe".to_owned()),
        }
    }
    .await;
    match result {
        Ok(()) => Ok((peer, states)),
        Err(error) => {
            let _ = peer.connection.close().await;
            Err(error)
        }
    }
}

#[derive(Deserialize)]
struct Answer {
    sdp: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TurnServers {
    ice_servers: Vec<TurnServer>,
}

#[derive(Deserialize)]
struct TurnServer {
    urls: Urls,
    #[serde(default)]
    username: String,
    #[serde(default)]
    credential: String,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Urls {
    One(String),
    Many(Vec<String>),
}

async fn turn() -> Result<Vec<RTCIceServer>, String> {
    let response = client().post(format!("{}/p2p/turn", relay())).send().await.map_err(|e| e.to_string())?;
    if response.status() == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Err("Le relais des parties a atteint sa limite du mois : réessaie le mois prochain, ou demande à l'hôte d'activer l'UPnP sur sa box.".into());
    }
    let servers: TurnServers = response.error_for_status().map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    Ok(usable(servers))
}

/// Serveurs que webrtc-rs sait utiliser : STUN, et TURN en UDP (pas en TCP ni TLS).
fn usable(servers: TurnServers) -> Vec<RTCIceServer> {
    servers
        .ice_servers
        .into_iter()
        .filter_map(|server| {
            let urls = match server.urls {
                Urls::One(url) => vec![url],
                Urls::Many(urls) => urls,
            };
            let urls: Vec<String> = urls.into_iter().filter(|url| url.starts_with("stun:") || (url.starts_with("turn:") && url.ends_with("transport=udp"))).collect();
            (!urls.is_empty()).then_some(RTCIceServer { urls, username: server.username, credential: server.credential })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invite_codes_are_dictable() {
        let invite = Invite::new();
        assert_eq!(normalize(&invite.code).as_deref(), Some(invite.code.as_str()));
        assert_eq!(invite.key.len(), 64);
        assert_eq!(normalize("7k3q-z9rt").as_deref(), Some("7K3QZ9RT"));
        assert_eq!(normalize("7K3Q Z9RO").as_deref(), Some("7K3QZ9R0"));
        assert_eq!(normalize("7K3QZ9RU"), None);
        assert_eq!(normalize("7K3QZ9R"), None);
    }

    #[test]
    fn keeps_the_ice_servers_webrtc_rs_can_use() {
        let servers: TurnServers = serde_json::from_str(
            r#"{"iceServers":[{"urls":["stun:stun.cloudflare.com:3478","turn:turn.cloudflare.com:3478?transport=udp","turn:turn.cloudflare.com:3478?transport=tcp","turns:turn.cloudflare.com:5349?transport=tcp"],"username":"u","credential":"c"}]}"#,
        )
        .unwrap();
        let usable = usable(servers);
        assert_eq!(usable.len(), 1);
        assert_eq!(usable[0].urls, ["stun:stun.cloudflare.com:3478", "turn:turn.cloudflare.com:3478?transport=udp"]);
        assert_eq!(usable[0].credential, "c");
    }

    /// Rencontre par le relais : `npx wrangler dev` dans `relay/`, puis
    /// `CLOVER_RELAY=http://127.0.0.1:8787 cargo test -- --ignored meets_through_the_relay`.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "demande le relais en local (wrangler dev)"]
    async fn meets_through_the_relay() {
        let server = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let port = server.local_addr().unwrap().port();
        tokio::spawn(async move {
            let (mut stream, _) = server.accept().await.unwrap();
            stream.write_all(b"bonjour").await.unwrap();
        });
        let invite = Invite::new();
        let details = Info { name: "Survie".into(), kind: Kind::Fabric, minecraft: "1.21.11".into(), loader: None, modpack: None };
        let _host = host(invite.clone(), details, port);
        let mut found = None;
        for _ in 0..50 {
            found = info(&invite.code).await.unwrap();
            if found.is_some() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        assert_eq!(found.expect("fiche publiée").name, "Survie");
        let guest = join(invite.code.clone()).await.unwrap();
        let mut game = TcpStream::connect(("127.0.0.1", guest.port)).await.unwrap();
        let mut greeting = [0; 7];
        tokio::time::timeout(Duration::from_secs(10), game.read_exact(&mut greeting)).await.unwrap().unwrap();
        assert_eq!(&greeting, b"bonjour");
        assert!(info("ZZZZZZZZ").await.unwrap().is_none());
    }

    /// Partie relayée par le TURN de Cloudflare, l'ami forcé à n'utiliser que le relais : accès
    /// générés à la main dans un fichier JSON (réponse de `generate-ice-servers`), puis
    /// `CLOVER_TURN=<fichier> cargo test -- --ignored relays_through_cloudflare_turn`.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "demande des accès TURN de Cloudflare"]
    async fn relays_through_cloudflare_turn() {
        let servers: TurnServers = serde_json::from_slice(&std::fs::read(std::env::var("CLOVER_TURN").unwrap()).unwrap()).unwrap();
        let echo = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let port = echo.local_addr().unwrap().port();
        tokio::spawn(async move {
            let (mut stream, _) = echo.accept().await.unwrap();
            let mut buffer = vec![0; CHUNK];
            while let Ok(read @ 1..) = stream.read(&mut buffer).await {
                stream.write_all(&buffer[..read]).await.unwrap();
            }
        });
        let (gathered, gathered_rx) = mpsc::channel(1);
        let (states, mut guest_states) = watch::channel(RTCPeerConnectionState::New);
        let relayed = PeerConnectionBuilder::new()
            .with_configuration(RTCConfigurationBuilder::new().with_ice_servers(usable(servers)).with_ice_transport_policy(webrtc::peer_connection::RTCIceTransportPolicy::Relay).build())
            .with_handler(Arc::new(Handler { gathered, states, port: None }))
            .with_udp_addrs(vec!["0.0.0.0:0"])
            .build()
            .await
            .unwrap();
        let guest = Peer { connection: Arc::new(relayed), gathered: tokio::sync::Mutex::new(gathered_rx) };
        guest.connection.create_data_channel(BOOTSTRAP, None).await.unwrap();
        let offer = guest.connection.create_offer(None).await.unwrap();
        let offer = guest.local(offer).await.unwrap();
        assert!(offer.contains("typ relay"), "aucun candidat relayé : {offer}");

        let (host, _host_states) = connection(vec![stun()], Some(port)).await.unwrap();
        host.connection.set_remote_description(RTCSessionDescription::offer(offer).unwrap()).await.unwrap();
        let answer = host.connection.create_answer(None).await.unwrap();
        let answer = host.local(answer).await.unwrap();
        guest.connection.set_remote_description(RTCSessionDescription::answer(answer).unwrap()).await.unwrap();
        tokio::time::timeout(Duration::from_secs(20), guest_states.wait_for(|state| *state == RTCPeerConnectionState::Connected)).await.unwrap().unwrap();

        let local = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let address = local.local_addr().unwrap();
        let channel = guest.connection.create_data_channel(GAME, None).await.unwrap();
        tokio::spawn(async move {
            let stream = local.accept().await.unwrap().0;
            assert!(opened(&channel).await);
            pipe(channel, stream).await;
        });
        let mut game = TcpStream::connect(address).await.unwrap();
        let started = std::time::Instant::now();
        game.write_all(b"ping").await.unwrap();
        let mut pong = [0; 4];
        tokio::time::timeout(Duration::from_secs(10), game.read_exact(&mut pong)).await.unwrap().unwrap();
        assert_eq!(&pong, b"ping");
        eprintln!("aller-retour par le TURN : {:?}", started.elapsed());
        guest.connection.close().await.unwrap();
        host.connection.close().await.unwrap();
    }

    /// Hôte et ami dans le même processus, sans relais : la description de l'un est posée à la main
    /// chez l'autre, puis une connexion TCP traverse le canal jusqu'à un serveur d'écho.
    #[tokio::test(flavor = "multi_thread")]
    async fn carries_a_game_connection_between_two_launchers() {
        let echo = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let port = echo.local_addr().unwrap().port();
        tokio::spawn(async move {
            let (mut stream, _) = echo.accept().await.unwrap();
            let mut buffer = vec![0; 64 * 1024];
            while let Ok(read @ 1..) = stream.read(&mut buffer).await {
                stream.write_all(&buffer[..read]).await.unwrap();
            }
        });

        let (guest, mut guest_states) = connection(vec![], None).await.unwrap();
        guest.connection.create_data_channel(BOOTSTRAP, None).await.unwrap();
        let offer = guest.connection.create_offer(None).await.unwrap();
        let offer = guest.local(offer).await.unwrap();

        let (host, _host_states) = connection(vec![], Some(port)).await.unwrap();
        host.connection.set_remote_description(RTCSessionDescription::offer(offer).unwrap()).await.unwrap();
        let answer = host.connection.create_answer(None).await.unwrap();
        let answer = host.local(answer).await.unwrap();
        guest.connection.set_remote_description(RTCSessionDescription::answer(answer).unwrap()).await.unwrap();
        tokio::time::timeout(CONNECT_TIMEOUT, guest_states.wait_for(|state| *state == RTCPeerConnectionState::Connected)).await.unwrap().unwrap();

        let local = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let address = local.local_addr().unwrap();
        let channel = guest.connection.create_data_channel(GAME, None).await.unwrap();
        tokio::spawn(async move {
            let stream = local.accept().await.unwrap().0;
            assert!(opened(&channel).await);
            pipe(channel, stream).await;
        });

        let mut game = TcpStream::connect(address).await.unwrap();
        // Plus qu'un morceau, et plus que le tampon d'envoi : la contre-pression doit tenir.
        let sent: Vec<u8> = (0..3 * SEND_BUFFER).map(|i| (i % 251) as u8).collect();
        let (mut read, mut write) = game.split();
        let (_, received) = tokio::time::timeout(Duration::from_secs(30), async {
            tokio::join!(async { write.write_all(&sent).await.unwrap() }, async {
                let mut received = vec![0; sent.len()];
                read.read_exact(&mut received).await.unwrap();
                received
            })
        })
        .await
        .unwrap();
        assert!(received == sent, "données reçues différentes de celles envoyées");
        guest.connection.close().await.unwrap();
        host.connection.close().await.unwrap();
    }
}
