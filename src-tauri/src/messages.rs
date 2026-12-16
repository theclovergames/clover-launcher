//! Messages et amis du compte actif, par le site (`/api/launcher/messages` et
//! `/api/launcher/friends/…`, contrat commun au plugin, au site et au launcher). Le jeton du
//! site reste ici, comme pour la cloche : l'interface ne reçoit que des conversations déjà filtrées
//! (pseudos valides, textes bornés, GIF hébergés par Giphy seulement) et des erreurs en français.

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use tauri::ipc::Channel;
use tauri::State;

use crate::notifications::{authorized_response, authorized_until, session, SiteTokens};
use crate::profile::is_player_name;
use crate::site::{items, lenient};
use crate::CurrentSession;

/// En-tête de négociation : version du contrat des messages que ce launcher comprend.
const CONTRACT: (&str, &str) = ("X-Clover-Messages", "1");
/// Longueurs gardées, en caractères (points de code, comme le site).
const BODY_MAX: usize = 1000;
const PREVIEW_MAX: usize = 200;
const STATUS_MAX: usize = 64;
const SERVER_MAX: usize = 64;
const REASON_MAX: usize = 200;
const QUERY_MAX: usize = 50;
const GIF_TITLE_MAX: usize = 140;
const GIF_ID_MAX: usize = 64;
const ERROR_MAX: usize = 300;
const URL_MAX: usize = 512;
/// Côté d'un GIF au-delà duquel la taille annoncée n'est pas crue.
const GIF_SIDE_MAX: u32 = 4096;
/// Messages par page : plafond du site.
const PAGE_MAX: u32 = 50;
/// Giphy ne pagine pas au-delà.
const GIF_OFFSET_MAX: u32 = 4999;
/// Demandes gardées par sens : au-delà, la liste d'amis (50) serait de toute façon pleine.
const REQUESTS_MAX: usize = 100;
/// Octets d'une réaction : de quoi tenir les émojis composés (familles, drapeaux régionaux).
const REACTION_MAX: usize = 32;
/// Plus grand entier exact en JavaScript : un identifiant au-delà serait arrondi par l'interface.
const ID_MAX: u64 = (1 << 53) - 1;
/// Seuls hôtes d'où un GIF s'affiche : ceux où le site résout les GIF de Giphy.
const GIPHY_HOSTS: [&str; 6] = ["media.giphy.com", "media0.giphy.com", "media1.giphy.com", "media2.giphy.com", "media3.giphy.com", "media4.giphy.com"];

const UNREADABLE: &str = "Réponse du site illisible.";
const UNAVAILABLE: &str = "Les messages ne sont pas encore disponibles.";
const TOO_MANY: &str = "Trop de messages, patiente un instant.";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Text,
    Gif,
}

/// Type inconnu (contrat plus récent) : lu comme du texte.
impl<'de> Deserialize<'de> for Kind {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Ok(match Value::deserialize(deserializer)? {
            Value::String(kind) if kind.eq_ignore_ascii_case("gif") => Kind::Gif,
            _ => Kind::Text,
        })
    }
}

/// D'où le message a été écrit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Game,
    Launcher,
    Site,
}

/// Origine inconnue : le site.
impl<'de> Deserialize<'de> for Source {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Ok(match Value::deserialize(deserializer)? {
            Value::String(source) if source.eq_ignore_ascii_case("game") => Source::Game,
            Value::String(source) if source.eq_ignore_ascii_case("launcher") => Source::Launcher,
            _ => Source::Site,
        })
    }
}

fn site_source() -> Source {
    Source::Site
}

/// Ami, ou ancien ami dont l'historique reste lisible : mêmes règles de confidentialité que
/// `/profile` (serveur et dernière connexion seulement si l'ami les partage).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Friend {
    pub uuid: String,
    pub name: String,
    #[serde(default)]
    pub online: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub server: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub last_seen: Option<i64>,
    #[serde(default, deserialize_with = "lenient")]
    pub status: Option<String>,
    #[serde(default)]
    pub can_join: bool,
    /// Statut choisi dans son launcher (`online`, `busy`, `away`) ; absent launcher fermé ou invisible.
    #[serde(default, deserialize_with = "lenient")]
    pub availability: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub hosting: Option<Hosting>,
}

/// Serveur ou monde qu'un ami ouvre en pair à pair : rejoint par son code, sans le taper.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hosting {
    pub code: String,
    pub name: String,
    pub minecraft: String,
    /// Monde solo ouvert depuis le jeu, plutôt qu'un serveur du launcher.
    #[serde(default)]
    pub world: bool,
}

/// Hébergement lu au site : code d'invitation valide, nom nettoyé, version lisible.
pub(crate) fn hosting(mut hosting: Hosting) -> Option<Hosting> {
    hosting.code = crate::servers::p2p::normalize(&hosting.code)?;
    hosting.name = Some(clean(&hosting.name, SERVER_MAX, false)).filter(|name| !name.trim().is_empty())?;
    let version = |text: &str| (1..=32).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_alphanumeric() || b".-_ ".contains(&b));
    version(&hosting.minecraft).then_some(hosting)
}

/// Aperçu d'un message : dernier message d'une conversation, ou message cité par une réponse.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    #[serde(deserialize_with = "id")]
    pub id: u64,
    #[serde(default)]
    pub from_me: bool,
    pub kind: Kind,
    #[serde(default, deserialize_with = "text")]
    pub preview: String,
    #[serde(default)]
    pub at: i64,
    #[serde(default)]
    pub deleted: bool,
}

/// GIF de Giphy, adresse résolue par le site.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Gif {
    #[serde(deserialize_with = "text")]
    pub id: String,
    #[serde(deserialize_with = "text")]
    pub url: String,
    #[serde(default, deserialize_with = "dimension")]
    pub width: u32,
    #[serde(default, deserialize_with = "dimension")]
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    #[serde(deserialize_with = "id")]
    pub id: u64,
    #[serde(default)]
    pub from_me: bool,
    pub kind: Kind,
    /// Texte, ou titre d'un GIF (peut être vide).
    #[serde(default, deserialize_with = "text")]
    pub body: String,
    /// `None` aussi pour un GIF dont l'adresse n'est pas sur Giphy : il ne s'affiche pas.
    #[serde(default, deserialize_with = "lenient")]
    pub gif: Option<Gif>,
    #[serde(default, deserialize_with = "lenient")]
    pub reply_to: Option<Preview>,
    #[serde(default = "site_source")]
    pub source: Source,
    pub at: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub edited_at: Option<i64>,
    /// Supprimé pour tous : la place reste, sans texte ni GIF.
    #[serde(default)]
    pub deleted: bool,
    #[serde(default, deserialize_with = "reactions")]
    pub reactions: Reactions,
}

/// Réactions d'un message : un émoji au plus pour chacun des deux amis.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Reactions {
    #[serde(default, deserialize_with = "lenient")]
    pub mine: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub theirs: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub friend: Friend,
    #[serde(default, deserialize_with = "lenient")]
    pub last: Option<Preview>,
    #[serde(default)]
    pub unread: u32,
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub muted: bool,
    /// Faux pour un ancien ami : la conversation reste en lecture seule.
    #[serde(default)]
    pub can_write: bool,
    /// Ami actuel, qu'on peut retirer ; faux pour un ancien ami (ou un site qui ne le dit pas).
    #[serde(default)]
    pub is_friend: bool,
}

/// Demande d'ami en attente, reçue ou envoyée ; elle expire d'elle-même à `expires_at`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendRequest {
    pub uuid: String,
    pub name: String,
    #[serde(default)]
    pub at: i64,
    #[serde(default)]
    pub expires_at: i64,
}

/// Demandes d'amis en attente, plus récentes d'abord.
#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Requests {
    #[serde(default, deserialize_with = "items")]
    pub incoming: Vec<FriendRequest>,
    #[serde(default, deserialize_with = "items")]
    pub outgoing: Vec<FriendRequest>,
}

/// Statuts qu'on peut se choisir.
const AVAILABILITIES: [&str; 4] = ["online", "busy", "away", "invisible"];

/// Statut choisi, enregistré par le site (depuis le launcher, le site ou le jeu) : `until` en
/// millisecondes, `None` jusqu'à ce qu'on le change.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Me {
    pub availability: String,
    #[serde(default, deserialize_with = "lenient")]
    pub until: Option<i64>,
}

/// Conversations du compte : tous les amis, même sans message, et les anciens amis avec historique.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Inbox {
    /// Heure du site (millisecondes), pour le délai de modification.
    #[serde(default)]
    pub now: i64,
    #[serde(default)]
    pub unread: u32,
    /// Recherche de GIF configurée sur le site.
    #[serde(default)]
    pub gifs: bool,
    #[serde(default, deserialize_with = "items")]
    pub conversations: Vec<Conversation>,
    /// Absentes d'un site antérieur aux demandes d'amis : aucune.
    #[serde(default, deserialize_with = "requests")]
    pub requests: Requests,
    /// Absent d'un site qui n'enregistre pas encore le statut : le launcher garde le sien.
    #[serde(default, deserialize_with = "lenient")]
    pub me: Option<Me>,
    /// Groupes d'amis, plus récents d'abord ; absents d'un site antérieur aux groupes : aucun.
    #[serde(default, deserialize_with = "items")]
    pub groups: Vec<Group>,
}

/// Une page d'une conversation, avec les messages modifiés ou supprimés depuis `since`.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Thread {
    #[serde(default)]
    pub now: i64,
    pub friend: Friend,
    /// Ordre croissant.
    #[serde(default, deserialize_with = "items")]
    pub messages: Vec<Message>,
    #[serde(default, deserialize_with = "items")]
    pub updates: Vec<Message>,
    #[serde(default, deserialize_with = "lenient_id")]
    pub last_read_id: u64,
    /// Mes messages jusqu'à celui-ci sont vus par l'ami.
    #[serde(default, deserialize_with = "lenient_id")]
    pub seen_up_to: u64,
    #[serde(default)]
    pub has_more: bool,
    #[serde(default)]
    pub can_write: bool,
    #[serde(default)]
    pub is_friend: bool,
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub muted: bool,
}

