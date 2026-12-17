import { type ComponentProps, type CSSProperties, type ReactNode, type RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SkinViewer as Viewer } from "skinview3d";
import { MathUtils, type Mesh, type MeshStandardMaterial, type Object3D, Plane, Quaternion, Raycaster, Vector2, Vector3 } from "three";

import { cursorPosition, type Gaze, type HitZone, MoodAnimation } from "@/components/SkinMoods";
import { buildWorld, type WorldLight } from "@/components/HomeWorld";
import { reducedMotion, type Scene } from "@/lib/appearance";
import { attachSkinClick } from "@/lib/skin-click";
import type { SkinLook } from "@/types";

/** Durée de la teinte rouge, celle du hurtTime de Minecraft (10 ticks). */
const HURT_MS = 500;
/** Saut de recul ; le rebond qui suit dure moitié moins, donc monte quatre fois moins haut. */
const JUMP_MS = 280;
const LAND_MS = JUMP_MS * 1.5;
/** Fin du retour à la place de départ, à pied : pas par pixel de skin parcouru (rad). */
const KNOCKBACK_MS = LAND_MS + 480;
const PUSH = 4;
const STRIDE_PER_UNIT = 1.6;
/** Pieds du modèle, dans le repère du joueur (origine à la taille, 16 au-dessus des pieds). */
const FEET = new Vector3(0, -16, 0);

/** Curseur à moins de cette distance de la tête (pixels d'écran) : il le regarde. */
const NEAR_PX = 260;
/** Vitre où se pose le curseur pour le regard : une tête (8 pixels de skin) devant le cou. */
const GLASS = 8;
const UP = new Vector3(0, 1, 0);

/** Le recul après un clic suspend le regard et la posture assise. */
type Busy = { busy: boolean };

const arc = (p: number) => 4 * p * (1 - p);

/** Recul à `t` ms du coup : distance poussée, hauteur, inclinaison (rad, amortie avec un contrecoup). */
function recoil(t: number) {
  const hop = t < JUMP_MS ? 3 * arc(t / JUMP_MS) : t < LAND_MS ? 0.75 * arc((t - JUMP_MS) / (LAND_MS - JUMP_MS)) : 0;
  const push =
    t < JUMP_MS ? 1 - (1 - t / JUMP_MS) ** 3 : t < LAND_MS ? 1 : (1 + Math.cos((Math.PI * (t - LAND_MS)) / (KNOCKBACK_MS - LAND_MS))) / 2;
  const lean = 0.17 * Math.exp(-t / 150) * Math.sin((2 * Math.PI * t) / 360);
  return { push: PUSH * push, hop, lean };
}

function watchMotion(change: () => void) {
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  preference.addEventListener("change", change);
  return () => preference.removeEventListener("change", change);
}

/**
 * Le glissement horizontal fait tourner le skin. Il revient de face au relâchement si
 * `recenter` est actif. Les animations ajoutent les humeurs, le regard et la réaction au clic.
 */
