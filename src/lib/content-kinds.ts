/** Types de contenu de Découvrir : libellés, aide, catégories et tris, en français. */
import type { InstanceEntry, ModrinthKind, SearchSort } from "@/types";

/** La recherche et les installations distinguent les catalogues, même dans un onglet commun. */
export type ContentKind = ModrinthKind | "world" | "curseforge-mod";

export type ContentTab = Exclude<ContentKind, "curseforge-mod">;
export const contentTab = (kind: ContentKind): ContentTab => kind === "curseforge-mod" ? "mod" : kind;
export const KIND_ORDER: ContentTab[] = ["mod", "shader", "resourcepack", "datapack", "world", "modpack"];

const MOD_TEXT = {
  label: "Mods",
  placeholder: "Minimap, zoom, HUD…",
  install: "Installer",
  done: "Installé",
};

/** Libellés, aide et exemples de recherche de chaque type de contenu. */
export const CONTENT_KINDS: Record<ContentKind, { label: string; hint: (minecraft: string) => string; placeholder: string; install: string; done: string }> = {
  mod: {
    ...MOD_TEXT,
    hint: (minecraft) => `Mods pour Minecraft ${minecraft}, non vérifiés par l'équipe Clover Games. Les mods de triche sont interdits sur le serveur.`,
  },
  "curseforge-mod": {
    ...MOD_TEXT,
    hint: (minecraft) => `Mods pour Minecraft ${minecraft} et le chargeur de l’instance. Certains auteurs réservent leurs téléchargements à CurseForge.`,
  },
  shader: {
    label: "Shaders",
    hint: (minecraft) => `Lumières, ombres et reflets pour Minecraft ${minecraft} : le launcher installe ce qu'il faut pour les afficher. À choisir en jeu dans Options › Vidéo › Shaders.`,
    placeholder: "Complementary, BSL…",
    install: "Installer",
    done: "Installé",
  },
  resourcepack: {
    label: "Packs de ressources",
    hint: (minecraft) => `Textures, sons et polices pour Minecraft ${minecraft}. À activer en jeu dans Options › Packs de ressources.`,
    placeholder: "Faithful, animations, PvP…",
    install: "Installer",
    done: "Installé",
  },
  datapack: {
    label: "Datapacks",
    hint: (minecraft) => `Nouvelles règles, recettes ou structures pour un monde en Minecraft ${minecraft}. Ils se chargent à sa prochaine ouverture.`,
    placeholder: "Arbres, structures, recettes…",
    install: "Installer",
    done: "Installé",
  },
  world: {
    label: "Mondes",
    hint: (minecraft) => `Cartes et mondes prêts à jouer pour Minecraft ${minecraft}, ajoutés aux mondes de l'instance. Certains auteurs ne les laissent télécharger que sur CurseForge.`,
    placeholder: "Parkour, aventure, skyblock…",
    install: "Installer",
    done: "Installé",
  },
  modpack: {
    label: "Modpacks",
    hint: () => "Des mods déjà assemblés : chaque modpack devient une nouvelle instance, avec sa version de Minecraft, ses mods et ses réglages. Il peut aussi venir d'un fichier .mrpack, ou d'un .zip exporté par CurseForge.",
    placeholder: "Fabulously Optimized, aventure…",
    install: "Créer l'instance",
    done: "Instance créée",
  },
};

/** Une installation par instance, et par monde pour un datapack. */
export const installKey = (kind: ContentKind, project: string, instance: string, world?: string | null) =>
  `${instance}:${kind}:${project}${kind === "datapack" ? `:${world}` : ""}`;

/** Mods et shaders se chargent par un loader : pas sur une instance Vanilla. */
export const needsLoader = (kind: ContentKind) => contentTab(kind) === "mod" || kind === "shader";

/** Le type peut s'installer dans `instance` ; un modpack crée la sienne. */
export const kindAllowed = (kind: ContentKind, instance: InstanceEntry | undefined) => !needsLoader(kind) || (instance !== undefined && instance.kind !== "vanilla");

const SORTS: [SearchSort, string][] = [
  ["relevance", "Pertinence"],
  ["downloads", "Téléchargements"],
  ["follows", "Abonnés"],
  ["newest", "Nouveautés"],
  ["updated", "Mis à jour"],
];

/** Tris proposés : CurseForge (mondes) n'a ni pertinence ni abonnés, la popularité les remplace. */
/**
 * Chargeurs proposés à côté du tri, envoyés comme des catégories Modrinth : les modpacks, que le
 * launcher installe sur Fabric, Forge ou NeoForge. Les mods suivent le chargeur de l'instance visée.
 */
export const LOADER_FILTERS: Partial<Record<ContentKind, [string, string][]>> = {
  modpack: [
    ["fabric", "Fabric"],
    ["forge", "Forge"],
    ["neoforge", "NeoForge"],
  ],
};

export const sortsFor = (kind: ContentKind): [SearchSort, string][] =>
  kind === "world" || kind === "curseforge-mod" ? [["relevance", "Popularité"], ...SORTS.filter(([id]) => id !== "relevance" && id !== "follows")] : SORTS;

/** Groupe de catégories : identifiant du catalogue et libellé affiché. */
export type CategoryGroup = { title: string; exclusive?: boolean; items: [string, string][] };

