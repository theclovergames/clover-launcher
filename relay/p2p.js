// Rencontre des launchers pour les serveurs en pair à pair (src-tauri/src/servers/p2p.rs), sur le
// modèle d'Essential : le relais ne transporte aucune partie, il présente l'ami au serveur.
//
// - L'hôte garde une WebSocket ouverte sur /p2p/rooms/<code>/host, avec la clé de son code. Elle
//   hiberne entre deux messages (Room), et le ping de l'hôte reçoit son pong sans réveiller l'objet :
//   un serveur qui attend ses amis ne coûte presque rien.
// - L'ami lit la fiche du serveur (GET /p2p/rooms/<code>), puis poste son offre WebRTC complète
//   (POST /p2p/rooms/<code>/join). La Room la passe à l'hôte et répond avec sa réponse.
// - POST /p2p/turn donne à l'ami un accès au TURN de Cloudflare quand la connexion directe échoue,
//   dans la limite de TURN_MONTHLY accès par mois (TurnQuota).

// Code d'invitation : 8 caractères de l'alphabet de Crockford (sans I, L, O ni U), 40 bits.
const CODE = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const ROOM = /^\/p2p\/rooms\/([^/]+)(\/host|\/join)?$/;
const MAX_SDP = 16 * 1024;
// Réponse de l'hôte : le temps de rassembler ses candidats ICE (STUN compris).
const ANSWER_WAIT_MS = 15_000;
const TURN_API = "https://rtc.live.cloudflare.com/v1/turn/keys";
// Durée d'un accès TURN : une partie relayée au-delà perd le relais.
const TURN_TTL = 4 * 3600;
// shortcut: plafond compté en accès délivrés, pas en octets relayés (Cloudflare ne les donne pas par
// accès). Au pire 4 h à ~250 Mo par heure, soit 1 Go par accès, sous les 1 000 Go gratuits du mois.
// À remplacer par la consommation réelle (API GraphQL) si le plafond gêne.
const TURN_MONTHLY = 900;

export function roomCode(pathname) {
  const match = ROOM.exec(pathname);
  return match && CODE.test(match[1]) ? match[1] : null;
}

export async function p2p(request, env, url) {
  if (url.pathname === "/p2p/turn") {
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const quota = env.TURN_QUOTA.get(env.TURN_QUOTA.idFromName("global"));
    if (!(await quota.fetch("https://quota/")).ok) return new Response("Relay quota spent", { status: 429 });
    return turn(env);
  }
  const code = roomCode(url.pathname);
  if (!code) return new Response("Not found", { status: 404 });
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
}

async function turn(env) {
  const [id, token] = await Promise.all([env.TURN_KEY_ID.get(), env.TURN_API_TOKEN.get()]);
  const response = await fetch(`${TURN_API}/${id}/credentials/generate-ice-servers`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ ttl: TURN_TTL }),
  });
  if (!response.ok) return new Response("Relay unavailable", { status: 502 });
  const { iceServers } = await response.json();
  return Response.json({ iceServers: [iceServers].flat() }, { headers: { "cache-control": "no-store" } });
}

// Fiche du serveur, montrée à l'ami et utilisée pour choisir son instance : seuls les champs
// attendus passent, en texte court.
export function cleanInfo(data) {
  const text = (value) => (typeof value === "string" && value.length <= 64 ? value : null);
  const info = { name: text(data?.name), kind: text(data?.kind), minecraft: text(data?.minecraft), loader: text(data?.loader), modpack: text(data?.modpack) };
  return info.name && info.kind && info.minecraft ? info : null;
}

async function digest(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Une Room par code. Le premier hôte qui s'y connecte en devient le propriétaire (empreinte de sa
// clé) : un autre launcher ne peut pas prendre le code d'un serveur.
export class Room {
  constructor(ctx) {
    this.ctx = ctx;
    this.waiting = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname.endsWith("/host")) return this.host(request);
    const host = this.ctx.getWebSockets()[0];
    const info = host?.deserializeAttachment();
    if (!info) return new Response("Room closed", { status: 404 });
    if (pathname.endsWith("/join")) {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      return this.join(request, host);
    }
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
    return Response.json(info, { headers: { "cache-control": "no-store" } });
  }

  async host(request) {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Upgrade required", { status: 426 });
    const key = /^Bearer (\S{32,128})$/.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!key) return new Response("Forbidden", { status: 403 });
    const owner = await digest(key);
    const stored = await this.ctx.storage.get("owner");
    if (stored && stored !== owner) return new Response("Forbidden", { status: 403 });
    if (!stored) await this.ctx.storage.put("owner", owner);
    // Launcher relancé : l'ancienne connexion, peut-être morte sans le dire, laisse la place.
    for (const socket of this.ctx.getWebSockets()) socket.close(4000, "replaced");
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async join(request, host) {
    const text = await request.text();
    if (text.length > MAX_SDP) return new Response("Payload too large", { status: 413 });
    let offer;
    try {
      offer = JSON.parse(text);
    } catch {
      return new Response("Bad request", { status: 400 });
    }
    if (offer?.type !== "offer" || typeof offer.sdp !== "string") return new Response("Bad request", { status: 400 });
    const id = crypto.randomUUID();
    let timer;
    const answer = new Promise((resolve) => {
      this.waiting.set(id, resolve);
      timer = setTimeout(() => resolve(null), ANSWER_WAIT_MS);
    });
    host.send(JSON.stringify({ type: "offer", id, sdp: offer.sdp }));
    const sdp = await answer;
    clearTimeout(timer);
    this.waiting.delete(id);
    if (!sdp) return new Response("Host did not answer", { status: 504 });
    return Response.json({ type: "answer", sdp }, { headers: { "cache-control": "no-store" } });
  }

  webSocketMessage(socket, message) {
    if (typeof message !== "string" || message.length > MAX_SDP) return;
    let data;
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }
    if (data?.type === "info") {
      const info = cleanInfo(data);
      if (info) socket.serializeAttachment(info);
    } else if (data?.type === "answer" && typeof data.sdp === "string") {
      this.waiting.get(data.id)?.(data.sdp);
    }
  }
}

// Accès TURN délivrés ce mois-ci, pour tout le relais.
export class TurnQuota {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch() {
    const month = new Date().toISOString().slice(0, 7);
    const stored = await this.ctx.storage.get("usage");
    const count = stored?.month === month ? stored.count : 0;
    if (count >= TURN_MONTHLY) return new Response(null, { status: 429 });
    await this.ctx.storage.put("usage", { month, count: count + 1 });
    return new Response(null, { status: 204 });
  }
}
