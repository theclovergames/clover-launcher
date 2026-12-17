import {
  ArrowDown,
  Ban,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CircleAlert,
  CloudOff,
  Copy,
  Ellipsis,
  Flag,
  Gamepad2,
  Globe,
  LogOut,
  type LucideIcon,
  Monitor,
  PenLine,
  Play,
  Reply,
  RotateCcw,
  Send,
  SendHorizontal,
  SmilePlus,
  Trash2,
  UserMinus,
  UserPlus,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { type FormEvent, type KeyboardEvent, type ReactNode, type UIEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { EmojiPanel, EmojiPicker } from "@/components/EmojiPicker";
import { EmptyState } from "@/components/EmptyState";
import { CONTEXT, type ConversationActions, ConversationMenuItems, DROPDOWN, type MenuParts, RightClickMenu, useFriendActions } from "@/components/FriendMenu";
import { GifPicker } from "@/components/GifPicker";
import { InlineRename } from "@/components/InlineRename";
import { usePageVisible } from "@/components/Page";
import { SearchField } from "@/components/SearchField";
import { StatusDot, StatusMenu } from "@/components/StatusMenu";
import { Tabs } from "@/components/Tabs";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { AVAILABILITIES, type ChosenStatus, shownStatus } from "@/lib/availability";
import { countBadge, primaryButton, secondaryButton } from "@/lib/buttons";
import { CHAT_RULES_VERSION } from "@/lib/chat-rules";
import { QUICK_REACTIONS } from "@/lib/emojis";
import { findMode, headUrl, joinableMode, presence } from "@/lib/friends";
import {
  BODY_MAX,
  canEdit,
  clock,
  codePoints,
  conversationList,
  COUNTER_FROM,
  firstUnreadId,
  GROUP_MEMBERS_MAX,
  groupByDay,
  groupPreviewText,
  isEmojiOnly,
  lastIncomingId,
  mergeMessages,
  previewText,
  reactionChips,
  sameRun,
  seenMessageId,
  shortWhen,
  toggledReaction,
  toPreview,
  updateConversation,
  updateGroup,
  withLast,
} from "@/lib/messages";
import { cn } from "@/lib/utils";
import { ChatRulesDialog, type Confirmation, ConfirmDialog, GroupDialog, ReportDialog } from "@/screens/Dialogs";
import type { BlockedPlayer, ChatFriend, ChatMessage, Conversation, FriendRequest, GifResult, Group, GroupMember, GroupMessage, Inbox, MessagePreview, MessageSource, Thread } from "@/types";

/** Conversation ouverte : nouveaux messages toutes les 3 s au premier plan, 5 s fenêtre visible derrière une autre (le site où l'on écrit). */
const THREAD_POLL_MS = 3_000;
const THREAD_BACKGROUND_POLL_MS = 5_000;
/** Liste des conversations, tant que la page est ouverte : 5 s fenêtre visible, 30 s cachée. */
const LIST_POLL_MS = 5_000;
const LIST_HIDDEN_POLL_MS = 30_000;
/** Distance du bas sous laquelle la conversation suit les nouveaux messages. */
const STICK_PX = 64;
/** Distance du haut où les messages plus anciens se chargent. */
const OLDER_PX = 160;
/** Hauteur maximale du champ avant qu'il défile. */
const COMPOSER_MAX_PX = 160;
/** « En train d'écrire » redit au site au plus toutes les 3 s pendant la frappe (oublié après 6 s). */
const TYPING_EVERY_MS = 3_000;
/** Largeur d'un GIF dans la conversation (rendu `fixed_width` de Giphy). */
const GIF_WIDTH_PX = 240;

type Mode = { id: string; name: string; quickPlay: boolean };

export type MessagesServices = Pick<
  typeof api,
  | "messageThread"
  | "sendMessage"
  | "sendGif"
  | "editMessage"
  | "reactMessage"
  | "deleteMessage"
  | "markMessagesRead"
  | "sendTyping"
  | "setConversationState"
  | "reportMessage"
  | "searchGifs"
  | "sendFriendRequest"
  | "answerFriendRequest"
  | "removeFriend"
  | "blockedPlayers"
  | "blockPlayer"
  | "unblockPlayer"
  | "chatRules"
  | "acceptChatRules"
  | "createGroup"
  | "renameGroup"
  | "addGroupMembers"
  | "removeGroupMember"
  | "groupMessages"
  | "sendGroupMessage"
  | "sendGroupGif"
  | "deleteGroupMessage"
  | "markGroupRead"
  | "setGroupMuted"
>;

type Props = {
  /** UUID de l'ami dont la conversation est ouverte. */
  friend: string | null;
  onOpen: (friend: string | null) => void;
  /** Identifiant du groupe ouvert. */
  group: number | null;
  onOpenGroup: (group: number) => void;
  /** Conversations relevées par l'application (pastille de la colonne) ; `null` avant la première relève. */
  inbox: Inbox | null;
  /** Dernière relève échouée (site injoignable, messages pas encore en ligne). */
  inboxError: string | null;
  refreshInbox: () => Promise<void>;
  /** Changement local de la liste (lu, envoyé, archivé), sans attendre la relève suivante. */
  updateInbox: (change: (inbox: Inbox) => Inbox) => void;
  /** Change à chaque évènement du flux du site : le fil ouvert se relit sans attendre. */
  changes?: number;
  /** UUID des amis en train d'écrire au joueur (flux du site). */
  typing?: string[];
  /** Modes du manifeste : nom et Quick Play, pour « Rejoindre ». */
  modes: Mode[];
  /** Jeu en préparation ou déjà lancé : « Rejoindre » ne lance rien. */
  playBusy: boolean;
  onPlay: (mode: string) => void;
  onNotice: (message: string) => void;
  /** Ouvre le profil d'un joueur, par son pseudo. */
  onOpenPlayer: (name: string) => void;
  /** Pseudo du compte actif, et son statut choisi (en bas de la liste des conversations). */
  me: string;
  /** UUID du compte actif : sa place dans les groupes (propriétaire, quitter). */
  meUuid: string;
  status: ChosenStatus;
  onStatus: (next: ChosenStatus) => void;
  /** Sources de données, remplacées par des exemples sur la planche. */
  services?: MessagesServices;
};

const plain = (uuid: string) => uuid.replace(/-/g, "").toLowerCase();
const fullDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeStyle: "short" });

const ORIGIN: Record<MessageSource, { Icon: LucideIcon; label: string }> = {
  game: { Icon: Gamepad2, label: "écrit en jeu" },
  launcher: { Icon: Monitor, label: "écrit dans le launcher" },
  site: { Icon: Globe, label: "écrit sur le site" },
};

const windowActive = () => !document.hidden && document.hasFocus();
const smooth = (): ScrollBehavior => (document.documentElement.classList.contains("reduce-motion") ? "auto" : "smooth");

/**
 * Amène `target` dans la zone qui défile, en haut ou au milieu, sans faire défiler les panneaux
 * autour (`scrollIntoView` décalerait aussi les conteneurs en `overflow: hidden`).
 */
function scrollWithin(box: HTMLElement, target: HTMLElement, align: "start" | "center", behavior: ScrollBehavior = "auto") {
  const offset = target.getBoundingClientRect().top - box.getBoundingClientRect().top;
  const top = box.scrollTop + offset - (align === "center" ? (box.clientHeight - target.offsetHeight) / 2 : 12);
  box.scrollTo({ top, behavior });
}

/**
 * État de la fenêtre : `active` (visible et au premier plan) marque la conversation lue ;
 * `visible` (même derrière une autre fenêtre) suffit pour la relever.
 */
function useWindowState() {
  const pageVisible = usePageVisible();
  const read = () => ({ active: windowActive(), visible: !document.hidden });
  const [state, setState] = useState(read);
  useEffect(() => {
    const update = () => setState((previous) => {
      const next = read();
      return next.active === previous.active && next.visible === previous.visible ? previous : next;
    });
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return pageVisible ? state : { active: false, visible: false };
}

function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-pulse rounded-lg bg-white/[0.04]", className)} />;
}

/** Tête de l'ami, avec la pastille de son statut (en ligne, occupé, absent) ; grisée hors ligne. */
function FriendHead({ friend, size }: { friend: ChatFriend; size: number }) {
  const shown = shownStatus(friend);
  return (
    <span className="relative shrink-0">
      <img src={headUrl(friend.name)} alt="" width={size} height={size} draggable={false} style={{ width: size, height: size }} className={cn("pixelated rounded-[4px]", !shown && "opacity-60 grayscale-[35%]")} />
      <StatusDot availability={shown} />
    </span>
  );
}

/** Bouton icône d'un en-tête (ajouter un ami, nouveau groupe, options, membres). */
const ICON_BUTTON =
  "grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground data-[state=open]:bg-white/[0.06] data-[state=open]:text-foreground";

/** Ligne de la liste, conversation ou groupe : son image, son dernier message et ses non-lus. */
function ListRow(props: {
  label: string;
  menu: ReactNode;
  selected: boolean;
  onOpen: () => void;
  avatar: ReactNode;
  title: string;
  /** Après le nom : le mode où joue l'ami. */
  extra?: ReactNode;
  /** Date du dernier message. */
  at: number | null;
  preview: string;
  deleted: boolean;
  unread: number;
  muted: boolean;
}) {
  const { unread, muted } = props;
  const loud = unread > 0 && !muted;
  return (
    <li>
      <RightClickMenu label={props.label} menu={props.menu}>
        <button
          type="button"
          aria-current={props.selected ? "true" : undefined}
          onClick={props.onOpen}
          className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors", props.selected ? "bg-primary/12 ring-1 ring-primary/25 ring-inset" : "hover:bg-white/[0.04]")}
        >
          {props.avatar}
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className={cn("truncate text-[13px]", loud ? "font-extrabold" : "font-bold")}>{props.title}</span>
              {props.extra}
              {props.at !== null && <span className={cn("ml-auto shrink-0 text-[11px] tabular-nums", loud ? "text-foreground" : "text-muted-foreground")}>{shortWhen(props.at, Date.now())}</span>}
            </span>
            <span className="flex min-w-0 items-center gap-2">
              <span className={cn("min-w-0 flex-1 truncate text-xs", loud ? "text-foreground" : "text-muted-foreground", props.deleted && "italic")}>{props.preview}</span>
              {muted && <BellOff className="size-3.5 shrink-0 text-muted-foreground" aria-label="Notifications coupées" />}
              {unread > 0 && (
                <span className={cn(countBadge, "shrink-0", muted && "bg-secondary text-muted-foreground")}>
                  {unread > 99 ? "99+" : unread}
                  <span className="sr-only"> non lu{unread > 1 ? "s" : ""}</span>
                </span>
              )}
            </span>
          </span>
        </button>
      </RightClickMenu>
    </li>
  );
}

function ConversationRow({ conversation, selected, modes, onOpen, actions }: { conversation: Conversation; selected: boolean; modes: Mode[]; onOpen: () => void; actions: ConversationActions }) {
  const { friend, last } = conversation;
  // Le mode où il joue ; son statut, la pastille de sa tête le dit déjà.
  const where = friend.server ? (findMode(modes, friend.server)?.name ?? friend.server) : null;
  return (
    <ListRow
      label={`Actions pour la conversation avec ${friend.name}`}
      menu={<ConversationMenuItems parts={CONTEXT} actions={actions} />}
      selected={selected}
      onOpen={onOpen}
      avatar={<FriendHead friend={friend} size={36} />}
      title={friend.name}
      extra={where && <span className="min-w-0 truncate text-[11px] text-primary">{where}</span>}
      at={last?.at ?? null}
      preview={last ? `${last.fromMe ? "Toi : " : ""}${previewText(last)}` : conversation.canWrite ? "Aucun message" : "Ancien ami"}
      deleted={Boolean(last?.deleted)}
      unread={conversation.unread}
      muted={conversation.muted}
    />
  );
}

/** Image d'un groupe : les têtes de deux membres en quinconce, ou une icône sans autre membre. */
function GroupAvatar({ members, size }: { members: GroupMember[]; size: number }) {
  const [front, back] = members;
  const head = Math.round(size * 0.7);
  const image = (member: GroupMember, className: string) => (
    <img src={headUrl(member.name)} alt="" width={head} height={head} draggable={false} style={{ width: head, height: head }} className={cn("pixelated absolute rounded-[4px]", className)} />
  );
  return (
    <span aria-hidden className="relative shrink-0" style={{ width: size, height: size }}>
      {!front ? (
        <span className="grid size-full place-items-center rounded-[4px] bg-secondary text-muted-foreground">
          <UsersRound className="size-1/2" />
        </span>
      ) : back ? (
        <>
          {image(back, "top-0 right-0")}
          {/* Contour sombre : la tête de devant se détache sur n'importe quel fond de ligne. */}
          {image(front, "bottom-0 left-0 shadow-[0_0_0_2px_rgb(0_0_0/0.45)]")}
        </>
      ) : (
        image(front, "inset-0 m-auto")
      )}
    </span>
  );
}

/** Actions sur un groupe, depuis la liste ou son en-tête. */
type GroupActions = { muted: boolean; onMute: () => void; onLeave: () => void };

function GroupMenuItems({ parts: { Item, Separator }, actions }: { parts: MenuParts; actions: GroupActions }) {
  return (
    <>
      <Item onSelect={actions.onMute}>
        {actions.muted ? <Bell aria-hidden /> : <BellOff aria-hidden />}
        {actions.muted ? "Rétablir les notifications" : "Couper les notifications"}
      </Item>
      <Separator />
      <Item destructive onSelect={actions.onLeave}>
        <LogOut aria-hidden />
        Quitter le groupe
      </Item>
    </>
  );
}

type RequestAction = "accept" | "decline" | "cancel";

const REQUEST_DONE: Record<RequestAction, (name: string) => string> = {
  accept: (name) => `${name} est maintenant ton ami.`,
  decline: (name) => `Demande de ${name} refusée.`,
  cancel: (name) => `Demande à ${name} annulée.`,
};

/** Bouton icône d'une demande : accepter, refuser, annuler. */
function RequestButton({ label, tone, busy, onClick, children }: { label: string; tone: "primary" | "plain"; busy: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(tone === "primary" ? primaryButton : secondaryButton, "size-8 shrink-0 px-0 [--mc-radius:5px]")}
    >
      {children}
    </button>
  );
}

