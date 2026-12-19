import { ChartNoAxesColumn, ArrowRight, Palette, Shirt, Trophy, UserPlus, Users, Wrench } from "lucide-react";

import { SceneChoices } from "@/components/SceneChoices";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SCENES, type Scene } from "@/lib/appearance";
import { SectionTitle } from "@/components/Page";
import type { FriendMenuActions } from "@/components/FriendMenu";
import { FriendRow } from "@/components/FriendRow";
import { HomeIdentity } from "@/components/HomeIdentity";
import { LiveLandscape } from "@/components/LiveLandscape";
import { HomeSky } from "@/components/HomeSky";
import { NewsList } from "@/components/NewsList";
import { RecentActivity } from "@/components/RecentActivity";
import { type OtherServer } from "@/components/OtherServers";
import { PlayButton } from "@/components/PlayButton";
import { VersionPicker } from "@/components/VersionPicker";
import { LauncherRewardsCard } from "@/components/LauncherRewardsCard";
import { VoteCard } from "@/components/VoteCard";
import { shownStatus } from "@/lib/availability";
import { secondaryButton } from "@/lib/buttons";
import { findMode } from "@/lib/friends";
import { forClover } from "@/lib/instances";
import { cn } from "@/lib/utils";
import type { ChatFriend, InstanceEntry, MinecraftNewsItem, ModeStatus, NewsItem, PlaySession, PlayState, PlayerStats, SkinLook } from "@/types";

type Props = {
  profileId?: string;
  loadStats?: () => Promise<PlayerStats>;
  onSkins?: () => void;
  scene: Scene;
  skyWeather: boolean;
  onScene: (scene: Scene) => void;
  /** Pseudo du compte actif. */
  playerName: string;
  look: SkinLook;
  /** Pendant la partie : lien vers la console sous « Jouer ». */
  onOpenConsole: () => void;
  play: PlayState;
  /** Clover Games déjà ouvert ou un lancement en cours : les modes ne lancent rien. */
  modesBusy?: boolean;
  onStop?: (force: boolean) => void;
  /** Sans argument : « Jouer », menu du jeu. Avec un mode : Quick Play sur ce mode. */
  onPlay: (mode?: string) => void;
  instances: InstanceEntry[];
  selectedInstance: string;
  onSelectInstance: (id: string) => void;
  /** Ouvre la page d'une instance depuis le choix d'instance. */
  onOpenInstance: (id: string) => void;
  onCreateInstance: () => void;
  onManageInstances: () => void;
  /** Ouvre d'office le choix d'instance (planche des maquettes). */
  versionOpen?: boolean;
  animateSkin?: boolean;
  modes: ModeStatus[];
  /** Serveurs hors Clover Games déjà rejoints, du plus récent au plus ancien. */
  otherServers: OtherServer[];
  onPlayServer: (address: string) => void;
  onRenameServer?: (address: string, name: string) => Promise<void>;
  onRenameError?: (message: string) => void;
  /** Du plus récent au plus ancien : le premier passe à la une. */
  news: NewsItem[];
  /** Annonces de Minecraft : complètent les actualités quand le bloc a de la place. */
  minecraftNews?: MinecraftNewsItem[];
  /** Parties terminées sur ce poste, toutes instances confondues ; null pendant le chargement. */
  sessions: PlaySession[] | null;
  /** Maintenance annoncée sur le site : bandeau au-dessus de l'accueil. */
  maintenance?: boolean;
  /** « Tout lire » : page Actualités. */
  onOpenNews: () => void;
  /** Page Profil : la grille de l'année et les statistiques complètes. */
  onOpenActivity: () => void;
  /** Article du blog : lu dans le launcher (ou sur le site s'il n'a pas de slug). */
  onReadNews: (item: NewsItem) => void;
  /** Annonce de Minecraft : note de version lue dans le launcher, sinon minecraft.net. */
  onReadMinecraft?: (item: MinecraftNewsItem) => void;
  /** Page de vote du site, dans le navigateur. */
  onVote: () => void;
  /** Amis du compte (ceux des Messages) ; `null` avant la première relève. */
  friends?: ChatFriend[] | null;
  /** Ouvre la conversation avec un ami. */
  onWrite?: (friend: string) => void;
  /** Rejoint le serveur qu'un ami ouvre aux amis, par son code d'invitation. */
  onJoinFriend?: (code: string) => void;
  /** Ouvre le profil d'un ami. */
  onOpenPlayer?: (name: string) => void;
  /** Clic droit sur un ami : ses actions des Messages (notifications, retirer, bloquer). */
  friendMenu?: (friend: ChatFriend) => FriendMenuActions | undefined;
  /** Lien de la carte des amis : page Messages. */
  onOpenFriends?: () => void;
  /** Encart « Joue à plusieurs » de la carte des amis : page Classement. */
  onOpenLeaderboard?: () => void;
};

