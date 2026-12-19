import assert from "node:assert/strict";
import test from "node:test";

import { instanceType, resolveInstanceInput } from "../src/lib/instances.ts";
import type { InstanceInput } from "../src/types.ts";

const draft: InstanceInput = {
  kind: "clover", name: "Mon jeu", minecraft: "26.4", loader: "ancien",
  memoryMb: 4096, separate: true, cloverMod: false,
};

test("Clover conserve chaque version stable personnelle, y compris un correctif de la version serveur", () => {
  for (const minecraft of ["1.0", "1.8.9", "1.20.1", "1.21.11", "26.3", "26.4.1"]) {
    const input = { ...draft, minecraft };
    const saved = resolveInstanceInput(input, true, "26.4");
    assert.deepEqual(saved, { ...input, kind: "vanilla", loader: null, cloverMod: true });
    assert.equal(instanceType(saved!), "clover");
    assert.deepEqual(resolveInstanceInput(saved!, true, minecraft), saved);
  }
});

test("seule la version exacte du serveur choisie en Clover suit le manifeste", () => {
  assert.deepEqual(resolveInstanceInput(draft, true, "26.4"), { ...draft, minecraft: null, loader: null });
  assert.equal(resolveInstanceInput(draft, true, null)?.minecraft, "26.4");
  assert.equal(resolveInstanceInput(draft, true, "26.3")?.kind, "vanilla");
});

test("Clover exige une version stable confirmée, les autres types restent indépendants", () => {
  for (const minecraft of ["26.4-snapshot-1", "1.21.5-pre1", "b1.7.3", "1.7", null]) {
    assert.equal(resolveInstanceInput({ ...draft, minecraft }, false, "26.4"), null);
  }
  for (const kind of ["vanilla", "fabric", "forge", "neoforge"] as const) {
    const input = { ...draft, kind, cloverMod: kind !== "vanilla" };
    assert.deepEqual(resolveInstanceInput(input, true, "26.4"), input);
    assert.equal(instanceType(input), kind);
    assert.equal(resolveInstanceInput(input, false, "26.4")?.cloverMod, false);
  }
});
