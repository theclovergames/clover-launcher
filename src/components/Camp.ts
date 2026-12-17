import type { SkinViewer } from "skinview3d";
import {
  AdditiveBlending, BoxGeometry, CanvasTexture, Color, type DirectionalLight, Fog, Group, InstancedMesh,
  MathUtils, Mesh, MeshBasicMaterial, type MeshStandardMaterial, NoColorSpace, Object3D, PointLight, Sprite, SpriteMaterial,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const FLOOR = -16;
const FIRE_X = 12;
const FIRE_Z = 9;

/** Le joueur se lève pendant la rotation pour dégager ses jambes du rondin. */
export function seatedAmount(elapsed: number, angle: number) {
  const turn = MathUtils.smoothstep(Math.abs(angle), 0.1, 0.92);
  return MathUtils.smoothstep(elapsed, 0.32, 1.25) * (1 - turn);
}

/** Le dessus du rondin est à -4. Les hanches sont 4 pixels sous le pivot et les cuisses ont 4 pixels d'épaisseur. */
export function seatPlayer({ playerObject, playerWrapper }: Pick<SkinViewer, "playerObject" | "playerWrapper">, seated: number) {
  const { skin } = playerObject;
  const { leftLeg, rightLeg } = skin;
  // Stabiliser le bassin, puis lever les jambes avant de reculer sur le bois.
  const align = MathUtils.smoothstep(seated, 0, 0.33);
  const bend = MathUtils.smoothstep(seated, 0, 0.7);
  const back = MathUtils.smoothstep(seated, 0.25, 1);
  const lift = 6 * seated * (1 - seated);
  playerWrapper.position.set(MathUtils.lerp(-13, -15, back), 2 * bend + lift, MathUtils.lerp(7, -4, back));
  playerWrapper.rotation.y *= 1 - align;
  skin.rotation.z *= 1 - seated;
  leftLeg.position.z = rightLeg.position.z = MathUtils.lerp(-0.1, -2, bend);
  leftLeg.rotation.x = MathUtils.lerp(leftLeg.rotation.x, -Math.PI / 2, bend);
  rightLeg.rotation.x = MathUtils.lerp(rightLeg.rotation.x, -Math.PI / 2, bend);
  leftLeg.rotation.z = 0.13 * bend;
  rightLeg.rotation.z = -leftLeg.rotation.z;
}

/** Le modèle est local et peut finir de charger après un changement de décor. */
function addClearing(world: Group, redraw: () => void) {
  let model: Group | undefined;
  let disposed = false;
  const release = (group: Group) => {
    const materials = new Set<MeshStandardMaterial>();
    group.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.geometry.dispose();
      materials.add(part.material);
    });
    const maps = new Set([...materials].map((material) => material.map));
    for (const map of maps) {
      map?.image?.close?.();
      map?.dispose();
    }
    for (const material of materials) material.dispose();
  };
  const path = new URL("../assets/scenes/camp.glb", import.meta.url);
  void new GLTFLoader().loadAsync(path.href).then(({ scene }) => {
    if (disposed) return release(scene);
    model = scene;
    scene.position.y = FLOOR;
    scene.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      // skinview3d travaille dans son propre espace de couleurs.
      if (part.material.map) part.material.map.colorSpace = NoColorSpace;
      part.receiveShadow = true;
      part.castShadow = !part.material.transparent;
    });
    world.add(scene);
    redraw();
  }).catch((error) => console.warn("Chargement de la clairière impossible", error));
  return () => {
    disposed = true;
    if (model) release(model);
  };
}