const stageAction = "grid size-10 place-items-center rounded-lg border border-white/15 bg-black/15 text-white transition-colors hover:bg-black/30 data-[state=open]:bg-black/35";

/** Amis en ligne d'abord, puis par pseudo. */
const byPresence = (a: ChatFriend, b: ChatFriend) => Number(Boolean(shownStatus(b))) - Number(Boolean(shownStatus(a))) || a.name.localeCompare(b.name, "fr");

/** Aide affichée quand la liste est vide. */
function FriendsInvite({ onOpen }: { onOpen?: () => void }) {
  return (
    <div className="flex shrink-0 flex-col items-start gap-2">
      <p className="font-display text-base leading-none">Joue à plusieurs</p>
      <p className="text-xs leading-relaxed text-muted-foreground">Ajoute des joueurs depuis le Classement, les Messages ou leur profil, ou en jeu avec /amis.</p>
      {onOpen && (
        <button type="button" onClick={onOpen} className={cn(secondaryButton, "h-8 text-xs")}>
          <Trophy className="size-3.5" aria-hidden />
          Voir le classement
        </button>
      )}
    </div>
  );
}

/** Amis, sous l’activité : où ils sont, les rejoindre, leur écrire. */
function FriendsCard({ friends, modes, busy, onPlay, onJoinFriend, onWrite, onOpenPlayer, friendMenu, onOpenFriends, onOpenLeaderboard }: { friends: ChatFriend[] | null; modes: ModeStatus[]; busy: boolean; onPlay: (mode: string) => void; onJoinFriend?: (code: string) => void; onWrite?: (friend: string) => void; onOpenPlayer?: (name: string) => void; friendMenu?: (friend: ChatFriend) => FriendMenuActions | undefined; onOpenFriends?: () => void; onOpenLeaderboard?: () => void }) {
  const online = friends?.filter((friend) => shownStatus(friend)).length ?? 0;
  return (
    <section
      aria-labelledby="home-friends-title"
      className={cn("tile flex flex-1 flex-col gap-2 p-4 short:py-3", friends?.length === 0 ? "min-h-min" : "min-h-44 short:min-h-40")}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <SectionTitle id="home-friends-title" icon={Users}>Amis</SectionTitle>
        <span className="flex items-center gap-3">
          {friends && friends.length > 0 && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn("size-1.5 rounded-full", online ? "bg-primary" : "bg-muted-foreground")} aria-hidden />
              {online > 0 ? `${online} en ligne` : `${friends.length} ami${friends.length > 1 ? "s" : ""}`}
            </span>
          )}
          {onOpenFriends && (
            <button type="button" onClick={onOpenFriends} className="flex shrink-0 items-center gap-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
              Messages
              <ArrowRight className="size-3.5" aria-hidden />
            </button>
          )}
        </span>
      </div>
      {friends === null ? (
        <p role="status" className="py-6 text-xs text-muted-foreground">Chargement de tes amis…</p>
      ) : friends.length === 0 ? (
        <FriendsInvite onOpen={onOpenLeaderboard} />
      ) : (
        <div className="-mx-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          <ul className="flex flex-col">
            {[...friends].sort(byPresence).map((friend) => (
              <FriendRow
                key={friend.uuid}
                friend={friend}
                mode={friend.server ? findMode(modes, friend.server) : undefined}
                playBusy={busy}
                onJoin={onPlay}
                onJoinHosting={onJoinFriend}
                onWrite={onWrite && (() => onWrite(friend.uuid))}
                onOpen={onOpenPlayer && (() => onOpenPlayer(friend.name))}
                menu={friendMenu?.(friend)}
              />
            ))}
          </ul>
          {onOpenLeaderboard && (
            <button type="button" onClick={onOpenLeaderboard} className="mx-2 mt-auto flex shrink-0 items-center justify-center gap-2 rounded-md py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-card hover:text-foreground">
              <UserPlus className="size-4" aria-hidden />
              Trouver des amis
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Le paysage et les actualités partagent une colonne. Seule la colonne sociale peut défiler. */
export function HomeScreen({ profileId, loadStats, onSkins, scene, skyWeather, onScene, playerName, look, onOpenConsole, play, modesBusy, onStop, onPlay, instances, selectedInstance, onSelectInstance, onOpenInstance, onCreateInstance, onManageInstances, versionOpen, animateSkin, modes, otherServers, onPlayServer, onRenameServer, onRenameError, news, minecraftNews, sessions, maintenance = false, onOpenNews, onOpenActivity, onReadNews, onReadMinecraft, onVote, friends = null, onWrite, onJoinFriend, onOpenPlayer, friendMenu, onOpenFriends, onOpenLeaderboard }: Props) {
  const busy = modesBusy ?? play.kind !== "ready";
  const current = instances.find((entry) => entry.id === selectedInstance) ?? instances[0];

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      {maintenance && (
        <p role="status" className="flex shrink-0 items-center gap-2.5 rounded-[calc(var(--radius)+4px)] border border-[var(--mc-outline)] bg-accent px-6 py-2 text-[13px] font-semibold text-accent-foreground">
          <Wrench className="size-4 shrink-0" aria-hidden />
          Maintenance en cours : les serveurs peuvent être indisponibles ou redémarrer. Suis les annonces sur le Discord.
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_clamp(308px,34%,440px)] grid-rows-[minmax(0,1fr)_auto] gap-2">
        <section
          aria-label="Jouer à Clover Games"
          className="tile @container/stage relative isolate flex min-h-0 min-w-0 flex-col overflow-hidden text-white"
          style={{ backgroundColor: SCENES[scene].color }}
        >
          <LiveLandscape scene={scene} skyWeather={skyWeather} />
          <div className="pointer-events-none relative z-10 flex shrink-0 items-start justify-between gap-3 px-5 pt-5 compact-height:px-3 compact-height:pt-3 @min-[600px]/stage:px-6 @min-[600px]/stage:pt-6 [&>*]:pointer-events-auto">
            <HomeIdentity key={profileId} playerName={playerName} profileId={profileId} loadStats={loadStats} onProfile={onOpenActivity} />
            <div className="flex shrink-0 gap-2">
              {onSkins && (
                <button type="button" className={stageAction} onClick={onSkins} title="Modifier mon skin" aria-label="Modifier mon skin">
                  <Shirt className="size-[18px]" aria-hidden />
                </button>
              )}
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className={stageAction} title="Changer le fond" aria-label="Changer le fond">
                    <Palette className="size-[18px]" aria-hidden />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" alignOffset={-7} sideOffset={8} aria-label="Fond de l’accueil" className="w-auto p-2">
                  <SceneChoices compact scene={scene} onChange={onScene} />
                </PopoverContent>
              </Popover>
            </div>
          </div>
          <HomeSky look={look} animateSkin={animateSkin} />
          <div className="relative flex shrink-0 justify-center px-5 pt-1 pb-3 short:pb-1">
            <div className="pointer-events-auto w-full max-w-[316px] min-[1400px]:max-w-[344px]">
              <PlayButton
                state={play}
                onPlay={() => onPlay()}
                onOpenConsole={onOpenConsole}
                onStop={onStop}
                version={current ? `${current.name} · ${current.minecraft ?? "…"}` : ""}
                solo={current && !forClover(current)}
                picker={
                  <VersionPicker
                    instances={instances}
                    selected={selectedInstance}
                    onSelect={onSelectInstance}
                    onOpen={onOpenInstance}
                    onCreate={onCreateInstance}
                    onManage={onManageInstances}
                    defaultOpen={versionOpen}
                    games={{ modes, servers: otherServers, busy, onPlayMode: onPlay, onPlayServer, onRenameServer, onRenameError }}
                  />
                }
              />
            </div>
          </div>
        </section>

        <NewsList news={news} minecraft={minecraftNews} onOpen={onReadNews} onOpenMinecraft={onReadMinecraft} onAll={onOpenNews} />

        <aside aria-label="Activité et communauté" className="col-start-2 row-start-1 row-span-2 flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-contain">
          <section aria-labelledby="home-activity-title" className="tile flex shrink-0 flex-col gap-3 p-4 short:gap-2 short:py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <SectionTitle id="home-activity-title" icon={ChartNoAxesColumn}>Ton activité</SectionTitle>
              <button type="button" onClick={onOpenActivity} className="flex shrink-0 items-center gap-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
                Tout voir
                <ArrowRight className="size-3.5" aria-hidden />
              </button>
            </div>
            {sessions === null ? (
              <p role="status" className="py-8 text-xs text-muted-foreground">Chargement de ton activité…</p>
            ) : (
              <RecentActivity sessions={sessions} />
            )}
            {sessions?.length === 0 && <p className="text-[10px] leading-relaxed text-muted-foreground">Lance une partie : elle apparaîtra ici une fois terminée.</p>}
          </section>
          <FriendsCard friends={friends} modes={modes} busy={busy} onPlay={onPlay} onJoinFriend={onJoinFriend} onWrite={onWrite} onOpenPlayer={onOpenPlayer} friendMenu={friendMenu} onOpenFriends={onOpenFriends} onOpenLeaderboard={onOpenLeaderboard} />
          <VoteCard onVote={onVote} />
          <LauncherRewardsCard />
        </aside>
      </div>
    </main>
  );
}
