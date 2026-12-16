/** Cape possédée par le compte, telle que renvoyée par Mojang. */
export type CapeInfo = { id: string; name: string; url: string; active: boolean };

/** Profil Minecraft du compte actif (le jeton reste côté Rust). */
export type Profile = {
  uuid: string;
  name: string;
  skin?: { url: string; model: SkinModel } | null;
  capes?: CapeInfo[];
};

export type InstallPhase = "java" | "libraries" | "loader" | "assets" | "mods";

/** Avancement émis par le cœur Rust (évènement `install-progress`). */
export type Progress = { phase: InstallPhase; done: number; total: number };

/** État du bouton Jouer d'une instance. Plusieurs instances jouent en même temps. */
export type PlayState =
  /** `busy` : une autre instance est en cours de lancement. */
  | { kind: "ready"; error?: string; busy?: boolean }
  | { kind: "installing"; progress?: Progress }
  /** `closing` : fermeture demandée ; `slow`, le jeu ne s'est pas fermé après un délai. */
  | { kind: "running"; closing?: "asked" | "slow" };

/** Fin d'une partie (évènement `game-exited`). */
export type GameExited = { instance: string; code: number | null };

/**
 * `players` : nombre en jeu, `null` si le serveur du mode ne répond pas, `undefined` si on ne le
 * sait pas (site injoignable, ou dernier relevé trop ancien).
 */
export type ModeStatus = {
  id: string;
  name: string;
  icon: string | null;
  players?: number | null;
  /** Le manifeste donne une adresse qui connecte directement à ce mode. */
  quickPlay?: boolean;
  /** Annoncé mais pas encore ouvert : carte grisée « En développement ». */
  soon?: boolean;
};

/** Serveur hors Clover Games déjà rejoint en jeu (journal Quick Play de Minecraft). */
export type RecentServer = { address: string; name: string };

export type NewsItem = {
  title: string;
  excerpt: string;
  /** Catégorie du blog (« Annonce », « Mise à jour »…). */
  category?: string | null;
  /** Article lisible dans le launcher ; absent : il s'ouvre sur le site. */
  slug?: string | null;
  image: string | null;
  url: string;
  publishedAt: string;
};

/** Annonce officielle de Minecraft (en anglais, ou traduite par le site si une clé DeepL est configurée). */
export type MinecraftNewsItem = {
  id: string;
  kind: "release" | "snapshot" | "news";
  title: string;
  summary: string;
  image: string | null;
  /** Article sur minecraft.net (en anglais) ; `null` pour une note de version lue dans le launcher. */
  url: string | null;
  publishedAt: string;
  readable: boolean;
};

/** Page Actualités ; `null` : le site n'a pas répondu pour cette source. */
export type NewsPage = {
  blog: NewsItem[] | null;
  changelog: ChangelogItem[] | null;
  /** `translated: false` : annonces en anglais, comme Mojang les publie. */
  minecraft: { translated: boolean; items: MinecraftNewsItem[] } | null;
};

export type BlogArticle = { slug: string; title: string; category: string | null; image: string | null; author: string | null; publishedAt: string; url: string; html: string };

export type ChangelogItem = {
  slug: string;
  title: string;
  excerpt: string;
  version: string | null;
  category: "launcher" | "site" | "minecraft";
  image: string | null;
  url: string;
  publishedAt: string;
};

export type ChangelogArticle = ChangelogItem & { author: string | null; html: string };

export type MinecraftArticle = { id: string; title: string; html: string; publishedAt: string; image: string | null };

export type ModCategory = "performance" | "visual" | "comfort";

export type ModInfo = {
  id: string;
  name: string;
  description: string;
  category: ModCategory | "client";
  version: string | null;
  /** Logo du mod, ou `null` (case vide). */
  icon: string | null;
  available: boolean;
  enabled: boolean;
};

export type Tab = "home" | "news" | "instances" | "discover" | "skins" | "console" | "settings" | "profile" | "messages" | "leaderboard" | "shop" | "player" | "servers";

