import { Boxes, ChevronRight, Compass, MessagesSquare, Newspaper, PanelLeftClose, PanelLeftOpen, Play, Server, Shirt, ShoppingBag, Trophy } from "lucide-react";
import { Tooltip } from "radix-ui";
import { useEffect, useRef, useState, type ReactNode } from "react";

import launcherLogo from "@/assets/brand/launcher.png";
import { PlayerHead } from "@/components/PlayerHead";
import { countBadge } from "@/lib/buttons";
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

/** Pages qu'on ouvre directement ; le profil d'un autre joueur s'ouvre depuis une page. */
export type NavTab = Exclude<Tab, "player">;

const GROUPS = [
  { title: null, items: [["home", Play], ["news", Newspaper]] },
  { title: "Bibliothèque", items: [["instances", Boxes], ["servers", Server], ["discover", Compass], ["skins", Shirt]] },
  { title: "Clover Games", items: [["leaderboard", Trophy], ["shop", ShoppingBag]] },
] as const;

const FOLDED_KEY = "clover.side-nav-folded";

function storedFolded() {
  try {
    return localStorage.getItem(FOLDED_KEY) === "1";
  } catch {
    return false;
  }
}

/** En fenêtre étroite, déplier le menu ne réduit pas la largeur de la page. */
function useMenu() {
  const [media] = useState(() => window.matchMedia("(max-width: 1099px)"));
  const [narrow, setNarrow] = useState(media.matches);
  const [folded, setFolded] = useState(storedFolded);
  const [overlay, setOverlay] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const resize = () => {
      setOverlay(false);
      setNarrow(media.matches);
    };
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, [media]);

  useEffect(() => {
    if (!overlay) return;
    const dismiss = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) setOverlay(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [overlay]);

  const toggle = () => {
    if (narrow) return setOverlay(!overlay);
    setFolded(!folded);
    try {
      localStorage.setItem(FOLDED_KEY, folded ? "0" : "1");
    } catch {
      // Le choix reste valable pour cette fenêtre.
    }
  };
  return { menu, toggleButton, toggle, compact: narrow ? !overlay : folded, overlay, setOverlay };
}

function Hint({ text, children }: { text: string; children: ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="right" sideOffset={12} className="z-50 rounded-md border border-border bg-popover px-3 py-2 text-xs font-semibold text-foreground shadow-lg">
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Une sous-page garde l'entrée par laquelle le joueur est arrivé. */
export function SideNav({ tab, onTab, head, unread = 0, requests = 0 }: { tab: Tab; onTab: (tab: NavTab) => void; head?: string | null; unread?: number; requests?: number }) {
  const { menu, toggleButton, toggle, compact, overlay, setOverlay } = useMenu();
  const pending = unread + requests;
  const pendingLabel = [unread > 0 && `${unread} non lu${unread > 1 ? "s" : ""}`, requests > 0 && `${requests} demande${requests > 1 ? "s" : ""} d'ami`].filter(Boolean).join(", ");
  const toggleLabel = compact ? "Développer le menu" : "Réduire le menu";

  const entry = (id: NavTab, icon: ReactNode) => {
    const active = tab === id;
    const badge = id === "messages" && pending > 0;
    const label = badge ? `Messages, ${pendingLabel}` : TAB_LABELS[id];
    const button = (
      <button
        key={id}
        type="button"
        aria-current={active ? "page" : undefined}
        aria-label={label}
        onClick={() => {
          setOverlay(false);
          onTab(id);
        }}
        className={cn(
          "relative flex h-11 w-full shrink-0 items-center gap-3 rounded-lg text-[14px] font-semibold transition-colors short:h-[38px] compact-height:h-8",
          compact ? "justify-center" : "px-3",
          active ? "bg-selection text-foreground" : "text-muted-foreground hover:bg-card-hover hover:text-foreground active:bg-secondary",
        )}
      >
        <span className={cn("grid size-6 shrink-0 place-items-center", active && "text-primary")}>{icon}</span>
        {!compact && TAB_LABELS[id]}
        {badge && <span aria-hidden className={cn(countBadge, compact ? "absolute top-0 right-0" : "ml-auto")}>{pending > 9 ? "9+" : pending}</span>}
        {id === "profile" && !compact && <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden />}
      </button>
    );
    return compact ? <Hint key={id} text={label}>{button}</Hint> : button;
  };

  return (
    <div className={cn("relative shrink-0", compact || overlay ? "w-16" : "w-[188px]")}>
      <nav
        ref={menu}
        aria-label="Sections"
        onKeyDown={(event) => {
          if (overlay && event.key === "Escape") {
            event.preventDefault();
            setOverlay(false);
            toggleButton.current?.focus();
          }
        }}
        className={cn("tile absolute inset-y-0 left-0 flex flex-col gap-1 overflow-y-auto [scrollbar-width:none] short:gap-0.5 compact-height:py-1", compact ? "w-16 p-2" : "w-[188px] p-2.5", overlay && "z-40 shadow-xl")}
      >
        <Tooltip.Provider delayDuration={220} disableHoverableContent>
          <div className={cn("mb-3 flex h-12 shrink-0 items-center gap-2 short:mb-1 short:h-10 compact-height:h-8", compact ? "justify-center" : "px-1.5")}>
            {!compact && (
              <>
                <img src={launcherLogo} alt="" width={34} height={34} className="pixelated compact-height:size-7" />
                <span className="mr-auto font-display text-[23px]">Clover</span>
              </>
            )}
            <Hint text={toggleLabel}>
              <button ref={toggleButton} type="button" aria-label={toggleLabel} aria-expanded={!compact} onClick={toggle} className="group grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground">
                {compact ? (
                  <>
                    <img src={launcherLogo} alt="" width={32} height={32} className="pixelated group-hover:hidden group-focus-visible:hidden" />
                    <PanelLeftOpen aria-hidden className="hidden size-5 group-hover:block group-focus-visible:block" />
                  </>
                ) : <PanelLeftClose aria-hidden className="size-[18px]" />}
              </button>
            </Hint>
          </div>
          {GROUPS.map(({ title, items }) => (
            <div key={title ?? "home"} className="flex shrink-0 flex-col gap-1 short:gap-0.5">
              {title && (compact ? <div aria-hidden className="mx-2 my-3 h-px bg-border short:my-1" /> : (
                <div className="mt-5 mb-1 px-3 text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase short:mt-3 compact-height:my-0.5">{title}</div>
              ))}
              {items.map(([id, Icon]) => entry(id, <Icon className={cn("size-5", id === "home" && "fill-current")} strokeWidth={2} aria-hidden />))}
            </div>
          ))}
          <div className="mt-auto shrink-0 pt-3 compact-height:pt-1"><div className="mx-2 mb-2 h-px bg-border compact-height:mb-0" /></div>
          {entry("messages", <MessagesSquare className="size-5" aria-hidden />)}
          {entry("profile", <PlayerHead skin={head ?? null} size={22} className="ring-1 ring-white/15" />)}
        </Tooltip.Provider>
      </nav>
    </div>
  );
}
