import { useState } from "react";

import { headUrl } from "@/lib/friends";
import { cn } from "@/lib/utils";

/**
 * Visage du skin (texels 8–16) et son calque de chapeau (texels 40–48), découpés dans la texture
 * 64×64 elle-même : pas de service tiers, et le rendu reste pixelisé à toutes les tailles.
 */
export function PlayerHead({ skin, size, className }: { skin: string | null; size: number; className?: string }) {
  if (!skin) return <span aria-hidden className={cn("inline-block shrink-0 rounded-[3px] bg-secondary", className)} style={{ width: size, height: size }} />;
  const layer = (x: number) => ({
    backgroundImage: `url("${skin}")`,
    backgroundSize: `${size * 8}px ${size * 8}px`,
    backgroundPosition: `-${x * size}px -${size}px`,
  });
  return (
    <span aria-hidden className={cn("relative inline-block shrink-0 overflow-hidden rounded-[3px]", className)} style={{ width: size, height: size }}>
      <span className="pixelated absolute inset-0" style={layer(1)} />
      <span className="pixelated absolute inset-0" style={layer(5)} />
    </span>
  );
}

/** Visage d'un joueur du réseau. Son initiale garde la même place si le service est indisponible. */
export function NetworkHead({ name, size, className, loading }: { name: string; size: number; className?: string; loading?: "lazy" | "eager" }) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = headUrl(name, size <= 32 ? 32 : 48);
  return (
    <span aria-hidden className={cn("inline-grid shrink-0 place-items-center overflow-hidden rounded-[4px] bg-secondary align-middle font-pixel text-foreground", className)} style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {failed === src ? name.charAt(0).toUpperCase() : (
        <img src={src} alt="" draggable={false} loading={loading} onError={() => setFailed(src)} className="pixelated size-full" />
      )}
    </span>
  );
}
