import type { ModInfo, PersonalMod } from "../types";
import { fold } from "./utils.ts";

type Mod = ModInfo | PersonalMod;
export const MOD_FILTERS = {
  all: "Tous les états",
  enabled: "Activés",
  disabled: "Désactivés",
  unavailable: "Indisponibles",
  update: "À mettre à jour",
} as const;
export type ModFilter = keyof typeof MOD_FILTERS;

export function modState(mod: Mod): "enabled" | "disabled" | "unavailable" {
  const available = "available" in mod ? mod.available : mod.status.kind === "ok";
  if (!available) return "unavailable";
  return mod.enabled ? "enabled" : "disabled";
}

export function hasModUpdate(mod: Mod): boolean {
  return "status" in mod && (mod.status.kind === "update" || mod.newer !== null);
}

/** Un nom, un identifiant ou un nom de fichier suffit, même sans les accents. */
export function filterMods<T extends Mod>(mods: T[], query: string, filter: ModFilter): T[] {
  const search = fold(query.trim());
  return mods.filter((mod) => {
    const matchesState = filter === "all" || (filter === "update" ? hasModUpdate(mod) : modState(mod) === filter);
    if (!matchesState || !search) return matchesState;
    const identifiers = "filename" in mod ? [mod.name, mod.id, mod.filename, mod.projectId] : [mod.name, mod.id];
    return identifiers.some((value) => value && fold(value).includes(search));
  });
}

const STATE_TEXT = { enabled: "activé", disabled: "désactivé", unavailable: "indisponible" };

/** Sélection affichée dans le launcher, y compris les mods désactivés et leur état de mise à jour. */
export function formatModList(game: string, catalogue: ModInfo[], personal: PersonalMod[]): string {
  const sections = [game];
  const group = (title: string, mods: Mod[]) => {
    if (!mods.length) return;
    const lines = mods.map((mod) => {
      const state = STATE_TEXT[modState(mod)];
      const update = hasModUpdate(mod) ? ", mise à jour disponible" : "";
      return `- ${mod.name}${mod.version ? ` (${mod.version})` : ""} — ${state}${update}`;
    });
    sections.push([title, ...lines].join("\n"));
  };
  group("Catalogue Clover", catalogue);
  group("Mods personnels", personal);
  return sections.join("\n\n");
}
