import { BoxGeometry, Color, InstancedMesh, MeshBasicMaterial, Object3D } from "three";
import type { TerrainScene } from "@/lib/scenery";

/** Un seul lot de petits volumes, entraîné par l'horloge du personnage. */
export function sceneryMotion(scene: TerrainScene) {
  const count = { grove: 76, village: 14, desert: 26, nether: 48, end: 36 }[scene];
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial({ fog: true }), count);
  mesh.frustumCulled = false;
  const block = new Object3D();
  const color = new Color();
  const seeds = Array.from({ length: count }, (_, i) => ({
    u: ((i + 1) * 0.75487766) % 1, v: ((i + 1) * 0.56984029) % 1, phase: (i * 0.381966) % 1,
  }));

  for (let i = 0; i < count; i++) {
    const tint = scene === "grove" ? (i < 44 ? 0xcaffff : 0xffc2d0)
      : scene === "nether" ? (i < 28 ? 0xf797ff : 0xffb03f)
      : scene === "end" ? (i % 3 ? 0xd695ff : 0x9dffff)
      : scene === "desert" ? 0xb6ffff : 0xa59591;
    mesh.setColorAt(i, color.setHex(tint));
  }

  function frame(t: number) {
    // Les pétales tournent, les filets d’eau de la prochaine image restent verticaux.
    block.rotation.set(0, 0, 0);
    for (let i = 0; i < count; i++) {
      const { u, v, phase } = seeds[i];
      const speed = scene === "grove" && i < 44 ? 0.85 : scene === "desert" ? 0.46 : 0.19;
      const life = (phase + t * speed * (0.8 + v * 0.5)) % 1;
      const pulse = Math.sin(life * Math.PI);
      const side = i % 2 ? 1 : -1;
      const drift = Math.sin(t * 1.4 + u * 13);
      if (scene === "grove") {
        if (i < 44) {
          // Accélération de l'eau sur la falaise, juste devant les filets fixes.
          block.position.set(2.58 + u * 2.85, (u < 0.33 ? 5 : 6) * (1 - life * life), -11.28);
          block.scale.set(0.06 + v * 0.12, pulse * (life + 0.12), 0.04);
        } else {
          block.position.set(side * (1.3 + 3 * u) + drift * 0.55, 5.2 * (1 - life), -5 + v * 7);
          block.rotation.set(t + u, t * 1.4 + v, drift);
          block.scale.set(0.11, 0.04, 0.12).multiplyScalar(pulse);
        }
      } else if (scene === "village") {
        block.position.set((side < 0 ? -3 : 7) + life * 1.2, 9 + life * 3, side < 0 ? -12 : -14);
        block.scale.setScalar((0.2 + u * 0.32) * pulse);
      } else if (scene === "desert") {
        block.position.set(2.1 + u * 3 + life * 0.53, 0.035, -7.5 + 5.8 * v);
        block.scale.set(0.55 * pulse, 0.012, 0.066 * pulse);
      } else if (scene === "nether") {
        if (i < 28) block.position.set(2.5 + 3 * u + 0.32 * drift, 1 + life * 5, -6.3 + v * 1.4);
        else block.position.set(-5.4 + u, 7 - life * 8, -7.35);
        block.scale.set(0.065, i < 28 ? 0.08 : 0.45, 0.06).multiplyScalar(pulse);
      } else {
        block.position.set(side * (2.1 + u * 2) + 0.12 * drift, 0.65 + life * 3.2, v * 3.6 - 2);
        block.scale.setScalar((0.038 + 0.05 * v) * pulse);
      }
      block.updateMatrix();
      mesh.setMatrixAt(i, block.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return {
    mesh, frame,
    dispose() {
      mesh.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
    },
  };
}