export type InstanceKind = "clover" | "vanilla" | "fabric" | "forge" | "neoforge";
export type Instance = {
  id: string; name: string; kind: InstanceKind;
  minecraft: string | null; loader: string | null;
  separate: boolean; memoryMb: number | null;
  cloverMod?: boolean;
  /** Arguments Java ajoutés à ceux du launcher pour cette instance. */
  javaArgs?: string | null;
  /** Arguments Java optimisés ; `null` : comme les paramètres du launcher. */
  optimizedJava?: boolean | null;
  enabledMods: string[] | null; disabledMods: string[]; lastPlayed: number | null;
  /** Épinglée en haut de la liste (clic droit). */
  pinned?: boolean;
  /** Projet Modrinth du modpack dont l'instance a été créée ; absent pour un pack importé d'un fichier. */
  modpack?: string | null;
};
/** `icon` : logo du modpack dont l'instance vient, en adresse `data:`. */
export type InstanceEntry = Instance & { gameDir: string; installed: boolean; icon?: string | null; cloverModAvailable?: boolean };
export type InstanceInput = Pick<Instance, "name" | "kind" | "minecraft" | "loader" | "separate" | "memoryMb" | "cloverMod">;
export type AvailableVersion = { id: string; snapshot: boolean; released: string; release?: boolean };
/** Partie terminée (`history.rs`) : début en secondes Unix, code de sortie `null` si le jeu a été tué. */
export type PlaySession = { instance: string; started: number; seconds: number; code: number | null; servers: string[] };
export type ContentFolder = "saves" | "datapacks" | "resourcepacks" | "shaderpacks" | "screenshots";
/** Monde, pack ou capture ; `image` est une adresse affichable (icône du monde, capture). */
/**
 * Élément d'un onglet d'instance. Pour un pack (ressources, shader, datapack) : `title` et `icon` du
 * projet Modrinth s'il y est publié, sinon logo `pack.png` du pack ; `world` : monde d'un datapack.
 */
/** Fiche d'un monde, lue dans son `level.dat`. */
export type WorldInfo = {
  /** Nom donné en jeu, qui peut différer de celui du dossier. */
  name: string | null;
  mode: "survival" | "creative" | "adventure" | "spectator" | null;
  hardcore: boolean;
  difficulty: "peaceful" | "easy" | "normal" | "hard" | null;
  commands: boolean;
  /** Version du jeu de la dernière partie. */
  version: string | null;
  lastPlayed: number | null;
  datapacks: number;
  /** Graine de génération, en texte (64 bits) ; absente si le monde ne la donne pas. */
  seed: string | null;
};

export type ContentEntry = {
  name: string;
  title: string | null;
  /** Projet Modrinth du pack, s'il y est publié. */
  projectId: string | null;
  icon: string | null;
  world: string | null;
  /** Pack chargé par le jeu ; toujours vrai pour les mondes et captures. */
  enabled: boolean;
  size: number;
  modified: number | null;
  image: string | null;
  /** Mondes seulement. */
  level?: WorldInfo | null;
};

/** Version du launcher plus récente sur le CDN (updater Tauri). */
export type LauncherUpdate = { version: string };

export type LogLevel = "info" | "warn" | "error";

/**
 * Entrée de la sortie du jeu (évènement log4j, ou ligne brute sans heure ni fil). `id` croît
 * d'une partie à l'autre et sert de curseur.
 */
export type LogEntry = {
  id: number;
  time: number | null;
  /** Heure écrite dans un ancien journal (`12:34:56`), quand `time` manque. */
  clock?: string;
  level: LogLevel;
  thread: string | null;
  logger: string | null;
  message: string;
  throwable: string | null;
};

/** Ancien journal d'une instance (`logs/`) ou rapport de plantage (`crash-reports/`). */
export type GameLogFile = { folder: "logs" | "crashReports"; name: string; size: number; modified: number | null };

/** Entrées après un curseur ; `session` change à chaque lancement du jeu. */
export type ConsoleSnapshot = { session: number; running: boolean; entries: LogEntry[] };

/** Bras « classiques » (4 px) ou « fins » (3 px), comme dans Minecraft. */
export type SkinModel = "classic" | "slim";

/** Cape possédée par le compte Minecraft. */
export type Cape = { id: string; name: string; texture: string };

/** Apparence du compte actif : texture du skin, forme des bras, cape portée. */
export type SkinLook = { texture: string; model: SkinModel; cape: Cape | null };

export type SavedSkin = { id: string; name: string; texture: string; model: SkinModel };

