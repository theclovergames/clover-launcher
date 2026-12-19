/**
 * Appels au cœur Rust (commandes Tauri de `src-tauri/src/lib.rs`), typés pour l'interface.
 * Les erreurs arrivent en texte français, prêtes à afficher.
 */
import { type Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { Instance, InstanceEntry, InstanceInput, InstanceKind, AvailableVersion, ContentEntry, ContentFolder, CreatorProject, CreatorRef, ModpackSelection, PlaySession } from "@/types";

import type { Settings, SteamState } from "@/screens/SettingsScreen";
import type { ChosenStatus } from "@/lib/availability";
import type { ServerBackup, ServerEntry, ServerFile, ServerInput } from "@/lib/servers";
import type { BlockedPlayer, ConsoleSnapshot, DetectedInstance, ExportedModpack, ExportParts, GameLogFile, LaunchRequest, LogEntry, ImportItem, ImportResult, ImportedModpack, LauncherNotification, LauncherUpdate, ModCategory, ModpackUpdate, ModpackVersion, ModrinthKind, ModrinthPage, ModrinthProject, SearchFilters, BlogArticle, ChangelogArticle, MinecraftArticle, NewsItem, NewsPage, PersonalMod, Profile, RecentServer, SkinModel, SkinOrder, SkinTag, CommunitySkin, CatalogueCape, CapeWearers, PlayerLook, PlayerStats, ChatMessage, GifPage, Group, GroupMessage, GroupThread, Inbox, InboxEvent, LauncherRewards, Thread, LeaderboardBoard, OtherPlayer, RequestSent, ShopAccount, ShopCatalog, ShopProduct, ShopPaid, Weather } from "@/types";

export type AccountRef = { uuid: string; name: string; skinUrl: string | null };

export type Stored = {
  settings: Settings;
  accounts: AccountRef[];
  activeAccount: string | null;
  onboarded: boolean;
  disabledPersonalMods: string[];
  /** Serveurs rejoints en jeu, du plus récent au plus ancien, serveurs Clover Games compris. */
  recentServers: RecentServer[];
  /** Noms donnés dans le launcher aux serveurs rejoints, par adresse en minuscules. */
  serverNames?: Record<string, string>;
  instances: Instance[];
  selectedInstance: string | null;
  expertInstances: boolean;
  lastLaunchedInstance: string | null;
};

/** Manifeste distant signé, tel que vérifié par le launcher. */
export type Catalogue = {
  minecraft: { version: string };
  /** Comptes Minecraft (UUID) qui voient le réglage « Canal bêta ». */
  betaTesters?: string[];
  /** Réglages recommandés par niveau de machine (absents des anciens manifestes). */
  presets?: Partial<Record<MachineLevel, unknown>>;
  fabric: { loader: string };
  server: { host: string };
  /** `soon` : annoncé mais pas encore ouvert (carte « En développement »). */
  modes: { id: string; name: string; image: string | null; host?: string; soon?: boolean }[];
  mods: {
    id: string;
    name: string;
    description: string | null;
    category: ModCategory | null;
    default: boolean;
    hidden: boolean;
    always?: boolean;
    available: boolean;
    version: string | null;
    icon: string | null;
  }[];
};

/** `favicon` : icône du serveur en `data:` URL PNG, `null` s'il n'en a pas ou ne répond pas. */
export type ServerStatus = { online: boolean; players: number | null; max: number | null; favicon: string | null };
/** Contenu publié par le site ; une partie à `null` n'a pas pu être lue cette fois-ci. */
export type SiteFeed = {
  news: NewsItem[] | null;
  modes: { id: string; online: boolean | null; players: number | null }[] | null;
  /** Maintenance annoncée sur le site ; `null` si la route n'a pas répondu. */
  maintenance: boolean | null;
};
/** `store` : lancé depuis le paquet du Microsoft Store (mises à jour par le Store). */
/** Niveau de la machine, qui choisit les réglages recommandés. */
export type MachineLevel = "modest" | "standard" | "powerful";
export type MachineProfile = { memoryMb: number; cores: number; gpu: { name: string; vramMb: number | null } | null; level: MachineLevel };
/** `tray` : icône de zone de notification visible (GNOME sans l'extension AppIndicator : non). */
/** `crash` : DSN et version pour les rapports de plantage de l'interface (avec l'accord du joueur). */
export type SystemInfo = {
  totalMemoryGb: number;
  autoMemoryGb: number;
  java: string | null;
  launcher: string;
  store: boolean;
  tray: boolean;
  /** Raccourcis d'instance sur le bureau possibles (Windows hors Store, Linux). */
  desktopShortcuts: boolean;
  machine: MachineProfile;
  crash: { dsn: string; release: string; environment: string };
};
export type StorageUsage = { parts: { id: string; label: string; bytes: number }[]; reclaimable: number; gameDir: string };
export type SkinEntry = { id: string; name: string; model: SkinModel; texture: string };
export type TrayState = { available: boolean; canPlay: boolean };
/** Fenêtre de chargement : `ratio` entre 0 et 1, `null` tant que l'avancement est inconnu. */
export type SplashStatus = { message: string; ratio: number | null };
/** `changedAt` : dernier changement de pseudo (ISO 8601). */
export type NameChange = { allowed: boolean; changedAt: string | null; createdAt?: string | null };
export type NameAvailability = "available" | "taken" | "not_allowed";

export const api = {
  trayState: () => invoke<TrayState>("tray_state"),
  trayAction: (action: "open" | "play" | "instances" | "settings" | "quit") => invoke<void>("tray_menu_action", { action }),
  hideTrayMenu: () => invoke<void>("hide_tray_menu"),
  setTrayState: (available: boolean, canPlay: boolean) => invoke<void>("set_tray_state", { available, canPlay }),
  setUnreadBadge: (count: number) => invoke<void>("set_unread_badge", { count }),
  listInstances: () => invoke<InstanceEntry[]>("list_instances"),
  sceneryTextures: (version: string) => invoke<Record<string, string> | null>("scenery_textures", { version }),
  listServers: () => invoke<ServerEntry[]>("list_servers"),
  /** Installe le serveur et son Java : peut durer le temps d'un téléchargement. */
  createServer: (input: ServerInput) => invoke<string>("create_server", { input }),
  startServer: (id: string) => invoke<void>("start_server", { id }),
  /** `force` coupe le serveur sans lui laisser enregistrer ses mondes. */
  stopServer: (id: string, force = false) => invoke<void>("stop_server", { id, force }),
  serverCommand: (id: string, command: string) => invoke<void>("server_command", { id, command }),
  serverConsole: (id: string, after: number) => invoke<ConsoleSnapshot>("server_console", { id, after }),
  serverProperties: (id: string) => invoke<[string, string][]>("server_properties", { id }),
  saveServerProperties: (id: string, values: [string, string][]) => invoke<void>("save_server_properties", { id, values }),
  updateServer: (id: string, name: string, memoryMb: number, isPublic: boolean) => invoke<void>("update_server", { id, name, memoryMb, public: isPublic }),
  deleteServer: (id: string) => invoke<void>("delete_server", { id }),
  openServerFolder: (id: string) => invoke<void>("open_server_folder", { id }),
  /** Adresse IP du PC sur le réseau local, `null` hors réseau. */
  lanAddress: () => invoke<string | null>("lan_address"),
  serverBackups: (id: string) => invoke<ServerBackup[]>("server_backups", { id }),
  /** Serveur lancé : ses mondes sont écrits avant l'archive (`save-off`, `save-all flush`). */
  backupServer: (id: string) => invoke<ServerBackup>("backup_server", { id }),
  restoreBackup: (id: string, name: string) => invoke<void>("restore_backup", { id, name }),
  deleteBackup: (id: string, name: string) => invoke<void>("delete_backup", { id, name }),
  /** `path` : dossier relatif au serveur, `""` pour sa racine. */
  serverFiles: (id: string, path: string) => invoke<ServerFile[]>("server_files", { id, path }),
  openServerFile: (id: string, path: string) => invoke<void>("open_server_file", { id, path }),
  readServerText: (id: string, path: string) => invoke<string>("read_server_text", { id, path }),
  writeServerText: (id: string, path: string, contents: string) => invoke<void>("write_server_text", { id, path, contents }),
  trashServerFile: (id: string, path: string) => invoke<void>("trash_server_file", { id, path }),
  /** Fichiers choisis par le joueur copiés dans `path` ; renvoie leur nombre (0 s'il annule). */
  addServerFiles: (id: string, path: string) => invoke<number>("add_server_files", { id, path }),
  /** Instance qui rejoint le serveur (trouvée ou créée) et l'adresse à lui donner. */
  prepareJoin: (id: string) => invoke<{ instance: string; address: string }>("prepare_join", { id }),
  /** Serveur d'un ami rejoint en pair à pair par son code : instance choisie et adresse locale du tunnel. */
  joinCode: (code: string) => invoke<{ instance: string; address: string }>("join_code", { code }),
  playitLinked: () => invoke<boolean>("playit_linked"),
  /** Ouvre la page de validation playit.gg et attend que le joueur l'accepte. */
  linkPlayit: () => invoke<void>("link_playit"),
  unlinkPlayit: () => invoke<void>("unlink_playit"),
  instanceVersions: () => invoke<AvailableVersion[]>("instance_versions"),
  /** Octets à télécharger avant de jouer à cette version (0 si déjà installée). */
  downloadSize: (minecraft: string) => invoke<number>("download_size", { minecraft }),
  /** Versions du loader (Fabric, Forge, NeoForge) pour `minecraft`, celle à proposer d'abord. */
  instanceLoaders: (kind: InstanceKind, minecraft: string) => invoke<string[]>("instance_loaders", { kind, minecraft }),
  saveInstance: (id: string | null, input: InstanceInput) => invoke<string>("save_instance", { id, input }),
  selectInstance: (id: string) => invoke<void>("select_instance", { id }),
  setInstancesView: (expert: boolean) => invoke<void>("set_instances_view", { expert }),
  /** Dossier de l'instance à la corbeille, puis l'instance retirée de la liste. */
  deleteInstance: (id: string) => invoke<void>("delete_instance", { id }),
  /** `world` : dossier d'un monde précis (ou ses datapacks). */
  openInstanceFolder: (id: string, folder: string, world?: string) => invoke<void>("open_instance_folder", { id, folder, world: world ?? null }),
  setInstanceCatalogue: (mods: string[] | null, instance: string) => invoke<void>("set_instance_catalogue", { mods, instance }),
  playHistory: (id: string) => invoke<PlaySession[]>("play_history", { id }),
  /** Les chemins d'image deviennent des adresses du protocole `asset`, seules lisibles par la WebView. */
  instanceContent: async (id: string, folder: ContentFolder) =>
    (await invoke<ContentEntry[]>("instance_content", { id, folder })).map((entry) => ({ ...entry, image: entry.image && convertFileSrc(entry.image) })),
  /** Active ou désactive un pack de ressources, un shader ou un datapack. */
  setContentEnabled: (id: string, folder: ContentFolder, item: ContentEntry, enabled: boolean) =>
    invoke<void>("set_content_enabled", { id, folder, name: item.name, world: item.world, enabled }),
  /** Met un élément d'un onglet d'instance à la corbeille du système. */
  trashContent: (id: string, folder: ContentFolder, item: ContentEntry) =>
    invoke<void>("trash_content", { id, folder, name: item.name, world: item.world, enabled: item.enabled }),
  /** Ouvre un élément avec l'application du système, ou `reveal` : le montre dans son dossier. */
  showContent: (id: string, folder: ContentFolder, item: ContentEntry, reveal: boolean) =>
    invoke<void>("show_content", { id, folder, name: item.name, world: item.world, enabled: item.enabled, reveal }),
  /** Nom affiché d'un monde solo (`level.dat`), pas celui de son dossier. */
  renameWorld: (id: string, world: string, name: string) => invoke<void>("rename_world", { id, world, name }),
  /** Nom d'un serveur rejoint ; vide pour reprendre celui du jeu. */
  renameServer: (address: string, name: string) => invoke<void>("rename_server", { address, name }),
  /** Paramètres de la page d'une instance ; le nom de Clover Games ne change pas. */
  updateInstance: (id: string, name: string, memoryMb: number | null, optimizedJava: boolean | null, javaArgs: string, cloverMod: boolean) =>
    invoke<void>("update_instance", { id, name, memoryMb, optimizedJava, javaArgs, cloverMod }),
  playInstance: (id: string) => invoke<void>("play", { mode: null, server: null, instanceId: id }),
  /** Ouvre directement un monde solo de l'instance (Minecraft 1.20 et suivantes). */
  playWorld: (id: string, world: string) => invoke<void>("play", { mode: null, server: null, world, instanceId: id }),
  /** Serveur créé dans le launcher (`prepareJoin`) ou d'un ami (`joinCode`), rejoint par Quick Play. */
  playOnServer: (id: string, address: string) => invoke<void>("play", { mode: null, server: address, instanceId: id }),
  /** Publie le journal sur mclo.gs ; renvoie l'adresse de sa page. */
  shareLog: (log: string) => invoke<string>("share_log", { log }),
  getStored: () => invoke<Stored>("get_stored"),
  restoreSession: () => invoke<Profile | null>("restore_session"),
  login: () => invoke<Profile>("login"),
  useAccount: (uuid: string) => invoke<Profile>("use_account", { uuid }),
  removeAccount: (uuid: string) => invoke<Profile | null>("remove_account", { uuid }),
  saveSettings: (settings: Settings) => invoke<void>("save_settings", { settings }),
  finishOnboarding: () => invoke<void>("finish_onboarding"),
  /** Sélecteur de dossier du système ; `null` si le joueur annule. */
  pickGameDir: () => invoke<string | null>("pick_game_dir"),
  /** Déplace le dossier du launcher puis le redémarre ; avancement par l'évènement `move-progress`. */
  moveGameDir: (chosen: string) => invoke<void>("move_game_dir", { chosen }),
  /** Notifications du compte du site lié au compte actif ; `linked: false` sans compte lié. */
  notifications: () => invoke<{ linked: boolean; items: (Omit<LauncherNotification, "source"> & { source?: LauncherNotification["source"] })[] }>("notifications"),
  /** Marque lues `ids`, ou toutes. */
  markNotificationsRead: (ids?: string[]) => invoke<void>("mark_notifications_read", { ids: ids ?? null }),
  /** Bulle du système (fenêtre cachée ou réduite). */
  systemNotification: (title: string, message: string) => invoke<void>("system_notification", { title, message }),
  /** Raccourci « Clover Games » dans la bibliothèque Steam. */
  steamStatus: () => invoke<SteamState>("steam_status"),
  steamAdd: () => invoke<SteamState>("steam_add"),
  steamRemove: () => invoke<SteamState>("steam_remove"),
  /** Réglages recommandés pour la machine, dans l'instance Clover Games ; fichiers écrits. */
  resetRecommended: () => invoke<string[]>("reset_recommended"),
  /** Retient la version de Minecraft du serveur ; l'ancienne si elle vient de changer. */
  noteServerVersion: (version: string) => invoke<string | null>("note_server_version", { version }),
  getCatalogue: () => invoke<Catalogue>("get_catalogue"),
  /** `host` : adresse telle que tapée dans le jeu (`hôte` ou `hôte:port`, SRV suivi). */
  serverStatus: (host: string) => invoke<ServerStatus>("server_status", { host }),
  siteFeed: () => invoke<SiteFeed>("site_feed"),
  /** Page Actualités : blog de Clover Games et annonces officielles de Minecraft. */
  newsPage: () => invoke<NewsPage>("news_page"),
  changelogArticle: (slug: string) => invoke<ChangelogArticle>("changelog_article", { slug }),
  /** Article du blog de Clover Games, lu dans le launcher. */
  blogArticle: (slug: string) => invoke<BlogArticle>("blog_article", { slug }),
  /** Note de version Minecraft complète. */
  minecraftArticle: (id: string) => invoke<MinecraftArticle>("minecraft_article", { id }),
  systemInfo: () => invoke<SystemInfo>("system_info"),
  /** Installations des autres launchers ; jamais leurs comptes ni leurs jetons. */
  detectInstallations: () => invoke<DetectedInstance[]>("detect_installations"),
  /** Copie dans l'instance Clover intégrée ; avancement par l'évènement `import-progress`. */
  importInstallation: (id: string, choices: Record<ImportItem, boolean>) => invoke<ImportResult>("import_installation", { id, choices }),
  setInstancePinned: (id: string, pinned: boolean) => invoke<void>("set_instance_pinned", { id, pinned }),
  /** Copie d'une instance personnelle (mondes compris si son dossier est séparé) ; renvoie son identifiant. */
  duplicateInstance: (id: string) => invoke<string>("duplicate_instance", { id }),
  /** Raccourci « <instance> - Clover » sur le bureau ; renvoie son chemin. */
  createDesktopShortcut: (id: string) => invoke<string>("create_desktop_shortcut", { id }),
  /** Partie demandée par un raccourci du bureau ou un lien `clover://`, une seule fois. */
  takeLaunchRequest: () => invoke<LaunchRequest | null>("take_launch_request"),
  /** `.mrpack` de l'instance, à l'endroit choisi par le joueur ; `null` s'il annule. */
  exportModpack: (id: string, parts: ExportParts) => invoke<ExportedModpack | null>("export_modpack", { id, parts }),
  /** Nouvelle instance (Vanilla ou Fabric, dossier séparé) à partir d'une installation détectée ; renvoie son identifiant. */
  importAsInstance: (id: string, choices: Record<ImportItem, boolean>) => invoke<string>("import_as_instance", { id, choices }),
  storageUsage: (retentionDays: number) => invoke<StorageUsage>("storage_usage", { retentionDays }),
  cleanStorage: (retentionDays: number) => invoke<number>("clean_storage", { retentionDays }),
  openGameDir: () => invoke<void>("open_game_dir"),
  /** Sortie du jeu de l'instance après l'entrée `after` (0 : tout ce que le launcher garde). */
  gameConsole: (instance: string, after: number) => invoke<ConsoleSnapshot>("game_console", { instance, after }),
  /** Instances dont le jeu, lancé par ce launcher, est ouvert. */
  runningGames: () => invoke<string[]>("running_games"),
  minecraftOpen: () => invoke<boolean>("minecraft_open"),
  /** Ferme le jeu de l'instance (comme la croix de sa fenêtre), ou le tue avec `force`. `false` :
   * pas encore de fenêtre à fermer. */
  stopGame: (instance: string, force: boolean) => invoke<boolean>("stop_game", { instance, force }),
  /** Anciens journaux d'une instance, du plus récent au plus ancien. */
  gameLogs: (id: string) => invoke<GameLogFile[]>("game_logs", { id }),
  readGameLog: (id: string, file: GameLogFile) => invoke<LogEntry[]>("read_game_log", { id, folder: file.folder, name: file.name }),
  /** Supprime les journaux et rapports de plantage de l'instance ; renvoie les octets libérés. */
  clearInstanceLogs: (id: string) => invoke<number>("clear_instance_logs", { id }),
  clearConsole: (instance: string) => invoke<void>("clear_game_console", { instance }),
  checkUpdate: () => invoke<LauncherUpdate | null>("check_update"),
  /** Relance le launcher une fois la mise à jour installée : ne revient qu'en cas d'erreur. */
  installUpdate: () => invoke<void>("install_update"),
  /** Interface chargée : la fenêtre principale remplace celle de chargement. */
  appReady: () => invoke<void>("app_ready"),
  splashStatus: () => invoke<SplashStatus>("splash_status"),
  listSkins: () => invoke<{ library: SkinEntry[] }>("list_skins"),
  addSkin: (bytes: Uint8Array, name: string, model: SkinModel) => invoke<SkinEntry>("add_skin", { bytes: Array.from(bytes), name, model }),
  renameSkin: (id: string, name: string) => invoke<string>("rename_skin", { id, name }),
  /** Bras avec lesquels un skin de la bibliothèque sera porté. */
  setSkinModel: (id: string, model: SkinModel) => invoke<void>("set_skin_model", { id, model }),
  removeSkin: (id: string) => invoke<void>("remove_skin", { id }),
  applySkin: (texture: string, model: SkinModel, cape: string | null) => invoke<Profile>("apply_skin", { texture, model, cape }),
  /** Ajoute à la bibliothèque une texture de laby.net ou de Mojang. */
  addRemoteSkin: (texture: string, name: string, model: SkinModel) => invoke<SkinEntry>("add_remote_skin", { texture, name, model }),
  /** Enregistre un skin en .png là où le joueur le choisit ; `null` s'il annule. */
  exportSkin: (texture: string, name: string) => invoke<string | null>("export_skin", { texture, name }),
  discoverTags: () => invoke<SkinTag[]>("discover_tags"),
  discoverSkins: (input: string, order: SkinOrder, offset: number) => invoke<CommunitySkin[]>("discover_skins", { input, order, offset }),
  discoverCapes: () => invoke<CatalogueCape[]>("discover_capes"),
  capeWearers: (labyId: string) => invoke<CapeWearers>("cape_wearers", { labyId }),
  playerLook: (name: string) => invoke<PlayerLook | null>("player_look", { name }),
  /** Temps qu'il fait chez le joueur ; `null` sans relais ni position. */
  weather: () => invoke<Weather | null>("weather"),
  /** Pseudo du compte actif : Mojang n'en permet qu'un changement tous les 30 jours. */
  nameChangeInfo: () => invoke<NameChange>("name_change_info"),
  /** Statistiques Clover Games du compte actif (`/api/launcher/profile` du site). */
  playerStats: () => invoke<PlayerStats>("player_stats"),
  /** Récompenses du launcher du compte actif : cadeau de bienvenue et série du jour (`/api/launcher/rewards`). */
  launcherRewards: () => invoke<LauncherRewards>("launcher_rewards"),
  /** Profil d'un autre joueur, par son pseudo, et son lien avec le compte actif ; `null` s'il n'est jamais venu sur le serveur. */
  playerProfile: (name: string) => invoke<OtherPlayer | null>("player_profile", { name }),
  /** Tableaux du classement du site (100 premiers de chacun). */
  leaderboard: () => invoke<LeaderboardBoard[]>("leaderboard"),
  shopCatalog: () => invoke<ShopCatalog>("shop_catalog"),
  /** Fiche complète d'un produit ; `null` s'il n'est plus en vente. */
  shopProduct: (id: string) => invoke<ShopProduct | null>("shop_product", { id }),
  shopAccount: () => invoke<ShopAccount>("shop_account"),
  /** Stripe reste dans sa fenêtre, sauf demande explicite du joueur. */
  shopCheckout: (product: string, gift: string | null, browser = false) =>
    invoke<"returned" | "cancelled" | "closed" | "browser">("shop_checkout", { product, gift, browser }),
  shopPayCredits: (product: string, gift: string | null) => invoke<ShopPaid>("shop_pay_credits", { product, gift }),
  shopPayPieces: (product: string, gift: string | null) => invoke<ShopPaid>("shop_pay_pieces", { product, gift }),
  /** Demande d'ami par pseudo ; `accepted` si ce joueur avait déjà demandé. */
  sendFriendRequest: (name: string) => invoke<RequestSent>("send_friend_request", { name }),
  /** Accepter ou refuser une demande reçue, annuler une demande envoyée. */
  answerFriendRequest: (player: string, action: "accept" | "decline" | "cancel") => invoke<void>("answer_friend_request", { player, action }),
  /** Retirer un ami, par son UUID ; la conversation reste, en lecture seule. */
  removeFriend: (friend: string) => invoke<void>("remove_friend", { friend }),
  /** Joueurs bloqués (`/ignore` en jeu), par pseudo. */
  blockedPlayers: () => invoke<BlockedPlayer[]>("blocked_players"),
  /** Bloquer un joueur, par son UUID : le site retire l'amitié et les demandes en attente. */
  blockPlayer: (player: string) => invoke<void>("block_player", { player }),
  unblockPlayer: (player: string) => invoke<void>("unblock_player", { player }),
  /** Conversations avec les amis du compte actif (`messages.rs`), pour la page Messages et sa pastille. */
  messageConversations: () => invoke<Inbox>("message_conversations"),
  watchMessages: (watchId: number, onEvent: Channel<InboxEvent>) => invoke<void>("watch_messages", { watchId, onEvent }),
  stopWatchingMessages: (watchId: number) => invoke<void>("stop_watching_messages", { watchId }),
  /** Statut choisi et son échéance ; `null` : simple signal de présence, redit chaque minute (`set_availability`). */
  setAvailability: (status: ChosenStatus | null) => invoke<void>("set_availability", { availability: status?.availability ?? null, until: status?.until ?? null }),
  /** Page d'une conversation : les 50 derniers messages, ceux d'avant `before` ou d'après `after` ; `since` ajoute les modifiés. */
  messageThread: (friend: string, page: { before?: number; after?: number; since?: number } = {}) =>
    invoke<Thread>("message_thread", { friend, before: page.before ?? null, after: page.after ?? null, since: page.since ?? null, limit: null }),
  sendMessage: (friend: string, body: string, replyTo?: number) => invoke<ChatMessage>("send_message", { friend, body, replyTo: replyTo ?? null }),
  /** GIF choisi dans la recherche : le site le retrouve chez Giphy par son identifiant. */
  sendGif: (friend: string, gifId: string, replyTo?: number) => invoke<ChatMessage>("send_gif", { friend, gifId, replyTo: replyTo ?? null }),
  editMessage: (friend: string, id: number, body: string) => invoke<ChatMessage>("edit_message", { friend, id, body }),
  /** Un émoji (le même une seconde fois le retire, un autre le remplace), `null` retire sa réaction. */
  reactMessage: (friend: string, id: number, emoji: string | null) => invoke<ChatMessage>("react_message", { friend, id, emoji }),
  /** `forAll` : supprimé pour l'ami aussi (ses propres messages seulement). */
  deleteMessage: (friend: string, id: number, forAll: boolean) => invoke<void>("delete_message", { friend, id, forAll }),
  markMessagesRead: (friend: string, upTo: number) => invoke<void>("mark_messages_read", { friend, upTo }),
  /** « En train d'écrire » à `friend`, redit au plus toutes les 3 s pendant la frappe ; `false` l'efface. */
  sendTyping: (friend: string, typing: boolean) => invoke<void>("send_typing", { friend, typing }),
  /** Archiver, couper les notifications, ou vider la conversation (pour soi). */
  setConversationState: (friend: string, state: { archived?: boolean; muted?: boolean; clear?: boolean }) =>
    invoke<void>("conversation_state", { friend, archived: state.archived ?? null, muted: state.muted ?? null, clear: state.clear ?? null }),
  reportMessage: (friend: string, id: number, reason: string) => invoke<void>("report_message", { friend, id, reason }),
  /** Groupe d'amis avec 2 à 9 amis, par leur UUID ; le compte actif en devient le propriétaire. */
  createGroup: (name: string, members: string[]) => invoke<Group>("create_group", { name, members }),
  renameGroup: (group: number, name: string) => invoke<Group>("rename_group", { group, name }),
  addGroupMembers: (group: number, members: string[]) => invoke<Group>("add_group_members", { group, members }),
  /** Retirer un membre (propriétaire), ou quitter le groupe avec son propre UUID. */
  removeGroupMember: (group: number, member: string) => invoke<void>("remove_group_member", { group, member }),
  /** Les 50 derniers messages du groupe, ou ceux d'avant `before`. */
  groupMessages: (group: number, before?: number) => invoke<GroupThread>("group_messages", { group, before: before ?? null }),
  sendGroupMessage: (group: number, body: string) => invoke<GroupMessage>("send_group_message", { group, body }),
  sendGroupGif: (group: number, gifId: string) => invoke<GroupMessage>("send_group_gif", { group, gifId }),
  /** Supprime pour tous un de ses messages. */
  deleteGroupMessage: (group: number, id: number) => invoke<void>("delete_group_message", { group, id }),
  markGroupRead: (group: number, lastReadId: number) => invoke<void>("mark_group_read", { group, lastReadId }),
  setGroupMuted: (group: number, muted: boolean) => invoke<void>("group_state", { group, muted }),
  /** Version des règles du chat acceptée par le compte connecté, au launcher ou en jeu (0 : jamais). */
  chatRules: () => invoke<number>("chat_rules"),
  acceptChatRules: (version: number) => invoke<void>("accept_chat_rules", { version }),
  /** GIF de Giphy par le site ; les tendances sans recherche. */
  searchGifs: (query: string, offset = 0) => invoke<GifPage>("search_gifs", { query: query.trim() || null, offset }),
  /** Enregistre une image PNG (carte de profil) là où le joueur le choisit ; `null` s'il annule. */
  savePng: async (png: Blob, name: string) =>
    invoke<string | null>("save_png", new Uint8Array(await png.arrayBuffer()), { headers: { "x-filename": encodeURIComponent(name) } }),
  nameAvailability: (name: string) => invoke<NameAvailability>("name_availability", { name }),
  changeName: (name: string) => invoke<Profile>("change_name", { name }),
  /** « Mes mods » de `instance`, de l'instance choisie sans elle. */
  personalMods: (instance?: string, diagnose = false) => invoke<PersonalMod[]>("list_personal_mods", { instance: instance ?? null, diagnose }),
  installModDependency: (project: string, version: string | null, instance: string) =>
    invoke<void>("install_mod_dependency", { project, version, instance }),
  /** Octets bruts plutôt qu'un tableau JSON : un .jar pèse souvent plusieurs Mo. Dans `instance`, l'instance choisie sans elle. */
  addPersonalMod: async (file: File, instance?: string) =>
    invoke<void>("add_personal_mod", new Uint8Array(await file.arrayBuffer()), { headers: { "x-filename": encodeURIComponent(file.name), "x-instance": encodeURIComponent(instance ?? "") } }),
  /** Dépendances obligatoires des mods ajoutés à la main ; `missing` : sans version pour ce Minecraft. */
  installPersonalDependencies: (files: string[], instance?: string) => invoke<{ added: string[]; missing: string[] }>("install_personal_dependencies", { files, instance: instance ?? null }),
  removePersonalMod: (id: string, instance?: string) => invoke<void>("remove_personal_mod", { id, instance: instance ?? null }),
  setPersonalModEnabled: (id: string, enabled: boolean, instance?: string) => invoke<void>("set_personal_mod_enabled", { id, enabled, instance: instance ?? null }),
  /** Met à jour le mod `id`, ou sans lui tous ceux qui ont une version à installer ; renvoie leur nombre. */
  updatePersonalMods: (id: string | null, instance?: string) => invoke<number>("update_personal_mods", { id, instance: instance ?? null }),
  rollbackPersonalMod: (id: string, instance: string) => invoke<string>("rollback_personal_mod", { id, instance }),
  /** Filtrée sur la version de Minecraft de `instance`, de l'instance choisie sans elle. */
  searchModrinth: (kind: ModrinthKind, query: string, filters: SearchFilters, offset: number, instance?: string) =>
    invoke<ModrinthPage>("search_modrinth", { kind, query, filters, offset, instance: instance ?? null }),
  modrinthProject: (project: string) => invoke<ModrinthProject>("modrinth_project", { project }),
  creatorProjects: ({ source, id, organization }: CreatorRef) => invoke<CreatorProject[]>("creator_projects", {
    source: organization ? "modrinth-organization" : source,
    creator: id,
  }),
  /** Mondes CurseForge pour la version de `instance`, de l'instance choisie sans elle. */
  searchWorlds: (query: string, filters: SearchFilters, offset: number, instance?: string) =>
    invoke<ModrinthPage>("search_worlds", { query, filters, offset, instance: instance ?? null }),
  worldPage: (project: string) => invoke<ModrinthProject>("world_page", { project }),
  searchCurseForgeMods: (query: string, filters: SearchFilters, offset: number, instance: string) =>
    invoke<ModrinthPage>("search_curseforge_mods", { query, filters, offset, instance }),
  curseForgeModPage: (project: string) => invoke<ModrinthProject>("curseforge_mod_page", { project }),
  installedCurseForgeMods: (instance: string) => invoke<string[]>("installed_curseforge_mods", { instance }),
  installCurseForgeMod: (project: string, instance: string) => invoke<void>("install_curseforge_mod", { project, instance }),
  /** Renvoie le nom du dossier du monde posé dans l'instance. Avancement : évènement `world-progress`. */
  installWorld: (project: string, instance?: string) => invoke<string>("install_world", { project, instance: instance ?? null }),
  /** Renvoie les fichiers ajoutés (le mod et ses dépendances absentes). */
  installModrinthMod: (project: string, instance?: string) => invoke<string[]>("install_modrinth_mod", { project, instance: instance ?? null }),
  /** Pack de ressources, shader ou datapack (`world` : dossier du monde) pour `instance`, l'instance choisie sans elle. */
  installModrinthContent: (kind: ModrinthKind, project: string, world?: string, instance?: string) =>
    invoke<string>("install_modrinth_content", { kind, project, world: world ?? null, instance: instance ?? null }),
  /** Crée et choisit une instance à partir du modpack ; renvoie son identifiant. */
  /** Versions installables d'un modpack (Fabric, Forge, NeoForge). */
  modpackVersions: (project: string) => invoke<ModpackVersion[]>("modpack_versions", { project }),
  /** `version` : celle choisie sur la page du modpack ; la dernière stable sans elle. */
  installModpack: (project: string, pack?: ModpackSelection) => invoke<string>("install_modpack", {
    project,
    version: pack?.version ?? null,
    loader: pack?.loader ?? null,
  }),
  /** Version plus récente du modpack de l'instance, pour sa version de Minecraft ; `null` si elle est à jour. */
  modpackUpdate: (id: string) => invoke<ModpackUpdate | null>("modpack_update", { id }),
  /** Installe la version `version` du modpack ; les réglages du joueur et ses propres mods restent. */
  updateModpack: (id: string, version: string) => invoke<void>("update_modpack", { id, version }),
  /** Crée et choisit une instance depuis un `.mrpack` ou un `.zip` CurseForge choisi par le joueur ; `null` s'il annule. */
  importModpackFile: () => invoke<ImportedModpack | null>("import_modpack_file"),
  /** `mode` : identifiant d'un mode du manifeste à rejoindre directement, absent pour le menu du jeu. */
  play: (mode?: string) => invoke<void>("play", { mode: mode ?? null, server: null, instanceId: "clover" }),
  /** `address` : un des `recentServers`, tout autre serveur est refusé. */
  playServer: (address: string) => invoke<void>("play", { mode: null, server: address, instanceId: "clover" }),
};
