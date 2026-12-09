import assert from "node:assert/strict";
import test from "node:test";

import { projectCreator } from "../src/lib/creators.ts";

test("l'identité du créateur appartient à sa plateforme", () => {
  assert.deepEqual(projectCreator("modrinth", "Auteur", "abcd1234"), { source: "modrinth", id: "abcd1234", name: "Auteur" });
  assert.deepEqual(projectCreator("modrinth", "Auteur"), { source: "modrinth", id: "Auteur", name: "Auteur" });
  assert.deepEqual(projectCreator("curseforge", "Auteur", "42"), { source: "curseforge", id: "42", name: "Auteur" });
  assert.equal(projectCreator("curseforge", "Auteur"), null);
});