/** Tris de la Découverte, ceux de laby.net. */
export type SkinOrder = "trending_24h" | "trending_7d" | "trending_30d" | "most_used" | "latest";

/** Étiquette de laby.net : `name` anglais pour la recherche, `label` en français si traduit. */
export type SkinTag = { name: string; label: string; count: number; emoji: string | null };

/** Skin de la communauté (laby.net) ; `uses` : comptes vus avec ce skin. */
export type CommunitySkin = { hash: string; texture: string; model: SkinModel; uses: number };

/** Cape officielle (capes.me) ; `hashes` reconnaît une cape du compte, `owners` : comptes recensés. */
export type CatalogueCape = { id: string; title: string; texture: string; hashes: string[]; labyId: string | null; owners: number };

/** Joueurs vus avec une cape par laby.net : `count` au total, quelques pseudos. */
export type CapeWearers = { count: number; players: { name: string; uuid: string }[] };

/** Skin et cape actuels d'un joueur, lus chez Mojang ; `texture` absent : skin par défaut. */
export type PlayerLook = { name: string; uuid: string; texture: string | null; model: SkinModel; cape: string | null };

/**
 * Ce qu'on peut reprendre d'une instance d'un autre launcher. `options` comprend les réglages des mods
 * (`config/`) ; `mods` active les équivalents du catalogue, `personalMods` copie les autres dans « Mes mods ».
 */
export type ImportItem = "options" | "servers" | "resourcePacks" | "shaderPacks" | "screenshots" | "worlds" | "mods" | "personalMods";

/** Contenu d'une installation, ou ce qu'un import en a copié. */
export type ImportContent = { options: boolean; servers: number; resourcePacks: number; shaderPacks: number; screenshots: number; worlds: number };

/** Instance trouvée dans un autre launcher (officiel, Modrinth App, Prism, CurseForge…). */
export type DetectedInstance = {
  id: string;
  launcher: string;
  name: string;
  /** `null` quand l'autre launcher ne l'indique pas sans ouvrir ses données de compte. */
  minecraft: string | null;
  /** `null` pour une instance sans mods (vanilla) ou un loader inconnu. */
  loader: string | null;
  path: string;
  content: ImportContent;
  /** Version du loader dans l'autre launcher : reprise par une nouvelle instance si elle est encore publiée. */
  loaderVersion: string | null;
  /** Mods du catalogue Clover reconnus par leur empreinte, pas encore activés. */
  catalogueMods: { id: string; name: string }[];
  /** Mods faits pour le loader de l'installation, catalogue compris : ceux d'une nouvelle instance créée par l'import. */
  loaderMods: string[];
  /** Autres mods Fabric (noms de fichiers) : copiés dans « Mes mods » si le joueur le demande. */
  personalMods: string[];
  /** Mods d'un autre loader que Fabric : pas repris dans l'instance Clover Games. */
  otherMods: string[];
  /** Logo du modpack (adresse `data:` ou image publiée), repris par l'instance créée. */
  icon: string | null;
};

/** Avancement de la recherche (évènements `import-scan`) : installations annoncées, puis mods envoyés à Modrinth. */
export type ImportScan = { found: { launcher: string; name: string; mods: number }[]; identifying: number | null };

/** Résultat d'un import : éléments copiés, mods ajoutés à « Mes mods », et ce qui était déjà chez Clover. */
export type ImportResult = ImportContent & {
  mods: number;
  /** Dépendances obligatoires des mods copiés, téléchargées depuis Modrinth. */
  dependencies: number;
  /** Dépendances sans version pour Minecraft du serveur. */
  missingDependencies: number;
  /** Modrinth injoignable : dépendances non vérifiées. */
  dependenciesUnchecked: boolean;
  kept: number;
};

export type ModDependencyIssue = {
  name: string;
  projectId: string;
  versionId: string | null;
  reason: "missing" | "disabled" | "incompatible" | "differentVersion";
  action: { kind: "install" } | { kind: "enablePersonal" | "enableCatalogue"; id: string } | null;
};

/**
 * Mod ajouté par le joueur (fichier .jar ou import depuis un autre launcher), hors catalogue.
 * L'état est lu dans `fabric.mod.json` et, pour les mises à jour, sur Modrinth par empreinte.
 */
