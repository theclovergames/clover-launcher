/** Serveurs Minecraft créés et lancés depuis le launcher (`src-tauri/src/servers`). */
import type { AvailableVersion } from "@/types";

export type ServerKind = "vanilla" | "fabric" | "paper" | "forge" | "neoforge";
/** Choix du dialogue de création : un type de serveur, ou le modpack d'une instance. */
export type CreateKind = ServerKind | "modpack";
/** Tunnel playit.gg d'un serveur public et l'adresse à donner aux joueurs. */
export type ServerTunnel = { id: string; address: string };
/**
 * Accès par Internet d'un serveur public lancé : la box (UPnP), ou playit.gg quand elle n'ouvre pas
 * le port. `latencyMs` : aller-retour mesuré par playit.gg au démarrage.
 */
export type ServerRoute = { address: string | null; code: string | null; direct: boolean; latencyMs: number | null };
export type ServerEntry = {
  id: string;
  name: string;
  kind: ServerKind;
  minecraft: string;
  /** Version du loader (Fabric, Forge, NeoForge), ou build de Paper. */
  loader: string | null;
  /** Projet Modrinth du modpack installé sur le serveur. */
  modpack: string | null;
  memoryMb: number;
  public: boolean;
  tunnel: ServerTunnel | null;
  port: number;
  running: boolean;
  route: ServerRoute | null;
};
export type ServerInput = {
  name: string;
  kind: ServerKind;
  minecraft: string;
  loader: string | null;
  memoryMb: number;
  eula: boolean;
  /** Mods d'optimisation côté serveur (Fabric). */
  optimize: boolean;
  /** Instance dont le modpack Modrinth est installé sur le serveur ; type et version en viennent. */
  modpackInstance: string | null;
};
/** Étape de la création (`server-create-progress`) ; `total` vaut 0 quand elle n'est pas mesurée. */
export type ServerProgress = { step: string; done: number; total: number };
export type ServerBackup = { name: string; size: number; created: number };
export type ServerFile = { name: string; directory: boolean; size: number; modified: number };

export const SERVER_KINDS: { id: CreateKind; label: string; hint: string }[] = [
  { id: "vanilla", label: "Vanilla", hint: "Le serveur officiel de Mojang, sans rien d'autre." },
  { id: "paper", label: "Paper", hint: "Le plus rapide pour un serveur sans mods, compatible avec les plugins Bukkit et Spigot." },
  { id: "fabric", label: "Fabric", hint: "Pour des mods Fabric côté serveur, à poser dans son dossier mods." },
  { id: "forge", label: "Forge", hint: "Pour des mods Forge, à poser dans son dossier mods." },
  { id: "neoforge", label: "NeoForge", hint: "Pour des mods NeoForge, à poser dans son dossier mods." },
  { id: "modpack", label: "Modpack", hint: "La même version qu'une de tes instances de modpack Modrinth, avec ses mods côté serveur." },
];

export const MEMORY_CHOICES = [1024, 2048, 3072, 4096, 6144, 8192, 12288, 16384];

export const EULA_URL = "https://aka.ms/MinecraftEULA";
export const PLAYIT_URL = "https://playit.gg";
/** Aller-retour par playit.gg qui se sent en jeu : relais sur un autre continent. */
const SLOW_RELAY_MS = 100;

/** Explication sous l'adresse Internet d'un serveur lancé. */
export function routeNote(route: ServerRoute | null): string | null {
  if (!route) return null;
  if (route.direct) {
    return "Connexion directe par ta box, sans service extérieur. Ton adresse IP est visible des joueurs, et elle peut changer quand la box redémarre.";
  }
  const code = "Ta box n'a pas ouvert le port (UPnP) : tes amis te rejoignent avec le code d'invitation, par « Rejoindre un ami » dans leur launcher. La partie passe d'une box à l'autre, par un relais seulement quand elles ne se trouvent pas.";
  if (!route.address) return code;
  if (route.latencyMs != null && route.latencyMs > SLOW_RELAY_MS) {
    return `${code} L'adresse playit.gg, pour les joueurs sans le launcher, passe par un serveur lointain (${route.latencyMs} ms) : la partie peut y ramer.`;
  }
  return `${code} L'adresse playit.gg sert aux joueurs sans le launcher.`;
}

const numeric = (id: string) => id.split(".").map(Number);
const before = (id: string, [major, minor]: number[]) => {
  const [a, b] = numeric(id);
  return a < major || (a === major && b < minor);
};

/**
 * Versions proposées pour un serveur : les versions publiées, sans snapshots ni Alpha et Bêta.
 * Seul Paper descend sous la 1.17 : les autres serveurs restent exposés à Log4Shell
 * (`servers/mod.rs`), Paper a corrigé ses anciens builds. NeoForge commence à la 1.20.2.
 */
export const serverVersions = (versions: AvailableVersion[], kind: ServerKind) =>
  versions
    .filter((version) => /^\d+\.\d+(\.\d+)?$/.test(version.id))
    .filter((version) => kind === "paper" || !before(version.id, [1, 17]))
    .filter((version) => kind !== "neoforge" || !(before(version.id, [1, 20]) || version.id === "1.20" || version.id === "1.20.1"))
    .map((version) => version.id);

/** Adresse depuis cette machine, port omis quand c'est celui par défaut. */
export const localAddress = (server: Pick<ServerEntry, "port">) => (server.port === 25565 ? "localhost" : `localhost:${server.port}`);

/** Propriétés courantes, nommées dans l'éditeur ; les autres gardent leur clé. */
export const PROPERTY_LABELS: Record<string, string> = {
  motd: "Message de la liste des serveurs",
  "max-players": "Joueurs maximum",
  gamemode: "Mode de jeu",
  difficulty: "Difficulté",
  hardcore: "Hardcore",
  pvp: "Combat entre joueurs",
  "white-list": "Liste blanche",
  "online-mode": "Comptes Minecraft vérifiés",
  "server-port": "Port",
  "view-distance": "Distance d'affichage",
  "simulation-distance": "Distance de simulation",
  "spawn-protection": "Protection du point d'apparition",
  "level-seed": "Graine du monde",
  "allow-flight": "Vol autorisé",
};

/** Propriétés nommées d'abord, dans l'ordre de `PROPERTY_LABELS`, puis les autres par clé. */
export function sortProperties(entries: [string, string][]): [string, string][] {
  const known = Object.keys(PROPERTY_LABELS);
  const rank = (key: string) => (known.includes(key) ? known.indexOf(key) : known.length);
  return [...entries].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}