export function buildCamp(viewer: SkinViewer, moon: DirectionalLight, redraw: () => void) {
  const { playerObject: player, playerWrapper, scene, camera, controls } = viewer;
  const world = new Group();
  scene.add(world);
  const fog = new Fog(0x13312d);
  scene.fog = fog;
  let seed = 41;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const cube = new BoxGeometry();
  const disposeClearing = addClearing(world, redraw);
  const block = new Object3D();
  const color = new Color();
  const flames = new InstancedMesh(cube, new MeshBasicMaterial(), 68);
  flames.frustumCulled = false;
  world.add(flames);
  const fire = new PointLight(0xff943b, 1170, 79, 2);
  fire.position.set(FIRE_X, FLOOR + 12, FIRE_Z);
  scene.add(fire);

  const halo = document.createElement("canvas");
  halo.width = halo.height = 128;
  const ctx = halo.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,154,47,0.62)");
  gradient.addColorStop(0.35, "rgba(255,90,16,0.24)");
  gradient.addColorStop(1, "rgba(255,64,6,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const glow = new Sprite(new SpriteMaterial({ map: new CanvasTexture(halo), depthWrite: false, blending: AdditiveBlending }));
  glow.position.copy(fire.position);
  glow.position.z += 4;
  world.add(glow);
  const tongues = Array.from({ length: flames.count }, (_, i) => ({
    x: (random() - 0.5) * 5.7, z: (random() - 0.5) * 5,
    start: random(), speed: 0.85 + random() * 0.64, spark: i >= 54,
  }));
  function blaze(t: number) {
    const flicker = Math.sin(t * 7) * 0.06 + Math.sin(t * 11.6) * 0.035 + Math.cos(t * 17.4) * 0.03;
    fire.intensity = 1170 * (1 + flicker);
    glow.scale.setScalar(42 * (1 + flicker));
    tongues.forEach(({ x, z, start, speed, spark }, i) => {
      const life = (start + t * speed * (spark ? 0.42 : 1)) % 1;
      const rise = life * (spark ? 32 : 14.5 + 15 * flicker - 1.4 * Math.abs(x));
      const size = spark ? 0.8 * (1 - 0.68 * life) : 2.7 * (1 - 0.86 * life);
      const drift = life * (Math.sin(t * 4 + start * 9) + (spark ? life * 5 : 0));
      block.position.set(FIRE_X + x * (1 - 0.52 * life) + drift, FLOOR + (spark ? 8 : 4.5) + rise, FIRE_Z + z);
      block.scale.set(size, size * (spark ? 1.25 : 1.65), size);
      block.updateMatrix();
      flames.setMatrixAt(i, block.matrix);
      flames.setColorAt(i, color.setHex(spark ? 0xffb03e : life < 0.28 ? 0xffeb89 : life < 0.51 ? 0xffbb27 : life < 0.76 ? 0xfd6813 : 0xe8390f));
    });
    flames.instanceMatrix.needsUpdate = true;
    flames.instanceColor!.needsUpdate = true;
  }

  viewer.globalLight.color.setHex(0x8295e5);
  viewer.globalLight.intensity = 1.03;
  viewer.cameraLight.decay = 0;
  viewer.cameraLight.intensity = 0.84;
  scene.add(moon);
  const lantern = new PointLight(0xffa758, 192, 34, 2);
  lantern.position.set(31, FLOOR + 14, -11);
  const glint = glow.clone();
  glint.position.copy(lantern.position);
  glint.position.y -= 2;
  glint.position.z += 2;
  glint.scale.setScalar(14);
  const rim = new PointLight(0x71bcff, 980, 37, 2);
  rim.position.set(-25, 23, -8);
  world.add(lantern, glint, rim);

  // L'orbite change le côté visible du skin, le feu reste fixe à l'écran.
  let stoodUp = 0;
  const project = () => {
    // La caméra recule sur les petites fenêtres, la brume reste derrière le joueur.
    const distance = camera.position.length();
    fog.near = distance + 20;
    fog.far = distance + 76;
  };
  const orbit = () => {
    world.rotation.y = controls.getAzimuthalAngle();
    fire.position.set(FIRE_X, FLOOR + 12, FIRE_Z).applyAxisAngle(camera.up, world.rotation.y);
    moon.position.set(-79, 45, -49).applyAxisAngle(camera.up, world.rotation.y);
    if (!viewer.animation) frame(3, false);
    project();
    redraw();
  };
  controls.minPolarAngle = controls.maxPolarAngle = Math.PI / 2 - 0.42;
  controls.update();
  orbit();
  controls.addEventListener("change", orbit);

  function frame(t: number, busy: boolean) {
    if (!viewer.animation) player.skin.resetJoints();
    blaze(t);
    if (busy) stoodUp = t;
    const seated = seatedAmount(t - stoodUp, world.rotation.y);
    seatPlayer(viewer, seated);
    playerWrapper.position.applyAxisAngle(camera.up, world.rotation.y);
    if (!seated) return;
    const { leftArm, rightArm, head } = player.skin;
    leftArm.rotation.x -= seated * 0.38;
    rightArm.rotation.x -= seated * 0.34;
    head.rotation.x = Math.min(0.42, head.rotation.x + seated * (0.09 + Math.sin(t * 0.92) * 0.055));
    head.rotation.y += seated * 0.07 * Math.cos(t * 0.7);
  }

  return {
    frame, project,
    dispose() {
      controls.removeEventListener("change", orbit);
      scene.remove(world, fire, moon);
      moon.shadow.dispose();
      scene.fog = null;
      disposeClearing();
      flames.dispose();
      cube.dispose();
      flames.material.dispose();
      glow.material.map?.dispose();
      glow.material.dispose();
    },
  };
}