export type PersonalMod = {
  id: string;
  name: string;
  /** Logo Modrinth, ou celui du .jar (adresse `data:`), sinon `null`. */
  icon: string | null;
  version: string | null;
  filename: string;
  /** « Importé de Prism Launcher · PvP 1.21 », ou `null` pour un fichier ajouté à la main. */
  source: string | null;
  /** Projet Modrinth du fichier, s'il y est publié. */
  projectId: string | null;
  enabled: boolean;
  /** Version plus récente sur Modrinth pour l'instance, pour un mod qui se charge déjà. */
  newer: string | null;
  dependencyIssues?: ModDependencyIssue[];
  canRollback?: boolean;
  status:
    | { kind: "ok" }
    | { kind: "update"; builtFor: string; version: string }
    | { kind: "outdated"; builtFor: string }
    | { kind: "loader"; loader: string };
};

/** Types de projets cherchés sur Modrinth ; un modpack devient une nouvelle instance. */
export type ModrinthKind = "mod" | "resourcepack" | "shader" | "datapack" | "modpack";

/** Projet trouvé par la recherche Modrinth, pour la version de l'instance. */
export type ModrinthHit = {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  authorId?: string | null;
  iconUrl: string | null;
  downloads: number;
  /** Chargeurs du projet : « fabric », « forge », « neoforge », « quilt », « iris », « optifine ». */
  loaders?: string[];
  /** Déjà fourni par les mods Clover activés, dépendances comprises. */
  providedByClover?: boolean;
  /** Page où le télécharger soi-même : le launcher n'a pas le droit de l'installer (monde CurseForge). */
  external?: string | null;
  /** Taille du fichier, quand la recherche la donne (mondes). */
  size?: number | null;
};

export type ModrinthPage = { hits: ModrinthHit[]; totalHits: number };
export type CreatorSource = "modrinth" | "curseforge";
export type CreatorRef = { source: CreatorSource; id: string; name: string; avatarUrl?: string | null; organization?: true };
export type CreatorKind = ModrinthKind | "world";
export type CreatorProject = { kinds: CreatorKind[]; hit: ModrinthHit };
export type ProjectMember = { id: string | null; name: string; avatarUrl: string | null; role: string | null };
/** Version d'un modpack que le launcher sait installer, de la plus récente à la plus ancienne. */
export type ModpackVersion = { id: string; name: string; number: string; loaders: string[]; gameVersions: string[]; release: boolean; published: string };
export type ModpackLoader = "fabric" | "forge" | "neoforge";
export type ModpackSelection = { loader: ModpackLoader; version: string };
/** Mise à jour du modpack d'une instance : numéro installé, puis identifiant et numéro de la version proposée. */
export type ModpackUpdate = { installed: string; id: string; number: string };
/** Ordre des résultats de recherche ; sans texte, « relevance » classe par téléchargements. */
export type SearchSort = "relevance" | "downloads" | "follows" | "newest" | "updated";
/** Catégories Modrinth (« worldgen », « 16x »), toutes exigées à la fois. */
/** `version` : modpacks seulement, version de Minecraft exigée (celle de la nouvelle instance voulue). */
export type SearchFilters = { sort: SearchSort; categories: string[]; version?: string };
/** Modpack importé depuis un fichier : l'instance créée, et les fichiers du pack à télécharger à la main sur CurseForge. */
export type ImportedModpack = { instance: string; missing: { name: string; url: string }[] };

/** Partie demandée par un raccourci du bureau (`instance`) ou un lien `clover://play/<mode>` (`mode`). */
export type LaunchRequest = { kind: "instance" | "mode"; id: string };

/** Ce que l'export `.mrpack` ajoute aux mods de l'instance. */
export type ExportParts = { config: boolean; resourcePacks: boolean; shaderPacks: boolean; options: boolean };

/** Modpack exporté : `listed` fichiers téléchargés depuis Modrinth à l'import, `included` dans l'archive. */
export type ExportedModpack = { path: string; listed: number; included: number };

