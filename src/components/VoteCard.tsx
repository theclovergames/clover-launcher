import { ArrowUpRight, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

import voteIcon from "@/assets/icons/vote.png";
import { secondaryButton } from "@/lib/buttons";
import { cn } from "@/lib/utils";

const FOLDED_KEY = "clover.vote-card-folded";

/** Choix du joueur, sinon dépliée si la fenêtre a la hauteur de la loger avec les actualités. */
function storedFolded() {
  try {
    const value = localStorage.getItem(FOLDED_KEY);
    if (value !== null) return value === "1";
  } catch {
    // Stockage indisponible : on décide sur la hauteur de la fenêtre.
  }
  return !window.matchMedia("(min-height: 900px)").matches;
}

export function VoteCard({ onVote }: { onVote: () => void }) {
  const [folded, setFolded] = useState(storedFolded);
  const fold = (next: boolean) => {
    setFolded(next);
    try {
      localStorage.setItem(FOLDED_KEY, next ? "1" : "0");
    } catch {
      // Préférence de confort : sans stockage, la carte reprend sa forme d'office au prochain lancement.
    }
  };

  return (
    <section aria-label="Vote pour Clover Games" className="px-4 py-3 short:px-3 short:py-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={!folded}
          aria-controls="vote-details"
          onClick={() => fold(!folded)}
          className="group flex min-w-0 flex-1 items-center gap-3 rounded-md text-left"
        >
          <img src={voteIcon} alt="" width={36} height={36} className="pixelated shrink-0" />
          <span className="flex min-w-0 flex-col gap-1">
            <span className="flex items-center gap-1 font-display text-base leading-none group-hover:text-accent">
              Vote
              {folded ? <ChevronDown className="size-3.5" aria-hidden /> : <ChevronUp className="size-3.5" aria-hidden />}
            </span>
            <span className="text-[11px] text-muted-foreground">Pièces et clefs à gagner</span>
          </span>
        </button>
        <button type="button" onClick={onVote} className={cn(secondaryButton, "h-8 shrink-0 gap-1.5 px-3 text-xs text-accent")}>
          Voter
          <ArrowUpRight className="size-3.5" aria-hidden />
        </button>
      </div>
      <p id="vote-details" hidden={folded} className="mt-2 pl-12 text-xs leading-relaxed text-muted-foreground">
        Chaque vote est gratuit et rapporte des pièces. Débloque des paliers et gagne une clef cosmétique tous les 10 votes.
      </p>
    </section>
  );
}
