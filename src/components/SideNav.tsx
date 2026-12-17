import { Boxes, Compass, Newspaper, Play, Send, Server, Shirt, ShoppingBag, Trophy } from "lucide-react";
import type { ReactNode } from "react";

import launcherLogo from "@/assets/brand/launcher.png";
import { PlayerHead } from "@/components/PlayerHead";
import { countBadge } from "@/lib/buttons";
import type { NavTab, PanelTab } from "@/lib/routes";
import { cn } from "@/lib/utils";
import type { Tab } from "@/types";

export const TAB_LABELS: Record<Tab, string> = {
  home: "Jouer",
  news: "Actualités",
  leaderboard: "Classement",
  shop: "Boutique",
  instances: "Instances",
  servers: "Serveurs",
  discover: "Découvrir",
  skins: "Skins",
  console: "Console",
  messages: "Messages",
  profile: "Profil",
  player: "Joueur",
  settings: "Paramètres",
};

type Section = Exclude<NavTab, PanelTab>;

const GROUPS = [
  { title: "", items: [["home", Play], ["news", Newspaper]] },
  { title: "Bibliothèque", items: [["instances", Boxes], ["servers", Server], ["discover", Compass], ["skins", Shirt]] },
  { title: "Clover Games", items: [["leaderboard", Trophy], ["shop", ShoppingBag]] },
] as const;

type Props = {
  /** Une sous-page garde la section d'origine allumée. */
  tab: Tab;
  onTab: (tab: Section) => void;
  head?: string | null;
  unread?: number;
  requests?: number;
};

/** Seules les sections centrales défilent si la hauteur manque, notamment avec le zoom. */
export function SideNav({ tab, onTab, head, unread = 0, requests = 0 }: Props) {
  const pending = unread + requests;
  const pendingLabel = [
    unread > 0 && `${unread} non lu${unread > 1 ? "s" : ""}`,
    requests > 0 && `${requests} demande${requests > 1 ? "s" : ""} d'ami`,
  ].filter(Boolean).join(", ");

  function entry(id: Section, icon: ReactNode) {
    const active = tab === id;
    const label = TAB_LABELS[id];
    const messages = id === "messages" && pending > 0;
    return (
      <button
        key={id}
        type="button"
        aria-current={active ? "page" : undefined}
        aria-label={messages ? `${label}, ${pendingLabel}` : undefined}
        onClick={() => onTab(id)}
        className={cn(
          "relative flex h-[min(7vh,58px)] min-h-9 w-full shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] leading-3 font-semibold transition-colors",
          "nav-wide:h-[clamp(38px,5.75vh,48px)] nav-wide:flex-row nav-wide:justify-start nav-wide:gap-2.5 nav-wide:px-3 nav-wide:text-[13px]",
          active ? "bg-primary/12 font-bold text-foreground ring-1 ring-primary/25 ring-inset [&>svg]:text-primary" : "text-foreground/70 hover:bg-secondary/65 hover:text-foreground",
        )}
      >
        {active && <span aria-hidden className="absolute left-0 h-5 w-[3px] rounded-r-sm bg-primary" />}
        {icon}
        {label}
        {messages && <span aria-hidden className={cn(countBadge, "absolute top-0 right-1 nav-wide:static nav-wide:ml-auto")}>{pending > 9 ? "9+" : pending}</span>}
      </button>
    );
  }

  return (
    <nav aria-label="Sections" className="tile flex w-[84px] shrink-0 flex-col nav-wide:w-[164px] nav-wide:min-[1120px]:w-[180px]">
      <div className="flex shrink-0 items-center justify-center gap-2.5 py-2 nav-wide:justify-start nav-wide:px-4 nav-wide:pt-5 nav-wide:pb-3 short:py-1 nav-wide:short:py-1.5">
        <img src={launcherLogo} alt="Clover Client" width={40} height={40} className="pixelated size-9 nav-wide:size-10" />
        <div aria-hidden className="hidden nav-wide:block">
          <div className="font-display text-[23px] leading-none">Clover</div>
          <div className="mt-1 text-[10px] leading-none font-extrabold tracking-[0.3em] text-primary uppercase">Client</div>
        </div>
      </div>
      <div className="flex min-h-0 flex-col gap-1 overflow-y-auto px-1.5 py-1 [scrollbar-width:none] nav-wide:gap-[min(2.4vh,24px)] nav-wide:p-2.5">
        {GROUPS.map(({ title, items }) => (
          <div key={title} className="flex shrink-0 flex-col nav-wide:gap-0.5">
            {title && (
              <div aria-hidden className="mx-3 mb-1 border-t border-border nav-wide:mb-1.5 nav-wide:border-0">
                <span className="hidden text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase nav-wide:block">{title}</span>
              </div>
            )}
            {items.map(([id, Icon]) => entry(id, <Icon className={cn("size-[18px] shrink-0", id === "home" && "fill-current")} strokeWidth={2.2} aria-hidden />))}
          </div>
        ))}
      </div>
      <div className="mt-auto flex shrink-0 flex-col p-1.5 before:mx-2 before:mb-1 before:border-t before:border-border nav-wide:gap-0.5 nav-wide:p-2.5 nav-wide:before:mb-2">
        {entry("messages", <Send className="size-[18px] shrink-0" strokeWidth={2.2} aria-hidden />)}
        {entry("profile", <PlayerHead skin={head ?? null} size={20} className={cn("ring-1", tab === "profile" ? "ring-primary/60" : "ring-white/10")} />)}
      </div>
    </nav>
  );
}