export function SkinViewer({
  look,
  width = 1,
  height = 1,
  home,
  animate = true,
  elytra = false,
  recenter = true,
  onEmptyClick,
  label = "Aperçu 3D de ton skin",
}: {
  look: SkinLook;
  width?: number;
  height?: number;
  home?: { sky: RefObject<HTMLDivElement | null>; scene: Scene; version?: string | null; light: WorldLight };
  animate?: boolean;
  /** Élytres à la place de la cape (même texture). */
  elytra?: boolean;
  /** Revient de face une fois relâché ; sinon il garde l'angle donné (page Skins, pour voir le dos). */
  recenter?: boolean;
  /** Clic dans une zone transparente : laisse l'écran interagir avec son décor. */
  onEmptyClick?: (event: MouseEvent) => void;
  label?: string;
}) {
  const mount = useRef<HTMLDivElement>(null);
  const reduced = useSyncExternalStore(watchMotion, reducedMotion);
  const instance = useRef<Viewer | null>(null);
  const world = useRef<ReturnType<typeof buildWorld> | null>(null);
  const scene = home?.scene;
  const camp = scene === "forest";
  const version = camp || scene === "grove" ? undefined : home?.version;
  const sky = home?.sky;
  /** Lu à la fin du chargement de la cape, qui peut arriver après une bascule. */
  const equipment = useRef<"cape" | "elytra">("cape");
  /**
   * Apparition de l'aperçu : le bonjour n'a lieu qu'à ce moment, pas à chaque skin essayé. Une
   * fenêtre d'une seconde plutôt qu'un drapeau, l'effet étant joué deux fois en mode strict.
   */
  const appeared = useRef<number | null>(null);
  /** Endormi : où naissent les « zzZ », en pixels de l'aperçu. */
  const [sleep, setSleep] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const slot = mount.current;
    if (!slot || (!look.texture && !scene)) return;
    const motion = animate && !reduced;
    const viewer = new Viewer({
      width,
      height,
      renderPaused: Boolean(scene),
      zoom: scene ? 0.60 : 0.82,
      fov: camp ? 40 : scene ? 54 : 40,
      pixelRatio: scene ? Math.min(window.devicePixelRatio, 1.5) : undefined,
    });
    // Le canvas appartient à cette instance, y compris les écouteurs internes de skinview3d.
    const { canvas } = viewer;
    canvas.setAttribute("aria-label", label);
    canvas.className = onEmptyClick ? "pointer-events-auto block" : "block";
    slot.append(canvas);
    instance.current = viewer;
    // Quand le personnage est fixe, ne recalculer la scène et ses ombres qu'au changement.
    const redraw = () => {
      if (viewer.renderPaused && instance.current === viewer) viewer.render();
    };
    viewer.canvas.addEventListener("webglcontextrestored", redraw);
    if (look.texture) {
      void viewer.loadSkin(look.texture, { model: look.model === "slim" ? "slim" : "default" }).then(async () => {
        if (instance.current !== viewer) return;
        if (scene && motion) viewer.renderPaused = false;
        redraw();
        if (!look.cape?.texture) return;
        await viewer.loadCape(look.cape.texture, { makeVisible: false });
        if (instance.current !== viewer) return;
        viewer.playerObject.backEquipment = equipment.current;
        redraw();
      }).catch(() => {
        // La scène reste disponible même si Mojang ne répond pas.
      });
    }
    viewer.controls.enableZoom = false;
    viewer.controls.enablePan = false;
    viewer.controls.minPolarAngle = Math.PI / 2;
    viewer.controls.maxPolarAngle = Math.PI / 2;
    const updateSize = () => {
      if (viewer.canvas.parentElement !== slot || !slot.clientWidth || !slot.clientHeight) return;
      viewer.zoom = camp
        ? Math.min(0.40, 0.49 * slot.clientWidth / slot.clientHeight, 0.40 * (slot.clientHeight - 102) / 397)
        : MathUtils.clamp(0.60 * (slot.clientHeight - 108) / 420, 0.4, 0.6);
      viewer.setSize(slot.clientWidth, slot.clientHeight);
      world.current?.project();
      redraw();
    };
    let resize: ResizeObserver | undefined;
    if (scene && sky?.current) {
      updateSize();
      world.current = buildWorld(viewer, scene, sky.current, redraw, version);
      resize = new ResizeObserver(updateSize);
      resize.observe(slot);
    }
    // Animé, il part de trois quarts puis suit le curseur ; figé, il reste presque de face, un peu tourné vers la gauche.
    viewer.playerObject.rotation.y = motion ? -0.45 : 0.3;
    appeared.current ??= performance.now();
    const moods = motion ? new MoodAnimation({ greet: !camp && performance.now() - appeared.current < 1000 }) : null;
    viewer.animation = moods;
    const state: Busy = { busy: false };
    const stage = world.current;
    if (stage && "frame" in stage) {
      viewer.playerObject.rotation.y = 0.36;
      if (moods) moods.addAnimation((_, t) => stage.frame(t, state.busy));
      stage.frame(moods ? 0 : 3, false);
      redraw();
    }
    // Figé, il ne réagit pas aux coups : ni recul ni teinte rouge.
    const detachHit = moods || onEmptyClick ? attachHit(viewer, canvas, state, moods, onEmptyClick) : () => {};
    // Même figé, il revient de face en douceur ; d'un coup seulement si les animations sont réduites.
    const detachRecenter = recenter ? attachRecenter(viewer, canvas, !reduced) : () => {};
    moods?.follow(gazeAt(viewer, canvas, state));
    // Les « zzZ » partent du haut de la tête une fois qu'elle est tombée (la pose se fond en 0,9 s).
    let dozing = 0;
    moods?.onSleep((asleep) => {
      window.clearTimeout(dozing);
      if (!asleep) return setSleep(null);
      dozing = window.setTimeout(() => setSleep(headTop(viewer, viewer.width, viewer.height)), 1000);
    });
    return () => {
      window.clearTimeout(dozing);
      setSleep(null);
      instance.current = null;
      detachRecenter();
      detachHit();
      resize?.disconnect();
      viewer.canvas.removeEventListener("webglcontextrestored", redraw);
      world.current?.dispose();
      world.current = null;
      viewer.composer.dispose();
      viewer.fxaaPass.material.dispose();
      viewer.dispose();
      canvas.remove();
    };
  }, [look.texture, look.model, look.cape?.texture, width, height, animate, recenter, onEmptyClick, scene, camp, sky, version, reduced, label]);

  useEffect(() => {
    if (home && world.current && "light" in world.current) world.current.light(home.light);
  });

  // Bascule sans recréer l'aperçu ; `backEquipment` reste nul tant que la cape n'est pas chargée.
  useEffect(() => {
    equipment.current = elytra ? "elytra" : "cape";
    const player = instance.current?.playerObject;
    if (player?.backEquipment) player.backEquipment = equipment.current;
  }, [elytra]);

  return (
    <div className={home ? "absolute inset-0" : "relative"} style={home ? undefined : { width, height }}>
      <div ref={mount} className={home ? "absolute inset-0" : undefined} />
      {sleep && (
        <span aria-hidden className="pointer-events-none absolute font-pixel leading-none text-white/85 [text-shadow:0_2px_0_rgb(0_0_0/0.45)]" style={{ left: sleep.x, top: sleep.y, fontSize: Math.max(12, Math.round((instance.current?.height ?? height) * 0.035)) }}>
          {["z", "z", "Z"].map((letter, index) => (
            <span key={index} className="sleep-z absolute bottom-0 left-0" style={{ animationDelay: `${index * 0.8}s`, fontSize: `${1 + index * 0.3}em` }}>
              {letter}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

/** Part vide du rendu sous les pieds ; il y en a environ 8 % au-dessus de la tête. */
export const BELOW_FEET = 0.09;
/** Pseudo à l'échelle du personnage, comme en jeu, lisible au plus petit palier. */
export const nameSize = (height: number) => Math.max(16, Math.round(height * 0.042));
/** Hauteur prise par le pseudo au-dessus du rendu : sa taille, ses 10 px de marges, moins le vide au-dessus de la tête qu'il occupe. */
export const nameOverhang = (height: number) => nameSize(height) + 10 - Math.round(height * 0.08 - 6);

/**
 * Personnage debout pour Profil et Skins, avec le pseudo posé dans le vide
 * au-dessus de la tête, à quelques pixels des cheveux, et ombre sous les pieds. `children` se pose
 * sur le vide sous les pieds ; `style` place l'ensemble.
 */
export function StandingSkin({ name, height, style, children, ...viewer }: Omit<ComponentProps<typeof SkinViewer>, "width" | "home"> & { height: number; name: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <div className="relative flex shrink-0 flex-col items-center" style={style}>
      {name && (
        <p className="relative z-10 max-w-full truncate bg-black/40 px-2.5 pt-1.5 pb-1 font-pixel leading-none text-white" style={{ fontSize: nameSize(height), marginBottom: -Math.round(height * 0.08 - 6) }}>
          {name}
        </p>
      )}
      <div aria-hidden className="absolute left-1/2 h-4 w-24 -translate-x-1/2 rounded-[50%] bg-black/60 blur-[6px]" style={{ bottom: Math.round(height * BELOW_FEET) - 6 }} />
      <SkinViewer {...viewer} width={Math.round(height * 0.78)} height={height} />
      {children && <div className="absolute bottom-0 left-1/2 -translate-x-1/2">{children}</div>}
    </div>
  );
}

/** Coin haut de la tête, côté écran droit, en pixels de l'aperçu (`width` × `height`). */
function headTop(viewer: Viewer, width: number, height: number) {
  const point = viewer.playerObject.skin.head.localToWorld(new Vector3(4, 8, 0)).project(viewer.camera);
  return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
}

/**
 * Toujours de face : relâché après l'avoir fait tourner (sur lui ou à côté), le personnage revient
 * en douceur à son angle de départ ; d'un coup si les animations sont réduites. Rend le nettoyage.
 */
function attachRecenter(viewer: Viewer, canvas: HTMLCanvasElement, motion: boolean) {
  const { camera, controls } = viewer;
  const azimuth = () => Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
  const origin = azimuth();
  const rotate = (angle: number) => {
    camera.position.sub(controls.target).applyAxisAngle(UP, angle).add(controls.target);
    controls.update();
  };
  let held = false;
  let frame = 0;
  let last = 0;
  const step = (now: number) => {
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    // Par le plus court chemin, même après plusieurs tours.
    const off = Math.atan2(Math.sin(azimuth() - origin), Math.cos(azimuth() - origin));
    if (!motion || Math.abs(off) < 0.002) {
      rotate(-off);
      frame = 0;
      return;
    }
    rotate(-off * (1 - Math.exp(-7 * dt)));
    frame = requestAnimationFrame(step);
  };
  const hold = () => {
    held = true;
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const release = () => {
    if (!held) return;
    held = false;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };
  canvas.addEventListener("pointerdown", hold, { capture: true });
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  return () => {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", hold, { capture: true });
    window.removeEventListener("pointerup", release);
    window.removeEventListener("pointercancel", release);
  };
}

/**
 * Regard : angles pour que la tête vise le curseur, posé sur une vitre face à la caméra à `GLASS`
 * devant le cou ; aux bords de la fenêtre, il regarde presque de profil. Le lacet se compte depuis le
 * corps au repos. Le suivi s’interrompt pendant le recul, quand le curseur sort de la fenêtre
 * ou quand la caméra passe derrière le joueur.
 */
function gazeAt(viewer: Viewer, canvas: HTMLCanvasElement, state: Busy): Gaze {
  const { camera, playerWrapper } = viewer;
  const { skin } = viewer.playerObject;
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const neck = new Vector3();
  const projected = new Vector3();
  const toward = new Vector3();
  const target = new Vector3();
  const glass = new Plane();
  // Le cou est sur l'axe du pivot : la rotation du corps s'ajoute telle quelle.
  const yawOf = (local: Vector3) => Math.atan2(local.x, local.z) + playerWrapper.rotation.y;
  return () => {
    const cursor = cursorPosition();
    if (!cursor || state.busy || !canvas.isConnected) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return null;
    if (Math.abs(yawOf(skin.worldToLocal(target.copy(camera.position)))) > 1.7) return null;
    skin.head.getWorldPosition(neck);
    projected.copy(neck).project(camera);
    const near = Math.hypot(cursor.x - (rect.left + ((projected.x + 1) / 2) * rect.width), cursor.y - (rect.top + ((1 - projected.y) / 2) * rect.height)) < NEAR_PX;
    ndc.set(((cursor.x - rect.left) / rect.width) * 2 - 1, 1 - ((cursor.y - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(ndc, camera);
    camera.getWorldDirection(toward).negate();
    glass.setFromNormalAndCoplanarPoint(toward, target.copy(neck).addScaledVector(toward, GLASS));
    if (!raycaster.ray.intersectPlane(glass, target)) return null;
    skin.worldToLocal(target);
    // Depuis les yeux, 4 pixels au-dessus du cou.
    return { yaw: yawOf(target), pitch: MathUtils.clamp(Math.atan2(skin.head.position.y + 4 - target.y, Math.hypot(target.x, target.z)), -1.1, 1.1), near };
  };
}

/**
 * Coup façon Minecraft : un clic (pas un glisser, qui fait tourner) sur le personnage le teinte en
 * rouge et le projette loin de la caméra, et de côté selon où le clic tombe ; `moods`
 * le fait réagir selon la partie touchée (tête, torse, bras, jambe) : saut, rebond à l'atterrissage, puis
 * retour à sa place à pied. Comme en jeu, un coup pendant le précédent ne compte pas. Rend le nettoyage.
 */
function attachHit(viewer: Viewer, canvas: HTMLCanvasElement, state: Busy, moods: MoodAnimation | null, onEmptyClick?: (event: MouseEvent) => void) {
  const player = viewer.playerObject;
  const materials = new Set<MeshStandardMaterial>();
  player.traverse((object) => {
    if ((object as Mesh).isMesh) materials.add((object as Mesh).material as MeshStandardMaterial);
  });
  const tint = (hurt: boolean) => {
    for (const material of materials) {
      material.color.set(hurt ? 0xff8f8f : 0xffffff);
      material.emissive.set(hurt ? 0x3a0000 : 0x000000);
    }
  };

  const dir = new Vector3();
  const side = new Vector3();
  const axis = new Vector3();
  const shift = new Vector3();
  const base = new Quaternion();
  const tilt = new Quaternion();
  let start = 0;
  let frame = 0;
  const pose = (t: number) => {
    const { push, hop, lean } = recoil(t);
    tilt.setFromAxisAngle(axis, lean);
    player.quaternion.multiplyQuaternions(tilt, base);
    // Penché depuis les pieds, pas depuis l'origine du modèle.
    shift.copy(FEET).applyQuaternion(tilt).sub(FEET);
    player.position.copy(dir).multiplyScalar(push).sub(shift).setY(hop - shift.y);
    if (t >= LAND_MS) moods?.walk((PUSH - push) * STRIDE_PER_UNIT);
  };
  const step = (now: number) => {
    const t = now - start;
    tint(t < HURT_MS);
    if (t >= KNOCKBACK_MS) {
      moods?.walk(null);
      player.position.set(0, 0, 0);
      player.quaternion.copy(base);
      frame = 0;
      state.busy = false;
      return;
    }
    pose(t);
    frame = requestAnimationFrame(step);
  };
  const strike = (point: Vector3, zone: HitZone) => {
    if (state.busy || !moods) return;
    state.busy = true;
    dir.copy(viewer.camera.position).setY(0).normalize().negate();
    // Droite de l'écran au sol ; un coup sur le flanc droit pousse vers la gauche.
    side.set(-dir.z, 0, dir.x);
    const across = MathUtils.clamp((point.dot(side) - player.getWorldPosition(shift).dot(side)) / 6, -1, 1);
    dir.addScaledVector(side, -0.8 * across).normalize();
    moods.hit(across, zone);
    axis.set(dir.z, 0, -dir.x);
    base.copy(player.quaternion);
    start = performance.now();
    tint(true);
    frame = requestAnimationFrame(step);
  };

  const { head, body, leftArm, rightArm, leftLeg, rightLeg } = player.skin;
  const parts = new Map<Object3D, HitZone>([
    [head, "head"],
    [body, "body"],
    [leftArm, "leftArm"],
    [rightArm, "rightArm"],
    [leftLeg, "leftLeg"],
    [rightLeg, "rightLeg"],
  ]);
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const onClick = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(pointer, viewer.camera);
    // Le corps seul : cape, élytres et oreilles existent même masquées.
    const [hit] = player.skin.visible ? raycaster.intersectObject(player.skin) : [];
    if (!hit) return onEmptyClick?.(event);
    // La pièce du modèle qui porte la face touchée (calque compris).
    let part: Object3D | null = hit.object;
    while (part && !parts.has(part)) part = part.parent;
    strike(hit.point, (part && parts.get(part)) ?? "body");
  };
  const detachClick = attachSkinClick(canvas, onClick);
  return () => {
    cancelAnimationFrame(frame);
    detachClick();
  };
}