#[derive(Deserialize)]
struct Sent {
    message: Message,
}

/// GIF proposé par la recherche, rendu `fixed_width` (200 px de large).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GifResult {
    pub id: String,
    pub title: String,
    pub url: String,
    pub width: u32,
    pub height: u32,
}

/// `next` : décalage de la page suivante, `None` à la fin.
#[derive(Debug, Serialize)]
pub struct GifPage {
    pub gifs: Vec<GifResult>,
    pub next: Option<u32>,
}

/// Réponse de `/api/launcher/gifs`, au format de l'API Giphy réduit aux champs utiles.
#[derive(Deserialize)]
struct GiphyResponse {
    #[serde(default, deserialize_with = "items")]
    data: Vec<GiphyGif>,
    #[serde(default, deserialize_with = "lenient")]
    pagination: Option<GiphyPagination>,
}

#[derive(Deserialize)]
struct GiphyPagination {
    #[serde(default)]
    total_count: u64,
    #[serde(default)]
    count: u64,
    #[serde(default)]
    offset: u64,
}

#[derive(Deserialize)]
struct GiphyGif {
    #[serde(deserialize_with = "text")]
    id: String,
    #[serde(default, deserialize_with = "text")]
    title: String,
    images: GiphyImages,
}

#[derive(Deserialize)]
struct GiphyImages {
    #[serde(default, deserialize_with = "lenient")]
    fixed_width: Option<GiphyImage>,
    #[serde(default, deserialize_with = "lenient")]
    fixed_width_downsampled: Option<GiphyImage>,
    #[serde(default, deserialize_with = "lenient")]
    downsized: Option<GiphyImage>,
}

#[derive(Deserialize)]
struct GiphyImage {
    #[serde(default, deserialize_with = "lenient")]
    url: Option<String>,
    #[serde(default, deserialize_with = "dimension")]
    width: u32,
    #[serde(default, deserialize_with = "dimension")]
    height: u32,
}

fn requests<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Requests, D::Error> {
    Ok(lenient::<D, Requests>(deserializer)?.unwrap_or_default())
}

fn reactions<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Reactions, D::Error> {
    Ok(lenient::<D, Reactions>(deserializer)?.unwrap_or_default())
}

/// Texte, `null` lu comme vide.
fn text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    Ok(match Value::deserialize(deserializer)? {
        Value::String(text) => text,
        _ => String::new(),
    })
}

/// Identifiant `BIGINT` d'un message, en nombre ou en texte selon le pilote MySQL du site.
fn parse_id(value: &Value) -> Option<u64> {
    match value {
        Value::Number(number) => number.as_u64(),
        Value::String(text) => text.parse().ok(),
        _ => None,
    }
    .filter(|id| *id <= ID_MAX)
}

fn id<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
    parse_id(&Value::deserialize(deserializer)?).ok_or_else(|| serde::de::Error::custom("identifiant de message invalide"))
}

fn lenient_id<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
    Ok(parse_id(&Value::deserialize(deserializer)?).unwrap_or(0))
}

/// Côté d'une image : Giphy l'écrit en texte (« 200 »).
fn dimension<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let side = match Value::deserialize(deserializer)? {
        Value::Number(number) => number.as_u64(),
        Value::String(text) => text.trim().parse().ok(),
        _ => None,
    };
    Ok(side.map_or(0, |side| side.min(u64::from(GIF_SIDE_MAX)) as u32))
}

/// Marques de direction : elles retourneraient l'affichage du texte qui suit (pseudo, aperçu).
fn is_bidi_control(c: char) -> bool {
    matches!(c, '\u{061C}' | '\u{200E}' | '\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
}

/// Texte du site prêt à afficher : sans caractères de contrôle ni marques de direction, les sauts
/// de ligne gardés seulement si `multiline`, tronqué à `max` caractères.
pub(crate) fn clean(text: &str, max: usize, multiline: bool) -> String {
    text.chars()
        .filter_map(|c| match c {
            '\n' if multiline => Some('\n'),
            '\n' | '\t' => Some(' '),
            c if c.is_control() || is_bidi_control(c) => None,
            c => Some(c),
        })
        .take(max)
        .collect()
}

/// UUID avec tirets, en minuscules, comme dans les bases du jeu.
pub(crate) fn is_uuid(text: &str) -> bool {
    text.len() == 36
        && text.bytes().enumerate().all(|(index, byte)| match index {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte),
        })
}

/// GIF affichable : adresse https sur `media.giphy.com` ou `media0` à `media4`, rien d'autre.
fn is_giphy_media(url: &str) -> bool {
    url.len() <= URL_MAX
        && !url.chars().any(|c| c.is_whitespace() || c.is_control() || matches!(c, '"' | '\'' | '<' | '>' | '\\'))
        && url.strip_prefix("https://").is_some_and(|rest| GIPHY_HOSTS.iter().any(|host| rest.strip_prefix(host).is_some_and(|path| path.starts_with('/'))))
}

