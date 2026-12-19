import assert from "node:assert/strict";
import test from "node:test";

import { rankLabel } from "../src/lib/ranks.ts";

const grade = { label: "VIP", color: "#22c55e" };

test("le profil et la carte privilégient le libellé du grade en jeu", () => {
  assert.equal(rankLabel({ rank: { id: "gerant", label: "Gérant" }, grade }), "Gérant");
});

test("un grade en jeu absent ou vide laisse la place au grade du site", () => {
  assert.equal(rankLabel({ rank: null, grade }), "VIP");
  assert.equal(rankLabel({ rank: { id: "default", label: " " }, grade }), "VIP");
});

test("aucun libellé en l’absence de grade ou pendant le chargement", () => {
  assert.equal(rankLabel({ rank: null, grade: null }), null);
  assert.equal(rankLabel(null), null);
});
