import assert from "node:assert/strict";
import test from "node:test";

import { CATEGORIES } from "../src/lib/content-kinds.ts";
import { filterInstances, filterFamilies, filterCategories, toggleCategory, matchesVersion } from "../src/lib/search-filters.ts";
import type { InstanceEntry } from "../src/types.ts";

const base: InstanceEntry = {
  id: "a", name: "Survie à deux", kind: "fabric", minecraft: "1.21.11", loader: "0.19.5", installed: true,
  lastPlayed: 60, gameDir: "", separate: false, memoryMb: null, enabledMods: null, disabledMods: [],
};
const local: InstanceEntry = { ...base, id: "b", name: "Été", minecraft: "1.8.9", loader: null, kind: "vanilla", cloverMod: true, pinned: true, installed: false };
const entries = [base, local];
const families = [
  { id: "1.21", versions: ["1.21.11", "1.21.1", "1.21"], snapshot: false },
  { id: "1.8", versions: ["1.8.9"], snapshot: false },
];

test("recherche par nom, chargeur et version dans n’importe quel ordre", () => {
  const match = filterInstances(entries, { query: "  1.21  DEUX fabric a ", type: "fabric", state: "installed", sort: "name" }, []);
  assert.deepEqual(match, [base]);
  assert.deepEqual(filterInstances(entries, { query: "ete", type: "clover", state: "pinned", sort: "recent" }, []), [local]);
  assert.deepEqual(filterInstances(entries, { query: "", type: "all", state: "running", sort: "recent" }, ["a"]), [base]);
  assert.deepEqual(filterInstances(entries, { query: "", type: "all", state: "all", sort: "version" }, []), [local, base]);
  assert.deepEqual(entries, [base, local]);
});

test("une recherche précise n’ouvre pas une autre instance de la même famille", () => {
  const [hit] = filterFamilies(families, entries, "1.21.1", "all");
  assert.deepEqual(hit.versions, ["1.21.1"]);
  assert.deepEqual(hit.members, []);
  assert.deepEqual(filterFamilies(families, entries, "1.21", "with")[0].members, [base]);
  assert.deepEqual(filterFamilies(families, entries, "", "without")[0].versions, ["1.21.1", "1.21"]);
  assert.deepEqual(filterFamilies(families, entries, "ete", "all")[0].members, [local]);
  assert.deepEqual(filterFamilies(families, entries, "absent", "all"), []);
  assert.equal(matchesVersion("1.21.11", "1.21.1"), false);
  assert.equal(matchesVersion("1.21.1-pre1", "1.21.1"), false);
  assert.equal(matchesVersion("1.21.1-pre1", "1.21"), true);
  assert.equal(matchesVersion("1.20.1", "1.2"), false);
  assert.equal(matchesVersion("1.20.1", "1.20"), true);
});

test("les catégories se cherchent sans accents et gardent les identifiants de leur catalogue", () => {
  assert.deepEqual(filterCategories(CATEGORIES.mod, "equipe")[0].items, [["equipment", "Équipement"]]);
  assert.deepEqual(filterCategories(CATEGORIES["curseforge-mod"], "performance")[0].items, [["6814", "Performances"]]);
  assert.deepEqual(filterCategories(CATEGORIES.shader, "inconnu"), []);
  assert.deepEqual(toggleCategory(CATEGORIES.resourcepack, ["16x", "blocks"], "32x"), ["blocks", "32x"]);
  assert.deepEqual(toggleCategory(CATEGORIES.shader, ["low", "bloom"], "high"), ["bloom", "high"]);
  assert.deepEqual(toggleCategory(CATEGORIES.modpack, ["fabric", "magic"], "magic"), ["fabric"]);
});
