/** Un choix explicite relance le geste, même si deux capes ont la même texture. */
export type PreviewKind = "skin" | "cape" | "elytra" | "front" | "back";
export type PreviewAction = { kind: PreviewKind };

/** Angle relatif de la caméra, y compris après un tour manuel au-delà de ±π. */
export function previewTurn(kind: PreviewKind, facing: number, camera: number) {
  const offset = kind === "skin" || kind === "front" ? 0 : Math.PI;
  const delta = facing + offset - camera;
  return Math.atan2(Math.sin(delta), Math.cos(delta));
}

const ease = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

/** Le geste culmine à la fin du pivot puis retombe plus doucement. Temps en secondes. */
export function previewPose(kind: PreviewKind, time: number) {
  const turn = ease(time / 0.32);
  const duration = kind === "elytra" ? 0.84 : kind === "cape" ? 0.68 : kind === "skin" ? 0.57 : 0.32;
  const peak = kind === "elytra" ? 0.37 : 0.27;
  const gesture = kind === "front" || kind === "back" ? 0 : ease(time / peak) * ease((duration - time) / (duration - peak));
  return { turn, gesture, done: time >= duration };
}