/**
 * Demandes d'amis en attente, au-dessus des conversations : celles reçues à accepter ou refuser,
 * celles envoyées à annuler. Un pseudo ouvre le profil du joueur.
 */
function FriendRequests({ requests, busy, onAnswer, onOpenPlayer }: { requests: Inbox["requests"]; busy: string | null; onAnswer: (request: FriendRequest, action: RequestAction) => void; onOpenPlayer: (name: string) => void }) {
  const row = (request: FriendRequest, incoming: boolean) => (
    <RightClickMenu
      key={request.uuid}
      label={`Demande ${incoming ? "de" : "à"} ${request.name}`}
      menu={
        <>
          <ContextMenuItem onSelect={() => onOpenPlayer(request.name)}>
            <UserRound aria-hidden />
            Voir le profil
          </ContextMenuItem>
          <ContextMenuSeparator />
          {incoming ? (
            <>
              <ContextMenuItem disabled={busy === request.uuid} onSelect={() => onAnswer(request, "accept")}>
                <Check aria-hidden />
                Accepter
              </ContextMenuItem>
              <ContextMenuItem destructive disabled={busy === request.uuid} onSelect={() => onAnswer(request, "decline")}>
                <X aria-hidden />
                Refuser
              </ContextMenuItem>
            </>
          ) : (
            <ContextMenuItem destructive disabled={busy === request.uuid} onSelect={() => onAnswer(request, "cancel")}>
              <X aria-hidden />
              Annuler la demande
            </ContextMenuItem>
          )}
        </>
      }
    >
      <li className="flex items-center gap-3 rounded-lg px-2.5 py-2">
        <img src={headUrl(request.name)} alt="" width={36} height={36} draggable={false} className="pixelated size-9 shrink-0 rounded-[4px]" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <button type="button" onClick={() => onOpenPlayer(request.name)} title={`Voir le profil de ${request.name}`} className="truncate text-left text-[13px] font-bold underline-offset-2 hover:underline">
            {request.name}
          </button>
          <span className="truncate text-[11px] text-muted-foreground">{incoming ? "Veut devenir ton ami" : "Demande envoyée"}</span>
        </span>
        {incoming ? (
          <>
            <RequestButton label={`Accepter la demande de ${request.name}`} tone="primary" busy={busy === request.uuid} onClick={() => onAnswer(request, "accept")}>
              <Check className="size-4" aria-hidden />
            </RequestButton>
            <RequestButton label={`Refuser la demande de ${request.name}`} tone="plain" busy={busy === request.uuid} onClick={() => onAnswer(request, "decline")}>
              <X className="size-4" aria-hidden />
            </RequestButton>
          </>
        ) : (
          <RequestButton label={`Annuler la demande à ${request.name}`} tone="plain" busy={busy === request.uuid} onClick={() => onAnswer(request, "cancel")}>
            <X className="size-4" aria-hidden />
          </RequestButton>
        )}
      </li>
    </RightClickMenu>
  );
  return (
    <section aria-labelledby="friend-requests" className="mb-2 border-b border-border pb-2">
      <h2 id="friend-requests" className="flex items-center gap-2 px-2.5 pt-1 pb-1 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
        Demandes d'amis
        {requests.incoming.length > 0 && <span className={cn(countBadge, "normal-case")}>{requests.incoming.length}</span>}
      </h2>
      <ul className="flex flex-col gap-0.5">
        {requests.incoming.map((request) => row(request, true))}
        {requests.outgoing.map((request) => row(request, false))}
      </ul>
    </section>
  );
}

