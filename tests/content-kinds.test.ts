import assert from "node:assert/strict";
import test from "node:test";

import { CONTENT_KINDS, contentTab, installKey, KIND_ORDER, sortsFor } from "../src/lib/content-kinds.ts";

test("Découvrir présente un seul onglet Mods pour les deux catalogues", () => {
  const tabs = KIND_ORDER.map((kind) => CONTENT_KINDS[kind].label);
  assert.deepEqual(tabs, ["Mods", "Shaders", "Packs de ressources", "Datapacks", "Mondes", "Modpacks"]);
  for (const kind of ["mod", "curseforge-mod"] as const) {
    assert.equal(contentTab(kind), "mod");
    assert.equal(CONTENT_KINDS[kind].label, "Mods");
  }
  for (const kind of KIND_ORDER) assert.equal(contentTab(kind), kind);
});

test("l’onglet commun conserve les tris et les installations propres à chaque source", () => {
  assert.notEqual(installKey("mod", "123", "test"), installKey("curseforge-mod", "123", "test"));
  assert.ok(sortsFor("mod").some(([id]) => id === "follows"));
  assert.ok(!sortsFor("curseforge-mod").some(([id]) => id === "follows"));
});
