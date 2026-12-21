import assert from "node:assert/strict";
import test from "node:test";
import { SCENES, sceneOf } from "../src/lib/appearance.ts";

test("les six thèmes du paysage conservent leurs clés et leurs palettes distinctes", () => {
  const themes = Object.entries(SCENES);
  assert.equal(themes.length, 6);
  assert.equal(new Set(themes.map(([, theme]) => theme.color)).size, themes.length);
  for (const [id, theme] of themes) {
    assert.equal(sceneOf(id), id);
    for (const color of [theme.color, theme.horizon, theme.ridge, theme.shore, theme.sun]) {
      assert.match(color, /^#[0-9a-f]{6}$/i);
    }
  }
});

test("une ancienne scène ou une valeur inconnue revient au fond Forêt", () => {
  for (const previous of [undefined, "forest", "grove", "desert", "village", "nether", "end", "ocean", "obsidian", "toString", "__proto__"]) {
    assert.equal(sceneOf(previous), "forest");
  }
});
