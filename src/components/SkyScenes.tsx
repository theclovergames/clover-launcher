import type { CSSProperties } from "react";

import grove from "@/assets/scenes/grove.webp";
import camp from "@/assets/scenes/camp.webp";
import village from "@/assets/scenes/village.webp";
import desert from "@/assets/scenes/desert.webp";
import nether from "@/assets/scenes/nether.webp";
import end from "@/assets/scenes/end.webp";
import { fraction } from "@/lib/pixels";
import { towers, type TerrainScene } from "@/lib/scenery";

type Scene = "forest" | TerrainScene;

export const SCENE_SKIES: Record<Scene, string> = {
  forest: "from-[#0f2827] via-[#13312d] to-[#0d2124]",
  grove: "from-[#2583a3] via-[#c6e7dc] to-[#58b8b2]",
  village: "from-[#218acf] via-[#ffeecc] to-[#a5ceff]",
  desert: "from-[#a13c68] via-[#ffa64f] via-34% to-[#ffe697]",
  nether: "from-[#2b081b] via-[#fe5012] to-[#850d1e]",
  end: "from-[#090720] via-[#6c3e9b] to-[#1d0d41]",
};

const PANORAMAS: Record<Scene, string> = { forest: camp, grove, village, desert, nether, end };

/** Braises qui montent de la lave, placées par la suite R2. */
const EMBERS = Array.from({ length: 14 }, (_, index) => ({ x: fraction(0.4 + index * 0.7548776662) * 100, seconds: 4 + (index % 4), delay: -((index * 0.9) % 6) }));

export function NetherScene() {
  return (
    <div data-nether className="absolute inset-0">
      {EMBERS.map((ember, index) => (
        <div
          key={index}
          className="sky-rise absolute bottom-[9%] size-[3px] bg-[#ffb347]"
          style={{ left: `${ember.x}%`, animationDuration: `${ember.seconds}s`, animationDelay: `${ember.delay}s`, "--rise": "-140px" } as CSSProperties}
        />
      ))}
      <div className="absolute inset-0 bg-linear-to-t from-[#ff6a1a]/15 via-transparent to-[#2a0505]/30" />
    </div>
  );
}

/** Cristal de l'End : cube rose dans des cadres de verre qui tournent, avec sa lueur. */
function Crystal() {
  return (
    <div className="relative grid size-6 place-items-center">
      <div className="sky-spin absolute inset-0 border-2 border-[#f0d6f6]/70" />
      <div className="sky-spin absolute inset-1 border-2 border-[#f0d6f6]/50" style={{ animationDirection: "reverse" }} />
      <div className="size-2.5 bg-[#e070e0] shadow-[0_0_14px_6px_rgb(224_112_224/0.5)]" />
    </div>
  );
}

export function EndScene() {
  return (
    <div className="absolute inset-0">
      {towers.map(({ x }, i) => (
        <div key={x} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `var(--crystal-${i}-x)`, top: `var(--crystal-${i}-y)` }}>
          <Crystal />
        </div>
      ))}
    </div>
  );
}

/** Vignettes légères pour les réglages, sans ouvrir de contexte WebGL. */
export function ScenePreview({ scene }: { scene: Scene }) {
  return <img alt="" data-landscape={scene} className="absolute inset-0 size-full object-cover" src={PANORAMAS[scene]} />;
}
