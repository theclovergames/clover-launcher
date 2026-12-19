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
  const friends = "Tes amis le voient dans leur liste d'amis du launcher et le rejoignent en un clic ; le code d'invitation sert aux autres, par « Rejoindre un ami ».";
  if (route.direct) {
    return `${friends} L'adresse passe directement par ta box, sans service extérieur : ton adresse IP est visible des joueurs, et elle peut changer quand la box redémarre.`;
  }
  const code = `Ta box n'a pas ouvert le port (UPnP). ${friends} La partie passe d'une box à l'autre, par un relais seulement quand elles ne se trouvent pas.`;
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

/** Extensions ouvertes dans l'éditeur du launcher ; les autres fichiers vont à l'application du système. */
const TEXT_EXTENSIONS: Record<string, EditorLanguage> = {
  properties: "properties", cfg: "properties", conf: "properties", ini: "properties",
  yml: "yaml", yaml: "yaml",
  json: "json", json5: "json", mcmeta: "json",
  toml: "toml",
  sh: "shell", bat: "batch", cmd: "batch",
  js: "javascript",
  txt: "plain", log: "plain", md: "plain", csv: "plain", snbt: "plain", sk: "plain",
};
export type EditorLanguage = "properties" | "yaml" | "json" | "toml" | "shell" | "batch" | "javascript" | "plain";

/** Langage de l'éditeur pour ce nom de fichier, `null` s'il ne s'ouvre pas dans le launcher. */
export function editorLanguage(name: string): EditorLanguage | null {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? (TEXT_EXTENSIONS[name.slice(dot + 1).toLowerCase()] ?? null) : null;
}

const PLAYER = "@player";
/** Commandes de la console (vanilla et Paper) et choix de leurs premiers arguments ; `@player` : joueurs en ligne. */
const COMMANDS: Record<string, string[][]> = {
  advancement: [["grant", "revoke"], [PLAYER]],
  ban: [[PLAYER]],
  "ban-ip": [],
  banlist: [["ips", "players"]],
  clear: [[PLAYER]],
  datapack: [["list", "enable", "disable"]],
  defaultgamemode: [["survival", "creative", "adventure", "spectator"]],
  deop: [[PLAYER]],
  difficulty: [["peaceful", "easy", "normal", "hard"]],
  effect: [["give", "clear"], [PLAYER]],
  enchant: [[PLAYER]],
  execute: [["as", "at", "if", "unless", "in", "positioned", "run"]],
  experience: [["add", "set", "query"], [PLAYER]],
  fill: [],
  gamemode: [["survival", "creative", "adventure", "spectator"], [PLAYER]],
  gamerule: [["keepInventory", "doDaylightCycle", "doWeatherCycle", "doMobSpawning", "doFireTick", "mobGriefing", "playersSleepingPercentage", "randomTickSpeed", "showDeathMessages", "spawnRadius"], ["true", "false"]],
  give: [[PLAYER]],
  help: [],
  kick: [[PLAYER]],
  kill: [[PLAYER]],
  list: [],
  locate: [["structure", "biome", "poi"]],
  me: [],
  msg: [[PLAYER]],
  op: [[PLAYER]],
  pardon: [],
  "pardon-ip": [],
  particle: [],
  playsound: [],
  plugins: [],
  reload: [],
  "save-all": [["flush"]],
  "save-off": [],
  "save-on": [],
  say: [],
  scoreboard: [["objectives", "players"]],
  seed: [],
  setblock: [],
  setworldspawn: [],
  spawnpoint: [[PLAYER]],
  spectate: [],
  spreadplayers: [],
  stop: [],
  summon: [],
  tag: [[PLAYER], ["add", "remove", "list"]],
  team: [["add", "remove", "join", "leave", "list", "modify", "empty"]],
  teleport: [[PLAYER], [PLAYER]],
  tell: [[PLAYER]],
  tellraw: [[PLAYER]],
  tick: [["query", "rate", "freeze", "unfreeze", "step", "sprint"]],
  time: [["set", "add", "query"], ["day", "noon", "night", "midnight"]],
  title: [[PLAYER], ["title", "subtitle", "actionbar", "clear", "reset", "times"]],
  tp: [[PLAYER], [PLAYER]],
  tps: [],
  transfer: [],
  version: [],
  weather: [["clear", "rain", "thunder"]],
  whitelist: [["on", "off", "list", "add", "remove", "reload"], [PLAYER]],
  worldborder: [["set", "add", "center", "get", "damage", "warning"]],
  xp: [["add", "set", "query"], [PLAYER]],
};

/** Complétions du dernier mot tapé, chacune en ligne de commande entière (Tab les fait défiler). */
export function commandCompletions(input: string, players: string[]): string[] {
  const words = input.trimStart().split(" ");
  const last = words[words.length - 1];
  const slash = words.length === 1 && last.startsWith("/") ? "/" : "";
  const typed = last.slice(slash.length).toLowerCase();
  const command = words[0].replace(/^\//, "").toLowerCase();
  const choices = words.length === 1 ? Object.keys(COMMANDS) : (COMMANDS[command]?.[words.length - 2] ?? []).flatMap((choice) => (choice === PLAYER ? players : [choice]));
  return choices
    .filter((choice) => choice.toLowerCase().startsWith(typed) && choice.toLowerCase() !== typed)
    .map((choice) => [...words.slice(0, -1), slash + choice].join(" "));
}

/** Joueurs connectés d'après les messages de la console (`… joined the game` / `… left the game`). */
export function onlinePlayers(messages: string[]): string[] {
  const online = new Set<string>();
  for (const message of messages) {
    const event = /^(\w{1,16}) (joined|left) the game$/.exec(message.trim());
    if (event) event[2] === "joined" ? online.add(event[1]) : online.delete(event[1]);
  }
  return [...online];
}