/// Identifiant de GIF de Giphy : lettres et chiffres.
fn is_gif_id(id: &str) -> bool {
    (1..=GIF_ID_MAX).contains(&id.len()) && id.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

fn friend(mut friend: Friend) -> Option<Friend> {
    friend.uuid = friend.uuid.to_ascii_lowercase();
    // Le pseudo entre dans l'adresse de la tête de l'ami.
    if !is_uuid(&friend.uuid) || !is_player_name(&friend.name) {
        return None;
    }
    let line = |text: String, max| Some(clean(&text, max, false)).filter(|text| !text.trim().is_empty());
    friend.server = friend.server.and_then(|server| line(server, SERVER_MAX));
    friend.status = friend.status.and_then(|status| line(status, STATUS_MAX));
    friend.availability = friend.availability.filter(|availability| matches!(availability.as_str(), "online" | "busy" | "away"));
    friend.hosting = friend.hosting.and_then(hosting);
    Some(friend)
}

fn preview(mut preview: Preview) -> Preview {
    preview.preview = if preview.deleted { String::new() } else { clean(&preview.preview, PREVIEW_MAX, false) };
    preview
}

fn gif(mut gif: Gif) -> Option<Gif> {
    if !is_giphy_media(&gif.url) {
        return None;
    }
    gif.id = Some(gif.id).filter(|id| is_gif_id(id)).unwrap_or_default();
    Some(gif)
}

/// Réaction affichable : un émoji court (le site n'accepte qu'un seul émoji), sans lettres,
/// espaces, caractères de contrôle ni marques de direction.
fn is_reaction(emoji: &str) -> bool {
    (1..=REACTION_MAX).contains(&emoji.len()) && !emoji.chars().any(|c| c.is_ascii_alphabetic() || c.is_whitespace() || c.is_control() || is_bidi_control(c))
}

fn message(mut message: Message) -> Message {
    message.reply_to = message.reply_to.map(preview);
    if message.deleted {
        message.body.clear();
        message.gif = None;
        message.reactions = Reactions::default();
        return message;
    }
    let reaction = |emoji: Option<String>| emoji.filter(|emoji| is_reaction(emoji));
    message.reactions = Reactions { mine: reaction(message.reactions.mine), theirs: reaction(message.reactions.theirs) };
    message.body = clean(&message.body, BODY_MAX, message.kind == Kind::Text);
    message.gif = match message.kind {
        Kind::Gif => message.gif.and_then(gif),
        Kind::Text => None,
    };
    message
}

fn conversation(mut conversation: Conversation) -> Option<Conversation> {
    conversation.friend = friend(conversation.friend)?;
    conversation.last = conversation.last.map(preview);
    Some(conversation)
}

/// Demandes au pseudo et à l'UUID valides, comme les amis.
fn friend_requests(list: Vec<FriendRequest>) -> Vec<FriendRequest> {
    list.into_iter()
        .filter_map(|mut request| {
            request.uuid = request.uuid.to_ascii_lowercase();
            (is_uuid(&request.uuid) && is_player_name(&request.name)).then_some(request)
        })
        .take(REQUESTS_MAX)
        .collect()
}

/// Statut inconnu (contrat plus récent) : « En ligne », mais `me` reste, pour que le launcher ne
/// réécrive pas par-dessus un choix fait ailleurs. « En ligne » n'a pas d'échéance.
fn me(me: Me) -> Me {
    match me.availability.as_str() {
        "busy" | "away" | "invisible" => Me { until: me.until.filter(|until| *until > 0), ..me },
        _ => Me { availability: "online".into(), until: None },
    }
}

fn inbox(mut inbox: Inbox) -> Inbox {
    inbox.conversations = inbox.conversations.into_iter().filter_map(conversation).collect();
    inbox.requests.incoming = friend_requests(std::mem::take(&mut inbox.requests.incoming));
    inbox.requests.outgoing = friend_requests(std::mem::take(&mut inbox.requests.outgoing));
    inbox.me = inbox.me.map(me);
    inbox.groups = std::mem::take(&mut inbox.groups).into_iter().filter_map(group).collect();
    inbox
}

fn thread(mut thread: Thread) -> Result<Thread, String> {
    thread.friend = friend(thread.friend).ok_or(UNREADABLE)?;
    thread.messages = thread.messages.into_iter().map(message).collect();
    thread.messages.sort_by_key(|message| message.id);
    thread.messages.dedup_by_key(|message| message.id);
    thread.updates = thread.updates.into_iter().map(message).collect();
    Ok(thread)
}

/// Page de GIF : premier rendu affichable de chaque GIF (`fixed_width`, sinon un plus léger).
fn gif_page(response: GiphyResponse) -> GifPage {
    let gifs = response
        .data
        .into_iter()
        .filter(|gif| is_gif_id(&gif.id))
        .filter_map(|gif| {
            let GiphyImages { fixed_width, fixed_width_downsampled, downsized } = gif.images;
            let image = [fixed_width, fixed_width_downsampled, downsized].into_iter().flatten().find(|image| image.url.as_deref().is_some_and(is_giphy_media))?;
            Some(GifResult { id: gif.id, title: clean(&gif.title, GIF_TITLE_MAX, false), url: image.url?, width: image.width, height: image.height })
        })
        .collect();
    let next = response.pagination.and_then(|page| {
        let next = page.offset.checked_add(page.count)?;
        (page.count > 0 && next < page.total_count && next <= u64::from(GIF_OFFSET_MAX)).then_some(next as u32)
    });
    GifPage { gifs, next }
}

/// Message d'une réponse en erreur : celui du site s'il en donne un, sinon selon le code. Une route
/// absente (site pas encore à jour) répond 404 sans message.
fn failure_message(status: u16, body: &str) -> String {
    #[derive(Deserialize)]
    struct SiteError {
        #[serde(default, deserialize_with = "lenient")]
        error: Option<String>,
    }
    let site = serde_json::from_str::<SiteError>(body).ok().and_then(|error| error.error).map(|error| clean(error.trim(), ERROR_MAX, false));
    if let Some(error) = site.filter(|error| !error.trim().is_empty()) {
        return error;
    }
    match status {
        404 => UNAVAILABLE.into(),
        429 => TOO_MANY.into(),
        400 => "Le site a refusé cette demande.".into(),
        403 => "Action refusée par le site.".into(),
        _ => "Messages indisponibles pour le moment : réessaie plus tard.".into(),
    }
}

pub(crate) fn decode<T: DeserializeOwned>(body: &str) -> Result<T, String> {
    serde_json::from_str(body).map_err(|_| UNREADABLE.to_owned())
}

/// Appel authentifié au site, avec l'en-tête du contrat : corps de la réponse si elle réussit,
/// sinon l'erreur à afficher.
async fn request(current: &CurrentSession, tokens: &SiteTokens, send: impl Fn(&reqwest::Client, &str) -> reqwest::RequestBuilder) -> Result<String, String> {
    site_request(current, tokens, UNAVAILABLE, send).await
}

/// Code et corps de la réponse du site, pour l'appelant qui lit lui-même un code d'erreur.
pub(crate) async fn site_response(current: &CurrentSession, tokens: &SiteTokens, send: impl Fn(&reqwest::Client, &str) -> reqwest::RequestBuilder) -> Result<(u16, String), String> {
    let session = session(current).await?;
    let response = authorized_response(tokens, &session, |http, base, token| send(http, base).bearer_auth(token).header(CONTRACT.0, CONTRACT.1)).await?;
    let status = response.status().as_u16();
    let body = response.text().await.map_err(|_| UNREADABLE.to_owned())?;
    Ok((status, body))
}

/// Réponse d'erreur au format du contrat (`{"schema":1,"error":…}`) : elle vient de la route, pas
/// d'une page 404 d'un site qui ne la connaît pas encore.
pub(crate) fn is_contract_error(body: &str) -> bool {
    serde_json::from_str::<Value>(body).is_ok_and(|value| value.get("schema").is_some() && value.get("error").is_some_and(Value::is_string))
}

pub(crate) fn failure(status: u16, body: &str, unavailable: &str) -> String {
    let error = failure_message(status, body);
    if error == UNAVAILABLE { unavailable.to_owned() } else { error }
}

/// Comme `request`, pour une route plus récente que les messages : une route absente dit
/// `unavailable` plutôt que « messages pas encore disponibles ».
pub(crate) async fn site_request(current: &CurrentSession, tokens: &SiteTokens, unavailable: &str, send: impl Fn(&reqwest::Client, &str) -> reqwest::RequestBuilder) -> Result<String, String> {
    let (status, body) = site_response(current, tokens, send).await?;
    if (200..300).contains(&status) {
        Ok(body)
    } else {
        Err(failure(status, &body, unavailable))
    }
}

fn friend_id(friend: &str) -> Result<String, String> {
    Some(friend.trim().to_ascii_lowercase()).filter(|friend| is_uuid(friend)).ok_or_else(|| "Ami introuvable.".to_owned())
}

fn message_id(id: u64) -> Result<u64, String> {
    if (1..=ID_MAX).contains(&id) {
        Ok(id)
    } else {
        Err("Message introuvable.".into())
    }
}

/// Texte à envoyer : caractères de contrôle retirés (sauf les sauts de ligne), espaces de tête et
/// de queue aussi, puis 1 à 1000 caractères. Le site refait ces vérifications.
fn message_body(body: &str) -> Result<String, String> {
    let body = clean(body, usize::MAX, true);
    let body = body.trim();
    match body.chars().count() {
        0 => Err("Écris un message avant de l'envoyer.".into()),
        length if length > BODY_MAX => Err(format!("Message trop long : {BODY_MAX} caractères au plus.")),
        _ => Ok(body.to_owned()),
    }
}

/// Paramètres d'une page de conversation : `before` (plus anciens) ou `after` (plus récents).
fn thread_query(before: Option<u64>, after: Option<u64>, since: Option<i64>, limit: Option<u32>) -> Result<String, String> {
    if before.is_some() && after.is_some() {
        return Err("Page de conversation invalide.".into());
    }
    let mut query = Vec::new();
    if let Some(before) = before {
        query.push(format!("before={}", message_id(before)?));
    }
    if let Some(after) = after {
        query.push(format!("after={}", after.min(ID_MAX)));
    }
    if let Some(since) = since.filter(|since| *since > 0) {
        query.push(format!("since={since}"));
    }
    query.push(format!("limit={}", limit.unwrap_or(PAGE_MAX).clamp(1, PAGE_MAX)));
    Ok(format!("?{}", query.join("&")))
}

/// Conversations du compte actif, pour la page Messages et la pastille de la colonne.
#[tauri::command]
pub async fn message_conversations(current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Inbox, String> {
    let body = request(&current, &tokens, |http, base| http.get(format!("{base}/api/launcher/messages"))).await?;
    Ok(inbox(decode(&body)?))
}

/// Écoute en cours : chaque `watch_messages` prend la place de la précédente, qui s'arrête.
#[derive(Default)]
pub struct InboxWatch(AtomicU64);

/// Reconnexion après la fermeture normale du flux (toutes les ~5 min côté site).
const EVENTS_RETRY: Duration = Duration::from_secs(2);
/// Site injoignable : le sondage de l'interface prend le relais entre deux essais.
const EVENTS_OFFLINE_RETRY: Duration = Duration::from_secs(15);
/// Site sans flux (version plus ancienne) ou base du plugin indisponible.
const EVENTS_UNAVAILABLE_RETRY: Duration = Duration::from_secs(60);

/// Évènement du flux transmis à l'interface.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum InboxEvent {
    /// La boîte a changé : relire la liste et le fil ouvert.
    Change,
    /// UUID des amis qui écrivent au joueur en ce moment (vide : plus personne).
    Typing { friends: Vec<String> },
}

/// UUID valides de l'évènement `typing` (séparés par des virgules).
fn typing_friends(data: &str) -> Vec<String> {
    data.split(',').map(|uuid| uuid.trim().to_ascii_lowercase()).filter(|uuid| is_uuid(uuid)).collect()
}

/// Évènements complets du tampon SSE, `(nom, id, données)` ; une fin incomplète attend le morceau
/// suivant.
fn sse_events(buffer: &mut String) -> Vec<(String, Option<String>, String)> {
    let mut events = Vec::new();
    while let Some(end) = buffer.find("\n\n") {
        let block: String = buffer.drain(..end + 2).collect();
        let mut name = "message".to_owned();
        let mut id = None;
        let mut data = String::new();
        for line in block.lines() {
            if let Some(value) = line.strip_prefix("event:") {
                name = value.trim().to_owned();
            } else if let Some(value) = line.strip_prefix("id:") {
                id = Some(value.trim().to_owned());
            } else if let Some(value) = line.strip_prefix("data:") {
                data.push_str(value.trim());
            }
        }
        if block.lines().any(|line| !line.is_empty() && !line.starts_with(':')) {
            events.push((name, id, data));
        }
    }
    events
}

/// Une connexion au flux : `on_event` à chaque changement de la boîte ou de qui écrit, jusqu'à sa
/// fermeture. L'erreur est le délai avant le prochain essai.
async fn stream_changes(tokens: &SiteTokens, session: &crate::auth::Session, last_id: &mut Option<String>, on_event: &Channel<InboxEvent>, watching: impl Fn() -> bool) -> Result<(), Duration> {
    let since = last_id.clone();
    let mut response = authorized_until(tokens, session, None, |http, base, token| {
        let request = http.get(format!("{base}/api/launcher/messages/events")).bearer_auth(token).header(CONTRACT.0, CONTRACT.1);
        match &since {
            Some(id) => request.header("Last-Event-ID", id),
            None => request,
        }
    })
    .await
    .map_err(|_| EVENTS_OFFLINE_RETRY)?;
    if !response.status().is_success() {
        return Err(EVENTS_UNAVAILABLE_RETRY);
    }
    let mut buffer = String::new();
    let mut followed = false;
    while let Some(chunk) = response.chunk().await.map_err(|_| EVENTS_RETRY)? {
        if !watching() {
            return Ok(());
        }
        buffer.push_str(&String::from_utf8_lossy(&chunk).replace("\r\n", "\n"));
        for (name, id, data) in sse_events(&mut buffer) {
            if id.is_some() {
                followed = true;
                *last_id = id;
            }
            match name.as_str() {
                "change" => {
                    let _ = on_event.send(InboxEvent::Change);
                }
                "typing" => {
                    let _ = on_event.send(InboxEvent::Typing { friends: typing_friends(&data) });
                }
                _ => {}
            }
        }
    }
    // Fermé sans la moindre empreinte : base du plugin indisponible, inutile d'insister.
    if followed { Ok(()) } else { Err(EVENTS_UNAVAILABLE_RETRY) }
}

/// Changements de la boîte en direct (`/api/launcher/messages/events`, relevés chaque seconde par
/// le site) : l'interface relit liste et fil aussitôt au lieu d'attendre son sondage, qui reste
/// le filet si le flux tombe, et sait qui est en train d'écrire. Rend la main quand une autre
/// écoute prend la place ou sans compte.
#[tauri::command]
pub async fn watch_messages(watch_id: u64, on_event: Channel<InboxEvent>, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>, watch: State<'_, InboxWatch>) -> Result<(), String> {
    watch.0.store(watch_id, Ordering::SeqCst);
    let watching = || watch.0.load(Ordering::SeqCst) == watch_id;
    let mut last_id = None;
    while watching() {
        let Ok(session) = session(&current).await else { break };
        let wait = stream_changes(&tokens, &session, &mut last_id, &on_event, watching).await.err().unwrap_or(EVENTS_RETRY);
        // Flux coupé : plus de nouvelles de qui écrit, rien ne doit rester affiché.
        let _ = on_event.send(InboxEvent::Typing { friends: Vec::new() });
        tokio::time::sleep(wait).await;
    }
    Ok(())
}

/// Arrête l'écoute `watch_id` si c'est encore elle qui tourne (prise au prochain évènement du flux).
#[tauri::command]
pub fn stop_watching_messages(watch_id: u64, watch: State<'_, InboxWatch>) {
    let _ = watch.0.compare_exchange(watch_id, 0, Ordering::SeqCst, Ordering::SeqCst);
}

/// Une page de la conversation avec `friend` : les 50 derniers messages, ceux d'avant `before` ou
/// d'après `after` ; `since` ajoute ceux modifiés ou supprimés depuis.
#[tauri::command]
pub async fn message_thread(
    friend: String,
    before: Option<u64>,
    after: Option<u64>,
    since: Option<i64>,
    limit: Option<u32>,
    current: State<'_, CurrentSession>,
    tokens: State<'_, SiteTokens>,
) -> Result<Thread, String> {
    let friend = friend_id(&friend)?;
    let query = thread_query(before, after, since, limit)?;
    let body = request(&current, &tokens, |http, base| http.get(format!("{base}/api/launcher/messages/{friend}{query}"))).await?;
    thread(decode(&body)?)
}

/// Corps d'un envoi : `replyTo` seulement pour une réponse.
fn outgoing(mut payload: Value, reply_to: Option<u64>) -> Result<Value, String> {
    if let Some(reply_to) = reply_to {
        payload["replyTo"] = message_id(reply_to)?.into();
    }
    Ok(payload)
}

fn sent(body: &str) -> Result<Message, String> {
    Ok(message(decode::<Sent>(body)?.message))
}

#[tauri::command]
pub async fn send_message(friend: String, body: String, reply_to: Option<u64>, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Message, String> {
    send_text(friend, body, reply_to, &current, &tokens).await
}

pub(crate) async fn send_text(friend: String, body: String, reply_to: Option<u64>, current: &CurrentSession, tokens: &SiteTokens) -> Result<Message, String> {
    let friend = friend_id(&friend)?;
    let payload = outgoing(serde_json::json!({ "kind": "text", "body": message_body(&body)? }), reply_to)?;
    let response = request(current, tokens, |http, base| http.post(format!("{base}/api/launcher/messages/{friend}")).json(&payload)).await?;
    sent(&response)
}

/// GIF choisi dans la recherche : le site le retrouve chez Giphy par son identifiant, jamais par
/// une adresse envoyée par le launcher.
#[tauri::command]
pub async fn send_gif(friend: String, gif_id: String, reply_to: Option<u64>, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Message, String> {
    let friend = friend_id(&friend)?;
    if !is_gif_id(&gif_id) {
        return Err("GIF introuvable.".into());
    }
    let payload = outgoing(serde_json::json!({ "kind": "gif", "gifId": gif_id }), reply_to)?;
    let response = request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/messages/{friend}")).json(&payload)).await?;
    sent(&response)
}

/// Nouveau texte d'un de ses messages (le site limite à 15 minutes après l'envoi).
#[tauri::command]
pub async fn edit_message(friend: String, id: u64, body: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Message, String> {
    let friend = friend_id(&friend)?;
    let id = message_id(id)?;
    let payload = serde_json::json!({ "body": message_body(&body)? });
    let response = request(&current, &tokens, |http, base| http.patch(format!("{base}/api/launcher/messages/{friend}/{id}")).json(&payload)).await?;
    sent(&response)
}

/// Réagit à un message avec un émoji (le même une seconde fois le retire, un autre le remplace),
/// ou retire sa réaction avec `None`.
#[tauri::command]
pub async fn react_message(friend: String, id: u64, emoji: Option<String>, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Message, String> {
    let friend = friend_id(&friend)?;
    let id = message_id(id)?;
    if emoji.as_deref().is_some_and(|emoji| !is_reaction(emoji)) {
        return Err("Réaction invalide.".into());
    }
    let payload = serde_json::json!({ "emoji": emoji });
    let response = request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/messages/{friend}/{id}/reaction")).json(&payload)).await?;
    sent(&response)
}

/// Supprime un message pour soi, ou pour tous (ses propres messages).
#[tauri::command]
pub async fn delete_message(friend: String, id: u64, for_all: bool, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let friend = friend_id(&friend)?;
    let id = message_id(id)?;
    let scope = if for_all { "all" } else { "me" };
    request(&current, &tokens, |http, base| http.delete(format!("{base}/api/launcher/messages/{friend}/{id}?for={scope}"))).await?;
    Ok(())
}

/// Corps de `/api/launcher/availability` : le statut choisi et son échéance, ou `{}` (simple signal
/// de présence, le statut enregistré par le site ne change pas).
fn availability_payload(availability: Option<&str>, until: Option<i64>) -> Result<Value, String> {
    let Some(availability) = availability else { return Ok(serde_json::json!({})) };
    if !AVAILABILITIES.contains(&availability) {
        return Err("Statut inconnu.".into());
    }
    let until = until.filter(|until| *until > 0 && availability != "online");
    Ok(serde_json::json!({ "availability": availability, "until": until }))
}

/// Statut choisi (`online`, `busy`, `away`, `invisible`) et son échéance, ou sans `availability` un
/// simple signal de présence ; redit chaque minute tant que le launcher est ouvert : le site
/// l'oublie après 3 minutes sans nouvelle.
#[tauri::command]
pub async fn set_availability(availability: Option<String>, until: Option<i64>, app: tauri::AppHandle, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let payload = availability_payload(availability.as_deref(), until)?;
    site_request(&current, &tokens, "Statut pas encore disponible.", |http, base| http.post(format!("{base}/api/launcher/availability")).json(&payload)).await?;
    // Le serveur ouvert aux amis est redit au même rythme.
    if let Err(error) = crate::servers::hosting::publish(&app).await {
        eprintln!("[serveurs] hébergement non annoncé : {error}");
    }
    Ok(())
}

/// « En train d'écrire » à `friend`, redit au plus toutes les 3 s pendant la frappe ; `false`
/// l'efface (message envoyé, champ vidé), sinon le site l'oublie après 6 s.
#[tauri::command]
pub async fn send_typing(friend: String, typing: bool, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let friend = friend_id(&friend)?;
    let payload = serde_json::json!({ "typing": typing });
    request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/messages/{friend}/typing")).json(&payload)).await?;
    Ok(())
}

/// Conversation lue jusqu'au message `up_to`.
#[tauri::command]
pub async fn mark_messages_read(friend: String, up_to: u64, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let friend = friend_id(&friend)?;
    let payload = serde_json::json!({ "upTo": message_id(up_to)? });
    request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/messages/{friend}/read")).json(&payload)).await?;
    Ok(())
}

/// Archiver, couper les notifications ou vider la conversation (pour soi seulement).
#[tauri::command]
pub async fn conversation_state(
    friend: String,
    archived: Option<bool>,
    muted: Option<bool>,
    clear: Option<bool>,
    current: State<'_, CurrentSession>,
    tokens: State<'_, SiteTokens>,
) -> Result<(), String> {
    let friend = friend_id(&friend)?;
    let mut payload = serde_json::Map::new();
    if let Some(archived) = archived {
        payload.insert("archived".into(), archived.into());
    }
    if let Some(muted) = muted {
        payload.insert("muted".into(), muted.into());
    }
    if clear == Some(true) {
        payload.insert("clear".into(), true.into());
    }
    if payload.is_empty() {
        return Ok(());
    }
    let payload = Value::Object(payload);
    request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/messages/{friend}/state")).json(&payload)).await?;
    Ok(())
}

/// Signale un message de l'ami à l'équipe, avec un motif court.
#[tauri::command]
pub async fn report_message(friend: String, id: u64, reason: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let friend = friend_id(&friend)?;
    let id = message_id(id)?;
    let reason = clean(&reason, usize::MAX, false);
    let reason = reason.trim();
    if reason.is_empty() {
        return Err("Indique le motif du signalement.".into());
    }
    if reason.chars().count() > REASON_MAX {
        return Err(format!("Motif trop long : {REASON_MAX} caractères au plus."));
    }
    let payload = serde_json::json!({ "reason": reason });
    request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/messages/{friend}/{id}/report")).json(&payload)).await?;
    Ok(())
}

/// Recherche de GIF par le site (clé Giphy de son côté) ; les tendances sans `query`.
#[tauri::command]
pub async fn search_gifs(query: Option<String>, offset: Option<u32>, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<GifPage, String> {
    let query = clean(query.as_deref().unwrap_or_default(), QUERY_MAX, false);
    let mut route = format!("/api/launcher/gifs?offset={}", offset.unwrap_or(0).min(GIF_OFFSET_MAX));
    if !query.trim().is_empty() {
        route.push_str("&q=");
        route.extend(url::form_urlencoded::byte_serialize(query.trim().as_bytes()));
    }
    let body = request(&current, &tokens, |http, base| http.get(format!("{base}{route}"))).await.map_err(|error| {
        // Sans clé Giphy, le site répond 503 ; une route absente, 404.
        if error == UNAVAILABLE { "La recherche de GIF n'est pas encore disponible.".to_owned() } else { error }
    })?;
    Ok(gif_page(decode(&body)?))
}

const REQUESTS_UNAVAILABLE: &str = "Les demandes d'amis ne sont pas encore disponibles dans le launcher.";

/// Joueur d'une demande envoyée, joueur bloqué ou membre d'un groupe.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RequestedPlayer {
    pub uuid: String,
    pub name: String,
}

/// `accepted` : ce joueur avait déjà demandé, vous voilà amis.
#[derive(Debug, Serialize, Deserialize)]
pub struct RequestSent {
    pub result: String,
    pub player: RequestedPlayer,
}

/// Demande d'ami à un joueur déjà venu sur le serveur, par son pseudo.
#[tauri::command]
pub async fn send_friend_request(name: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<RequestSent, String> {
    let name = name.trim();
    if !is_player_name(name) {
        return Err("Pseudo invalide : 3 à 16 lettres, chiffres ou _.".into());
    }
    let payload = serde_json::json!({ "name": name });
    let body = site_request(&current, &tokens, REQUESTS_UNAVAILABLE, |http, base| http.post(format!("{base}/api/launcher/friends/requests")).json(&payload)).await?;
    let mut sent: RequestSent = decode(&body)?;
    sent.player.uuid = sent.player.uuid.to_ascii_lowercase();
    if !is_uuid(&sent.player.uuid) || !is_player_name(&sent.player.name) || !matches!(sent.result.as_str(), "sent" | "accepted") {
        return Err(UNREADABLE.into());
    }
    Ok(sent)
}

/// Accepter ou refuser une demande reçue, annuler une demande envoyée.
#[tauri::command]
pub async fn answer_friend_request(player: String, action: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let player = Some(player.trim().to_ascii_lowercase()).filter(|player| is_uuid(player)).ok_or("Demande introuvable.")?;
    if !matches!(action.as_str(), "accept" | "decline" | "cancel") {
        return Err("Action inconnue.".into());
    }
    let payload = serde_json::json!({ "action": action });
    site_request(&current, &tokens, REQUESTS_UNAVAILABLE, |http, base| http.post(format!("{base}/api/launcher/friends/requests/{player}")).json(&payload)).await?;
    Ok(())
}

/// Retirer un ami (`/friend remove` en jeu) : la conversation reste, en lecture seule.
#[tauri::command]
pub async fn remove_friend(friend: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let friend = friend_id(&friend)?;
    site_request(&current, &tokens, "Retirer un ami n'est pas encore disponible dans le launcher.", |http, base| {
        http.delete(format!("{base}/api/launcher/friends/{friend}"))
    })
    .await?;
    Ok(())
}

const BLOCKS_UNAVAILABLE: &str = "Le site ne gère pas encore le blocage.";

#[derive(Deserialize)]
struct Blocks {
    #[serde(default, deserialize_with = "items")]
    blocked: Vec<RequestedPlayer>,
}

/// Joueur au pseudo et à l'UUID valides, comme les amis.
fn player(mut player: RequestedPlayer) -> Option<RequestedPlayer> {
    player.uuid = player.uuid.to_ascii_lowercase();
    (is_uuid(&player.uuid) && is_player_name(&player.name)).then_some(player)
}

fn blocked(blocks: Blocks) -> Vec<RequestedPlayer> {
    blocks.blocked.into_iter().filter_map(player).collect()
}

fn player_id(player: &str) -> Result<String, String> {
    Some(player.trim().to_ascii_lowercase()).filter(|player| is_uuid(player)).ok_or_else(|| "Joueur introuvable.".to_owned())
}

/// Joueurs bloqués par le compte actif (`/ignore` en jeu), triés par pseudo par le site.
#[tauri::command]
pub async fn blocked_players(current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Vec<RequestedPlayer>, String> {
    let body = site_request(&current, &tokens, BLOCKS_UNAVAILABLE, |http, base| http.get(format!("{base}/api/launcher/blocks"))).await?;
    Ok(blocked(decode(&body)?))
}

/// Bloque un joueur : le site retire l'amitié et les demandes en attente ; ses messages et ses
/// demandes ne passent plus.
#[tauri::command]
pub async fn block_player(player: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let player = player_id(&player)?;
    site_request(&current, &tokens, BLOCKS_UNAVAILABLE, |http, base| http.post(format!("{base}/api/launcher/blocks/{player}"))).await?;
    Ok(())
}

#[tauri::command]
pub async fn unblock_player(player: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let player = player_id(&player)?;
    site_request(&current, &tokens, BLOCKS_UNAVAILABLE, |http, base| http.delete(format!("{base}/api/launcher/blocks/{player}"))).await?;
    Ok(())
}

// ── Groupes d'amis (`/api/launcher/groups`) : 3 à 10 membres, propriétaire compris ──

const GROUPS_UNAVAILABLE: &str = "Les groupes ne sont pas encore disponibles.";
/// Longueur d'un nom de groupe, en caractères (comme le site).
const GROUP_NAME_MAX: usize = 32;

/// Dernier message d'un groupe : un aperçu, avec le pseudo de son auteur.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupPreview {
    #[serde(flatten)]
    pub preview: Preview,
    #[serde(default, deserialize_with = "text")]
    pub sender_name: String,
}

/// Groupe d'amis ; `members` par ordre d'arrivée, propriétaire compris.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Group {
    #[serde(deserialize_with = "id")]
    pub id: u64,
    #[serde(deserialize_with = "text")]
    pub name: String,
    #[serde(default, deserialize_with = "text")]
    pub owner_uuid: String,
    #[serde(default, deserialize_with = "items")]
    pub members: Vec<RequestedPlayer>,
    #[serde(default, deserialize_with = "lenient")]
    pub last: Option<GroupPreview>,
    #[serde(default)]
    pub unread: u32,
    #[serde(default)]
    pub muted: bool,
    #[serde(default)]
    pub updated_at: i64,
}

/// Message d'un groupe : celui d'une conversation (sans réponse, modification ni réaction) et son
/// auteur, pour que l'interface affiche les deux de la même façon.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupMessage {
    #[serde(flatten)]
    pub message: Message,
    pub sender: RequestedPlayer,
}

/// Les 50 derniers messages d'un groupe, ou ceux d'avant `before`, en ordre croissant. Pas de
/// `since` : l'interface relit la dernière page à chaque changement.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupThread {
    #[serde(default)]
    pub now: i64,
    #[serde(default, deserialize_with = "items")]
    pub messages: Vec<GroupMessage>,
    #[serde(default, deserialize_with = "lenient_id")]
    pub last_read_id: u64,
    #[serde(default)]
    pub has_more: bool,
}

#[derive(Deserialize)]
struct GroupReply {
    group: Group,
}

#[derive(Deserialize)]
struct GroupSent {
    message: GroupMessage,
}

/// Groupe lu au site : nom nettoyé (sans nom, il est écarté), membres valides seulement.
fn group(mut group: Group) -> Option<Group> {
    group.name = clean(&group.name, GROUP_NAME_MAX, false);
    if group.name.trim().is_empty() {
        return None;
    }
    group.owner_uuid = group.owner_uuid.to_ascii_lowercase();
    group.members = group.members.into_iter().filter_map(player).collect();
    group.last = group.last.map(|last| GroupPreview {
        preview: preview(last.preview),
        // Affiché devant l'aperçu : vide plutôt qu'un pseudo invalide.
        sender_name: Some(last.sender_name).filter(|name| is_player_name(name)).unwrap_or_default(),
    });
    Some(group)
}

/// Message d'un auteur valide (sa tête s'affiche par son pseudo), nettoyé comme ceux des amis.
fn group_message(entry: GroupMessage) -> Option<GroupMessage> {
    Some(GroupMessage { sender: player(entry.sender)?, message: message(entry.message) })
}

fn group_thread(mut thread: GroupThread) -> GroupThread {
    thread.messages = std::mem::take(&mut thread.messages).into_iter().filter_map(group_message).collect();
    thread.messages.sort_by_key(|entry| entry.message.id);
    thread.messages.dedup_by_key(|entry| entry.message.id);
    thread
}

fn group_id(id: u64) -> Result<u64, String> {
    if (1..=ID_MAX).contains(&id) {
        Ok(id)
    } else {
        Err("Groupe introuvable.".into())
    }
}

/// Nom d'un groupe : 1 à 32 caractères sans espaces autour, ni `§` ni caractère de contrôle. Le
/// site refait ces vérifications.
fn group_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Donne un nom au groupe.".into());
    }
    if name.chars().count() > GROUP_NAME_MAX {
        return Err(format!("Le nom du groupe dépasse {GROUP_NAME_MAX} caractères."));
    }
    if name.chars().any(|c| c == '§' || c.is_control() || is_bidi_control(c)) {
        return Err("Le nom du groupe contient un caractère interdit.".into());
    }
    Ok(name.to_owned())
}

fn group_members(members: &[String]) -> Result<Vec<String>, String> {
    members.iter().map(|member| player_id(member)).collect()
}

/// Comme `request`, mais un site sans groupes (route absente) dit « pas encore disponibles ».
async fn group_request(current: &CurrentSession, tokens: &SiteTokens, send: impl Fn(&reqwest::Client, &str) -> reqwest::RequestBuilder) -> Result<String, String> {
    site_request(current, tokens, GROUPS_UNAVAILABLE, send).await
}

fn replied_group(body: &str) -> Result<Group, String> {
    group(decode::<GroupReply>(body)?.group).ok_or_else(|| UNREADABLE.to_owned())
}

fn sent_to_group(body: &str) -> Result<GroupMessage, String> {
    group_message(decode::<GroupSent>(body)?.message).ok_or_else(|| UNREADABLE.to_owned())
}

/// Nouveau groupe avec 2 à 9 amis (le site vérifie qu'ils le sont) ; on en devient le propriétaire.
#[tauri::command]
pub async fn create_group(name: String, members: Vec<String>, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Group, String> {
    let payload = serde_json::json!({ "name": group_name(&name)?, "members": group_members(&members)? });
    let body = group_request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/groups")).json(&payload)).await?;
    replied_group(&body)
}

/// Renommer le groupe (propriétaire seulement).
#[tauri::command]
pub async fn rename_group(group: u64, name: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Group, String> {
    let group = group_id(group)?;
    let payload = serde_json::json!({ "name": group_name(&name)? });
    let body = group_request(&current, &tokens, |http, base| http.patch(format!("{base}/api/launcher/groups/{group}")).json(&payload)).await?;
    replied_group(&body)
}

/// Ajouter des amis au groupe (propriétaire seulement, 10 membres au plus).
#[tauri::command]
pub async fn add_group_members(group: u64, members: Vec<String>, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<Group, String> {
    let group = group_id(group)?;
    let payload = serde_json::json!({ "members": group_members(&members)? });
    let body = group_request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/groups/{group}/members")).json(&payload)).await?;
    replied_group(&body)
}

/// Retirer un membre (propriétaire), ou quitter le groupe avec son propre UUID.
#[tauri::command]
pub async fn remove_group_member(group: u64, member: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let group = group_id(group)?;
    let member = player_id(&member)?;
    group_request(&current, &tokens, |http, base| http.delete(format!("{base}/api/launcher/groups/{group}/members/{member}"))).await?;
    Ok(())
}

/// Les 50 derniers messages du groupe, ou ceux d'avant `before`.
#[tauri::command]
pub async fn group_messages(group: u64, before: Option<u64>, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<GroupThread, String> {
    let group = group_id(group)?;
    let query = thread_query(before, None, None, None)?;
    let body = group_request(&current, &tokens, |http, base| http.get(format!("{base}/api/launcher/groups/{group}/messages{query}"))).await?;
    Ok(group_thread(decode(&body)?))
}

#[tauri::command]
pub async fn send_group_message(group: u64, body: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<GroupMessage, String> {
    let group = group_id(group)?;
    let payload = serde_json::json!({ "kind": "text", "body": message_body(&body)? });
    let response = group_request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/groups/{group}/messages")).json(&payload)).await?;
    sent_to_group(&response)
}

/// GIF choisi dans la recherche, retrouvé chez Giphy par le site comme pour un ami.
#[tauri::command]
pub async fn send_group_gif(group: u64, gif_id: String, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<GroupMessage, String> {
    let group = group_id(group)?;
    if !is_gif_id(&gif_id) {
        return Err("GIF introuvable.".into());
    }
    let payload = serde_json::json!({ "kind": "gif", "gifId": gif_id });
    let response = group_request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/groups/{group}/messages")).json(&payload)).await?;
    sent_to_group(&response)
}

/// Supprime pour tous un de ses messages dans le groupe.
#[tauri::command]
pub async fn delete_group_message(group: u64, id: u64, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let group = group_id(group)?;
    let id = message_id(id)?;
    group_request(&current, &tokens, |http, base| http.delete(format!("{base}/api/launcher/groups/{group}/messages/{id}"))).await?;
    Ok(())
}

/// Groupe lu jusqu'au message `last_read_id`.
#[tauri::command]
pub async fn mark_group_read(group: u64, last_read_id: u64, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let group = group_id(group)?;
    let payload = serde_json::json!({ "lastReadId": message_id(last_read_id)? });
    group_request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/groups/{group}/read")).json(&payload)).await?;
    Ok(())
}

/// Couper ou rétablir les notifications du groupe.
#[tauri::command]
pub async fn group_state(group: u64, muted: bool, current: State<'_, CurrentSession>, tokens: State<'_, SiteTokens>) -> Result<(), String> {
    let group = group_id(group)?;
    let payload = serde_json::json!({ "muted": muted });
    group_request(&current, &tokens, |http, base| http.post(format!("{base}/api/launcher/groups/{group}/state")).json(&payload)).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const KANNAME: &str = "0f3c2b9e-6a1d-4f7e-9b2a-1c3d5e7f9a0b";

    #[test]
    fn reads_the_inbox_and_drops_unsafe_friends() {
        let inbox = inbox(
            serde_json::from_str::<Inbox>(&format!(
                r#"{{"schema":1,"now":1792400000000,"unread":3,"gifs":true,"conversations":[
                {{"friend":{{"uuid":"{}","name":"Kanname","online":true,"server":"Practice{bidi}","lastSeen":null,"status":"{}","canJoin":true,"availability":"busy"}},
                  "last":{{"id":"42","fromMe":false,"kind":"gif","preview":"ah\nah","at":1792399990000,"deleted":false}},"unread":3,"archived":false,"muted":false,"canWrite":true,"isFriend":true}},
                {{"friend":{{"uuid":"ab","name":"Valid_Name","online":false}},"last":null,"unread":0,"canWrite":true}},
                {{"friend":{{"uuid":"{KANNAME}","name":"../x","online":false}},"last":null}},
                {{"friend":{{"uuid":"{KANNAME}","name":"Ancien","online":false,"server":null,"lastSeen":1,"status":null,"canJoin":false,"availability":"invisible"}},"last":{{"id":-1}},"unread":0,"canWrite":false}},
                "pas une conversation"
            ]}}"#,
                KANNAME.to_uppercase(),
                "é".repeat(80),
                bidi = '\u{202e}',
            ))
            .unwrap(),
        );
        assert!(inbox.gifs && inbox.unread == 3);
        assert_eq!(inbox.conversations.len(), 2);
        let first = &inbox.conversations[0];
        assert_eq!(first.friend.uuid, KANNAME);
        assert_eq!(first.friend.server.as_deref(), Some("Practice"));
        assert_eq!(first.friend.status.as_ref().unwrap().chars().count(), STATUS_MAX);
        assert_eq!(first.friend.availability.as_deref(), Some("busy"));
        let last = first.last.as_ref().unwrap();
        assert_eq!((last.id, last.kind, last.preview.as_str()), (42, Kind::Gif, "ah ah"));
        // Ancien ami : lecture seule, et un aperçu illisible est simplement absent.
        let former = &inbox.conversations[1];
        assert!(!former.can_write && !former.is_friend && former.last.is_none());
        // Invisible ou inconnu : le site ne devrait pas l'envoyer, le launcher ne le montre pas.
        assert_eq!(former.friend.availability, None);
    }

    #[test]
    fn reads_friend_requests() {
        let inbox = inbox(
            serde_json::from_str::<Inbox>(&format!(
                r#"{{"schema":1,"conversations":[],"requests":{{
                  "incoming":[{{"uuid":"{}","name":"Kanname","at":1,"expiresAt":2}},{{"uuid":"{KANNAME}","name":"../x","at":1,"expiresAt":2}},"oops"],
                  "outgoing":"oops"}}}}"#,
                KANNAME.to_uppercase(),
            ))
            .unwrap(),
        );
        assert_eq!(inbox.requests.incoming.len(), 1);
        assert_eq!((inbox.requests.incoming[0].uuid.as_str(), inbox.requests.incoming[0].expires_at), (KANNAME, 2));
        assert!(inbox.requests.outgoing.is_empty());
        // Site antérieur aux demandes d'amis : aucune.
        let older = inbox_of(r#"{"schema":1,"conversations":[]}"#);
        assert!(older.requests.incoming.is_empty() && older.requests.outgoing.is_empty());
    }

    fn inbox_of(json: &str) -> Inbox {
        inbox(serde_json::from_str(json).unwrap())
    }

    #[test]
    fn reads_the_saved_status() {
        let saved = |json: &str| inbox_of(&format!(r#"{{"schema":1,"conversations":[],"me":{json}}}"#)).me;
        assert_eq!(saved(r#"{"availability":"busy","until":1792400000000}"#), Some(Me { availability: "busy".into(), until: Some(1792400000000) }));
        assert_eq!(saved(r#"{"availability":"invisible","until":null}"#), Some(Me { availability: "invisible".into(), until: None }));
        // En ligne n'a pas d'échéance ; un statut inconnu vaut « En ligne », sans perdre `me`.
        assert_eq!(saved(r#"{"availability":"online","until":5}"#), Some(Me { availability: "online".into(), until: None }));
        assert_eq!(saved(r#"{"availability":"dnd","until":5}"#), Some(Me { availability: "online".into(), until: None }));
        assert_eq!(saved(r#"{"availability":"away","until":"demain"}"#), Some(Me { availability: "away".into(), until: None }));
        assert_eq!(saved(r#""oops""#), None);
        // Site qui n'enregistre pas encore le statut.
        assert_eq!(inbox_of(r#"{"schema":1,"conversations":[]}"#).me, None);
    }

    #[test]
    fn availability_body_is_a_choice_or_a_presence_signal() {
        assert_eq!(availability_payload(None, Some(5)).unwrap(), serde_json::json!({}));
        assert_eq!(availability_payload(Some("busy"), Some(1792400000000)).unwrap(), serde_json::json!({ "availability": "busy", "until": 1792400000000_i64 }));
        assert_eq!(availability_payload(Some("away"), None).unwrap(), serde_json::json!({ "availability": "away", "until": null }));
        assert_eq!(availability_payload(Some("online"), Some(5)).unwrap(), serde_json::json!({ "availability": "online", "until": null }));
        assert!(availability_payload(Some("dnd"), None).is_err());
    }

    #[test]
    fn reads_blocked_players() {
        let list = blocked(
            serde_json::from_str(&format!(r#"{{"schema":1,"blocked":[{{"uuid":"{}","name":"Kanname"}},{{"uuid":"{KANNAME}","name":"../x"}},{{"uuid":"x","name":"Valid"}},"oops"]}}"#, KANNAME.to_uppercase())).unwrap(),
        );
        assert_eq!(list.iter().map(|player| (player.uuid.as_str(), player.name.as_str())).collect::<Vec<_>>(), [(KANNAME, "Kanname")]);
        assert!(blocked(serde_json::from_str(r#"{"schema":1}"#).unwrap()).is_empty());
        assert_eq!(player_id(&KANNAME.to_uppercase()).unwrap(), KANNAME);
        assert!(player_id("../x").is_err());
        // Site sans blocage : route absente.
        assert_eq!(failure(404, "<!DOCTYPE html>", BLOCKS_UNAVAILABLE), BLOCKS_UNAVAILABLE);
    }

    #[test]
    fn reads_a_thread_with_updates() {
        let thread = thread(
            serde_json::from_str::<Thread>(&format!(
                r#"{{"schema":1,"now":1792400000000,"friend":{{"uuid":"{KANNAME}","name":"Kanname","online":false,"server":null,"lastSeen":1792300000000,"status":null,"canJoin":false}},
                "messages":[
                  {{"id":12,"fromMe":true,"kind":"text","body":"salut\r\n\u0007ça va ?","gif":null,"replyTo":null,"source":"launcher","at":1792399000000,"editedAt":1792399100000,"deleted":false,"reactions":{{"mine":"❤️","theirs":"lol"}}}},
                  {{"id":10,"fromMe":false,"kind":"gif","body":"chat","gif":{{"id":"abc123","url":"https://media2.giphy.com/media/abc123/200w.gif","width":"200","height":"150"}},"replyTo":null,"source":"game","at":1792398000000,"deleted":false,"reactions":"oops"}},
                  {{"id":11,"fromMe":false,"kind":"gif","body":"piège","gif":{{"id":"x","url":"https://evil.example/x.gif","width":200,"height":200}},"replyTo":{{"id":10,"fromMe":false,"kind":"gif","preview":"chat","at":1,"deleted":false}},"source":"SITE","at":1792398500000,"deleted":false}},
                  {{"id":13,"fromMe":false,"kind":"text","body":"secret","gif":null,"replyTo":null,"source":"plugin","at":1792399500000,"deleted":true,"reactions":{{"mine":null,"theirs":"😂"}}}},
                  {{"id":"oops"}}
                ],
                "updates":[{{"id":9,"fromMe":true,"kind":"text","body":"","gif":null,"replyTo":null,"source":"site","at":1,"editedAt":null,"deleted":true}}],
                "lastReadId":"11","seenUpTo":12,"hasMore":true,"canWrite":true,"archived":false,"muted":true}}"#
            ))
            .unwrap(),
        )
        .unwrap();
        assert_eq!(thread.messages.iter().map(|message| message.id).collect::<Vec<_>>(), [10, 11, 12, 13]);
        let [gif, trap, text, deleted] = &thread.messages[..] else { unreachable!() };
        assert_eq!(gif.gif.as_ref().map(|gif| (gif.width, gif.height)), Some((200, 150)));
        assert_eq!(gif.source, Source::Game);
        assert!(trap.gif.is_none(), "un GIF hors de Giphy ne s'affiche pas");
        assert_eq!(trap.reply_to.as_ref().map(|reply| reply.id), Some(10));
        assert_eq!(trap.source, Source::Site);
        assert_eq!(text.body, "salut\nça va ?");
        assert_eq!(text.edited_at, Some(1792399100000));
        assert!(deleted.deleted && deleted.body.is_empty() && deleted.source == Source::Site);
        assert_eq!((text.reactions.mine.as_deref(), text.reactions.theirs.as_deref()), (Some("❤️"), None), "du texte n'est pas une réaction");
        assert!(gif.reactions.mine.is_none() && deleted.reactions.theirs.is_none());
        assert_eq!((thread.last_read_id, thread.seen_up_to), (11, 12));
        assert!(thread.has_more && thread.muted && thread.updates[0].deleted);
    }

    #[test]
    fn refuses_a_thread_with_an_unsafe_friend() {
        let raw = r#"{"friend":{"uuid":"0f3c2b9e-6a1d-4f7e-9b2a-1c3d5e7f9a0b","name":"<img>"},"messages":[]}"#;
        assert_eq!(thread(serde_json::from_str(raw).unwrap()).unwrap_err(), UNREADABLE);
    }

    #[test]
    fn keeps_only_giphy_media_urls() {
        for url in ["https://media.giphy.com/media/a/giphy.gif", "https://media0.giphy.com/media/a/200w.gif?cid=1&rid=200w.gif", "https://media4.giphy.com/x.webp"] {
            assert!(is_giphy_media(url), "{url}");
        }
        for url in [
            "http://media.giphy.com/media/a/giphy.gif",
            "https://media5.giphy.com/media/a.gif",
            "https://media.giphy.com.evil.com/a.gif",
            "https://media.giphy.com:8443/a.gif",
            "https://media.giphy.com",
            "https://i.giphy.com/a.gif",
            "https://user@media.giphy.com/a.gif",
            "https://media.giphy.com/a b.gif",
            "https://media.giphy.com/\"onerror=\".gif",
            "javascript:alert(1)//https://media.giphy.com/",
        ] {
            assert!(!is_giphy_media(url), "{url}");
        }
        assert!(!is_giphy_media(&format!("https://media.giphy.com/{}", "a".repeat(URL_MAX))));
    }

    #[test]
    fn maps_site_errors_to_french_messages() {
        // Route absente : page 404 du site, sans message.
        assert_eq!(failure_message(404, "<!DOCTYPE html><html>…</html>"), UNAVAILABLE);
        assert_eq!(failure(404, "<!DOCTYPE html>", "Profils indisponibles."), "Profils indisponibles.");
        assert!(is_contract_error(r#"{"schema":1,"error":"Joueur introuvable."}"#));
        assert!(!is_contract_error("<!DOCTYPE html>") && !is_contract_error(r#"{"error":"x"}"#));
        assert_eq!(failure_message(404, r#"{"schema":1,"error":"Ce joueur n'est pas ton ami."}"#), "Ce joueur n'est pas ton ami.");
        assert_eq!(failure_message(429, ""), TOO_MANY);
        assert_eq!(failure_message(429, r#"{"schema":1,"error":"Doucement !"}"#), "Doucement !");
        assert_eq!(failure_message(403, r#"{"schema":1,"error":"Ce joueur ne reçoit pas tes messages."}"#), "Ce joueur ne reçoit pas tes messages.");
        assert_eq!(failure_message(403, r#"{"schema":1,"error":"  "}"#), "Action refusée par le site.");
        assert_eq!(failure_message(400, r#"{"error":42}"#), "Le site a refusé cette demande.");
        assert_eq!(failure_message(502, "Bad gateway"), "Messages indisponibles pour le moment : réessaie plus tard.");
        let long = failure_message(400, &format!(r#"{{"error":"{}{}"}}"#, '\u{202e}', "x".repeat(400)));
        assert_eq!(long.chars().count(), ERROR_MAX);
        assert!(!long.contains('\u{202e}'));
    }

    #[test]
    fn validates_what_the_interface_sends() {
        assert_eq!(friend_id(&format!(" {} ", KANNAME.to_uppercase())).unwrap(), KANNAME);
        for bad in ["", "../../admin", "0f3c2b9e6a1d4f7e9b2a1c3d5e7f9a0b", "0f3c2b9e-6a1d-4f7e-9b2a-1c3d5e7f9a0g", "0f3c2b9e-6a1d-4f7e-9b2a-1c3d5e7f9a0b/x"] {
            assert!(friend_id(bad).is_err(), "{bad}");
        }
        assert_eq!(message_body("  salut\r\n toi \u{0}").unwrap(), "salut\n toi");
        assert!(message_body(" \n\t ").is_err());
        assert!(message_body(&"a".repeat(BODY_MAX)).is_ok());
        assert!(message_body(&"a".repeat(BODY_MAX + 1)).is_err());
        // Points de code, pas octets : 1000 émojis passent.
        assert!(message_body(&"🍀".repeat(BODY_MAX)).is_ok());
        assert!(message_id(0).is_err() && message_id(ID_MAX + 1).is_err() && message_id(7).is_ok());
        assert!(is_gif_id("xT9IgG50Fb7Mi0prBC") && !is_gif_id("") && !is_gif_id("a/b") && !is_gif_id(&"a".repeat(GIF_ID_MAX + 1)));
        assert_eq!(outgoing(serde_json::json!({ "kind": "text" }), None).unwrap(), serde_json::json!({ "kind": "text" }));
        assert_eq!(outgoing(serde_json::json!({ "kind": "text" }), Some(4)).unwrap()["replyTo"], 4);
    }

    #[test]
    fn builds_thread_pages() {
        assert_eq!(thread_query(None, None, None, None).unwrap(), "?limit=50");
        assert_eq!(thread_query(Some(120), None, None, Some(500)).unwrap(), "?before=120&limit=50");
        assert_eq!(thread_query(None, Some(130), Some(1792400000000), Some(20)).unwrap(), "?after=130&since=1792400000000&limit=20");
        assert!(thread_query(Some(1), Some(2), None, None).is_err());
        assert!(thread_query(Some(0), None, None, None).is_err());
    }

    #[test]
    fn reads_a_giphy_page() {
        let page = gif_page(
            serde_json::from_str(
                r#"{"data":[
                {"id":"abc","title":"Chat qui danse","images":{"fixed_width":{"url":"https://media1.giphy.com/media/abc/200w.gif","width":"200","height":"113"}}},
                {"id":"def","title":"","images":{"fixed_width":{"url":"https://evil.example/def.gif","width":"200","height":"200"},"downsized":{"url":"https://media.giphy.com/media/def/giphy-downsized.gif","width":"480","height":"270"}}},
                {"id":"ghi","title":"x","images":{"fixed_width":{"url":"http://media.giphy.com/ghi.gif","width":"200","height":"200"}}},
                {"id":"../j","title":"x","images":{"fixed_width":{"url":"https://media.giphy.com/j.gif","width":"200","height":"200"}}},
                {"title":"sans id"}
            ],"pagination":{"total_count":120,"count":24,"offset":24},"meta":{"status":200}}"#,
            )
            .unwrap(),
        );
        assert_eq!(page.gifs.iter().map(|gif| gif.id.as_str()).collect::<Vec<_>>(), ["abc", "def"]);
        assert_eq!((page.gifs[0].width, page.gifs[0].height), (200, 113));
        assert!(page.gifs[1].url.starts_with("https://media.giphy.com/"));
        assert_eq!(page.next, Some(48));
        let last: GiphyResponse = serde_json::from_str(r#"{"data":[],"pagination":{"total_count":30,"count":6,"offset":24}}"#).unwrap();
        assert_eq!(gif_page(last).next, None);
    }

    #[test]
    fn cleans_displayed_text() {
        assert_eq!(clean("a\u{202e}b\u{200d}c\td", 10, false), "ab\u{200d}c d");
        assert_eq!(clean("l1\nl2", 10, true), "l1\nl2");
        assert_eq!(clean("l1\nl2", 3, false), "l1 ");
    }

    #[test]
    fn sse_events_split_complete_blocks() {
        let mut buffer = "retry: 2000\n\nevent: ready\nid: a1\ndata: a1\n\n: ping\n\nevent: change\nid: b2\nda".to_owned();
        assert_eq!(sse_events(&mut buffer), vec![("message".to_owned(), None, String::new()), ("ready".to_owned(), Some("a1".to_owned()), "a1".to_owned())]);
        assert_eq!(buffer, "event: change\nid: b2\nda");
        buffer.push_str("ta: b2\n\nevent: typing\ndata: \n\n");
        assert_eq!(sse_events(&mut buffer), vec![("change".to_owned(), Some("b2".to_owned()), "b2".to_owned()), ("typing".to_owned(), None, String::new())]);
        assert!(buffer.is_empty());
    }

    #[test]
    fn typing_friends_keep_valid_uuids() {
        assert_eq!(typing_friends("0F8FAD5B-D9CB-469F-A165-70867728950E,nope,"), vec!["0f8fad5b-d9cb-469f-a165-70867728950e".to_owned()]);
        assert!(typing_friends("").is_empty());
    }

    #[test]
    fn hosting_keeps_a_joinable_code_and_a_clean_name() {
        let entry = |code: &str, name: &str, minecraft: &str| Hosting { code: code.into(), name: name.into(), minecraft: minecraft.into(), world: false };
        assert_eq!(hosting(entry("7k2m-9qxr", "Survie\u{7}", "1.21.1")), Some(entry("7K2M9QXR", "Survie", "1.21.1")));
        assert_eq!(hosting(entry("7K2M9QX", "Survie", "1.21.1")), None);
        assert_eq!(hosting(entry("7K2M9QXR", "  ", "1.21.1")), None);
        assert_eq!(hosting(entry("7K2M9QXR", "Survie", "1.21.1/../x")), None);
    }

    #[test]
    fn reads_groups_in_the_inbox() {
        let inbox = inbox_of(&format!(
            r#"{{"schema":1,"unread":4,"conversations":[],"groups":[
              {{"id":"7","name":"Les {bidi}copains","ownerUuid":"{upper}","members":[{{"uuid":"{upper}","name":"Kanname"}},{{"uuid":"{KANNAME}","name":"../x"}},"oops"],
                "last":{{"id":"90","fromMe":false,"senderName":"Kanname","kind":"text","preview":"salut\nà tous","at":1792400000000,"deleted":false}},"unread":4,"muted":true,"updatedAt":1792400000001}},
              {{"id":8,"name":"  ","ownerUuid":"{KANNAME}","members":[],"last":null,"unread":0,"muted":false,"updatedAt":1}},
              {{"id":9,"name":"Sans message","ownerUuid":"{KANNAME}","members":[],"last":{{"id":3,"fromMe":true,"senderName":"<img>","kind":"gif","preview":"x","at":1,"deleted":true}}}},
              {{"name":"sans id"}}
            ]}}"#,
            upper = KANNAME.to_uppercase(),
            bidi = '\u{202e}',
        ));
        assert_eq!(inbox.groups.iter().map(|group| group.id).collect::<Vec<_>>(), [7, 9], "un groupe sans nom ni identifiant est écarté");
        let first = &inbox.groups[0];
        assert_eq!((first.name.as_str(), first.owner_uuid.as_str(), first.unread, first.muted, first.updated_at), ("Les copains", KANNAME, 4, true, 1792400000001));
        assert_eq!(first.members.iter().map(|member| (member.uuid.as_str(), member.name.as_str())).collect::<Vec<_>>(), [(KANNAME, "Kanname")]);
        let last = first.last.as_ref().unwrap();
        assert_eq!((last.preview.id, last.preview.preview.as_str(), last.sender_name.as_str()), (90, "salut à tous", "Kanname"));
        let deleted = inbox.groups[1].last.as_ref().unwrap();
        assert!(deleted.preview.deleted && deleted.preview.preview.is_empty() && deleted.sender_name.is_empty());
        // Aplati pour l'interface : l'aperçu d'un ami, plus le pseudo de l'auteur.
        let json = serde_json::to_value(first).unwrap();
        assert_eq!((json["last"]["id"].as_u64(), json["last"]["senderName"].as_str(), json["ownerUuid"].as_str()), (Some(90), Some("Kanname"), Some(KANNAME)));
        // Site antérieur aux groupes : aucun.
        assert!(inbox_of(r#"{"schema":1,"conversations":[]}"#).groups.is_empty());
        assert!(inbox_of(r#"{"schema":1,"conversations":[],"groups":null}"#).groups.is_empty());
    }

    #[test]
    fn reads_a_group_thread() {
        let thread = group_thread(
            serde_json::from_str(&format!(
                r#"{{"schema":1,"now":1792400000000,"group":{{"id":7,"name":"Copains"}},"messages":[
                  {{"id":12,"fromMe":true,"sender":{{"uuid":"{upper}","name":"Kanname"}},"kind":"text","body":"salut\r\n\u0007toi","gif":null,"source":"launcher","at":1792399000000,"deleted":false}},
                  {{"id":10,"fromMe":false,"sender":{{"uuid":"{KANNAME}","name":"Steve"}},"kind":"gif","body":"chat","gif":{{"id":"abc","url":"https://evil.example/a.gif","width":200,"height":200}},"source":"game","at":1792398000000,"deleted":false}},
                  {{"id":11,"fromMe":false,"sender":{{"uuid":"{KANNAME}","name":"../x"}},"kind":"text","body":"piège","gif":null,"source":"site","at":1792398500000,"deleted":false}},
                  {{"id":13,"fromMe":false,"sender":{{"uuid":"{KANNAME}","name":"Steve"}},"kind":"text","body":"secret","gif":null,"source":"site","at":1792399500000,"deleted":true}},
                  {{"id":"oops"}}
                ],"lastReadId":"12","hasMore":true}}"#,
                upper = KANNAME.to_uppercase(),
            ))
            .unwrap(),
        );
        assert_eq!(thread.messages.iter().map(|entry| entry.message.id).collect::<Vec<_>>(), [10, 12, 13], "un auteur au pseudo invalide est écarté");
        let [gif, text, deleted] = &thread.messages[..] else { unreachable!() };
        assert!(gif.message.gif.is_none(), "un GIF hors de Giphy ne s'affiche pas");
        assert_eq!((text.sender.uuid.as_str(), text.message.body.as_str()), (KANNAME, "salut\ntoi"));
        assert!(deleted.message.deleted && deleted.message.body.is_empty());
        assert_eq!((thread.now, thread.last_read_id, thread.has_more), (1792400000000, 12, true));
        // Aplati pour l'interface : un message d'ami, plus son auteur.
        let json = serde_json::to_value(text).unwrap();
        assert_eq!((json["id"].as_u64(), json["fromMe"].as_bool(), json["sender"]["name"].as_str()), (Some(12), Some(true), Some("Kanname")));
        assert!(json["replyTo"].is_null() && json["reactions"]["mine"].is_null());
    }

    #[test]
    fn validates_group_inputs() {
        assert_eq!(group_name("  Les copains ").unwrap(), "Les copains");
        assert_eq!(group_name(&"é".repeat(GROUP_NAME_MAX)).unwrap().chars().count(), GROUP_NAME_MAX);
        assert_eq!(group_name(" \t ").unwrap_err(), "Donne un nom au groupe.");
        assert_eq!(group_name(&"a".repeat(GROUP_NAME_MAX + 1)).unwrap_err(), "Le nom du groupe dépasse 32 caractères.");
        for bad in ["§cRouge", "a\u{7}b", "a\u{202e}b", "a\nb"] {
            assert_eq!(group_name(bad).unwrap_err(), "Le nom du groupe contient un caractère interdit.", "{bad:?}");
        }
        assert!(group_id(0).is_err() && group_id(ID_MAX + 1).is_err() && group_id(7).is_ok());
        assert_eq!(group_members(&[KANNAME.to_uppercase()]).unwrap(), [KANNAME]);
        assert!(group_members(&[KANNAME.into(), "../x".into()]).is_err());
        // Site sans groupes : route absente, ou tables du plugin pas encore là.
        assert_eq!(failure(404, "<!DOCTYPE html>", GROUPS_UNAVAILABLE), GROUPS_UNAVAILABLE);
        assert_eq!(failure(503, r#"{"schema":1,"error":"Les groupes ne sont pas encore disponibles."}"#, GROUPS_UNAVAILABLE), GROUPS_UNAVAILABLE);
    }
}