/** Joueurs bloqués, sous les conversations : un pseudo ouvre le profil, « Débloquer » les laisse de nouveau écrire. */
function BlockedPlayers({ players, busy, onUnblock, onOpenPlayer }: { players: BlockedPlayer[]; busy: string | null; onUnblock: (player: BlockedPlayer) => void; onOpenPlayer: (name: string) => void }) {
  return (
    <section aria-labelledby="blocked-players" className="mt-2 border-t border-border pt-2">
      <h2 id="blocked-players" className="px-2.5 pt-1 pb-1 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
        Joueurs bloqués
      </h2>
      <ul className="flex flex-col gap-0.5">
        {players.map((player) => (
          <li key={player.uuid} className="flex items-center gap-3 rounded-lg px-2.5 py-2">
            <img src={headUrl(player.name)} alt="" width={36} height={36} draggable={false} className="pixelated size-9 shrink-0 rounded-[4px] opacity-60 grayscale-[35%]" />
            <button type="button" onClick={() => onOpenPlayer(player.name)} title={`Voir le profil de ${player.name}`} className="min-w-0 flex-1 truncate text-left text-[13px] font-bold underline-offset-2 hover:underline">
              {player.name}
            </button>
            <button type="button" disabled={busy === player.uuid} onClick={() => onUnblock(player)} aria-label={`Débloquer ${player.name}`} className={cn(secondaryButton, "h-8 shrink-0 px-2.5 text-xs [--mc-radius:5px]")}>
              Débloquer
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** « Ajouter un ami » : une demande par pseudo, à un joueur déjà venu sur le serveur. */
function AddFriend({ onSend }: { onSend: (name: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const valid = /^[A-Za-z0-9_]{3,16}$/.test(name.trim());
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || sending) return;
    setSending(true);
    const sent = await onSend(name.trim());
    setSending(false);
    if (sent) {
      setName("");
      setOpen(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Ajouter un ami" title="Ajouter un ami" className={ICON_BUTTON}>
          <UserPlus className="size-5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="mc-frame w-[300px] border-[var(--mc-outline)] bg-card p-3 ring-0">
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">Ajouter un ami</span>
            <input
              autoFocus
              value={name}
              maxLength={16}
              onChange={(event) => setName(event.target.value)}
              placeholder="Pseudo Minecraft"
              spellCheck={false}
              className="h-10 w-full rounded-md border border-border bg-sunken px-3 text-sm text-foreground outline-none select-text placeholder:text-muted-foreground/70 focus:border-accent"
            />
          </label>
          <p className="text-[11px] leading-snug text-muted-foreground">Le joueur doit être déjà venu sur Clover Games. Il reçoit ta demande en jeu, sur le site et dans le launcher.</p>
          <button type="submit" disabled={!valid || sending} className={primaryButton}>
            {sending ? <Spinner className="size-4" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
            Envoyer la demande
          </button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** Colonne des conversations et des groupes : toutes ou archivées, recherche par nom, demandes d'amis en tête. */
function ConversationList({
  inbox,
  error,
  selected,
  modes,
  onOpen,
  selectedGroup,
  onOpenGroup,
  groupActionsFor,
  onNewGroup,
  meUuid,
  requestBusy,
  onAnswer,
  onSendRequest,
  onOpenPlayer,
  actionsFor,
  blocked,
  onUnblock,
  me,
  status,
  onStatus,
}: {
  inbox: Inbox | null;
  error: string | null;
  selected: string | null;
  modes: Mode[];
  onOpen: (friend: string) => void;
  selectedGroup: number | null;
  onOpenGroup: (group: number) => void;
  groupActionsFor: (group: Group) => GroupActions;
  onNewGroup: () => void;
  meUuid: string;
  requestBusy: string | null;
  onAnswer: (request: FriendRequest, action: RequestAction) => void;
  onSendRequest: (name: string) => Promise<boolean>;
  onOpenPlayer: (name: string) => void;
  actionsFor: (conversation: Conversation) => ConversationActions;
  blocked: BlockedPlayer[];
  onUnblock: (player: BlockedPlayer) => void;
  me: string;
  status: ChosenStatus;
  onStatus: (next: ChosenStatus) => void;
}) {
  const [view, setView] = useState<"all" | "archived">("all");
  const [query, setQuery] = useState("");
  const conversations = inbox?.conversations ?? [];
  const groups = inbox?.groups ?? [];
  const shown = conversationList(conversations, groups, query, view === "archived");
  const archived = conversations.filter((conversation) => conversation.archived).length;
  const requests = inbox?.requests ?? { incoming: [], outgoing: [] };
  const showRequests = view === "all" && !query.trim() && requests.incoming.length + requests.outgoing.length > 0;
  return (
    <aside aria-label="Conversations" className="flex w-[clamp(260px,32%,340px)] shrink-0 flex-col border-r border-border">
      <div className="flex flex-col gap-3 px-4 pt-6 pb-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-[28px] leading-none">Messages</h1>
          <div className="flex items-center gap-1">
            <button type="button" onClick={onNewGroup} aria-label="Nouveau groupe" title="Nouveau groupe" className={ICON_BUTTON}>
              <UsersRound className="size-5" aria-hidden />
            </button>
            <AddFriend onSend={onSendRequest} />
          </div>
        </div>
        <Tabs
          label="Conversations affichées"
          items={[
            { id: "all", label: "Toutes" },
            { id: "archived", label: "Archivées", count: archived > 0 ? archived : undefined },
          ]}
          value={view}
          onChange={setView}
        />
        <SearchField label="Chercher un ami ou un groupe" placeholder="Chercher un ami ou un groupe" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {showRequests && <FriendRequests requests={requests} busy={requestBusy} onAnswer={onAnswer} onOpenPlayer={onOpenPlayer} />}
        {!inbox ? (
          <div className="flex flex-col gap-1.5 px-1">
            {[0, 1, 2, 3, 4].map((index) => (
              <Skeleton key={index} className="h-[52px]" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <p className="px-3 py-8 text-center text-[13px] text-muted-foreground">
            {query.trim()
              ? `${groups.length > 0 ? "Aucun ami ni groupe" : "Aucun ami"} ne s'appelle « ${query.trim()} ».`
              : view === "archived"
                ? "Aucune conversation archivée."
                : conversations.length === 0
                  ? "Pas encore d'amis : ajoute-en un avec le bouton en haut, depuis le Classement ou le profil d'un joueur."
                  : "Toutes tes conversations sont archivées."}
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {shown.map((item) =>
              item.kind === "friend" ? (
                <ConversationRow
                  key={item.conversation.friend.uuid}
                  conversation={item.conversation}
                  selected={selected !== null && plain(selected) === plain(item.conversation.friend.uuid)}
                  modes={modes}
                  onOpen={() => onOpen(item.conversation.friend.uuid)}
                  actions={actionsFor(item.conversation)}
                />
              ) : (
                <ListRow
                  key={`group-${item.group.id}`}
                  label={`Actions pour le groupe ${item.group.name}`}
                  menu={<GroupMenuItems parts={CONTEXT} actions={groupActionsFor(item.group)} />}
                  selected={selectedGroup === item.group.id}
                  onOpen={() => onOpenGroup(item.group.id)}
                  avatar={<GroupAvatar members={item.group.members.filter((member) => plain(member.uuid) !== plain(meUuid))} size={36} />}
                  title={item.group.name}
                  extra={<UsersRound className="size-3 shrink-0 self-center text-muted-foreground" aria-label="Groupe" />}
                  at={item.group.last?.at ?? null}
                  preview={item.group.last ? groupPreviewText(item.group.last) : "Aucun message"}
                  deleted={Boolean(item.group.last?.deleted)}
                  unread={item.group.unread}
                  muted={item.group.muted}
                />
              ),
            )}
          </ul>
        )}
        {view === "all" && !query.trim() && blocked.length > 0 && <BlockedPlayers players={blocked} busy={requestBusy} onUnblock={onUnblock} onOpenPlayer={onOpenPlayer} />}
      </div>
      {inbox && error && (
        <p role="status" className="flex items-start gap-2 border-t border-border px-4 py-2.5 text-[11px] leading-snug text-muted-foreground">
          <CloudOff className="mt-px size-3.5 shrink-0" aria-hidden />
          Liste non actualisée : {error}
        </p>
      )}
      {me && (
        <div className="shrink-0 border-t border-border p-2">
          <StatusMenu name={me} status={status} onChange={onStatus} />
        </div>
      )}
    </aside>
  );
}

type Draft = { kind: "text"; body: string } | { kind: "gif"; gif: GifResult };
/** Message écrit ici, en route vers le site, ou refusé (avec « Réessayer »). */
type Pending = { local: string; draft: Draft; replyTo: MessagePreview | null; at: number; state: "sending" | "failed"; error?: string };

/** Conversation chargée : messages, curseurs du site et état de la conversation. */
type Loaded = {
  messages: ChatMessage[];
  /** Des messages plus anciens restent à charger. */
  hasMore: boolean;
  lastReadId: number;
  seenUpTo: number;
  canWrite: boolean;
  archived: boolean;
  muted: boolean;
  friend: ChatFriend;
  /** Heure du site à la dernière relève : la suivante demande les modifications depuis. */
  since: number;
  /** Écart entre l'heure du site et celle du poste, pour le délai de modification. */
  offset: number;
};

const fromThread = (thread: Thread): Loaded => ({
  messages: thread.messages,
  hasMore: thread.hasMore,
  lastReadId: thread.lastReadId,
  seenUpTo: thread.seenUpTo,
  canWrite: thread.canWrite,
  archived: thread.archived,
  muted: thread.muted,
  friend: thread.friend,
  since: thread.now,
  offset: thread.now ? thread.now - Date.now() : 0,
});

/**
 * Ligne de la conversation : message du site, ou message en route. Dans un groupe, `sender` et
 * `senderName` disent qui a écrit un message reçu (une suite par auteur).
 */
type Entry = { key: string; at: number; fromMe: boolean; source: MessageSource; message: ChatMessage | null; pending: Pending | null; sender?: string; senderName?: string };

const entryOf = (message: ChatMessage): Entry => ({ key: `m${message.id}`, at: message.at, fromMe: message.fromMe, source: message.source, message, pending: null });
const groupEntryOf = (message: GroupMessage): Entry => ({ ...entryOf(message), ...(message.fromMe ? {} : { sender: message.sender.uuid, senderName: message.sender.name }) });
const pendingEntry = (pending: Pending): Entry => ({ key: pending.local, at: pending.at, fromMe: true, source: "launcher", message: null, pending });

/** Texte d'un message dans une confirmation ou un signalement. */
const excerpt = (message: ChatMessage) => (message.kind === "gif" ? (message.body ? `GIF : ${message.body}` : "GIF") : message.body);

/** Copie la sélection faite dans le message, sinon tout son texte (l'adresse d'un GIF). */
function copyMessage(message: ChatMessage, done: () => void) {
  const selected = window.getSelection()?.toString() ?? "";
  const whole = message.kind === "gif" ? (message.gif?.url ?? message.body) : message.body;
  void navigator.clipboard.writeText(selected && message.kind === "text" && message.body.includes(selected) ? selected : whole).then(done, () => {});
}

/** Règles du chat : relues à chaque conversation ouverte (`key`), l'accord a pu venir du jeu entre-temps. */
function useChatRules(services: MessagesServices, key: string) {
  const [rules, setRules] = useState<"unknown" | "ok" | "needed">("unknown");
  const [rulesOpen, setRulesOpen] = useState(false);
  useEffect(() => {
    let live = true;
    services.chatRules().then(
      (version) => {
        if (!live) return;
        const needed = version < CHAT_RULES_VERSION;
        setRules(needed ? "needed" : "ok");
        setRulesOpen(needed);
      },
      // Accord illisible : le chat reste ouvert plutôt que bloqué sans recours.
      () => live && setRules("ok"),
    );
    return () => {
      live = false;
    };
  }, [services, key]);
  return { rules, setRules, rulesOpen, setRulesOpen };
}

type MessageActions = {
  /** Réagir avec un émoji ; `reacted` : sa réaction actuelle. */
  onReact?: (emoji: string) => void;
  reacted?: string | null;
  onReply?: () => void;
  onEdit?: () => void;
  onCopy?: () => void;
  /** Absent dans un groupe : on n'y supprime que ses messages, pour tous. */
  onDeleteForMe?: () => void;
  onDeleteForAll?: () => void;
  onReport?: () => void;
};

function MessageMenuItems({ parts: { Item, Separator }, actions }: { parts: MenuParts; actions: MessageActions }) {
  const { onReact } = actions;
  return (
    <>
      {onReact && (
        <>
          <div role="group" aria-label="Réagir" className="flex gap-0.5">
            {QUICK_REACTIONS.map((emoji) => (
              <Item key={emoji} aria-label={`Réagir avec ${emoji}`} title="Réagir" onSelect={() => onReact(emoji)} className={cn("size-8 justify-center p-0 text-lg", actions.reacted === emoji && "bg-primary/15")}>
                {emoji}
              </Item>
            ))}
          </div>
          <Separator />
        </>
      )}
      {actions.onReply && (
        <Item onSelect={actions.onReply}>
          <Reply aria-hidden />
          Répondre
        </Item>
      )}
      {actions.onEdit && (
        <Item onSelect={actions.onEdit}>
          <PenLine aria-hidden />
          Modifier
        </Item>
      )}
      {actions.onCopy && (
        <Item onSelect={actions.onCopy}>
          <Copy aria-hidden />
          Copier
        </Item>
      )}
      {(actions.onDeleteForMe || actions.onDeleteForAll || actions.onReport) && <Separator />}
      {actions.onDeleteForMe && (
        <Item destructive onSelect={actions.onDeleteForMe}>
          <Trash2 aria-hidden />
          Supprimer pour moi
        </Item>
      )}
      {actions.onDeleteForAll && (
        <Item destructive onSelect={actions.onDeleteForAll}>
          <Trash2 aria-hidden />
          Supprimer pour tous
        </Item>
      )}
      {actions.onReport && (
        <Item destructive onSelect={actions.onReport}>
          <Flag aria-hidden />
          Signaler
        </Item>
      )}
    </>
  );
}

/** Bouton qui n'apparaît qu'au survol (ou au clavier) d'un message. */
const HOVER_BUTTON =
  "grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/message:opacity-100 hover:bg-white/[0.06] hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100";

/** Réactions rapides, puis tous les émojis ; un choix ferme la fenêtre. */
function ReactionPicker({ mine, reacted, onReact }: { mine: boolean; reacted: string | null; onReact: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (emoji: string) => {
    setOpen(false);
    onReact(emoji);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Réagir" title="Réagir" className={HOVER_BUTTON}>
          <SmilePlus className="size-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align={mine ? "end" : "start"} sideOffset={6} className="mc-frame w-[328px] gap-2 border-[var(--mc-outline)] bg-card p-2 ring-0">
        <div role="group" aria-label="Réactions rapides" className="flex justify-between border-b border-border pb-1.5">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-pressed={reacted === emoji}
              onClick={() => pick(emoji)}
              className={cn("grid size-10 place-items-center rounded-lg text-2xl leading-none transition-transform hover:bg-white/[0.06] motion-safe:hover:scale-110", reacted === emoji && "bg-primary/15 ring-1 ring-primary/40 ring-inset")}
            >
              {emoji}
            </button>
          ))}
        </div>
        <EmojiPanel onPick={pick} />
      </PopoverContent>
    </Popover>
  );
}

function MessageMenu({ mine, actions }: { mine: boolean; actions: MessageActions }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Actions du message" className={HOVER_BUTTON}>
          <Ellipsis className="size-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={mine ? "end" : "start"} aria-label="Actions du message">
        <MessageMenuItems parts={DROPDOWN} actions={actions} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Citation du message auquel on répond ; un clic y ramène s'il est chargé. */
function Quote({ preview, friendName, onJump }: { preview: MessagePreview; friendName: string; onJump?: () => void }) {
  return (
    <button
      type="button"
      onClick={onJump}
      disabled={!onJump}
      className="mb-1.5 flex w-full min-w-0 flex-col items-start gap-0.5 border-l-2 border-current/35 pl-2 text-left text-xs transition-opacity enabled:hover:opacity-100 disabled:cursor-default opacity-80"
    >
      <span className="font-bold">{preview.fromMe ? "Toi" : friendName}</span>
      <span className={cn("line-clamp-2 break-words text-muted-foreground [overflow-wrap:anywhere]", preview.deleted && "italic")}>{previewText(preview)}</span>
    </button>
  );
}

/**
 * Un message : bulle à droite pour les siens, à gauche avec la tête de l'ami en fin de suite pour
 * les siens à lui. Sous la dernière bulle d'une suite : l'heure, l'origine (jeu, launcher, site),
 * « modifié » et « Vu ».
 */
function MessageRow(props: {
  entry: Entry;
  /** L'ami, ou dans un groupe l'auteur du message : sa tête en fin de suite. */
  friend: Pick<ChatFriend, "name">;
  /** Dans un groupe : pseudo de l'auteur, au-dessus de la première bulle de sa suite. */
  author?: string;
  runStart: boolean;
  runEnd: boolean;
  seen: boolean;
  highlighted: boolean;
  actions: MessageActions | null;
  onJump: (id: number) => void;
  onRetry: () => void;
  onDiscard: () => void;
  onMediaLoad: () => void;
}) {
  const { entry, friend, runStart, runEnd, seen, highlighted, actions } = props;
  const message = entry.message;
  const pending = entry.pending;
  const mine = entry.fromMe;
  const kind = message?.kind ?? pending?.draft.kind ?? "text";
  const deleted = message?.deleted ?? false;
  const body = message ? message.body : pending?.draft.kind === "text" ? pending.draft.body : pending?.draft.kind === "gif" ? pending.draft.gif.title : "";
  const gif = message ? message.gif : pending?.draft.kind === "gif" ? pending.draft.gif : null;
  const replyTo = message?.replyTo ?? pending?.replyTo ?? null;
  const emojiOnly = kind === "text" && !deleted && !replyTo && isEmojiOnly(body);
  const failed = pending?.state === "failed";
  const origin = ORIGIN[entry.source];
  const showMeta = runEnd || Boolean(message?.editedAt) || seen || pending !== null;
  const chips = message && !deleted ? reactionChips(message.reactions) : [];

  return (
    <li id={message ? `message-${message.id}` : undefined} className={cn("group/message flex items-end gap-2", mine && "flex-row-reverse", runStart ? "mt-3" : "mt-0.5")}>
      {!mine && <span className="w-7 shrink-0">{runEnd && <img src={headUrl(friend.name)} alt="" width={28} height={28} draggable={false} className="pixelated size-7 rounded-[4px]" />}</span>}
      <div className={cn("flex max-w-[min(72%,540px)] min-w-0 flex-col gap-1", mine ? "items-end" : "items-start")}>
        {props.author && runStart && <span className="truncate px-1 text-[11px] font-bold text-muted-foreground">{props.author}</span>}
        <div className={cn("flex max-w-full min-w-0 items-center gap-1", mine && "flex-row-reverse")}>
          <RightClickMenu label="Actions du message" menu={actions && <MessageMenuItems parts={CONTEXT} actions={actions} />}>
            <div
              className={cn(
                "relative max-w-full min-w-0 rounded-xl text-[14px] leading-snug transition-[outline-color] duration-300",
                deleted
                  ? "border border-dashed border-border px-3 py-2 text-muted-foreground italic"
                  : emojiOnly
                    ? "px-0.5 text-[34px] leading-tight"
                    : cn(
                        kind === "gif" && gif ? "p-1" : "px-3 py-2",
                        mine ? "bg-primary/15 ring-1 ring-primary/25 ring-inset" : "bg-card ring-1 ring-border ring-inset",
                        runEnd && (mine ? "rounded-br-sm" : "rounded-bl-sm"),
                      ),
                pending?.state === "sending" && "opacity-70",
                failed && "ring-destructive/60",
                highlighted ? "outline-2 outline-offset-2 outline-accent" : "outline-2 outline-offset-2 outline-transparent",
              )}
            >
              {replyTo && !deleted && (
                <div className={cn(kind === "gif" && gif && "px-2 pt-1")}>
                  <Quote preview={replyTo} friendName={friend.name} onJump={message ? () => props.onJump(replyTo.id) : undefined} />
                </div>
              )}
              {deleted ? (
                <span className="flex items-center gap-1.5">
                  <Ban className="size-3.5" aria-hidden />
                  Message supprimé
                </span>
              ) : kind === "gif" ? (
                gif ? (
                  <img
                    src={gif.url}
                    alt={body ? `GIF : ${body}` : "GIF"}
                    title={body || undefined}
                    width={gif.width || undefined}
                    height={gif.height || undefined}
                    loading="lazy"
                    draggable={false}
                    onLoad={props.onMediaLoad}
                    style={{ width: Math.min(GIF_WIDTH_PX, gif.width || GIF_WIDTH_PX), aspectRatio: gif.width > 0 && gif.height > 0 ? `${gif.width} / ${gif.height}` : undefined }}
                    className="block h-auto max-w-full rounded-lg bg-sunken"
                  />
                ) : (
                  <span className="text-muted-foreground italic">GIF indisponible{body ? ` : ${body}` : ""}</span>
                )
              ) : (
                <p className="break-words whitespace-pre-wrap select-text [overflow-wrap:anywhere]">{body}</p>
              )}
            </div>
          </RightClickMenu>
          {actions?.onReact && <ReactionPicker mine={mine} reacted={actions.reacted ?? null} onReact={actions.onReact} />}
          {actions && <MessageMenu mine={mine} actions={actions} />}
        </div>
        {chips.length > 0 && (
          <div role="group" aria-label="Réactions" className={cn("-mt-0.5 flex flex-wrap gap-1 px-1", mine && "justify-end")}>
            {chips.map((chip) => (
              <button
                key={chip.emoji}
                type="button"
                disabled={!actions?.onReact}
                aria-pressed={chip.mine}
                onClick={() => actions?.onReact?.(chip.emoji)}
                title={chip.mine && chip.theirs ? `Toi et ${friend.name}` : chip.mine ? "Ta réaction : clique pour la retirer" : friend.name}
                className={cn(
                  "flex h-6 items-center gap-1 rounded-full px-2 text-[14px] leading-none ring-1 ring-inset transition-colors disabled:cursor-default",
                  chip.mine ? "bg-primary/15 ring-primary/40 enabled:hover:bg-primary/25" : "bg-card ring-border enabled:hover:bg-white/[0.06]",
                )}
              >
                {chip.emoji}
                {chip.mine && chip.theirs && <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">2</span>}
              </button>
            ))}
          </div>
        )}
        {showMeta && (
          <p className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-1 text-[11px] text-muted-foreground", mine && "justify-end")}>
            {pending ? (
              failed ? (
                <>
                  <span className="flex items-center gap-1 font-semibold text-destructive">
                    <CircleAlert className="size-3" aria-hidden />
                    Non envoyé{pending.error ? ` : ${pending.error}` : ""}
                  </span>
                  <button type="button" onClick={props.onRetry} className="flex items-center gap-1 font-semibold text-foreground underline-offset-2 hover:underline">
                    <RotateCcw className="size-3" aria-hidden />
                    Réessayer
                  </button>
                  <button type="button" onClick={props.onDiscard} className="font-semibold underline-offset-2 hover:text-foreground hover:underline">
                    Retirer
                  </button>
                </>
              ) : (
                <span className="flex items-center gap-1">
                  <Spinner className="size-3" aria-hidden />
                  Envoi…
                </span>
              )
            ) : (
              message && (
                <>
                  <time dateTime={new Date(message.at).toISOString()} title={fullDate.format(message.at)} className="tabular-nums">
                    {clock(message.at)}
                  </time>
                  <origin.Icon className="size-3" aria-label={origin.label} />
                  {message.editedAt && !deleted && <span title={fullDate.format(message.editedAt)}>· modifié</span>}
                  {seen && (
                    <span className="flex items-center gap-0.5 font-semibold text-primary">
                      <CheckCheck className="size-3.5" aria-hidden />
                      Vu
                    </span>
                  )}
                </>
              )
            )}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * Défilement d'un fil, conversation ou groupe : garder sa place quand l'historique s'allonge
 * au-dessus (`anchor`), suivre le bas tant que le joueur y est, sinon compter les messages arrivés
 * (`below`). `initialScroll` : défilement voulu au premier chargement, le bas ou le premier non lu.
 */
function useThreadScroll(messages: unknown, pending: unknown) {
  const scroller = useRef<HTMLDivElement>(null);
  /** La liste suit les nouveaux messages tant que le joueur est en bas. */
  const stick = useRef(true);
  /** Distance au bas à garder quand des messages plus anciens s'ajoutent au-dessus. */
  const anchor = useRef<number | null>(null);
  /** Défilement voulu après le premier chargement : le bas, ou le premier non lu. */
  const initialScroll = useRef<number | "bottom" | null>(null);
  /** Messages arrivés pendant que le joueur lisait plus haut. */
  const [below, setBelow] = useState(0);

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    if (anchor.current !== null) {
      box.scrollTop = box.scrollHeight - anchor.current;
      anchor.current = null;
      return;
    }
    const initial = initialScroll.current;
    if (initial !== null) {
      initialScroll.current = null;
      const divider = initial === "bottom" ? null : document.getElementById("messages-unread");
      if (divider) scrollWithin(box, divider, "start");
      else box.scrollTop = box.scrollHeight;
      // Conversation courte : tout est visible, elle suit donc les nouveaux messages.
      stick.current = box.scrollHeight - box.scrollTop - box.clientHeight < STICK_PX;
      return;
    }
    if (stick.current) box.scrollTop = box.scrollHeight;
  }, [messages, pending]);

  const scrollToBottom = () => {
    const box = scroller.current;
    stick.current = true;
    setBelow(0);
    box?.scrollTo({ top: box.scrollHeight, behavior: smooth() });
  };

  /** `onTop` : près du haut, pour charger les messages plus anciens. */
  const onScroll = (event: UIEvent<HTMLDivElement>, onTop: () => void) => {
    const box = event.currentTarget;
    stick.current = box.scrollHeight - box.scrollTop - box.clientHeight < STICK_PX;
    if (stick.current) setBelow(0);
    if (box.scrollTop < OLDER_PX) onTop();
  };

  return { scroller, stick, anchor, initialScroll, below, setBelow, scrollToBottom, onScroll };
}

/** Conversation ouverte : en-tête avec l'ami, messages par jour, champ d'écriture. */
function ThreadPane(props: {
  conversation: Conversation;
  gifs: boolean;
  modes: Mode[];
  playBusy: boolean;
  onPlay: (mode: string) => void;
  onNotice: (message: string) => void;
  onOpenPlayer: (name: string) => void;
  updateInbox: Props["updateInbox"];
  refreshInbox: Props["refreshInbox"];
  onRemoveFriend: () => void;
  onBlock: () => void;
  services: MessagesServices;
  changes: number;
  /** L'ami est en train d'écrire. */
  typing: boolean;
}) {
  const { conversation, services, updateInbox, onNotice, changes, typing } = props;
  const uuid = conversation.friend.uuid;
  const { active, visible } = useWindowState();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Dernière relève échouée : les messages restent, avec un mot d'explication. */
  const [stale, setStale] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [olderLoading, setOlderLoading] = useState(false);
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const { rules, setRules, rulesOpen, setRulesOpen } = useChatRules(services, uuid);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [announce, setAnnounce] = useState("");
  /** Premier message non lu à l'ouverture : la ligne « Nouveaux messages » se pose avant lui. */
  const [unreadFrom, setUnreadFrom] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<number | null>(null);

  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const { scroller, stick, anchor, initialScroll, below, setBelow, scrollToBottom, onScroll } = useThreadScroll(loaded?.messages, pending);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const polling = useRef(false);
  const loadingOlder = useRef(false);
  const localId = useRef(0);

  const friend = loaded?.friend ?? conversation.friend;
  const name = friend.name;
  const canWrite = loaded?.canWrite ?? conversation.canWrite;
  const muted = loaded?.muted ?? conversation.muted;
  const archived = loaded?.archived ?? conversation.archived;

  const load = useCallback(() => {
    setError(null);
    services
      .messageThread(uuid)
      .then((thread) => {
        const first = firstUnreadId(thread.messages, thread.lastReadId);
        setUnreadFrom(first);
        initialScroll.current = first ?? "bottom";
        stick.current = first === null;
        setLoaded(fromThread(thread));
      })
      .catch((reason) => setError(String(reason)));
  }, [services, uuid]);

  useEffect(load, [load]);

  // Nouveaux messages et modifications depuis la dernière relève.
  const poll = useCallback(async () => {
    const current = loadedRef.current;
    if (!current || polling.current) return;
    polling.current = true;
    try {
      const lastId = current.messages[current.messages.length - 1]?.id;
      const thread = await services.messageThread(uuid, lastId === undefined ? { since: current.since } : { after: lastId, since: current.since });
      setStale(null);
      setLoaded((previous) =>
        previous && {
          ...previous,
          messages: mergeMessages(previous.messages, thread.messages, thread.updates),
          lastReadId: Math.max(previous.lastReadId, thread.lastReadId),
          seenUpTo: Math.max(previous.seenUpTo, thread.seenUpTo),
          canWrite: thread.canWrite,
          archived: thread.archived,
          muted: thread.muted,
          friend: thread.friend,
          since: thread.now || previous.since,
          offset: thread.now ? thread.now - Date.now() : previous.offset,
        },
      );
      const known = new Set(current.messages.map((message) => message.id));
      const arrived = thread.messages.filter((message) => !message.fromMe && !known.has(message.id));
      if (arrived.length > 0) {
        setAnnounce(arrived.length === 1 ? `Nouveau message de ${thread.friend.name} : ${previewText(toPreview(arrived[0]))}` : `${arrived.length} nouveaux messages de ${thread.friend.name}`);
        if (!stick.current) setBelow((count) => count + arrived.length);
        updateInbox((inbox) => ({ ...inbox, conversations: withLast(inbox.conversations, uuid, arrived[arrived.length - 1]) }));
      }
    } catch (reason) {
      setStale(String(reason));
    } finally {
      polling.current = false;
    }
  }, [services, uuid, updateInbox]);

  // Relève toutes les 3 s au premier plan, 5 s fenêtre visible derrière une autre (on écrit souvent
  // depuis le site à côté) ; rien fenêtre cachée, la liste prend le relais. Tout de suite au retour.
  const ready = loaded !== null;
  useEffect(() => {
    if (!visible || !ready) return;
    void poll();
    const timer = window.setInterval(() => void poll(), active ? THREAD_POLL_MS : THREAD_BACKGROUND_POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, visible, ready, poll]);
  useEffect(() => {
    if (visible && changes > 0 && ready) void poll();
  }, [visible, changes, ready, poll]);

  // Lue jusqu'au dernier message reçu, tant que la fenêtre est au premier plan.
  const lastIncoming = loaded ? lastIncomingId(loaded.messages) : null;
  const lastRead = loaded?.lastReadId ?? 0;
  useEffect(() => {
    if (!active || lastIncoming === null || lastIncoming <= lastRead) return;
    setLoaded((previous) => previous && { ...previous, lastReadId: Math.max(previous.lastReadId, lastIncoming) });
    updateInbox((inbox) => ({ ...inbox, conversations: inbox.conversations.map((entry) => (entry.friend.uuid === uuid ? { ...entry, unread: 0 } : entry)) }));
    // Un échec n'est pas réessayé en boucle : la relève de la liste remettra le compteur du site.
    services.markMessagesRead(uuid, lastIncoming).catch(() => {});
  }, [active, lastIncoming, lastRead, services, uuid, updateInbox]);

  const loadOlder = async () => {
    const current = loadedRef.current;
    const first = current?.messages[0]?.id;
    if (!current?.hasMore || first === undefined || loadingOlder.current) return;
    loadingOlder.current = true;
    setOlderLoading(true);
    try {
      const page = await services.messageThread(uuid, { before: first });
      const box = scroller.current;
      if (box) anchor.current = box.scrollHeight - box.scrollTop;
      setLoaded((previous) => previous && { ...previous, messages: mergeMessages(previous.messages, page.messages), hasMore: page.hasMore });
    } catch (reason) {
      setStale(String(reason));
    } finally {
      loadingOlder.current = false;
      setOlderLoading(false);
    }
  };

  // ── Écrire ──
  useLayoutEffect(() => {
    const box = textarea.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, COMPOSER_MAX_PX)}px`;
  }, [draft]);

  useEffect(() => {
    textarea.current?.focus();
  }, []);

  /** Dernier « en train d'écrire » envoyé à l'ami (0 : aucun en cours). */
  const typingSent = useRef(0);
  const stopTyping = useCallback(() => {
    if (!typingSent.current) return;
    typingSent.current = 0;
    services.sendTyping(uuid, false).catch(() => {});
  }, [services, uuid]);
  useEffect(() => stopTyping, [stopTyping]);
  const signalTyping = (text: string) => {
    if (!text.trim()) return stopTyping();
    if (Date.now() - typingSent.current < TYPING_EVERY_MS) return;
    typingSent.current = Date.now();
    services.sendTyping(uuid, true).catch(() => {});
  };

  const deliver = async (item: Pending) => {
    setPending((list) => list.map((entry) => (entry.local === item.local ? { ...entry, state: "sending", error: undefined } : entry)));
    try {
      const sent = item.draft.kind === "text" ? await services.sendMessage(uuid, item.draft.body, item.replyTo?.id) : await services.sendGif(uuid, item.draft.gif.id, item.replyTo?.id);
      setPending((list) => list.filter((entry) => entry.local !== item.local));
      setLoaded((previous) => previous && { ...previous, messages: mergeMessages(previous.messages, [sent]) });
      updateInbox((inbox) => ({ ...inbox, conversations: withLast(inbox.conversations, uuid, sent) }));
    } catch (reason) {
      setPending((list) => list.map((entry) => (entry.local === item.local ? { ...entry, state: "failed", error: String(reason) } : entry)));
    }
  };

  /** Envoi optimiste : la bulle s'affiche tout de suite, en attente de la réponse du site. */
  const send = (draft: Draft) => {
    const item: Pending = { local: `local-${++localId.current}`, draft, replyTo: reply ? toPreview(reply) : null, at: Date.now() + (loaded?.offset ?? 0), state: "sending" };
    stick.current = true;
    setBelow(0);
    setPending((list) => [...list, item]);
    setReply(null);
    void deliver(item);
  };

  const startEdit = (message: ChatMessage) => {
    setReply(null);
    setEditing(message);
    setDraft(message.body);
    setComposeError(null);
    requestAnimationFrame(() => {
      const box = textarea.current;
      box?.focus();
      box?.setSelectionRange(box.value.length, box.value.length);
    });
  };

  const cancelEdit = () => {
    if (!editing) return;
    setEditing(null);
    setDraft("");
    setComposeError(null);
  };

  const startReply = (message: ChatMessage) => {
    cancelEdit();
    setReply(message);
    textarea.current?.focus();
  };

  const length = codePoints(draft.trim());
  const tooLong = length > BODY_MAX;
  const canSubmit = canWrite && length > 0 && !tooLong && !saving;

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) return;
    const body = draft.trim();
    if (!editing) {
      setDraft("");
      stopTyping();
      send({ kind: "text", body });
      return;
    }
    if (body === editing.body) return cancelEdit();
    setSaving(true);
    setComposeError(null);
    try {
      const updated = await services.editMessage(uuid, editing.id, body);
      setLoaded((previous) => previous && { ...previous, messages: mergeMessages(previous.messages, [], [updated]) });
      updateInbox((inbox) => ({ ...inbox, conversations: withLast(inbox.conversations, uuid, updated) }));
      setEditing(null);
      setDraft("");
    } catch (reason) {
      setComposeError(String(reason));
    } finally {
      setSaving(false);
    }
  };

  const now = Date.now() + (loaded?.offset ?? 0);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Entrée envoie, Maj+Entrée va à la ligne ; pas pendant une saisie composée (accents, IME).
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    } else if (event.key === "Escape" && (reply || editing)) {
      event.preventDefault();
      setReply(null);
      cancelEdit();
    } else if (event.key === "ArrowUp" && !draft && !editing && loaded) {
      // Comme sur Discord : flèche haut, champ vide, modifie son dernier message.
      const last = [...loaded.messages].reverse().find((message) => message.fromMe && !message.deleted);
      if (last && canEdit(last, now)) {
        event.preventDefault();
        startEdit(last);
      }
    }
  };

  const insertEmoji = (emoji: string) => {
    const box = textarea.current;
    const start = box?.selectionStart ?? draft.length;
    const end = box?.selectionEnd ?? draft.length;
    setDraft(draft.slice(0, start) + emoji + draft.slice(end));
    requestAnimationFrame(() => box?.setSelectionRange(start + emoji.length, start + emoji.length));
  };

  // ── Actions sur un message ou la conversation ──
  const remove = (message: ChatMessage, forAll: boolean) =>
    setConfirm({
      title: forAll ? "Supprimer pour tous ?" : "Supprimer pour toi ?",
      description: forAll
        ? `Le message disparaît aussi pour ${name}, dans le launcher et sur le site ; sa place reste marquée « Message supprimé ». S'il est déjà arrivé en jeu, il reste dans le chat.`
        : `Le message disparaît de ta conversation seulement : ${name} le garde.`,
      detail: message.deleted ? undefined : excerpt(message),
      confirm: "Supprimer",
      onConfirm: () =>
        void services
          .deleteMessage(uuid, message.id, forAll)
          .then(() => {
            setLoaded(
              (previous) =>
                previous && {
                  ...previous,
                  messages: forAll ? mergeMessages(previous.messages, [], [{ ...message, deleted: true, body: "", gif: null }]) : previous.messages.filter((other) => other.id !== message.id),
                },
            );
            if (reply?.id === message.id) setReply(null);
            if (editing?.id === message.id) cancelEdit();
            void props.refreshInbox();
          })
          .catch((reason) => onNotice(String(reason))),
    });

  const changeState = (change: { archived?: boolean; muted?: boolean }) =>
    services
      .setConversationState(uuid, change)
      .then(() => {
        setLoaded((previous) => previous && { ...previous, ...change });
        updateInbox((inbox) => ({ ...inbox, conversations: updateConversation(inbox.conversations, uuid, (entry) => ({ ...entry, ...change })) }));
        if (change.archived !== undefined) onNotice(change.archived ? `Conversation avec ${name} archivée.` : `Conversation avec ${name} remise dans la liste.`);
      })
      .catch((reason) => onNotice(String(reason)));

  const clearConversation = () =>
    setConfirm({
      title: "Vider la conversation ?",
      description: `Tous les messages disparaissent pour toi seulement : ${name} garde les siens. Les prochains messages arriveront comme d'habitude.`,
      confirm: "Vider",
      onConfirm: () =>
        void services
          .setConversationState(uuid, { clear: true })
          .then(() => {
            setLoaded((previous) => previous && { ...previous, messages: [], hasMore: false });
            setPending((list) => list.filter((entry) => entry.state === "sending"));
            setReply(null);
            cancelEdit();
            updateInbox((inbox) => ({ ...inbox, conversations: updateConversation(inbox.conversations, uuid, (entry) => ({ ...entry, last: null, unread: 0 })) }));
          })
          .catch((reason) => onNotice(String(reason))),
    });

  const jump = (id: number) => {
    const target = document.getElementById(`message-${id}`);
    if (!target || !scroller.current) return onNotice("Ce message est plus ancien : remonte la conversation pour le retrouver.");
    scrollWithin(scroller.current, target, "center", smooth());
    setHighlight(id);
    window.setTimeout(() => setHighlight((current) => (current === id ? null : current)), 1600);
  };

  /** Réaction affichée tout de suite, remise comme avant si le site la refuse. */
  const react = (message: ChatMessage, emoji: string) => {
    const mine = toggledReaction(message.reactions, emoji);
    const show = (target: ChatMessage) => setLoaded((previous) => previous && { ...previous, messages: mergeMessages(previous.messages, [], [target]) });
    show({ ...message, reactions: { ...message.reactions, mine } });
    services.reactMessage(uuid, message.id, mine).then(show, (reason) => {
      show(message);
      onNotice(String(reason));
    });
  };

  const actionsFor = (message: ChatMessage): MessageActions => ({
    onReact: canWrite && !message.deleted ? (emoji) => react(message, emoji) : undefined,
    reacted: message.reactions.mine,
    onReply: canWrite && !message.deleted ? () => startReply(message) : undefined,
    onEdit: canEdit(message, now) ? () => startEdit(message) : undefined,
    onCopy: message.deleted ? undefined : () => copyMessage(message, () => setAnnounce("Message copié.")),
    onDeleteForMe: () => remove(message, false),
    onDeleteForAll: message.fromMe && !message.deleted ? () => remove(message, true) : undefined,
    onReport: !message.fromMe && !message.deleted ? () => setReporting(message) : undefined,
  });

  const join = joinableMode(friend, props.modes);
  const modeName = friend.server ? findMode(props.modes, friend.server)?.name : undefined;
  const headerActions: ConversationActions = {
    onProfile: () => props.onOpenPlayer(name),
    join: join && { label: `Rejoindre sur ${join.name}`, disabled: props.playBusy, onSelect: () => props.onPlay(join.id) },
    archived,
    muted,
    onState: (change) => void changeState(change),
    onClear: { disabled: !loaded || loaded.messages.length === 0, onSelect: clearConversation },
    onRemoveFriend: conversation.isFriend ? props.onRemoveFriend : undefined,
    onBlock: props.onBlock,
  };
  const seenId = loaded ? seenMessageId(loaded.messages, loaded.seenUpTo) : null;
  const entries = [...(loaded?.messages ?? []).map(entryOf), ...pending.map(pendingEntry)];
  const reportingId = reporting?.id;

  return (
    <section aria-label={`Conversation avec ${name}`} className="relative flex min-w-0 flex-1 flex-col">
      <RightClickMenu label="Options de la conversation" menu={<ConversationMenuItems parts={CONTEXT} actions={headerActions} />}>
        <header className="flex h-[68px] shrink-0 items-center gap-3 border-b border-border px-5">
          <button type="button" onClick={() => props.onOpenPlayer(name)} aria-label={`Voir le profil de ${name}`} title={`Voir le profil de ${name}`} className="shrink-0 rounded-[4px] transition-opacity hover:opacity-80">
            <FriendHead friend={friend} size={40} />
          </button>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="flex min-w-0 items-center gap-2">
              <button type="button" onClick={() => props.onOpenPlayer(name)} title={`Voir le profil de ${name}`} className="truncate font-display text-[22px] leading-none underline-offset-4 hover:underline">
                {name}
              </button>
              {archived && <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">Archivée</span>}
              {muted && <BellOff className="size-3.5 shrink-0 text-muted-foreground" aria-label="Notifications coupées" />}
            </h2>
            <p className={cn("truncate text-xs", shownStatus(friend) ? AVAILABILITIES[shownStatus(friend)!].text : "text-muted-foreground")}>
              {presence(friend, modeName)}
              {friend.status && <span className="text-muted-foreground italic"> · {friend.status}</span>}
            </p>
          </div>
          {join && (
            <button
              type="button"
              disabled={props.playBusy}
              onClick={() => props.onPlay(join.id)}
              title={`Rejoindre ${name} sur ${join.name}`}
              className="flex shrink-0 items-center gap-1 rounded-md border border-primary/35 bg-primary/10 px-2.5 py-1.5 text-xs font-bold text-primary transition-colors enabled:hover:bg-primary/20 disabled:opacity-60"
            >
              <Play className="size-3 fill-current" aria-hidden />
              Rejoindre
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Options de la conversation" className={ICON_BUTTON}>
                <Ellipsis className="size-5" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" aria-label="Options de la conversation">
              <ConversationMenuItems parts={DROPDOWN} actions={{ ...headerActions, join: undefined }} />
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
      </RightClickMenu>

      <div ref={scroller} onScroll={(event) => onScroll(event, () => void loadOlder())} className="min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-4">
        {error ? (
          <div role="alert" className="mx-auto mt-16 flex max-w-sm flex-col items-center gap-3 text-center">
            <CloudOff className="size-6 text-muted-foreground" aria-hidden />
            <p className="text-sm text-muted-foreground">{error}</p>
            <button type="button" onClick={load} className={secondaryButton}>
              <RotateCcw className="size-4" aria-hidden />
              Réessayer
            </button>
          </div>
        ) : !loaded ? (
          <div className="flex flex-col gap-3 pt-4">
            {["w-48", "ml-auto w-64", "w-56", "w-40", "ml-auto w-52"].map((width, index) => (
              <Skeleton key={index} className={cn("h-10", width)} />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="mx-auto mt-14 flex max-w-sm flex-col items-center gap-3 text-center">
            <FriendHead friend={friend} size={56} />
            <p className="font-display text-xl leading-none">{name}</p>
            <p className="text-sm text-muted-foreground">
              {canWrite ? `Aucun message avec ${name} pour l'instant. Ce que tu écris ici lui arrive aussi en jeu et sur le site.` : "Aucun message dans cette conversation."}
            </p>
            {canWrite && (
              <button type="button" onClick={() => send({ kind: "text", body: "👋" })} className={secondaryButton}>
                Dire bonjour 👋
              </button>
            )}
          </div>
        ) : (
          <>
            {loaded.hasMore && (
              <div className="flex justify-center py-2">
                <button type="button" onClick={() => void loadOlder()} disabled={olderLoading} className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
                  {olderLoading && <Spinner className="size-3.5" aria-hidden />}
                  {olderLoading ? "Chargement…" : "Messages plus anciens"}
                </button>
              </div>
            )}
            <MessageDays
              label={`Messages avec ${name}`}
              entries={entries}
              now={now}
              unreadFrom={unreadFrom}
              row={(entry, runStart, runEnd) => (
                <MessageRow
                  entry={entry}
                  friend={friend}
                  runStart={runStart}
                  runEnd={runEnd}
                  seen={entry.message !== null && entry.message.id === seenId}
                  highlighted={entry.message !== null && entry.message.id === highlight}
                  actions={entry.message ? actionsFor(entry.message) : null}
                  onJump={jump}
                  onRetry={() => entry.pending && void deliver(entry.pending)}
                  onDiscard={() => setPending((list) => list.filter((other) => other.local !== entry.key))}
                  onMediaLoad={() => stick.current && scroller.current && (scroller.current.scrollTop = scroller.current.scrollHeight)}
                />
              )}
            />
            {stale && (
              <p role="status" className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                <CloudOff className="size-3.5" aria-hidden />
                Conversation non actualisée : {stale}
              </p>
            )}
          </>
        )}
      </div>

      {below > 0 && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute bottom-[92px] left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold shadow-[0_8px_20px_rgb(0_0_0/0.45)] transition-colors hover:bg-card-hover"
        >
          <ArrowDown className="size-3.5" aria-hidden />
          {below > 1 ? `${below} nouveaux messages` : "Nouveau message"}
        </button>
      )}

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      {canWrite && rules === "needed" ? (
        <div className="flex shrink-0 items-center justify-center gap-3 border-t border-border px-5 py-4 text-[13px] text-muted-foreground">
          Accepte les règles du chat pour écrire à {name}.
          <button type="button" onClick={() => setRulesOpen(true)} className={primaryButton}>
            Lire les règles
          </button>
        </div>
      ) : canWrite ? (
        <form onSubmit={(event) => void submit(event)} className="flex shrink-0 flex-col gap-1.5 border-t border-border px-4 pt-3 pb-3.5 *:mx-auto *:w-full *:max-w-[992px]">
          {(reply || editing) && (
            <div className="flex items-center gap-2 rounded-md bg-sunken px-3 py-1.5 text-xs">
              {editing ? <PenLine className="size-3.5 shrink-0 text-accent" aria-hidden /> : <Reply className="size-3.5 shrink-0 text-primary" aria-hidden />}
              <span className="min-w-0 flex-1 truncate">
                <span className="font-bold">{editing ? "Modification du message" : `Réponse à ${reply?.fromMe ? "toi" : name}`}</span>
                {reply && <span className="text-muted-foreground"> · {previewText(toPreview(reply))}</span>}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReply(null);
                  cancelEdit();
                  textarea.current?.focus();
                }}
                aria-label={editing ? "Annuler la modification" : "Annuler la réponse"}
                className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </div>
          )}
          <div className="flex items-end gap-1 rounded-lg border border-border bg-sunken p-1 transition-colors focus-within:border-primary/60">
            <EmojiPicker onPick={insertEmoji} />
            {props.gifs && !editing && <GifPicker search={services.searchGifs} onPick={(gif) => send({ kind: "gif", gif })} />}
            <textarea
              ref={textarea}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setComposeError(null);
                if (!editing) signalTyping(event.target.value);
              }}
              onKeyDown={onKeyDown}
              rows={1}
              aria-label={`Message à ${name}`}
              aria-describedby="messages-composer-help"
              aria-invalid={tooLong || undefined}
              placeholder={`Écris à ${name}…`}
              className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-[14px] leading-snug text-foreground outline-none select-text placeholder:text-muted-foreground/70"
            />
            {length >= COUNTER_FROM && (
              <span className={cn("shrink-0 self-center px-1 font-pixel text-[11px]", tooLong ? "text-destructive" : "text-muted-foreground")}>
                {length}/{BODY_MAX}
              </span>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              aria-label={editing ? "Enregistrer la modification" : "Envoyer"}
              title={editing ? "Enregistrer" : "Envoyer"}
              className="grid size-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground transition-[filter,opacity] enabled:hover:brightness-110 disabled:opacity-40"
            >
              {saving ? <Spinner className="size-4" aria-hidden /> : <SendHorizontal className="size-4" aria-hidden />}
            </button>
          </div>
          <p id="messages-composer-help" className={cn("px-1 text-[11px]", composeError || tooLong ? "text-destructive" : "text-muted-foreground")} role={composeError ? "alert" : undefined}>
            {composeError ??
              (tooLong ? (
                `Message trop long : ${BODY_MAX} caractères au plus.`
              ) : typing ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex gap-0.5" aria-hidden>
                    {[0, 150, 300].map((delay) => (
                      <span key={delay} className="size-1 rounded-full bg-current motion-safe:animate-bounce" style={{ animationDelay: `${delay}ms` }} />
                    ))}
                  </span>
                  <span>
                    <span className="font-bold text-foreground">{name}</span> écrit…
                  </span>
                </span>
              ) : (
                "Entrée pour envoyer, Maj+Entrée pour aller à la ligne."
              ))}
          </p>
        </form>
      ) : (
        <p className="shrink-0 border-t border-border px-5 py-4 text-center text-[13px] text-muted-foreground">Vous n'êtes plus amis : la conversation reste lisible, mais tu ne peux plus écrire à {name}.</p>
      )}

      <ConfirmDialog ask={confirm} onClose={() => setConfirm(null)} />
      <ChatRulesDialog
        open={canWrite && rulesOpen}
        onAccept={async () => {
          await services.acceptChatRules(CHAT_RULES_VERSION);
          setRules("ok");
          setRulesOpen(false);
          requestAnimationFrame(() => textarea.current?.focus());
        }}
        onClose={() => setRulesOpen(false)}
      />
      <ReportDialog
        target={reporting && { name, excerpt: excerpt(reporting) }}
        onSubmit={async (reason) => {
          if (reportingId === undefined) return;
          await services.reportMessage(uuid, reportingId, reason);
          onNotice("Signalement envoyé à l'équipe. Merci !");
        }}
        onClose={() => setReporting(null)}
      />
    </section>
  );
}

/**
 * Membres d'un groupe, depuis son en-tête : têtes et propriétaire, qui ajoute ou retire des amis ;
 * pour tous, les notifications et le départ.
 */
function GroupMembers(props: { group: Group; meUuid: string; actions: GroupActions; onOpenPlayer: (name: string) => void; onAdd: () => void; onRemove: (member: GroupMember) => void }) {
  const { group, meUuid, actions } = props;
  const [open, setOpen] = useState(false);
  const owner = plain(group.ownerUuid) === plain(meUuid);
  const full = group.members.length >= GROUP_MEMBERS_MAX;
  // Le panneau se ferme d'abord : la fenêtre qui suit (ajout, confirmation) prend le focus.
  const closing = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Membres du groupe" title="Membres du groupe" className={ICON_BUTTON}>
          <UsersRound className="size-5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="mc-frame w-[300px] border-[var(--mc-outline)] bg-card p-3 ring-0">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-semibold">Membres</span>
          <span className="font-pixel text-[11px] text-muted-foreground tabular-nums">
            {group.members.length}/{GROUP_MEMBERS_MAX}
          </span>
        </div>
        <ul aria-label={`Membres de ${group.name}`} className="-mx-1 flex max-h-[264px] flex-col gap-0.5 overflow-y-auto">
          {group.members.map((member) => {
            const me = plain(member.uuid) === plain(meUuid);
            return (
              <li key={member.uuid} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-white/[0.04]">
                <button type="button" onClick={closing(() => props.onOpenPlayer(member.name))} title={`Voir le profil de ${member.name}`} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                  <img src={headUrl(member.name)} alt="" width={28} height={28} draggable={false} className="pixelated size-7 shrink-0 rounded-[4px]" />
                  <span className="min-w-0 truncate text-[13px] font-semibold">
                    {member.name}
                    {me && <span className="font-normal text-muted-foreground"> (toi)</span>}
                  </span>
                </button>
                {plain(member.uuid) === plain(group.ownerUuid) && <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">Propriétaire</span>}
                {owner && !me && (
                  <button
                    type="button"
                    onClick={closing(() => props.onRemove(member))}
                    aria-label={`Retirer ${member.name} du groupe`}
                    title="Retirer du groupe"
                    className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-destructive"
                  >
                    <UserMinus className="size-4" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {owner && (
          <button type="button" onClick={closing(props.onAdd)} disabled={full} title={full ? `Un groupe compte ${GROUP_MEMBERS_MAX} membres au plus.` : undefined} className={secondaryButton}>
            <UserPlus className="size-4" aria-hidden />
            Ajouter des amis
          </button>
        )}
        <div className="-mx-1 flex flex-col gap-0.5 border-t border-border pt-2">
          <label htmlFor={`group-${group.id}-notifications`} className="flex items-center justify-between gap-3 px-1 py-1.5 text-[13px] font-semibold">
            Notifications
            <Switch id={`group-${group.id}-notifications`} checked={!group.muted} onCheckedChange={actions.onMute} />
          </label>
          <button type="button" onClick={closing(actions.onLeave)} className="flex items-center gap-2 rounded-md px-1 py-1.5 text-left text-[13px] font-semibold text-destructive transition-colors hover:bg-destructive/10">
            <LogOut className="size-4" aria-hidden />
            Quitter le groupe
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Groupe chargé : ses messages, et l'écart entre l'heure du site et celle du poste. */
type GroupLoaded = { messages: GroupMessage[]; hasMore: boolean; lastReadId: number; offset: number };

/**
 * Groupe ouvert : en-tête (nom, membres), messages par jour avec le pseudo de l'auteur au-dessus de
 * ses suites, champ d'écriture. Ni réponse, ni modification, ni réaction : le site n'en a pas pour
 * les groupes.
 */
function GroupPane(props: {
  group: Group;
  meUuid: string;
  /** Amis à qui proposer une place dans le groupe. */
  friends: GroupMember[];
  gifs: boolean;
  actions: GroupActions;
  onNotice: (message: string) => void;
  onOpenPlayer: (name: string) => void;
  updateInbox: Props["updateInbox"];
  refreshInbox: Props["refreshInbox"];
  services: MessagesServices;
  changes: number;
}) {
  const { group, services, updateInbox, onNotice, changes } = props;
  const id = group.id;
  const { active, visible } = useWindowState();
  const [loaded, setLoaded] = useState<GroupLoaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Dernière relève échouée : les messages restent, avec un mot d'explication. */
  const [stale, setStale] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [olderLoading, setOlderLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const { rules, setRules, rulesOpen, setRulesOpen } = useChatRules(services, `group:${id}`);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [adding, setAdding] = useState(false);
  const [announce, setAnnounce] = useState("");
  /** Premier message non lu à l'ouverture : la ligne « Nouveaux messages » se pose avant lui. */
  const [unreadFrom, setUnreadFrom] = useState<number | null>(null);

  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const { scroller, stick, anchor, initialScroll, below, setBelow, scrollToBottom, onScroll } = useThreadScroll(loaded?.messages, pending);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const polling = useRef(false);
  const loadingOlder = useRef(false);
  const localId = useRef(0);
  const owner = plain(group.ownerUuid) === plain(props.meUuid);
  const others = group.members.filter((member) => plain(member.uuid) !== plain(props.meUuid));

  const load = useCallback(() => {
    setError(null);
    services
      .groupMessages(id)
      .then((thread) => {
        const first = firstUnreadId(thread.messages, thread.lastReadId);
        setUnreadFrom(first);
        initialScroll.current = first ?? "bottom";
        stick.current = first === null;
        setLoaded({ messages: thread.messages, hasMore: thread.hasMore, lastReadId: thread.lastReadId, offset: thread.now ? thread.now - Date.now() : 0 });
      })
      .catch((reason) => setError(String(reason)));
  }, [services, id, initialScroll, stick]);

  useEffect(load, [load]);

  // Pas de relève incrémentale pour un groupe : les 50 derniers messages, relus, remplacent ceux
  // déjà chargés (nouveaux comme supprimés).
  const poll = useCallback(async () => {
    const current = loadedRef.current;
    if (!current || polling.current) return;
    polling.current = true;
    try {
      const thread = await services.groupMessages(id);
      setStale(null);
      setLoaded(
        (previous) =>
          previous && {
            ...previous,
            messages: mergeMessages(previous.messages, thread.messages),
            lastReadId: Math.max(previous.lastReadId, thread.lastReadId),
            offset: thread.now ? thread.now - Date.now() : previous.offset,
          },
      );
      const known = new Set(current.messages.map((message) => message.id));
      const arrived = thread.messages.filter((message) => !message.fromMe && !known.has(message.id));
      if (arrived.length > 0) {
        const latest = arrived[arrived.length - 1];
        setAnnounce(arrived.length === 1 ? `Nouveau message de ${latest.sender.name} : ${previewText(toPreview(latest))}` : `${arrived.length} nouveaux messages dans le groupe`);
        if (!stick.current) setBelow((count) => count + arrived.length);
      }
    } catch (reason) {
      setStale(String(reason));
    } finally {
      polling.current = false;
    }
  }, [services, id, stick, setBelow]);

  // Relu à chaque évènement du flux du site, et quand la liste (relevée toutes les 5 s sur la page)
  // montre un autre dernier message : pas de relève à part, le flux tombé ne fait qu'attendre la liste.
  const ready = loaded !== null;
  useEffect(() => {
    if (visible && changes > 0 && ready) void poll();
  }, [visible, changes, ready, poll]);
  const listed = `${group.last?.id}:${group.last?.deleted}`;
  const listedSeen = useRef(listed);
  useEffect(() => {
    if (!visible || !ready || listedSeen.current === listed) return;
    listedSeen.current = listed;
    void poll();
  }, [visible, listed, ready, poll]);

  // Lu jusqu'au dernier message reçu, tant que la fenêtre est au premier plan.
  const lastIncoming = loaded ? lastIncomingId(loaded.messages) : null;
  const lastRead = loaded?.lastReadId ?? 0;
  useEffect(() => {
    if (!active || lastIncoming === null || lastIncoming <= lastRead) return;
    setLoaded((previous) => previous && { ...previous, lastReadId: Math.max(previous.lastReadId, lastIncoming) });
    updateInbox((inbox) => ({ ...inbox, groups: updateGroup(inbox.groups, id, (entry) => ({ ...entry, unread: 0 })) }));
    // Un échec n'est pas réessayé en boucle : la relève de la liste remettra le compteur du site.
    services.markGroupRead(id, lastIncoming).catch(() => {});
  }, [active, lastIncoming, lastRead, services, id, updateInbox]);

  const loadOlder = async () => {
    const current = loadedRef.current;
    const first = current?.messages[0]?.id;
    if (!current?.hasMore || first === undefined || loadingOlder.current) return;
    loadingOlder.current = true;
    setOlderLoading(true);
    try {
      const page = await services.groupMessages(id, first);
      const box = scroller.current;
      if (box) anchor.current = box.scrollHeight - box.scrollTop;
      setLoaded((previous) => previous && { ...previous, messages: mergeMessages(previous.messages, page.messages), hasMore: page.hasMore });
    } catch (reason) {
      setStale(String(reason));
    } finally {
      loadingOlder.current = false;
      setOlderLoading(false);
    }
  };

  // ── Écrire ──
  useLayoutEffect(() => {
    const box = textarea.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, COMPOSER_MAX_PX)}px`;
  }, [draft]);

  useEffect(() => {
    textarea.current?.focus();
  }, []);

  const deliver = async (item: Pending) => {
    setPending((list) => list.map((entry) => (entry.local === item.local ? { ...entry, state: "sending", error: undefined } : entry)));
    try {
      const sent = item.draft.kind === "text" ? await services.sendGroupMessage(id, item.draft.body) : await services.sendGroupGif(id, item.draft.gif.id);
      setPending((list) => list.filter((entry) => entry.local !== item.local));
      setLoaded((previous) => previous && { ...previous, messages: mergeMessages(previous.messages, [sent]) });
      updateInbox((inbox) => ({ ...inbox, groups: updateGroup(inbox.groups, id, (entry) => ({ ...entry, last: { ...toPreview(sent), senderName: sent.sender.name } })) }));
    } catch (reason) {
      setPending((list) => list.map((entry) => (entry.local === item.local ? { ...entry, state: "failed", error: String(reason) } : entry)));
    }
  };

  /** Envoi optimiste : la bulle s'affiche tout de suite, en attente de la réponse du site. */
  const send = (next: Draft) => {
    const item: Pending = { local: `local-${++localId.current}`, draft: next, replyTo: null, at: Date.now() + (loaded?.offset ?? 0), state: "sending" };
    stick.current = true;
    setBelow(0);
    setPending((list) => [...list, item]);
    void deliver(item);
  };

  const length = codePoints(draft.trim());
  const tooLong = length > BODY_MAX;
  const canSubmit = length > 0 && !tooLong;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) return;
    send({ kind: "text", body: draft.trim() });
    setDraft("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Entrée envoie, Maj+Entrée va à la ligne ; pas pendant une saisie composée (accents, IME).
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const insertEmoji = (emoji: string) => {
    const box = textarea.current;
    const start = box?.selectionStart ?? draft.length;
    const end = box?.selectionEnd ?? draft.length;
    setDraft(draft.slice(0, start) + emoji + draft.slice(end));
    requestAnimationFrame(() => box?.setSelectionRange(start + emoji.length, start + emoji.length));
  };

  // ── Actions sur un message ou le groupe ──
  const remove = (message: ChatMessage) =>
    setConfirm({
      title: "Supprimer pour tous ?",
      description: "Le message disparaît pour tout le groupe, dans le launcher, sur le site et en jeu ; sa place reste marquée « Message supprimé ».",
      detail: excerpt(message),
      confirm: "Supprimer",
      onConfirm: () =>
        void services
          .deleteGroupMessage(id, message.id)
          .then(() => {
            setLoaded((previous) => previous && { ...previous, messages: previous.messages.map((other) => (other.id === message.id ? { ...other, deleted: true, body: "", gif: null } : other)) });
            void props.refreshInbox();
          })
          .catch((reason) => onNotice(String(reason))),
    });

  const actionsFor = (message: ChatMessage): MessageActions | null =>
    message.deleted
      ? null
      : {
          onCopy: () => copyMessage(message, () => setAnnounce("Message copié.")),
          onDeleteForAll: message.fromMe ? () => remove(message) : undefined,
        };

  const replaceGroup = (updated: Group) => updateInbox((inbox) => ({ ...inbox, groups: updateGroup(inbox.groups, id, () => updated) }));

  const removeMember = (member: GroupMember) =>
    setConfirm({
      title: `Retirer ${member.name} du groupe ?`,
      description: `${member.name} ne verra plus les messages de ${group.name}. Tu pourras l'y ajouter de nouveau plus tard.`,
      confirm: "Retirer",
      onConfirm: () =>
        void services
          .removeGroupMember(id, member.uuid)
          .then(() => {
            updateInbox((inbox) => ({ ...inbox, groups: updateGroup(inbox.groups, id, (entry) => ({ ...entry, members: entry.members.filter((other) => other.uuid !== member.uuid) })) }));
            onNotice(`${member.name} ne fait plus partie de ${group.name}.`);
            void props.refreshInbox();
          })
          .catch((reason) => onNotice(String(reason))),
    });

  const now = Date.now() + (loaded?.offset ?? 0);
  const entries = [...(loaded?.messages ?? []).map(groupEntryOf), ...pending.map(pendingEntry)];
  const name = group.name;

  return (
    <section aria-label={`Groupe ${name}`} className="relative flex min-w-0 flex-1 flex-col">
      <RightClickMenu label="Options du groupe" menu={<GroupMenuItems parts={CONTEXT} actions={props.actions} />}>
        <header className="flex h-[68px] shrink-0 items-center gap-3 border-b border-border px-5">
          <GroupAvatar members={others} size={40} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="flex min-w-0 items-center gap-2">
              <InlineRename value={name} label={`le groupe ${name}`} disabled={!owner} onRename={async (next) => replaceGroup(await services.renameGroup(id, next))} onError={onNotice} className="font-display text-[22px] leading-none">
                <span className="min-w-0 truncate" title={name}>
                  {name}
                </span>
                {group.muted && <BellOff className="size-3.5 shrink-0 text-muted-foreground" aria-label="Notifications coupées" />}
              </InlineRename>
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              {group.members.length} membres · {[...others.map((member) => member.name), "toi"].join(", ")}
            </p>
          </div>
          <GroupMembers group={group} meUuid={props.meUuid} actions={props.actions} onOpenPlayer={props.onOpenPlayer} onAdd={() => setAdding(true)} onRemove={removeMember} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Options du groupe" className={ICON_BUTTON}>
                <Ellipsis className="size-5" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" aria-label="Options du groupe">
              <GroupMenuItems parts={DROPDOWN} actions={props.actions} />
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
      </RightClickMenu>

      <div ref={scroller} onScroll={(event) => onScroll(event, () => void loadOlder())} className="min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-4">
        {error ? (
          <div role="alert" className="mx-auto mt-16 flex max-w-sm flex-col items-center gap-3 text-center">
            <CloudOff className="size-6 text-muted-foreground" aria-hidden />
            <p className="text-sm text-muted-foreground">{error}</p>
            <button type="button" onClick={load} className={secondaryButton}>
              <RotateCcw className="size-4" aria-hidden />
              Réessayer
            </button>
          </div>
        ) : !loaded ? (
          <div className="flex flex-col gap-3 pt-4">
            {["w-48", "ml-auto w-64", "w-56", "w-40", "ml-auto w-52"].map((width, index) => (
              <Skeleton key={index} className={cn("h-10", width)} />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="mx-auto mt-14 flex max-w-sm flex-col items-center gap-3 text-center">
            <GroupAvatar members={others} size={56} />
            <p className="font-display text-xl leading-none">{name}</p>
            <p className="text-sm text-muted-foreground">Aucun message dans ce groupe pour l'instant. Ce que tu écris ici arrive à tous ses membres, dans le launcher, sur le site et dans le menu Clover en jeu.</p>
            <button type="button" onClick={() => send({ kind: "text", body: "👋" })} className={secondaryButton}>
              Dire bonjour 👋
            </button>
          </div>
        ) : (
          <>
            {loaded.hasMore && (
              <div className="flex justify-center py-2">
                <button type="button" onClick={() => void loadOlder()} disabled={olderLoading} className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
                  {olderLoading && <Spinner className="size-3.5" aria-hidden />}
                  {olderLoading ? "Chargement…" : "Messages plus anciens"}
                </button>
              </div>
            )}
            <MessageDays
              label={`Messages de ${name}`}
              entries={entries}
              now={now}
              unreadFrom={unreadFrom}
              row={(entry, runStart, runEnd) => (
                <MessageRow
                  entry={entry}
                  friend={{ name: entry.senderName ?? "" }}
                  author={entry.senderName}
                  runStart={runStart}
                  runEnd={runEnd}
                  seen={false}
                  highlighted={false}
                  actions={entry.message && actionsFor(entry.message)}
                  onJump={() => {}}
                  onRetry={() => entry.pending && void deliver(entry.pending)}
                  onDiscard={() => setPending((list) => list.filter((other) => other.local !== entry.key))}
                  onMediaLoad={() => stick.current && scroller.current && (scroller.current.scrollTop = scroller.current.scrollHeight)}
                />
              )}
            />
            {stale && (
              <p role="status" className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                <CloudOff className="size-3.5" aria-hidden />
                Groupe non actualisé : {stale}
              </p>
            )}
          </>
        )}
      </div>

      {below > 0 && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute bottom-[92px] left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold shadow-[0_8px_20px_rgb(0_0_0/0.45)] transition-colors hover:bg-card-hover"
        >
          <ArrowDown className="size-3.5" aria-hidden />
          {below > 1 ? `${below} nouveaux messages` : "Nouveau message"}
        </button>
      )}

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      {rules === "needed" ? (
        <div className="flex shrink-0 items-center justify-center gap-3 border-t border-border px-5 py-4 text-[13px] text-muted-foreground">
          Accepte les règles du chat pour écrire au groupe.
          <button type="button" onClick={() => setRulesOpen(true)} className={primaryButton}>
            Lire les règles
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex shrink-0 flex-col gap-1.5 border-t border-border px-4 pt-3 pb-3.5 *:mx-auto *:w-full *:max-w-[992px]">
          <div className="flex items-end gap-1 rounded-lg border border-border bg-sunken p-1 transition-colors focus-within:border-primary/60">
            <EmojiPicker onPick={insertEmoji} />
            {props.gifs && <GifPicker search={services.searchGifs} onPick={(gif) => send({ kind: "gif", gif })} />}
            <textarea
              ref={textarea}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              rows={1}
              aria-label={`Message au groupe ${name}`}
              aria-describedby="messages-composer-help"
              aria-invalid={tooLong || undefined}
              placeholder={`Écris à ${name}…`}
              className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-[14px] leading-snug text-foreground outline-none select-text placeholder:text-muted-foreground/70"
            />
            {length >= COUNTER_FROM && (
              <span className={cn("shrink-0 self-center px-1 font-pixel text-[11px]", tooLong ? "text-destructive" : "text-muted-foreground")}>
                {length}/{BODY_MAX}
              </span>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              aria-label="Envoyer"
              title="Envoyer"
              className="grid size-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground transition-[filter,opacity] enabled:hover:brightness-110 disabled:opacity-40"
            >
              <SendHorizontal className="size-4" aria-hidden />
            </button>
          </div>
          <p id="messages-composer-help" className={cn("px-1 text-[11px]", tooLong ? "text-destructive" : "text-muted-foreground")}>
            {tooLong ? `Message trop long : ${BODY_MAX} caractères au plus.` : "Entrée pour envoyer, Maj+Entrée pour aller à la ligne."}
          </p>
        </form>
      )}

      <ConfirmDialog ask={confirm} onClose={() => setConfirm(null)} />
      <ChatRulesDialog
        open={rulesOpen}
        onAccept={async () => {
          await services.acceptChatRules(CHAT_RULES_VERSION);
          setRules("ok");
          setRulesOpen(false);
          requestAnimationFrame(() => textarea.current?.focus());
        }}
        onClose={() => setRulesOpen(false)}
      />
      <GroupDialog
        open={adding}
        friends={props.friends}
        members={group.members}
        onSubmit={async (_name, chosen) => {
          replaceGroup(await services.addGroupMembers(id, chosen));
          onNotice(chosen.length > 1 ? `${chosen.length} amis ajoutés à ${name}.` : `Ami ajouté à ${name}.`);
        }}
        onClose={() => setAdding(false)}
      />
    </section>
  );
}

/**
 * Messages rangés par jour, en suites (même auteur, moins de 5 minutes) que coupe la ligne
 * « Nouveaux messages » ; `row` dessine chaque message, `runStart` et `runEnd` en bord de suite.
 */
function MessageDays({ label, entries, now, unreadFrom, row }: { label: string; entries: Entry[]; now: number; unreadFrom: number | null; row: (entry: Entry, runStart: boolean, runEnd: boolean) => ReactNode }) {
  return (
    <ol aria-label={label} className="mx-auto flex w-full max-w-[960px] flex-col">
      {groupByDay(entries, now).map((day) => (
        <li key={day.key} className="flex flex-col">
          <h3 className="my-4 self-center rounded-full bg-sunken px-3 py-1 text-[11px] font-semibold text-muted-foreground">{day.label}</h3>
          <ol className="flex flex-col">
            {day.items.map((entry, index) => {
              const next = day.items[index + 1];
              const divider = entry.message !== null && entry.message.id === unreadFrom;
              const nextDivider = unreadFrom !== null && next?.message?.id === unreadFrom;
              return (
                <DividedRow key={entry.key} divider={divider}>
                  {row(entry, divider || !sameRun(day.items[index - 1], entry), nextDivider || !sameRun(entry, next))}
                </DividedRow>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}

/** Ligne de message, précédée de « Nouveaux messages » pour le premier non lu à l'ouverture. */
function DividedRow({ divider, children }: { divider: boolean; children: ReactNode }) {
  if (!divider) return children;
  return (
    <>
      <li id="messages-unread" role="separator" aria-label="Nouveaux messages" className="mt-4 mb-1 flex items-center gap-3 text-[11px] font-bold text-accent">
        <span aria-hidden className="h-px flex-1 bg-accent/35" />
        Nouveaux messages
        <span aria-hidden className="h-px flex-1 bg-accent/35" />
      </li>
      {children}
    </>
  );
}

/**
 * Messages entre amis : à gauche les conversations (non-lus, dernier message, présence), à droite
 * la conversation ouverte. Les messages passent par le site : ils arrivent aussi en jeu et sur
 * clovergames.fr. La liste est relevée toutes les 15 s sur la page, la conversation ouverte toutes
 * les 3 s quand la fenêtre est au premier plan.
 */
export function MessagesScreen({ friend, onOpen, group, onOpenGroup, inbox, inboxError, refreshInbox, updateInbox, changes = 0, typing = [], modes, playBusy, onPlay, onNotice, onOpenPlayer, me, meUuid, status, onStatus, services = api }: Props) {
  /** UUID de la demande, ou du joueur à débloquer, en cours de traitement. */
  const [requestBusy, setRequestBusy] = useState<string | null>(null);
  /** Fenêtre « Nouveau groupe » ouverte. */
  const [creating, setCreating] = useState(false);
  /** Change quand une conversation change depuis la liste (vidée, ami retiré) : ouverte, elle se recharge. */
  const [reloads, setReloads] = useState(0);
  /** Vide aussi d'un site qui ne gère pas encore le blocage : la section n'apparaît pas. */
  const [blocked, setBlocked] = useState<BlockedPlayer[]>([]);
  const pageVisible = usePageVisible();
  const loadBlocked = useCallback(() => services.blockedPlayers().then(setBlocked, () => {}), [services]);
  // Relue à chaque évènement du flux : un blocage en jeu (/ignore) ou sur le site s'y ajoute.
  useEffect(() => {
    if (pageVisible) void loadBlocked();
  }, [pageVisible, loadBlocked, changes]);
  const friendActions = useFriendActions({
    services,
    updateInbox,
    refreshInbox,
    onNotice,
    onChanged: () => {
      setReloads((count) => count + 1);
      void loadBlocked();
    },
  });
  useEffect(() => {
    if (!pageVisible) return;
    let cancelled = false;
    let timer = 0;
    let running = false;
    const poll = async () => {
      if (running) return;
      running = true;
      await refreshInbox();
      running = false;
      if (!cancelled) timer = window.setTimeout(poll, document.hidden ? LIST_HIDDEN_POLL_MS : LIST_POLL_MS);
    };
    void poll();
    // Fenêtre de nouveau affichée : la liste se relit sans attendre.
    const shown = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      void poll();
    };
    document.addEventListener("visibilitychange", shown);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", shown);
    };
  }, [pageVisible, refreshInbox]);

  const answer = async (request: FriendRequest, action: RequestAction) => {
    setRequestBusy(request.uuid);
    try {
      await services.answerFriendRequest(request.uuid, action);
      // La demande disparaît tout de suite ; une acceptation ajoute la conversation à la relève.
      updateInbox((current) => ({
        ...current,
        requests: { incoming: current.requests.incoming.filter((other) => other.uuid !== request.uuid), outgoing: current.requests.outgoing.filter((other) => other.uuid !== request.uuid) },
      }));
      onNotice(REQUEST_DONE[action](request.name));
    } catch (reason) {
      onNotice(String(reason));
    } finally {
      setRequestBusy(null);
      void refreshInbox();
    }
  };

  const unblock = async (player: BlockedPlayer) => {
    setRequestBusy(player.uuid);
    try {
      await services.unblockPlayer(player.uuid);
      setBlocked((list) => list.filter((other) => other.uuid !== player.uuid));
      onNotice(`${player.name} est débloqué.`);
    } catch (reason) {
      onNotice(String(reason));
    } finally {
      setRequestBusy(null);
      void refreshInbox();
    }
  };

  const sendRequest = async (name: string) => {
    try {
      const sent = await services.sendFriendRequest(name);
      onNotice(sent.result === "accepted" ? `${sent.player.name} t'avait déjà demandé : vous êtes maintenant amis.` : `Demande d'ami envoyée à ${sent.player.name}.`);
      void refreshInbox();
      return true;
    } catch (reason) {
      onNotice(String(reason));
      return false;
    }
  };

  // Rien à afficher : messages indisponibles, ou aucun ami.
  if (!inbox && inboxError) {
    return (
      <main className="flex min-h-0 flex-1 items-center justify-center px-10">
        <EmptyState
          className="w-full max-w-lg"
          title="Impossible d'ouvrir tes messages"
          hint={
            <>
              {inboxError} Tu peux toujours écrire à tes amis en jeu avec <span className="font-mono text-foreground">/msg</span>.
            </>
          }
          action={
            <button type="button" onClick={() => void refreshInbox()} className={secondaryButton}>
              <RotateCcw className="size-4" aria-hidden />
              Réessayer
            </button>
          }
        />
      </main>
    );
  }
  const friendless = inbox !== null && inbox.conversations.length === 0;

  const markRead = (conversation: Conversation) => {
    const last = conversation.last;
    if (!last) return;
    services
      .markMessagesRead(conversation.friend.uuid, last.id)
      .then(() => updateInbox((current) => ({ ...current, conversations: updateConversation(current.conversations, conversation.friend.uuid, (entry) => ({ ...entry, unread: 0 })) })))
      .catch((reason) => onNotice(String(reason)));
  };

  const clear = (conversation: Conversation) =>
    friendActions.ask({
      title: "Vider la conversation ?",
      description: `Tous les messages disparaissent pour toi seulement : ${conversation.friend.name} garde les siens. Les prochains messages arriveront comme d'habitude.`,
      confirm: "Vider",
      onConfirm: () =>
        void services
          .setConversationState(conversation.friend.uuid, { clear: true })
          .then(() => {
            updateInbox((current) => ({ ...current, conversations: updateConversation(current.conversations, conversation.friend.uuid, (entry) => ({ ...entry, last: null, unread: 0 })) }));
            setReloads((count) => count + 1);
          })
          .catch((reason) => onNotice(String(reason))),
    });

  const listActions = (conversation: Conversation): ConversationActions => {
    const join = joinableMode(conversation.friend, modes);
    return {
      onOpen: () => onOpen(conversation.friend.uuid),
      onProfile: () => onOpenPlayer(conversation.friend.name),
      join: join && { label: `Rejoindre sur ${join.name}`, disabled: playBusy, onSelect: () => onPlay(join.id) },
      onMarkRead: conversation.unread > 0 && conversation.last ? () => markRead(conversation) : undefined,
      archived: conversation.archived,
      onClear: { disabled: conversation.last === null, onSelect: () => clear(conversation) },
      ...friendActions.actions(conversation),
    };
  };
  const conversation = friend && inbox ? (inbox.conversations.find((entry) => plain(entry.friend.uuid) === plain(friend)) ?? null) : null;

  // ── Groupes d'amis ──
  const openGroup = group !== null && inbox ? (inbox.groups.find((entry) => entry.id === group) ?? null) : null;
  /** Amis qu'on peut mettre dans un groupe, par pseudo. */
  const friends = (inbox?.conversations ?? [])
    .filter((entry) => entry.isFriend)
    .map((entry) => ({ uuid: entry.friend.uuid, name: entry.friend.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));

  const leaveGroup = (left: Group) => {
    const others = left.members.filter((member) => plain(member.uuid) !== plain(meUuid));
    // Le propriétaire qui part passe la main au plus ancien des autres membres (ordre d'arrivée).
    const heir = plain(left.ownerUuid) === plain(meUuid) ? others[0] : undefined;
    friendActions.ask({
      title: `Quitter ${left.name} ?`,
      description:
        others.length === 0
          ? "Tu en es le dernier membre : le groupe et ses messages seront supprimés."
          : `Tu ne verras plus ses messages ; pour revenir, il faudra que son propriétaire t'y ajoute.${heir ? ` Tu en es le propriétaire : ${heir.name}, le plus ancien membre, prendra ta place.` : ""}`,
      confirm: "Quitter",
      action: "leave",
      onConfirm: () =>
        void services
          .removeGroupMember(left.id, meUuid)
          .then(() => {
            updateInbox((current) => ({ ...current, groups: current.groups.filter((entry) => entry.id !== left.id) }));
            if (group === left.id) onOpen(null);
            onNotice(`Tu as quitté ${left.name}.`);
            void refreshInbox();
          })
          .catch((reason) => onNotice(String(reason))),
    });
  };

  const groupActions = (target: Group): GroupActions => ({
    muted: target.muted,
    onMute: () =>
      void services
        .setGroupMuted(target.id, !target.muted)
        .then(() => updateInbox((current) => ({ ...current, groups: updateGroup(current.groups, target.id, (entry) => ({ ...entry, muted: !target.muted })) })))
        .catch((reason) => onNotice(String(reason))),
    onLeave: () => leaveGroup(target),
  });

  return (
    <main className="flex min-h-0 min-w-0 flex-1">
      <ConversationList
        inbox={inbox}
        error={inboxError}
        selected={friend}
        modes={modes}
        onOpen={onOpen}
        selectedGroup={group}
        onOpenGroup={onOpenGroup}
        groupActionsFor={groupActions}
        onNewGroup={() => setCreating(true)}
        meUuid={meUuid}
        requestBusy={requestBusy}
        onAnswer={(request, action) => void answer(request, action)}
        onSendRequest={sendRequest}
        onOpenPlayer={onOpenPlayer}
        actionsFor={listActions}
        blocked={blocked}
        onUnblock={(player) => void unblock(player)}
        me={me}
        status={status}
        onStatus={onStatus}
      />
      {conversation ? (
        <ThreadPane
          key={`${conversation.friend.uuid}:${reloads}`}
          conversation={conversation}
          gifs={inbox?.gifs ?? false}
          modes={modes}
          playBusy={playBusy}
          onPlay={onPlay}
          onNotice={onNotice}
          onOpenPlayer={onOpenPlayer}
          updateInbox={updateInbox}
          refreshInbox={refreshInbox}
          onRemoveFriend={() => friendActions.removeFriend(conversation)}
          onBlock={() => friendActions.block(conversation)}
          services={services}
          changes={changes}
          typing={typing.some((uuid) => plain(uuid) === plain(conversation.friend.uuid))}
        />
      ) : openGroup ? (
        <GroupPane
          key={`group-${openGroup.id}`}
          group={openGroup}
          meUuid={meUuid}
          friends={friends}
          gifs={inbox?.gifs ?? false}
          actions={groupActions(openGroup)}
          onNotice={onNotice}
          onOpenPlayer={onOpenPlayer}
          updateInbox={updateInbox}
          refreshInbox={refreshInbox}
          services={services}
          changes={changes}
        />
      ) : (
        <section className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 px-10 text-center">
          {(friend || group !== null) && !inbox ? (
            <Spinner className="size-6 text-muted-foreground" aria-label="Chargement" />
          ) : (
            <>
              <Send className="size-10 text-muted-foreground/60" strokeWidth={1.75} aria-hidden />
              <p className="font-display text-xl leading-none">{friend ? "Conversation introuvable" : group !== null ? "Groupe introuvable" : friendless ? "Pas encore d'amis à qui écrire" : "Choisis un ami"}</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                {friend ? (
                  "Cet ami n'est plus dans ta liste."
                ) : group !== null ? (
                  "Tu ne fais plus partie de ce groupe, ou il a été supprimé."
                ) : friendless ? (
                  <>
                    Envoie une demande avec <UserPlus className="inline size-4 align-text-bottom" aria-label="Ajouter un ami" />, depuis le Classement ou le profil d'un joueur, ou en jeu avec{" "}
                    <span className="font-mono text-foreground">/amis add &lt;pseudo&gt;</span>. Dès qu'il accepte, vous pourrez vous écrire ici, sur le site et en jeu.
                  </>
                ) : (
                  "Tes messages arrivent aussi en jeu et sur clovergames.fr : écris d'où tu veux, la conversation suit."
                )}
              </p>
            </>
          )}
        </section>
      )}
      {friendActions.dialog}
      <GroupDialog
        open={creating}
        friends={friends}
        onSubmit={async (name, chosen) => {
          const created = await services.createGroup(name, chosen);
          updateInbox((current) => ({ ...current, groups: [created, ...current.groups.filter((entry) => entry.id !== created.id)] }));
          onOpenGroup(created.id);
          void refreshInbox();
        }}
        onClose={() => setCreating(false)}
      />
    </main>
  );
}
