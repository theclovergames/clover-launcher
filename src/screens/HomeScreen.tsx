import { ArrowRight, Trophy, Users, Wrench } from "lucide-react";

import type { FriendMenuActions } from "@/components/FriendMenu";
import { FriendRow } from "@/components/FriendRow";
import { HomeSky } from "@/components/HomeSky";
import type { Scene } from "@/lib/appearance";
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
import type { ChatFriend, InstanceEntry, MinecraftNewsItem, ModeStatus, NewsItem, PlaySession, PlayState, SkinLook } from "@/types";

type Props = {
  look: SkinLook;
  /** Teinte du ciel derrière le personnage, choisie dans Paramètres → Apparence. */
  scene?: Scene;
  /** Météo réelle dans le ciel (Paramètres → Apparence). */
  skyWeather?: boolean;
  /** Pseudos des vrais joueurs qui passent en élytres dans le ciel : amis, puis haut du classement. */
  skyPlayers?: string[];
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
  /** Amis du compte (ceux des Messages) ; `null` avant la première relève. Carte des fenêtres larges. */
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

/** Amis en ligne d'abord, puis par pseudo. */
const byPresence = (a: ChatFriend, b: ChatFriend) => Number(Boolean(shownStatus(b))) - Number(Boolean(shownStatus(a))) || a.name.localeCompare(b.name, "fr");

/** Comment ajouter des amis, en bas de leur carte : seul s'il n'y en a pas, sous une liste courte. */
function FriendsInvite({ onOpen, className }: { onOpen?: () => void; className?: string }) {
  return (
    <div className={cn("mc-slot flex shrink-0 flex-col items-start gap-2 p-3 [--mc-radius:8px]", className)}>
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

/** Amis, sous l'activité quand la fenêtre est large : où ils sont, les rejoindre, leur écrire. */
function FriendsCard({ friends, modes, busy, onPlay, onJoinFriend, onWrite, onOpenPlayer, friendMenu, onOpenFriends, onOpenLeaderboard }: { friends: ChatFriend[] | null; modes: ModeStatus[]; busy: boolean; onPlay: (mode: string) => void; onJoinFriend?: (code: string) => void; onWrite?: (friend: string) => void; onOpenPlayer?: (name: string) => void; friendMenu?: (friend: ChatFriend) => FriendMenuActions | undefined; onOpenFriends?: () => void; onOpenLeaderboard?: () => void }) {
  const online = friends?.filter((friend) => shownStatus(friend)).length ?? 0;
  return (
    <section aria-labelledby="home-friends-title" className="tile flex min-h-40 flex-1 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="home-friends-title" className="font-display text-xl leading-none">Amis</h2>
        <span className="flex items-center gap-3">
          {friends && friends.length > 0 && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users className="size-3.5" aria-hidden />
              {online > 0 ? `${online} en ligne sur ${friends.length}` : `${friends.length} ami${friends.length > 1 ? "s" : ""}`}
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
        // L'encart suit la liste dans le défilement : en bas de la carte si elle est courte, après le dernier ami sinon.
        <div className="-mx-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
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
          <FriendsInvite onOpen={onOpenLeaderboard} className="mx-2 mt-auto" />
        </div>
      )}
    </section>
  );
}

/**
 * Le joueur d'abord : à gauche, son personnage sous un ciel animé et « Jouer », toute la hauteur ; les
 * modes et les autres serveurs sont dans la dalle ⇆ à côté de « Jouer ». À droite, l'activité et
 * les articles, colonne qui défile si la fenêtre manque de hauteur ; fenêtre large (plein écran),
 * deux colonnes avec les amis sous l'activité.
 */
export function HomeScreen({ look, scene = "forest", skyWeather, skyPlayers = [], onOpenConsole, play, modesBusy, onStop, onPlay, instances, selectedInstance, onSelectInstance, onOpenInstance, onCreateInstance, onManageInstances, versionOpen, animateSkin, modes, otherServers, onPlayServer, onRenameServer, onRenameError, news, minecraftNews, sessions, maintenance = false, onOpenNews, onOpenActivity, onReadNews, onReadMinecraft, onVote, friends = null, onWrite, onJoinFriend, onOpenPlayer, friendMenu, onOpenFriends, onOpenLeaderboard }: Props) {
  const busy = modesBusy ?? play.kind !== "ready";
  const current = instances.find((entry) => entry.id === selectedInstance) ?? instances[0];
  const installed = instances.find((entry) => entry.installed && entry.minecraft);

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      {maintenance && (
        <p role="status" className="flex shrink-0 items-center gap-2.5 rounded-[calc(var(--radius)+4px)] border border-[var(--mc-outline)] bg-accent px-6 py-2 text-[13px] font-semibold text-accent-foreground">
          <Wrench className="size-4 shrink-0" aria-hidden />
          Maintenance en cours : les serveurs peuvent être indisponibles ou redémarrer. Suis les annonces sur le Discord.
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_clamp(310px,37%,432px)] gap-2 min-[1600px]:grid-cols-[minmax(0,1fr)_clamp(660px,48%,960px)]">
        <section aria-label="Jouer à Clover Games" className="tile relative flex min-h-0 min-w-0 flex-col overflow-hidden text-white">
          <HomeSky scene={scene} version={installed?.minecraft} players={skyPlayers} skyWeather={skyWeather} look={look} animateSkin={animateSkin} />
          <div className="pointer-events-none relative mt-auto flex shrink-0 justify-center px-5 pt-1 pb-5">
            <div className="pointer-events-auto w-full max-w-[300px] min-[1400px]:max-w-[344px]">
              <PlayButton
                compact
                state={play}
                onPlay={() => onPlay()}
                onOpenConsole={onOpenConsole}
                onStop={onStop}
                version={current ? `${current.name} · ${current.minecraft ?? "…"}${forClover(current) ? "" : " · solo"}` : ""}
                picker={
                  <VersionPicker
                    compact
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

        <div className="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-contain min-[1600px]:grid min-[1600px]:grid-cols-2 min-[1600px]:grid-rows-[auto_minmax(160px,1fr)_auto]">
          <NewsList news={news} minecraft={minecraftNews} onOpen={onReadNews} onOpenMinecraft={onReadMinecraft} onAll={onOpenNews} />
          <RecentActivity sessions={sessions} onOpen={onOpenActivity} />
          <div className="tile shrink-0 divide-y divide-border min-[1600px]:col-start-1 min-[1600px]:row-start-3">
            <LauncherRewardsCard />
            <VoteCard onVote={onVote} />
          </div>
          <div className="hidden min-h-0 min-w-0 flex-col min-[1600px]:col-start-2 min-[1600px]:row-span-2 min-[1600px]:row-start-2 min-[1600px]:flex">
            <FriendsCard friends={friends} modes={modes} busy={busy} onPlay={onPlay} onJoinFriend={onJoinFriend} onWrite={onWrite} onOpenPlayer={onOpenPlayer} friendMenu={friendMenu} onOpenFriends={onOpenFriends} onOpenLeaderboard={onOpenLeaderboard} />
          </div>
        </div>
      </div>
    </main>
  );
}