/** Page Modrinth d'un mod. Galerie : images mises en avant d'abord ; `url` est une miniature. */
export type ModrinthProject = {
  id: string;
  slug: string;
  title: string;
  description: string;
  /** Description complète, en HTML déjà nettoyé côté Rust. */
  descriptionHtml: string;
  iconUrl: string | null;
  /** Chargeurs pris en charge ; absents pour un monde CurseForge. */
  loaders?: string[];
  /** Versions de Minecraft prises en charge, de la plus ancienne à la plus récente. */
  gameVersions?: string[];
  author: string | null;
  authorId?: string | null;
  members?: ProjectMember[];
  organization?: { id: string; name: string; iconUrl: string | null } | null;
  downloads: number;
  license: { id: string; name: string } | null;
  updated: string;
  sourceUrl: string | null;
  issuesUrl: string | null;
  wikiUrl: string | null;
  discordUrl: string | null;
  gallery: { url: string; rawUrl: string | null; title: string | null }[];
  /** Page hors de Modrinth (monde CurseForge) ; absente : sa page Modrinth. */
  pageUrl?: string | null;
};

export type NotificationKind = "level" | "achievement" | "purchase" | "reward" | "vote" | "announcement" | "ranking" | "account";

/** Notification du site (table `notifications`) ou évènement du jeu (niveau, récompense…). */
export type LauncherNotification = {
  id: string;
  kind: NotificationKind;
  source: "site" | "game";
  title: string;
  message: string;
  /** Ouvert au clic (page du site), ou `null`. */
  url: string | null;
  createdAt: string;
  read: boolean;
};

/** Chiffres d'un mode, tels que le site les calcule (`siteweb/src/lib/player-stats.ts`). */
export type BedWarsStats = { matches: number; wins: number; losses: number; kills: number; finalKills: number; deaths: number; beds: number; stars: number; leaguePoints: number | null };
export type PracticeStats = { rating: number | null; peakRating: number | null; wins: number; losses: number; kills: number; deaths: number };
export type ArenaStats = { kills: number; deaths: number; assists: number; bestStreak: number; bounties: number };
export type ModeStats =
  | { id: "bedwars"; rank: number | null; stats: BedWarsStats }
  | { id: "practice"; rank: number | null; stats: PracticeStats }
  | { id: "skypvp" | "pvpsoup"; rank: number | null; stats: ArenaStats };

/** Récompenses du launcher du compte actif : cadeau de bienvenue, puis série de jours joués (une clef tous les `keyEvery` jours). */
export type LauncherRewards = { welcome: { received: boolean; vip: boolean }; today: { received: boolean; streak: number }; keyEvery: number };

/** Statistiques Clover Games du compte actif ; chaque bloc vaut `null` si sa source est indisponible. */
export type PlayerStats = {
  linked: boolean;
  grade: { label: string; color: string } | null;
  /** Grade en jeu : groupe LuckPerms principal (sans accent) et son libellé. */
  rank: { id: string; label: string } | null;
  level: { level: number; totalXp: number; into: number; needed: number; rank: number | null } | null;
  /** Pièces, gagnées en jeu. */
  coins: number | null;
  /** Crédits, achetés en euros. */
  credits: number | null;
  votes: { total: number; month: number } | null;
  streak: { current: number; best: number } | null;
  /** Dates en millisecondes ; `online` : serveur où il joue en ce moment. */
  presence: { firstSeen: number | null; lastSeen: number | null; lastServer: string | null; online: string | null } | null;
  /** Secondes actives (hors AFK) ; `servers` du plus joué au moins joué. */
  playtime: { total: number; longest: number; joins: number; servers: { id: string; seconds: number }[] } | null;
  modes: ModeStats[] | null;
  achievements: { unlocked: number; total: number; points: number; recent: { name: string; icon: string; description: string; unlockedAt: string }[] } | null;
  /** Amis, favoris puis en ligne d'abord ; serveur et dernière connexion selon leurs réglages. */
  friends: Friend[] | null;
};

export type Friend = {
  uuid: string;
  name: string;
  favorite: boolean;
  online: boolean;
  server: string | null;
  /** Millisecondes. */
  lastSeen: number | null;
  status: string | null;
  canJoin: boolean;
  /** Statut choisi dans son launcher ; absent launcher fermé (ou invisible, ou site plus ancien). */
  availability?: Exclude<Availability, "invisible"> | null;
  /** Serveur ou monde qu'il ouvre aux amis en pair à pair ; rejoint par son code, sans le taper. */
  hosting?: FriendHosting | null;
};

export type FriendHosting = { code: string; name: string; minecraft: string; world: boolean };

