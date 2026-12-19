import type { PlayerStats } from "../types";

/** Le grade en jeu est prioritaire sur celui du site, y compris sur la carte à partager. */
export function rankLabel(data: Pick<PlayerStats, "rank" | "grade"> | null): string | null {
  return data?.rank?.label.trim() || data?.grade?.label.trim() || null;
}
