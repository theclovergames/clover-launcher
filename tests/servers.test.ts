import assert from "node:assert/strict";
import test from "node:test";

import { localAddress, routeNote, serverVersions, sortProperties } from "../src/lib/servers.ts";

test("un serveur ne propose que les versions publiées, et pas de Vanilla exposé à Log4Shell", () => {
  const versions = ["26.1", "1.21.11", "25w14a", "1.21.11-rc1", "1.17", "1.16.5", "b1.7.3", "a1.0.4", "1.8"].map((id) => ({ id, snapshot: false, released: "" }));
  assert.deepEqual(serverVersions(versions, "paper"), ["26.1", "1.21.11", "1.17", "1.16.5", "1.8"]);
  assert.deepEqual(serverVersions(versions, "vanilla"), ["26.1", "1.21.11", "1.17"]);
  const neoforge = ["1.21.1", "1.20.2", "1.20.1", "1.20", "1.19.4"].map((id) => ({ id, snapshot: false, released: "" }));
  assert.deepEqual(serverVersions(neoforge, "neoforge"), ["1.21.1", "1.20.2"]);
  assert.deepEqual(serverVersions(neoforge, "forge"), ["1.21.1", "1.20.2", "1.20.1", "1.20", "1.19.4"]);
});

test("l'adresse locale omet le port par défaut", () => {
  assert.equal(localAddress({ port: 25565 }), "localhost");
  assert.equal(localAddress({ port: 25566 }), "localhost:25566");
});

test("les propriétés courantes passent devant les autres", () => {
  const sorted = sortProperties([["sync-chunk-writes", "true"], ["difficulty", "easy"], ["motd", "Salut"], ["enable-rcon", "false"]]);
  assert.deepEqual(sorted.map(([key]) => key), ["motd", "difficulty", "enable-rcon", "sync-chunk-writes"]);
});

test("l'accès Internet explique la connexion directe, le code d'invitation et playit.gg", () => {
  assert.equal(routeNote(null), null);
  assert.match(routeNote({ address: "203.0.113.7", code: null, direct: true, latencyMs: null }) ?? "", /directe.*sans service extérieur.*adresse IP est visible/);
  const code = routeNote({ address: null, code: "7K3QZ9RT", direct: false, latencyMs: null }) ?? "";
  assert.match(code, /code d'invitation.*Rejoindre un ami/);
  assert.doesNotMatch(code, /playit/);
  assert.match(routeNote({ address: "lr-demo.tun.ply.gg", code: "7K3QZ9RT", direct: false, latencyMs: 32 }) ?? "", /playit\.gg sert aux joueurs sans le launcher\.$/);
  assert.match(routeNote({ address: "lr-demo.tun.ply.gg", code: "7K3QZ9RT", direct: false, latencyMs: 176 }) ?? "", /serveur lointain \(176 ms\)/);
});
