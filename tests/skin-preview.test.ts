import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { PlayerObject } from "skinview3d";

import { MoodAnimation } from "../src/components/SkinMoods.ts";

import { previewTurn, previewPose } from "../src/lib/skin-preview.ts";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test("un changement de cape ou d’élytres présente le dos, un skin présente la face", () => {
  for (const facing of [-0.45, 0.3]) {
    for (const camera of [-2.9, 0, 0.8, 3.04]) {
      for (const kind of ["skin", "cape", "elytra", "front", "back"] as const) {
        const turn = previewTurn(kind, facing, camera);
        assert.ok(Math.abs(turn) <= Math.PI);
        near(Math.cos(camera + turn - facing), kind === "skin" || kind === "front" ? 1 : -1);
      }
    }
  }
});

test("une autre cape ne refait pas de tour et une interruption repart de l’angle courant", () => {
  const facing = -0.45;
  const back = facing + Math.PI;
  near(previewTurn("cape", facing, back), 0);
  near(previewTurn("elytra", facing, back - 2 * Math.PI), 0);
  near(previewTurn("skin", facing, facing + 1.2), -1.2);
});

test("les gestes se terminent au repos et le pivot ne dépasse pas sa cible", () => {
  for (const kind of ["skin", "cape", "elytra", "front", "back"] as const) {
    const start = previewPose(kind, 0);
    const end = previewPose(kind, 2);
    near(start.turn, 0);
    near(end.turn, 1);
    near(start.gesture, 0);
    near(end.gesture, 0);
    assert.ok(end.done);
    let last = 0;
    for (let frame = 0; frame <= 90; frame++) {
      const pose = previewPose(kind, frame / 60);
      assert.ok(pose.turn >= last && pose.turn <= 1);
      assert.ok(pose.gesture >= 0 && pose.gesture <= 1);
      last = pose.turn;
    }
  }
  for (const kind of ["cape", "elytra", "skin"] as const) assert.ok(previewPose(kind, 0.33).gesture > 0.5);
  near(previewPose("front", 0.33).gesture, 0);
  near(previewPose("back", 0.33).gesture, 0);
});

test("les gestes agissent sur les articulations et libèrent la caméra à l’interruption", (t) => {
  const { window } = new JSDOM();
  Object.assign(globalThis, { window, document: window.document });
  t.after(() => window.close());
  const player = new PlayerObject();
  const moods = new MoodAnimation({ greet: false });
  let turn = 0;
  const stop = moods.present("skin", (progress) => { turn = progress; });
  moods.update(player, 0.24);
  moods.update(player, 0.01);
  assert.ok(player.skin.leftArm.rotation.z > 0.4);
  assert.ok(player.skin.rightArm.rotation.z < -0.4);
  const partial = turn;
  assert.ok(partial > 0 && partial < 1);
  stop();
  moods.update(player, 1);
  near(turn, partial);
  assert.ok(player.skin.leftArm.rotation.z < 0.12);

  moods.present("cape", () => {});
  moods.update(player, 0.27);
  moods.update(player, 0.6);
  assert.ok(player.cape.rotation.x > 0.6);
  moods.update(player, 0.01);
  assert.ok(player.cape.rotation.x < 0.21);

  const folded = player.elytra.leftWing.rotation.z;
  moods.present("elytra", () => {});
  moods.update(player, 0.37);
  moods.update(player, 0.6);
  const open = player.elytra.leftWing.rotation.z;
  assert.ok(open > folded + 0.14);
  near(player.elytra.rightWing.rotation.z, -open);
  moods.update(player, 0.01);
  near(player.elytra.leftWing.rotation.z, folded);
});
