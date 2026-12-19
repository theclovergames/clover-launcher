import { Globe, Pickaxe, Server } from "lucide-react";
import { useState, type ReactNode } from "react";

import launcherLogo from "@/assets/brand/launcher.png";
import { HomeLandscape } from "@/components/HomeLandscape";
import type { Scene } from "@/lib/appearance";
import type { NewsEntry } from "@/lib/news";
import { cn } from "@/lib/utils";

/** Les bannières du blog portent le titre à gauche. Cadrer la scène de droite évite de le répéter. */
export function NewsArtwork({
  image,
  blog,
  featured,
  className,
  children,
}: {
  image: string | null;
  blog: boolean;
  featured?: boolean;
  className: string;
  children?: ReactNode;
}) {
  const [failed, setFailed] = useState<string>();
  const [wide, setWide] = useState(false);
  const available = image && failed !== image;
  if (!available && !children) return null;
  return (
    <span aria-hidden className={cn("shrink-0 overflow-hidden", className)}>
      {available ? (
        <img
          src={image}
          onLoad={({ currentTarget }) => setWide(currentTarget.naturalWidth > currentTarget.naturalHeight * 1.4)}
          onError={() => setFailed(image)}
          alt=""
          loading={featured ? "eager" : "lazy"}
          draggable={false}
          className={cn(
            "absolute inset-y-0 right-0 h-full max-w-none object-cover",
            blog && wide ? "w-[295%] object-right" : featured && !wide ? "w-[82%] object-contain" : "w-full",
          )}
        />
      ) : (
        children
      )}
      {featured && <span className="absolute inset-0 bg-linear-to-r from-card via-card/20 via-40% to-transparent to-65%" />}
    </span>
  );
}

/** Les notes de mise à jour sont souvent publiées sans illustration. */
export function NewsArt({
  card,
  featured = false,
  scene = "forest",
  compact = false,
}: {
  card: NewsEntry;
  featured?: boolean;
  scene?: Scene;
  compact?: boolean;
}) {
  const product = card.source === "changelog" ? card.item.category : card.source;
  const Icon = product === "site" ? Globe : product === "minecraft" ? (card.source === "changelog" ? Server : Pickaxe) : null;
  return (
    <NewsArtwork
      image={card.item.image}
      blog={card.source === "clover"}
      featured={featured}
      className={cn(
        "isolate grid place-items-center",
        featured ? "absolute inset-y-0 right-0 w-[48%]" : compact ? "relative h-12 w-16 rounded-md" : "relative w-[25%] max-w-36 self-stretch rounded-lg",
        product === "site" ? "bg-sky-400/10 text-sky-300" : product === "minecraft" ? "bg-amber-400/10 text-amber-300" : "bg-primary/10",
      )}
    >
      {featured && <HomeLandscape scene={scene} />}
      {Icon ? (
        <Icon className={cn(compact ? "size-6" : "size-9", featured && "ml-[15%] size-20 text-white drop-shadow-lg")} strokeWidth={1.6} />
      ) : (
        <img
          src={launcherLogo}
          alt=""
          draggable={false}
          className={cn(compact ? "size-8" : "size-12", "object-contain", featured && "ml-[15%] size-32 drop-shadow-xl")}
        />
      )}
    </NewsArtwork>
  );
}
