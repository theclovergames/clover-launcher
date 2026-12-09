import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-ignore — worker JavaScript sans déclarations.
import worker from "../relay/worker.js";
// @ts-ignore — worker JavaScript sans déclarations.
import { cleanInfo, roomCode, Room, TurnQuota } from "../relay/p2p.js";

const AGENT = "CloverLauncher/0.8.0 (+https://clovergames.fr)";
// @ts-ignore — classe du runtime Workers, absente de Node.
globalThis.WebSocketRequestResponsePair = class {};
// @ts-ignore — idem.
globalThis.WebSocketPair = class {
  0 = {};
  1 = {};
};

function storage() {
  const map = new Map();
  return { get: async (key: string) => map.get(key), put: async (key: string, value: unknown) => void map.set(key, value) };
}

function host(info: unknown) {
  const sent: any[] = [];
  return { sent, send: (text: string) => sent.push(JSON.parse(text)), deserializeAttachment: () => info, serializeAttachment() {} };
}

function room(sockets: any[]) {
  return new Room({ storage: storage(), getWebSockets: () => sockets, setWebSocketAutoResponse() {}, acceptWebSocket() {} });
}

test("codes d'invitation", () => {
  assert.equal(roomCode("/p2p/rooms/7K3QZ9RT"), "7K3QZ9RT");
  assert.equal(roomCode("/p2p/rooms/7K3QZ9RT/join"), "7K3QZ9RT");
  assert.equal(roomCode("/p2p/rooms/7K3QZ9RT/host"), "7K3QZ9RT");
  assert.equal(roomCode("/p2p/rooms/7k3qz9rt"), null);
  assert.equal(roomCode("/p2p/rooms/7K3QZ9RO"), null);
  assert.equal(roomCode("/p2p/rooms/7K3QZ9R"), null);
  assert.equal(roomCode("/p2p/rooms/7K3QZ9RT/other"), null);
});

test("fiche du serveur", () => {
  assert.deepEqual(cleanInfo({ name: "Survie", kind: "fabric", minecraft: "1.21.4", loader: "0.16.9", extra: 1 }), { name: "Survie", kind: "fabric", minecraft: "1.21.4", loader: "0.16.9", modpack: null });
  assert.equal(cleanInfo({ name: "Survie", kind: "fabric" }), null);
  assert.equal(cleanInfo({ name: "x".repeat(65), kind: "fabric", minecraft: "1.21.4" }), null);
});

test("l'offre de l'ami passe à l'hôte, sa réponse revient", async () => {
  const socket = host({ name: "Survie", kind: "vanilla", minecraft: "1.21.4" });
  const r = room([socket]);
  const pending = r.fetch(new Request("https://relay/p2p/rooms/7K3QZ9RT/join", { method: "POST", body: JSON.stringify({ type: "offer", sdp: "v=0 offre" }) }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(socket.sent[0].sdp, "v=0 offre");
  r.webSocketMessage(socket, JSON.stringify({ type: "answer", id: socket.sent[0].id, sdp: "v=0 réponse" }));
  const response = await pending;
  assert.deepEqual(await response.json(), { type: "answer", sdp: "v=0 réponse" });

  const info = await r.fetch(new Request("https://relay/p2p/rooms/7K3QZ9RT"));
  assert.equal((await info.json()).name, "Survie");
  const bad = await r.fetch(new Request("https://relay/p2p/rooms/7K3QZ9RT/join", { method: "POST", body: "{}" }));
  assert.equal(bad.status, 400);
});

test("sans hôte connecté, le serveur est fermé", async () => {
  const response = await room([]).fetch(new Request("https://relay/p2p/rooms/7K3QZ9RT"));
  assert.equal(response.status, 404);
});

test("seul le propriétaire du code peut l'héberger", async () => {
  const r = room([]);
  const connect = (key: string) => r.fetch(new Request("https://relay/p2p/rooms/7K3QZ9RT/host", { headers: { upgrade: "websocket", authorization: `Bearer ${key}` } }));
  // Node refuse le statut 101 : la première connexion passe la vérification, puis échoue à le construire.
  await assert.rejects(connect("a".repeat(40)), RangeError);
  await assert.rejects(connect("a".repeat(40)), RangeError);
  assert.equal((await connect("b".repeat(40))).status, 403);
  assert.equal((await connect("court")).status, 403);
});

test("plafond mensuel des accès TURN", async () => {
  const quota = new TurnQuota({ storage: storage() });
  let allowed = 0;
  for (let i = 0; i < 905; i++) if ((await quota.fetch()).ok) allowed++;
  assert.equal(allowed, 900);
});

test("le relais pair à pair est réservé au launcher", async () => {
  const env = { LIMITER: { limit: async () => ({ success: true }) } };
  const response = await worker.fetch(new Request("https://relay/p2p/rooms/7K3QZ9RT"), env);
  assert.equal(response.status, 403);
  const unknown = await worker.fetch(new Request("https://relay/p2p/rooms/nope", { headers: { "user-agent": AGENT } }), env);
  assert.equal(unknown.status, 404);
});
