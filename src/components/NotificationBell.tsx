import { Bell, Check, CheckCheck, Clock, CloudOff, Crown, Gift, Link2, type LucideIcon, Megaphone, ShoppingBag, Star, Trophy, Vote } from "lucide-react";
import { useState } from "react";

import { SegmentBar } from "@/components/SegmentBar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { countBadge, iconButton, slidingSegment } from "@/lib/buttons";
import { cn } from "@/lib/utils";
import type { LauncherNotification, NotificationKind } from "@/types";

const KINDS: Record<NotificationKind, { Icon: LucideIcon; color: string }> = {
  level: { Icon: Star, color: "text-accent" },
  achievement: { Icon: Trophy, color: "text-accent" },
  purchase: { Icon: ShoppingBag, color: "text-primary" },
  reward: { Icon: Gift, color: "text-primary" },
  vote: { Icon: Vote, color: "text-primary" },
  announcement: { Icon: Megaphone, color: "text-[#8fb8f5]" },
  ranking: { Icon: Crown, color: "text-accent" },
  account: { Icon: Link2, color: "text-primary" },
};

const VIEWS = { all: "Toutes", unread: "Non lues" } as const;
type View = keyof typeof VIEWS;

const relative = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });

function ago(date: string) {
  const minutes = Math.round((new Date(date).getTime() - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

type Props = {
  items: LauncherNotification[];
  onOpen: (item: LauncherNotification) => void;
  /** Marque lue une notification sans ouvrir son lien. */
  onRead: (item: LauncherNotification) => void;
  onReadAll: () => void;
  /** Dernière relève échouée (site injoignable, session refusée) : dit pourquoi la liste est vide. */
  error?: string | null;
  /** Ouvert d'office (planche des maquettes). */
  defaultOpen?: boolean;
};

/**
 * Notifications du site (achats, succès, annonces) et du jeu (niveau gagné, récompenses) réunies.
 * La pastille compte les non lues ; ouvrir la liste ne les marque pas lues, seul un clic le fait.
 */
export function NotificationBell({ items, onOpen, onRead, onReadAll, error, defaultOpen }: Props) {
  const [view, setView] = useState<View>("all");
  const unread = items.filter((item) => !item.read).length;
  const read = items.length - unread;
  const visible = view === "unread" ? items.filter((item) => !item.read) : items;

  return (
    <Popover defaultOpen={defaultOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? `Notifications, ${plural(unread, "non lue")}` : "Notifications"}
          title="Notifications"
          className={cn(iconButton, "group data-[state=open]:text-accent")}
        >
          {/* La cloche penche tant que la liste est ouverte. */}
          <Bell className="size-[18px] transition-[rotate] duration-200 ease-out motion-safe:group-data-[state=open]:-rotate-12" aria-hidden />
          {unread > 0 && (
            <span className={cn(countBadge, "absolute -top-2 -right-2")}>
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        aria-label="Notifications"
        className="mc-frame max-h-[min(70vh,560px)] w-[380px] gap-0 overflow-hidden border-[var(--mc-outline)] bg-card p-0 ring-0"
      >
        <div className="shrink-0 border-b border-border px-4 pt-3 pb-3">
          <div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg leading-none">Notifications</h2>
                {unread > 0 && <span className={countBadge}>{unread > 99 ? "99+" : unread}</span>}
              </div>
              <p aria-live="polite" className="mt-1 text-xs text-muted-foreground">
                {unread > 0 ? `${plural(unread, "notification")} à lire` : "Tout est lu, rien de nouveau."}
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <SegmentBar role="group" aria-label="Filtrer les notifications" value={view} className="shrink-0 gap-0.5 p-0.5 [--mc-radius:5px]">
              {(Object.keys(VIEWS) as View[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className={cn(slidingSegment(view === id), "px-2.5 py-0.5 text-[11px]")}
                >
                  {VIEWS[id]}
                </button>
              ))}
            </SegmentBar>
            {unread > 0 && (
              <button
                type="button"
                onClick={onReadAll}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground transition-[color,background-color,scale] duration-150 ease-out hover:bg-secondary hover:text-foreground active:scale-[0.97]"
              >
                <CheckCheck className="size-3.5" aria-hidden />
                Tout marquer comme lu
              </button>
            )}
          </div>
        </div>

        {error && (
          <p className="flex shrink-0 items-start gap-2 border-b border-border px-4 py-2.5 text-xs leading-snug text-muted-foreground">
            <CloudOff className="mt-px size-3.5 shrink-0" aria-hidden />
            {error} Nouvel essai dans une minute.
          </p>
        )}

        {visible.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-9 text-center">
            <span className="mc-slot mb-3 grid size-10 place-items-center text-muted-foreground [--mc-radius:8px]">
              {items.length === 0 ? <Bell className="size-[18px]" aria-hidden /> : <CheckCheck className="size-[18px]" aria-hidden />}
            </span>
            <p className="text-sm font-semibold">
              {items.length > 0 ? "Aucune notification non lue" : error ? "Aucune notification reçue" : "Aucune notification pour le moment"}
            </p>
            <p className="mt-1 max-w-[260px] text-xs leading-snug text-muted-foreground">
              {items.length > 0 ? "Tu as tout lu, bravo." : "Achats, succès, récompenses et annonces du serveur arriveront ici."}
            </p>
          </div>
        ) : (
          <ul aria-label={VIEWS[view]} className="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
            {visible.map((item) => {
              // Type ajouté par une version plus récente du site : affiché comme une annonce.
              const { Icon, color } = KINDS[item.kind] ?? KINDS.announcement;
              return (
                <li key={item.id} className={cn("group/item relative flex items-start transition-colors", item.read ? "hover:bg-secondary/60" : "bg-[#221e18] hover:bg-[#2a251d]")}>
                  {/* Bouton étiré : toute la ligne ouvre la notification, le bouton « Lue » passe au-dessus. */}
                  <button
                    type="button"
                    onClick={() => onOpen(item)}
                    className="flex min-w-0 flex-1 gap-3 py-3 pr-1 pl-4 text-left outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                  >
                    <span className="relative shrink-0 self-center">
                      <span className={cn("mc-slot grid size-9 place-items-center [--mc-radius:6px]", color, item.read && "opacity-70")}>
                        <Icon className="size-4" aria-hidden />
                      </span>
                      {!item.read && <span aria-hidden className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-card bg-destructive" />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      {/* Une notification lue s'estompe : le point et la graisse disent « non lue », pas la couleur seule. */}
                      <span className={cn("truncate text-[13px]", item.read ? "font-medium text-muted-foreground" : "font-semibold text-foreground")}>
                        {!item.read && <span className="sr-only">Non lue : </span>}
                        {item.title}
                      </span>
                      <span className="line-clamp-2 text-xs leading-snug text-muted-foreground">{item.message}</span>
                      <span className="mt-0.5 flex items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
                        <Clock className="size-3" aria-hidden />
                        {item.source === "game" ? "En jeu" : "Site"} · {ago(item.createdAt)}
                      </span>
                    </span>
                  </button>
                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => onRead(item)}
                      aria-label={`Marquer « ${item.title} » comme lue`}
                      title="Marquer comme lue"
                      className="relative z-10 my-3 mr-3 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground opacity-0 transition-[opacity,color,background-color,scale] duration-150 ease-out group-focus-within/item:opacity-100 group-hover/item:opacity-100 hover:bg-secondary hover:text-foreground focus-visible:opacity-100 active:scale-[0.97] [@media(hover:none)]:opacity-100"
                    >
                      <Check className="size-3.5" aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {items.length > 0 && read > 0 && (
          <p className="shrink-0 border-t border-border px-4 py-2 text-xs tabular-nums text-muted-foreground">
            {plural(read, "notification")} déjà {read > 1 ? "lues" : "lue"}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
