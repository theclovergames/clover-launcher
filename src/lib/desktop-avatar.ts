import { invoke, isTauri } from "@tauri-apps/api/core";
import type { SkinViewer } from "skinview3d";
import { avatarPose, type Bounds, crossesEdge } from "./avatar-drag";

export type Appearance = { id: number; skin: string; slim: boolean; cape: string | null; elytra: boolean };
let nextId = 0;

/** La prise reste dans la fenêtre principale, même quand son dessin passe sur le bureau. */
export function desktopAvatar(viewer: SkinViewer, box: DOMRect, margin: number) {
  if (!isTauri()) return null;
  const id = ++nextId;
  const { canvas, playerObject } = viewer;
  let bounds: Bounds | undefined;
  let closed = false;
  let sending = false;
  let outside = false;
  let shown = false;
  let deadline = 0;

  const close = () => invoke("avatar_close", { id }).catch(() => {});
  const dispose = () => {
    if (closed) return;
    closed = true;
    canvas.style.opacity = "";
    if (bounds) void close();
  };

  // Préparer le rendu pendant la prise pour masquer le démarrage de la WebView.
  async function prepare() {
    const appearance: Appearance = {
      id,
      skin: viewer.skinCanvas.toDataURL(),
      slim: playerObject.skin.modelType === "slim",
      cape: playerObject.backEquipment ? viewer.capeCanvas.toDataURL() : null,
      elytra: playerObject.backEquipment === "elytra",
    };
    bounds = await invoke<Bounds>("avatar_open", {
      appearance, viewport: window.innerWidth, width: box.width + 2 * margin, height: box.height + 2 * margin,
    });
    if (closed) await close();
  }
  void prepare().catch(dispose);

  function move(dx: number, dy: number) {
    if (closed || sending || !bounds) return;
    if (!outside) {
      if (!crossesEdge(box, dx, dy, window.innerWidth, window.innerHeight)) return;
      outside = true;
      deadline = performance.now() + 3000;
    }
    if (!shown && performance.now() > deadline) return dispose();
    // Au plus une image en transit. La pose suivante sera celle du dernier mouvement.
    sending = true;
    void invoke<boolean>("avatar_frame", {
      id, x: box.left + dx - margin, y: box.top + dy - margin, pose: avatarPose(viewer),
    }).then((visible) => {
      sending = false;
      if (!closed && visible && !shown) {
        shown = true;
        canvas.style.opacity = "0";
      }
    }).catch(dispose);
  }

  return {
    move,
    dispose,
    // Si le geste dépasse la fenêtre avant la première image, garder la prise visible au bord.
    get bounds() { return shown && !closed ? bounds : undefined; },
  };
}
