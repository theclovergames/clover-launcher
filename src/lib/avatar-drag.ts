import type { SkinViewer } from "skinview3d";

export type Bounds = { left: number; top: number; right: number; bottom: number };
type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

export function crossesEdge(box: Box, x: number, y: number, width: number, height: number) {
  const left = box.left + x, top = box.top + y;
  return left < 0 || top < 0 || left + box.width > width || top + box.height > height;
}

export function dragLimits(x: number, y: number, width: number, height: number,
  bounds: Bounds = { left: 0, top: 0, right: width, bottom: height }) {
  return { left: bounds.left - x, right: bounds.right - x, top: bounds.top - y, bottom: bounds.bottom - y };
}

type Rig = Pick<SkinViewer, "camera" | "playerObject" | "playerWrapper" | "globalLight" | "cameraLight">;

// Un seul moteur d'animation, dans la fenêtre principale. La seconde rejoue les
// transformations locales, y compris le pivot autour du point saisi.
function joints(rig: Rig) {
  const player = rig.playerObject;
  const { skin, cape, elytra } = player;
  return [rig.camera, rig.playerWrapper, player, skin, skin.head, skin.body, skin.leftArm, skin.rightArm,
    skin.leftLeg, skin.rightLeg, cape, elytra, elytra.leftWing, elytra.rightWing];
}

export function avatarPose(rig: Rig) {
  const { globalLight, cameraLight } = rig;
  const pose: number[] = rig.camera.projectionMatrix.toArray();
  // L'accueil a son propre éclairage.
  pose.push(globalLight.intensity, cameraLight.intensity, cameraLight.decay, ...cameraLight.position.toArray());
  for (const joint of joints(rig)) {
    joint.position.toArray(pose, pose.length);
    joint.quaternion.toArray(pose, pose.length);
    joint.scale.toArray(pose, pose.length);
  }
  return pose;
}

export function applyAvatarPose(rig: Rig, pose: number[]) {
  const { camera, globalLight, cameraLight } = rig;
  camera.projectionMatrix.fromArray(pose);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  let i = camera.projectionMatrix.elements.length;
  globalLight.intensity = pose[i++];
  cameraLight.intensity = pose[i++];
  cameraLight.decay = pose[i++];
  cameraLight.position.fromArray(pose, i);
  i += 3;
  for (const joint of joints(rig)) {
    joint.position.fromArray(pose, i);
    joint.quaternion.fromArray(pose, i + 3);
    joint.scale.fromArray(pose, i + 7);
    i += 10;
  }
}
