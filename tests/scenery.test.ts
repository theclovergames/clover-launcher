import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PlayerObject } from "skinview3d";
import { Group, Vector3 } from "three";
import { sceneryMotion } from "../src/components/SceneryMotion.ts";
import { pixel } from "../src/lib/scenery-pixels.ts";
import { glowTexture, seatPlayer } from "../src/components/Camp.ts";
import { cell, terrain, towers, type Block } from "../src/lib/scenery.ts";

test("le halo du feu et des lucioles décroît régulièrement jusqu’à un bord transparent", () => {
  for (const kind of ["fire", "firefly"] as const) {
    const texture = glowTexture(kind);
    const { data, width } = texture.image;
    const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
    const center = Math.floor(width / 2);
    assert.ok(alpha(center, center) > 120);
    for (let y = 0; y < width; y++) {
      assert.equal(alpha(width - 1, y), 0);
      for (let x = center + 1; x < width; x++) {
        assert.ok(alpha(x, y) <= alpha(x - 1, y));
        assert.equal(alpha(x, y), alpha(width - 1 - x, y));
      }
    }
    texture.dispose();
  }
});

test("l’aperçu de secours du camp reste local et léger", () => {
  const shot = readFileSync(new URL("../src/assets/scenes/camp.webp", import.meta.url));
  assert.equal(shot.toString("ascii", 8, 12), "WEBP");
  assert.ok(shot.length < 32 * 1024);
});

test("la scène 3D du camp embarque son décor et ses textures sans installation du jeu", () => {
  const file = readFileSync(new URL("../src/assets/scenes/camp.glb", import.meta.url));
  assert.equal(file.toString("ascii", 0, 4), "glTF");
  assert.equal(file.readUInt32LE(8), file.length);
  const scene = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
  assert.ok(scene.meshes.length && scene.images.length);
  for (const resource of [...scene.buffers, ...scene.images]) assert.equal(resource.uri, undefined);
});

test("au camp, le joueur reste assis pendant toute la rotation et le retour de face", () => {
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

  assert.equal(seatPlayer(viewer, 0, 0), 0);
  for (const leg of [leftLeg, rightLeg]) {
    assert.equal(leg.innerLayer.localToWorld(new Vector3(0, -6, 0)).y, -16);
  }
  const arrival = seatPlayer(viewer, 0.8, 0);
  assert.ok(arrival > 0 && arrival < 1);

  for (const direction of [-1, 1]) {
    for (let step = 0; step <= 72; step++) {
      const turn = direction * Math.min(step, 72 - step) * Math.PI / 36;
      playerObject.resetJoints();
      playerWrapper.rotation.y = 1.3; // Le regard suit le curseur avant la pose du camp.
      assert.equal(seatPlayer(viewer, 2, turn), 1);
      assert.ok(Math.abs(playerWrapper.rotation.y - turn) < 0.001);
      assert.deepEqual(playerWrapper.position.toArray(), [-15, 2, -4]);
      for (const leg of [leftLeg, rightLeg]) {
        const hip = onLog(leg, 0, 4);
        assert.ok(Math.abs(hip.y) < 0.001);
        assert.ok(Math.abs(hip.x) < 17.5 && Math.abs(hip.z) < 6);
        for (const y of [-6, 6]) {
          assert.ok(Math.abs(onLog(leg, 2, y).y) < 0.001, "la jambe reste horizontale");
        }
      }
    }
  }
});

const scenes = {
  grove: "leaves",
  village: "planks",
  desert: "cactus",
  nether: "lava",
  end: "obsidian",
} as const;

for (const scene of Object.keys(scenes) as (keyof typeof scenes)[]) {
  test(`Décor ${scene} : le joueur repose au sol et reste visible`, () => {
    const { tiles: grid } = terrain(scene);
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

test("chaque décor conserve ses points de repère même sans textures du jeu", () => {
  const motifs = {
    grove: ["water", "blossom", "log"],
    village: ["window", "shingle", "plaster"],
    desert: ["sandstone", "palm", "water"],
    nether: ["portal", "obsidian", "lava"],
    end: ["chorus", "obsidian", "crystal"],
  } as const;
  for (const [id, expected] of Object.entries(motifs)) {
    const { tiles: grid } = terrain(id as keyof typeof motifs);
    const blocks = new Set<string>([...grid.values()].map(({ id }) => id));
    for (const name of expected) assert.ok(blocks.has(name), id + " / " + name);
    assert.ok(grid.size < 12000);
    assert.deepEqual(grid, terrain(id as keyof typeof motifs).tiles);
  }
});

test("le mouvement des cinq scènes dépend uniquement du temps et reste dans le même lot", () => {
  for (const id of Object.keys(scenes) as (keyof typeof scenes)[]) {
    const { mesh, frame, dispose } = sceneryMotion(id);
    try {
      frame(0.1);
      const positions = mesh.instanceMatrix.array.slice();
      frame(4);
      assert.notDeepEqual(mesh.instanceMatrix.array, positions);
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      frame(0.1);
      assert.deepEqual(mesh.instanceMatrix.array, positions);
    } finally {
      dispose();
    }
  }
});

test("l'eau reste au niveau des reflets, les feuillages de secours laissent passer la lumière", () => {
  for (const scene of ["grove", "desert"] as const) {
    for (const tile of terrain(scene).tiles.values()) if (tile.id === "water") assert.equal(tile.y, -1);
  }
  const leaves = Array.from({ length: 256 }, (_, i) => pixel("blossom", 0xf58ba8, i % 16, i >> 4));
  assert.ok(leaves.includes(null));
  assert.ok(new Set(leaves).size > 16);
});
