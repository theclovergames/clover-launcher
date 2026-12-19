import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { SkinViewer } from "@/components/SkinViewer";
import type { PreviewAction } from "@/lib/skin-preview";
import type { SkinLook } from "@/types";

/** Quelques paliers pour limiter le redimensionnement de la surface WebGL. */
function useSkinStage() {
  const stage = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(300);
  useLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    const measure = () => {
      setHeight([480, 440, 400, 360, 330, 300, 275, 250, 220, 195, 170].find((size) => size <= node.clientHeight && size * 0.78 <= node.clientWidth - 8) ?? 140);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, []);
  return { stage, height };
}

type Props = {
  label: string;
  /** Nom du rendu 3D pour les lecteurs d'écran ; par défaut, celui du skin du compte. */
  skinLabel?: string;
  look: SkinLook;
  animate?: boolean;
  desktopDrag?: boolean;
  elytra?: boolean;
  preview?: PreviewAction;
  /** Voir `SkinViewer`. */
  recenter?: boolean;
  /** En haut de la colonne (présence, essai en cours). */
  top?: ReactNode;
  /** Sous le personnage (niveau, réglages de l'aperçu, actions). */
  children?: ReactNode;
};

/** Le bandeau du profil partage le même rendu adaptatif que la colonne des skins. */
export function CharacterStage({ look, animate, desktopDrag, elytra, preview, recenter, skinLabel }: Omit<Props, "label" | "top" | "children">) {
  const skin = useSkinStage();
  return (
    <div ref={skin.stage} className="flex min-h-0 flex-1 items-center justify-center">
      <SkinViewer
        look={look}
        width={Math.round(skin.height * 0.78)}
        height={skin.height}
        animate={animate}
        desktopDrag={desktopDrag}
        elytra={elytra}
        preview={preview}
        recenter={recenter}
        label={skinLabel}
      />
    </div>
  );
}

export function CharacterColumn({ label, skinLabel, look, animate, desktopDrag, elytra, preview, recenter, top, children }: Props) {
  return (
    <aside aria-label={label} className="flex w-[clamp(252px,31%,412px)] shrink-0 flex-col overflow-hidden border-r border-border bg-sunken text-white">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.12),transparent_85%)]">
        {top && <div className="flex min-h-11 shrink-0 items-center justify-center px-3 pt-2">{top}</div>}
        <CharacterStage desktopDrag={desktopDrag} look={look} animate={animate} elytra={elytra} preview={preview} recenter={recenter} skinLabel={skinLabel} />
      </div>
      {children && <div className="relative flex shrink-0 justify-center border-t border-border bg-background px-3 py-4 compact-height:py-2 empty:hidden">{children}</div>}
    </aside>
  );
}