/** Statut choisi dans Messages, vu des amis (sauf « invisible », vu hors ligne). */
export type Availability = "online" | "busy" | "away" | "invisible";

// ── Messages entre amis (`/api/launcher/messages`, filtrés par le cœur Rust) ──

/** Ami d'une conversation : celui du Profil, sans favori. Un ancien ami garde sa conversation. */
export type ChatFriend = Omit<Friend, "favorite">;
export type MessageKind = "text" | "gif";
/** Où le message a été écrit : en jeu (`/msg`), dans le launcher ou sur le site. */
export type MessageSource = "game" | "launcher" | "site";
/** Dernier message d'une conversation, ou message cité par une réponse. Dates en millisecondes. */
export type MessagePreview = { id: number; fromMe: boolean; kind: MessageKind; preview: string; at: number; deleted: boolean };
/** GIF de Giphy, hébergé sur `media*.giphy.com` (vérifié par le cœur Rust). */
export type MessageGif = { id: string; url: string; width: number; height: number };
/** Réaction de chacun des deux amis (un émoji), `null` sans réaction. */
export type MessageReactions = { mine: string | null; theirs: string | null };
export type ChatMessage = {
  id: number;
  fromMe: boolean;
  kind: MessageKind;
  /** Texte, ou titre d'un GIF (peut être vide). */
  body: string;
  /** `null` pour un texte, ou un GIF qui ne peut pas s'afficher. */
  gif: MessageGif | null;
  replyTo: MessagePreview | null;
  source: MessageSource;
  at: number;
  editedAt: number | null;
  /** Supprimé pour tous : la place reste, sans contenu. */
  deleted: boolean;
  reactions: MessageReactions;
};
/** `isFriend` : ami actuel, qu'on peut retirer (faux pour un ancien ami). */
export type Conversation = { friend: ChatFriend; last: MessagePreview | null; unread: number; archived: boolean; muted: boolean; canWrite: boolean; isFriend: boolean };
/** Demande d'ami en attente ; dates en millisecondes, elle expire d'elle-même à `expiresAt`. */
export type FriendRequest = { uuid: string; name: string; at: number; expiresAt: number };
/**
 * `now` : heure du site ; `gifs` : recherche de GIF disponible ; `requests` : demandes d'amis en attente ;
 * `me` : statut choisi enregistré par le site (launcher, site ou jeu), `null` d'un site qui ne le garde pas encore.
 */
export type Inbox = {
  now: number;
  unread: number;
  gifs: boolean;
  conversations: Conversation[];
  requests: { incoming: FriendRequest[]; outgoing: FriendRequest[] };
  me: { availability: Availability; until: number | null } | null;
  /** Groupes d'amis, vides d'un site antérieur aux groupes. */
  groups: Group[];
};
/** Membre d'un groupe d'amis, propriétaire compris. */
export type GroupMember = { uuid: string; name: string };
/** Dernier message d'un groupe : l'aperçu d'une conversation, avec le pseudo de son auteur (vide s'il est illisible). */
export type GroupPreview = MessagePreview & { senderName: string };
/** Groupe d'amis (3 à 10 membres) ; `members` par ordre d'arrivée ; dates en millisecondes. */
export type Group = { id: number; name: string; ownerUuid: string; members: GroupMember[]; last: GroupPreview | null; unread: number; muted: boolean; updatedAt: number };
/** Message d'un groupe : celui d'une conversation (sans réponse, modification ni réaction), et son auteur. */
export type GroupMessage = ChatMessage & { sender: GroupMember };
/** Les 50 derniers messages d'un groupe, ou ceux d'avant un message, en ordre croissant. */
export type GroupThread = { now: number; messages: GroupMessage[]; lastReadId: number; hasMore: boolean };
/** Joueur bloqué (`/ignore` en jeu) : ni ses messages ni ses demandes d'amis n'arrivent. */
export type BlockedPlayer = { uuid: string; name: string };
/** Évènement du flux des messages (`watch_messages`) : boîte changée, ou amis en train d'écrire. */
export type InboxEvent = { kind: "change" } | { kind: "typing"; friends: string[] };
/** Une page de conversation ; `updates` : messages modifiés ou supprimés depuis la page précédente. */
export type Thread = {
  now: number;
  friend: ChatFriend;
  messages: ChatMessage[];
  updates: ChatMessage[];
  lastReadId: number;
  seenUpTo: number;
  hasMore: boolean;
  canWrite: boolean;
  isFriend: boolean;
  archived: boolean;
  muted: boolean;
};
/** Temps qu'il fait chez le joueur (relais Clover, MET Norway), pour le ciel de l'accueil. */
export type Weather = { sky: "clear" | "fair" | "cloudy" | "overcast" | "fog" | "rain" | "storm" | "snow"; heavy: boolean; temperature: number | null };
/** Lien du compte actif avec un autre joueur : demande `outgoing` envoyée, `incoming` reçue, `blocked` que le compte actif a bloqué. */
export type Relation = "self" | "friend" | "outgoing" | "incoming" | "blocked" | "none";
/** Profil d'un autre joueur (`/api/launcher/players`) : sans crédits, pièces ni amis, présence réservée à ses amis. */
export type OtherPlayer = { uuid: string; name: string; relation: Relation; canRequest: boolean; stats: PlayerStats };
/** Résultat d'une demande d'ami : `accepted` si ce joueur avait déjà demandé. */
export type RequestSent = { result: "sent" | "accepted"; player: { uuid: string; name: string } };

