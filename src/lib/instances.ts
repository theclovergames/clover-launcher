import { Anvil, Box, Clover, Hammer, Layers } from "lucide-react";

import type { InstanceEntry, InstanceInput, InstanceKind, PlayState } from "@/types";

export const KINDS: Record<InstanceKind, { label: string; hint: string; Icon: typeof Box }> = {
  clover: { label: "Clover", hint: "Version et mods du serveur, toujours à jour", Icon: Clover },
  vanilla: { label: "Vanilla", hint: "Minecraft sans mods", Icon: Box },
  fabric: { label: "Fabric", hint: "Mods légers et vite à jour : Sodium, Iris…", Icon: Layers },
  forge: { label: "Forge", hint: "Mods Forge, des plus anciens aux plus récents", Icon: Anvil },
  neoforge: { label: "NeoForge", hint: "Mods NeoForge, la suite de Forge depuis 1.20", Icon: Hammer },
};

/** Le client Clover personnel utilise le lancement Vanilla avec le mod intégré. */
export function instanceType(entry: Pick<InstanceInput, "kind" | "cloverMod">): InstanceKind {
  return entry.kind === "vanilla" && entry.cloverMod ? "clover" : entry.kind;
}

/** Le type Clover de Rust suit toujours le manifeste. Une autre version doit rester personnelle. */
export function resolveInstanceInput(input: InstanceInput, release: boolean, serverVersion: string | null): InstanceInput | null {
  if (input.kind !== "clover") return { ...input, cloverMod: release && !!input.cloverMod };
  if (!release || !input.minecraft) return null;
  if (input.minecraft === serverVersion) return { ...input, minecraft: null, loader: null, cloverMod: false };
  return { ...input, kind: "vanilla", loader: null, cloverMod: true };
}

/** Instance personnelle avec son loader (Fabric, Forge ou NeoForge) : ses mods sont ceux du joueur. */
export const ownLoader = (kind: InstanceKind | undefined): kind is "fabric" | "forge" | "neoforge" => kind === "fabric" || kind === "forge" || kind === "neoforge";

export const gameActive = (play: PlayState) => play.kind === "installing" || play.kind === "running";

/** Loader qui charge les mods d'une instance : Fabric pour Clover, aucun pour Vanilla. */
export const modLoader = (kind: InstanceKind): string | null => (ownLoader(kind) ? KINDS[kind].label : kind === "clover" ? "Fabric" : null);

/** Loader et sa version : « Fabric 0.19.5 », Clover compris ; sinon le type affiché. */
export const loaderSummary = (entry: InstanceEntry): string =>
  entry.loader ? `${modLoader(entry.kind) ?? KINDS[entry.kind].label} ${entry.loader}` : KINDS[instanceType(entry)].label;

/** Ligne de détail : « 1.21.11 · Fabric 0.19.5 ». */
export function instanceSummary(entry: InstanceEntry): string {
  return `${entry.minecraft ?? "…"} · ${loaderSummary(entry)}`;
}

/** Instance faite pour Clover Games (version et mods du serveur) ; les cartes des modes la lancent toujours. */
export const forClover = (entry: InstanceEntry) => entry.kind === "clover";
