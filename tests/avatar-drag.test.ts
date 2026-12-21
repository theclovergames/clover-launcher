import assert from "node:assert/strict";
import test from "node:test";
import { PlayerObject } from "skinview3d";
import { AmbientLight, Group, PerspectiveCamera, PointLight } from "three";
import { applyAvatarPose, avatarPose, crossesEdge, dragLimits } from "../src/lib/avatar-drag.ts";

test("sortir par chacun des quatre bords sans tenir compte de la marge transparente", () => {
  const box = { left: 80, top: 60, width: 240, height: 300 };
  assert.equal(crossesEdge(box, 0, 0, 1000, 640), false);
  for (const [x, y] of [[-81, 0], [681, 0], [0, -61], [0, 281]]) {
    assert.equal(crossesEdge(box, x, y, 1000, 640), true);
  }
});

test("l’élan respecte le bord de l’écran, ou la fenêtre sans bureau disponible", () => {
  assert.deepEqual(dragLimits(140, 80, 1000, 640), { left: -140, right: 860, top: -80, bottom: 560 });
  assert.deepEqual(dragLimits(140, 80, 1000, 640, { left: -300, right: 1400, top: -200, bottom: 800 }),
    { left: -440, right: 1260, top: -280, bottom: 720 });
});

test("l’avatar détaché reprend la projection, l’éclairage, le balancement, la pose et les élytres", () => {
  const model = () => ({ playerWrapper: new Group(), playerObject: new PlayerObject(), camera: new PerspectiveCamera(), globalLight: new AmbientLight(), cameraLight: new PointLight() });
  const a = model(), b = model();
  a.camera.setViewOffset(300, 400, -140, -140, 580, 680);
  a.camera.position.set(1, 2, 55);
  a.playerWrapper.rotation.y = 1.4;
  a.globalLight.intensity = 2.45;
  a.cameraLight.position.set(12, 24, 0);
  a.playerObject.position.set(1, 2, 3);
  a.playerObject.skin.head.rotation.set(0.12, -0.5, 0, "YXZ");
  a.playerObject.skin.leftArm.rotation.z = 1.1;
  a.playerObject.elytra.rightWing.rotation.x = 0.6;
  applyAvatarPose(b, avatarPose(a));
  assert.deepEqual(avatarPose(b), avatarPose(a));
  assert.equal(b.playerObject.position.y, 2);
  assert.equal(b.globalLight.intensity, 2.45);
  assert.equal(b.cameraLight.position.y, 24);
  assert.ok(Math.abs(b.playerObject.elytra.rightWing.rotation.x - 0.6) < 1e-10);
  assert.deepEqual(b.camera.projectionMatrix.elements, a.camera.projectionMatrix.elements);
});
