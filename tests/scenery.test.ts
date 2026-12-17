import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PlayerObject } from "skinview3d";
import { Group, Vector3 } from "three";
import { seatPlayer, seatedAmount } from "../src/components/Camp.ts";
import { cell, terrain, towers, type Block } from "../src/lib/scenery.ts";

test("les ressources du camp et de la forêt sont locales et légères", () => {
  for (const [file, limit] of [["camp.webp", 32 * 1024], ["forest.webp", 1024 * 1024]] as const) {
    const shot = readFileSync(new URL(`../src/assets/scenes/${file}`, import.meta.url));
    assert.equal(shot.toString("ascii", 8, 12), "WEBP");
    assert.ok(shot.length < limit);
  }
});

test("la scène 3D du camp embarque son décor et ses textures sans installation du jeu", () => {
  const file = readFileSync(new URL("../src/assets/scenes/camp.glb", import.meta.url));
  assert.equal(file.toString("ascii", 0, 4), "glTF");
  assert.equal(file.readUInt32LE(8), file.length);
  const scene = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
  assert.ok(scene.meshes.length && scene.images.length);
  for (const resource of [...scene.buffers, ...scene.images]) assert.equal(resource.uri, undefined);
});

test("le joueur prend place après son arrivée et se lève avant de tourner le dos au feu", () => {
  assert.equal(seatedAmount(0, 0), 0);
  assert.ok(seatedAmount(0.8, 0) > 0 && seatedAmount(0.8, 0) < 1);
  assert.equal(seatedAmount(2, 0), 1);
  for (const angle of [-Math.PI, -Math.PI / 2, Math.PI / 2, Math.PI]) {
    assert.equal(seatedAmount(3, angle), 0);
  }
  assert.equal(seatedAmount(3, -0.5), seatedAmount(3, 0.5));
});

test("les deux cuisses reposent sur le rondin même quand le regard tourne", () => {
  const playerObject = new PlayerObject();
  const playerWrapper = new Group();
  playerWrapper.add(playerObject);
  playerObject.rotation.y = 0.36;
  const viewer = { playerObject, playerWrapper };
  const { leftLeg, rightLeg } = playerObject.skin;
  // Repère de la face supérieure du rondin de 35 × 12 pixels dans le modèle Blender.
  const center = new Vector3(-15.5, -4, -6.8);
  const onLog = (leg: typeof leftLeg, x: number, y: number) =>
    leg.innerLayer.localToWorld(new Vector3(x, y, -2)).sub(center).applyAxisAngle(playerWrapper.up, 0.235);

  for (const turn of [-1, 0, 1]) {
    playerObject.resetJoints();
    playerWrapper.rotation.y = turn;
    seatPlayer(viewer, 1);
    for (const leg of [leftLeg, rightLeg]) {
      const hip = onLog(leg, 0, 4);
      assert.ok(Math.abs(hip.y) < 0.001);
      assert.ok(Math.abs(hip.x) < 17.5 && Math.abs(hip.z) < 6);
    }
    assert.equal(Math.abs(playerWrapper.rotation.y), 0);
  }
  // Vérifier le retour sur le rondin des deux côtés, le regard déporté à droite.
  for (let step = -18; step <= 18; step++) {
    const angle = step * 0.05;
    playerObject.resetJoints();
    playerWrapper.rotation.y = 1.3;
    seatPlayer(viewer, seatedAmount(2, angle));
    playerWrapper.rotation.y -= angle;
    for (const leg of [leftLeg, rightLeg]) {
      for (let y = -6; y <= 6; y++) {
        const point = onLog(leg, 2, y);
        assert.ok(point.y >= -0.001 || point.z >= 6, "la jambe traverse le rondin");
      }
    }
  }
  playerObject.resetJoints();
  seatPlayer(viewer, 0);
  for (const leg of [leftLeg, rightLeg]) {
    assert.equal(leg.innerLayer.localToWorld(new Vector3(0, -6, 0)).y, -16);
  }
});

const scenes = {
  village: "planks",
  desert: "cactus",
  nether: "lava",
  end: "obsidian",
} as const;

for (const scene of Object.keys(scenes) as (keyof typeof scenes)[]) {
  test(`Décor ${scene} : le joueur repose au sol et reste visible`, () => {
    const grid = terrain(scene);
    assert.ok(grid.has(cell(0, -1, 0)));
    for (let z = 0; z <= 5; z++) for (let y = 0; y <= 2; y++) {
      assert.equal(grid.has(cell(0, y, z)), false);
    }
    const blocks = new Set<Block>();
    for (const [key, { x, y, z, id }] of grid) {
      assert.equal(key, cell(x, y, z));
      assert.ok([x, y, z].every((v) => v >= -64 && v < 64));
      blocks.add(id);
    }
    assert.ok(blocks.has(scenes[scene]));
    if (scene === "end") for (const { x, z, height } of towers) {
      assert.equal(grid.get(cell(x, height - 1, z))?.id, "obsidian");
      assert.equal(grid.has(cell(x, height, z)), false);
    }
  });
}