const MOD_CATEGORIES: [string, string][] = [
  ["adventure", "Aventure"],
  ["decoration", "Décoration"],
  ["economy", "Économie"],
  ["equipment", "Équipement"],
  ["food", "Nourriture"],
  ["game-mechanics", "Mécaniques de jeu"],
  ["worldgen", "Génération du monde"],
  ["library", "Bibliothèque"],
  ["magic", "Magie"],
  ["management", "Gestion"],
  ["minigame", "Mini-jeux"],
  ["mobs", "Créatures"],
  ["optimization", "Optimisation"],
  ["social", "Social"],
  ["storage", "Stockage"],
  ["technology", "Technologie"],
  ["transportation", "Transport"],
  ["utility", "Utilitaire"],
  ["cursed", "Insolite"],
];

/** Catégories proposées par type, dans l'ordre affiché. Les datapacks ont celles des mods. */
export const CATEGORIES: Record<ContentKind, CategoryGroup[]> = {
  mod: [{ title: "Catégories", items: MOD_CATEGORIES }],
  "curseforge-mod": [
    {
      title: "Catégories",
      items: [
        ["416", "Agriculture"],
        ["422", "Aventure et RPG"],
        ["407", "Biomes"],
        ["421", "Bibliothèques et API"],
        ["423", "Cartes et informations"],
        ["6821", "Correctifs"],
        ["411", "Créatures"],
        ["424", "Décoration"],
        ["434", "Équipement et outils"],
        ["426", "Extensions"],
        ["406", "Génération du monde"],
        ["419", "Magie"],
        ["408", "Minerais et ressources"],
        ["436", "Nourriture"],
        ["6814", "Performances"],
        ["4558", "Redstone"],
        ["420", "Stockage"],
        ["412", "Technologie"],
        ["414", "Transport"],
        ["5191", "Utilitaires et confort"],
        ["425", "Divers"],
      ],
    },
  ],
  datapack: [{ title: "Catégories", items: MOD_CATEGORIES.filter(([id]) => id !== "library" && id !== "optimization") }],
  shader: [
    {
      title: "Style",
      items: [
        ["vanilla-like", "Proche du jeu de base"],
        ["semi-realistic", "Semi-réaliste"],
        ["realistic", "Réaliste"],
        ["fantasy", "Fantaisie"],
        ["cartoon", "Cartoon"],
        ["cursed", "Insolite"],
      ],
    },
    {
      title: "Performances",
      exclusive: true,
      items: [
        ["potato", "Très léger"],
        ["low", "Léger"],
        ["medium", "Moyen"],
        ["high", "Exigeant"],
        ["screenshot", "Pour les captures"],
      ],
    },
    {
      title: "Effets",
      items: [
        ["shadows", "Ombres"],
        ["reflections", "Reflets"],
        ["colored-lighting", "Lumières colorées"],
        ["atmosphere", "Atmosphère"],
        ["foliage", "Feuillage"],
        ["bloom", "Halo lumineux"],
        ["pbr", "Matériaux PBR"],
        ["path-tracing", "Path tracing"],
      ],
    },
  ],
  resourcepack: [
    {
      title: "Style",
      items: [
        ["vanilla-like", "Proche du jeu de base"],
        ["simplistic", "Épuré"],
        ["realistic", "Réaliste"],
        ["themed", "Thématique"],
        ["combat", "PvP"],
        ["decoration", "Décoration"],
        ["tweaks", "Retouches"],
        ["utility", "Utilitaire"],
        ["modded", "Pour mods"],
        ["cursed", "Insolite"],
      ],
    },
    {
      title: "Résolution",
      exclusive: true,
      items: [
        ["8x-", "8x et moins"],
        ["16x", "16x"],
        ["32x", "32x"],
        ["48x", "48x"],
        ["64x", "64x"],
        ["128x", "128x"],
        ["256x", "256x"],
        ["512x+", "512x et plus"],
      ],
    },
    {
      title: "Contenu",
      items: [
        ["blocks", "Blocs"],
        ["items", "Objets"],
        ["entities", "Créatures"],
        ["equipment", "Équipement"],
        ["environment", "Environnement"],
        ["gui", "Interface"],
        ["fonts", "Polices"],
        ["audio", "Sons"],
        ["models", "Modèles"],
        ["core-shaders", "Shaders intégrés"],
        ["locale", "Langues"],
      ],
    },
  ],
  // Catégories CurseForge, par identifiant.
  world: [
    {
      title: "Catégories",
      items: [
        ["248", "Aventure"],
        ["253", "Survie"],
        ["249", "Création"],
        ["250", "Carte de jeu"],
        ["251", "Parkour"],
        ["252", "Énigmes"],
        ["4464", "Monde moddé"],
      ],
    },
  ],
  modpack: [
    {
      title: "Catégories",
      items: [
        ["optimization", "Optimisation"],
        ["lightweight", "Léger"],
        ["adventure", "Aventure"],
        ["quests", "Quêtes"],
        ["magic", "Magie"],
        ["technology", "Technologie"],
        ["combat", "Combat"],
        ["challenging", "Difficile"],
        ["multiplayer", "Multijoueur"],
        ["kitchen-sink", "Tout-en-un"],
      ],
    },
  ],
};