// ── Classement (`/api/launcher/leaderboard`, réglé dans l'administration du site) ──

/** Colonne d'un tableau ; une durée est en secondes. */
export type LeaderboardStat = { key: string; label: string; format: "number" | "duration" };
export type LeaderboardRow = { uuid: string | null; name: string; values: Record<string, number | null> };
/** Un tableau (un mode, le niveau, le temps de jeu…), déjà trié par `sortKey` et dédoublonné par le site. */
export type LeaderboardBoard = {
  id: string;
  name: string;
  /** Clés d'icône Lucide et de couleur du site. */
  icon: string | null;
  color: string | null;
  stats: LeaderboardStat[];
  sortKey: string;
  ascending: boolean;
  rows: LeaderboardRow[];
};

export type GifResult = { id: string; title: string; url: string; width: number; height: number };
/** `next` : décalage de la page suivante, `null` à la fin. */
export type GifPage = { gifs: GifResult[]; next: number | null };

/** Boutique du serveur, lue sur le site. Prix en centimes d'euro. */
export type ShopBadge = "popular" | "best-offer" | "new" | "sale";
/** Ligne du tableau comparatif : coche ou texte. */
export type ShopFeature = { label: string; value: boolean | string };
export type ShopProduct = {
  id: string;
  slug: string | null;
  /** Slug de la catégorie. */
  category: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  priceCents: number;
  /** Prix en crédits ; `null` si le produit ne se paie pas en crédits. */
  credits: number | null;
  /** Prix en pièces ; `null` si le produit ne se paie pas en pièces. */
  pieces: number | null;
  /** Payable en euros (par Stripe, dans le navigateur). */
  euro: boolean;
  type: "one_time" | "subscription";
  interval: "month" | "year" | null;
  badge: ShopBadge | null;
  section: string | null;
  features: ShopFeature[];
  /** Grade : un seul par joueur. */
  grade: boolean;
  /** Fiche complète en HTML, seulement sur la page du produit. */
  content?: string | null;
};
export type ShopCategory = { slug: string; name: string; description: string | null; color: string | null; icon: string | null };
export type ShopCatalog = {
  credits: { enabled: boolean; perEuro: number } | null;
  pieces: { enabled: boolean; perCredit: number } | null;
  banner: { text: string; url: string | null } | null;
  /** Objectif du mois, en euros. */
  goal: { label: string; target: number; current: number } | null;
  topBuyer: { name: string } | null;
  /** Derniers achats ; `at` : date ISO. */
  recent: { name: string; product: string; at: string }[];
  categories: ShopCategory[];
  products: ShopProduct[];
};
/** Soldes de crédits et de pièces (`null` : économie du jeu injoignable) et produits que le joueur ne peut pas acheter pour lui, avec la raison. */
export type ShopAccount = { credits: number | null; pieces: number | null; blocked: Record<string, string> };
/** Achat payé en crédits ou en pièces : montant débité et solde restant dans cette monnaie. */
export type ShopPaid = { productName: string; amount: number; remaining: number | null };
