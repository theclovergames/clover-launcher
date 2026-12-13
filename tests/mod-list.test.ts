import assert from "node:assert/strict";
import test from "node:test";
import { catalogueMods, filterMods, formatModList } from "../src/lib/mod-list.ts";
import type { ModInfo, PersonalMod } from "../src/types.ts";

const sodium: ModInfo = { name: "Sodium", id: "sodium", category: "performance", available: true, enabled: true, version: "1.0", description: "", icon: null };
const map: PersonalMod = {
  id: "minimap", name: "Carte éclairée", filename: "light-map-fabric.jar", source: "Importé de Prism", status: { kind: "ok" },
  version: "2.0", newer: "2.1", enabled: false, projectId: "ABC123", icon: null,
};
const wrongVersion: PersonalMod = { ...map, name: "Carte ancienne", enabled: true, newer: null, status: { kind: "update", builtFor: "1.20", version: "3.0" } };
const wrongLoader: PersonalMod = { ...map, name: "Carte Forge", newer: null, status: { kind: "loader", loader: "forge" } };

test("recherche des mods par nom sans accent, identifiant ou fichier, combinée à leur état", () => {
  const mods = [sodium, map];
  assert.deepEqual(filterMods(mods, " ÉCLAIREe ", "disabled"), [map]);
  assert.deepEqual(filterMods(mods, "light-map-", "all"), [map]);
  assert.deepEqual(filterMods(mods, "abc123", "all"), [map]);
  assert.deepEqual(filterMods(mods, "MINIMAP", "enabled"), []);
  assert.deepEqual(filterMods(mods, "mini", "disabled"), [map]);
  assert.deepEqual(filterMods(mods, "  ", "all"), mods);
});

test("un mod incompatible peut avoir une mise à jour sans être activable", () => {
  const unavailable = { ...sodium, available: false };
  const mods = [sodium, unavailable, map, wrongVersion, wrongLoader];
  assert.deepEqual(filterMods(mods, "", "enabled"), [sodium]);
  assert.deepEqual(filterMods(mods, "", "disabled"), [map]);
  assert.deepEqual(filterMods(mods, "", "update"), [map, wrongVersion]);
  assert.deepEqual(filterMods(mods, "", "unavailable"), [unavailable, wrongVersion, wrongLoader]);
});

test("la copie reprend les versions et états affichés pour le support", () => {
  assert.equal(formatModList("Minecraft 1.21 · Fabric", [sodium], [map, wrongVersion]), [
    "Minecraft 1.21 · Fabric", "", "Catalogue Clover", "- Sodium (1.0) — activé", "",
    "Mods personnels", "- Carte éclairée (2.0) — désactivé, mise à jour disponible",
    "- Carte ancienne (2.0) — indisponible, mise à jour disponible",
  ].join("\n"));
  assert.equal(formatModList("Fabric", [], [{ ...map, newer: null, version: null }]), "Fabric\n\nMods personnels\n- Carte éclairée — désactivé");
});

test("Clover Client reste visible et actif sans aucune option, les dépendances restent masquées", () => {
  const client = { ...sodium, category: null, id: "cloverclient", version: "1.5.1+26.4", default: false, hidden: true, always: true };
  const mods = catalogueMods([client, { ...client, id: "fabric-api", always: false }], []);
  assert.equal(mods.length, 1);
  assert.equal(mods[0].category, "client");
  assert.deepEqual(filterMods(mods, "Clover Client", "enabled"), mods);
  assert.match(formatModList("Minecraft 26.4", mods, []), /Clover Client .*26\.4.*activé/);
});
