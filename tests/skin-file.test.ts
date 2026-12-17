import assert from "node:assert/strict";
import test from "node:test";
import { readSkinFile } from "../src/lib/skin-file.ts";

function skin(height: number) {
  const header = Buffer.from("89504e470d0a1a0a0000000d494844520000004000000000", "hex");
  header.writeUInt32BE(height, 20);
  return new File([header], "skin.png");
}

test("l’import écarte les mauvais formats avant de décoder les pixels", async () => {
  for (const file of [new File(["PNG"], "vide.png"), skin(128), new File([new Uint8Array(262145)], "grand.png")]) {
    await assert.rejects(readSkinFile(file), /Choisis un skin PNG/);
  }
});

test("les bras occupent quatre pixels sauf si la texture réserve les marges du modèle fin", async (t) => {
  // Le navigateur fournit les pixels, le détecteur utilisé par le rendu reste réel.
  let slim = false;
  const close = t.mock.fn();
  const context = {
    clearRect() {},
    drawImage() {},
    getImageData(x: number, y: number, width: number, height: number) {
      const data = new Uint8ClampedArray(width * height * 4).fill(168);
      for (let i = 3; i < data.length; i += 4) data[i] = 255;
      if (slim && x === 54 && y === 20) data[3] = 0;
      return { data };
    },
  };
  Object.assign(globalThis, {
    createImageBitmap: async () => ({ width: 64, height: 64, close }),
    document: { createElement: () => ({ getContext: () => context }) },
  });
  assert.equal((await readSkinFile(skin(64))).model, "classic");
  slim = true;
  assert.equal((await readSkinFile(skin(64))).model, "slim");
  assert.equal((await readSkinFile(skin(32))).model, "classic");
  assert.equal(close.mock.callCount(), 3);

  Object.assign(document, { createElement: () => ({ getContext: () => null }) });
  await assert.rejects(readSkinFile(skin(64)), /Impossible de déterminer le modèle/);
  assert.equal(close.mock.callCount(), 4);
});
