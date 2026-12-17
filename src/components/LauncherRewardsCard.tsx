import { KeyRound } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { pixelImage } from "@/lib/pixels";
import type { LauncherRewards } from "@/types";

/** Relève de l'état : les récompenses tombent pendant la partie, au premier signal du mod. */
const REFRESH_MS = 60_000;

const gift = pixelImage([
  "................",
  "...ggg....ggg...",
  "..gyyyg..gyyyg..",
  "..gy..gyyg..yg..",
  "...gggyyyyggg...",
  ".dddddddddddddd.",
  ".dlllleYYelllld.",
  ".dHHHHeyyeHHHHd.",
  ".dddddeyyeddddd.",
  "..dsssessesssd..",
  "..dHHHeyyeHHHd..",
  "..dHHHeyyeHHHd..",
  "..dHHHeyyeHHHd..",
  "..dsssessesssd..",
  "..dddddddddddd..",
  "................",
], { d: "#151007", g: "#ad5b13", y: "#ffbf35", Y: "#fff2aa", e: "#d68518", l: "#90e5ad", H: "#47ac6d", s: "#226544" });

const days = (count: number) => `${count} jour${count > 1 ? "s" : ""}`;

/**
 * Récompenses du launcher, avec le vote : cadeau de bienvenue à la première partie, puis une
 * récompense par jour joué et une clef au bout de chaque série. Rien tant que le site ne répond pas.
 */
export function LauncherRewardsCard() {
  const [rewards, setRewards] = useState<LauncherRewards | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () => api.launcherRewards().then((next) => !cancelled && setRewards(next), () => {});
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  if (!rewards) return null;

  const { welcome, today, keyEvery } = rewards;
  // Place dans la série en cours : 1 à `keyEvery`, la clef tombe à `keyEvery`.
  const step = today.streak === 0 ? 0 : ((today.streak - 1) % keyEvery) + 1;
  const [title, text] = !welcome.received
    ? ["Cadeau de bienvenue", "Joue sur Clover avec le launcher pour le recevoir."]
    : today.received
      ? [`Série de ${days(today.streak)}`, step === keyEvery ? "Clef cosmétique reçue aujourd’hui !" : `Cadeau reçu · Clef dans ${days(keyEvery - step)}`]
      : ["Récompense du jour", today.streak > 0 ? `Joue aujourd’hui pour garder ta série de ${days(today.streak)}.` : "Joue sur Clover aujourd’hui pour la recevoir."];

  return (
    <section aria-label="Récompenses du launcher" className="flex items-center gap-3 bg-linear-to-r from-primary/10 to-transparent px-4 py-3 first:rounded-t-[inherit] short:px-3 short:py-2">
      <span aria-hidden className="pixelated size-9 shrink-0 bg-contain" style={{ backgroundImage: gift }} />
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-base leading-none">{title}</h2>
        <p className="mt-1 text-[11px] leading-snug text-foreground/70">{text}</p>
        {welcome.received && (
          <div
            className="mt-1 flex items-center gap-2"
            role="progressbar"
            aria-label="Progression vers la clef"
            aria-valuemin={0}
            aria-valuemax={keyEvery}
            aria-valuenow={step}
            aria-valuetext={`${step} sur ${keyEvery} jours`}
          >
            <div className="h-1.5 flex-1 overflow-hidden rounded-xs bg-secondary" style={{ maskImage: keyEvery <= 20 ? `repeating-linear-gradient(to right, black 0 calc(${100 / keyEvery}% - 3px), transparent 0 ${100 / keyEvery}%)` : undefined }}>
              <div className="h-full bg-primary" style={{ width: `${100 * step / keyEvery}%` }} />
            </div>
            <KeyRound className="size-3.5 text-accent" aria-hidden />
          </div>
        )}
      </div>
    </section>
  );
}
