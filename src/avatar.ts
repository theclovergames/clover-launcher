import { Channel, invoke } from "@tauri-apps/api/core";
import { SkinViewer } from "skinview3d";
import { applyAvatarPose } from "./lib/avatar-drag";
import type { Appearance } from "./lib/desktop-avatar";

// Surface transparente, sans session, commandes du launcher ni boucle d'animation.
async function start() {
  const frames = new Channel<number[]>();
  const appearance = await invoke<Appearance>("avatar_connect", { frames });
  const viewer = new SkinViewer({
    canvas: document.querySelector("canvas")!,
    width: window.innerWidth,
    height: window.innerHeight,
    pixelRatio: Math.min(window.devicePixelRatio, 2),
    renderPaused: true,
    enableControls: false,
  });
  window.addEventListener("pagehide", () => viewer.dispose(), { once: true });
  await Promise.all([
    viewer.loadSkin(appearance.skin, { model: appearance.slim ? "slim" : "default" }),
    appearance.cape && viewer.loadCape(appearance.cape, { backEquipment: appearance.elytra ? "elytra" : "cape" }),
  ]);
  let shown = false;
  frames.onmessage = (pose) => {
    applyAvatarPose(viewer, pose);
    viewer.render();
    if (!shown) {
      shown = true;
      void invoke("avatar_show", { id: appearance.id }).catch(() => {});
    }
  };
}

// Une fermeture pendant le chargement est normale. Sans première image le launcher garde la main.
void start().catch(() => {});
