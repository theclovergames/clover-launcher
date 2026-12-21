import { useRef, useState } from "react";

import { SkinViewer } from "@/components/SkinViewer";
import type { SkinLook } from "@/types";

/** Seul le personnage occupe une surface WebGL. Il s’attrape comme sur la page Skins. */
export function HomeSky({ look, animateSkin }: { look: SkinLook; animateSkin?: boolean }) {
  const sky = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  return (
    <div ref={sky} className="relative min-h-0 w-full max-w-[480px] flex-1 self-center short:@min-[550px]/stage:-mt-7 @min-[640px]/stage:-mt-12 @min-[800px]/stage:-mt-14 [container-type:size]">
      {unavailable || !look.texture ? (
        <p role="status" className="absolute inset-0 grid place-items-center text-center text-sm font-medium text-white">
          <span className="rounded-lg bg-black/65 px-3 py-2">{unavailable ? "Aperçu 3D indisponible" : "Aucun skin disponible"}</span>
        </p>
      ) : (
        <>
          {/* Le zoom du skin plafonne selon la largeur disponible dans les fenêtres hautes.
              Canvas sorti de sa place, le personnage est dans la main : plus d'ombre au sol. */}
          <div
            aria-hidden="true"
            style={{ top: "calc(50% + min(42cqh, 58cqw))", width: "min(56cqh, 77cqw)" }}
            className="pointer-events-none absolute left-1/2 aspect-[8/1] -translate-1/2 bg-[radial-gradient(ellipse_closest-side,rgba(0,0,0,0.38),transparent)] transition-opacity duration-150 not-[:has(~_*_canvas)]:opacity-0"
          />
          <SkinViewer look={look} animate={animateSkin} desktopDrag home={{ sky, onUnavailable: setUnavailable }} />
        </>
      )}
    </div>
  );
}
