import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Crosshair,
  Crown,
  Flame,
  Gem,
  Heart,
  LocateFixed,
  type LucideIcon,
  RotateCcw,
  Rocket,
  Shield,
  Skull,
  Star,
  Swords,
  Target,
  Trophy,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { IdleAnimation, SkinViewer } from "skinview3d";

import { EmptyState } from "@/components/EmptyState";
import { PageHeader, SectionTitle } from "@/components/Page";
import { Skeleton } from "@/components/PlayerStats";
import { SearchField } from "@/components/SearchField";
import { Tabs } from "@/components/Tabs";
import { api } from "@/lib/api";
import { secondaryButton } from "@/lib/buttons";
import { NetworkHead } from "@/components/PlayerHead";
import { columnsOf, formatValue, isMe, rankRows, type Sort } from "@/lib/leaderboard";
import { SITE_URL } from "@/lib/site";
import { cn, fold } from "@/lib/utils";
import type { LeaderboardBoard, LeaderboardRow, LeaderboardStat } from "@/types";

/** Joueurs par page du tableau, comme sur le site. */
const PAGE_SIZE = 25;

/** Icônes proposées par l'administration du site (`leaderboard-ui.ts`), par leur clé. */
const ICONS: Record<string, LucideIcon> = { Target, Swords, Trophy, Crown, Zap, Shield, Flame, Skull, Gem, Clock, Coins, Heart, Star, Rocket, Crosshair };

/** Couleurs du site par clé, pour le chiffre clé et l'onglet. */
const COLORS: Record<string, string> = {
  primary: "var(--primary)",
  blue: "#60a5fa",
  purple: "#a78bfa",
  red: "#f87171",
  amber: "#fbbf24",
  cyan: "#22d3ee",
  pink: "#f472b6",
  slate: "#94a3b8",
};

type PodiumRank = keyof typeof PODIUM;

/** Les trois métaux servent de repères communs au podium et au tableau. */
const PODIUM = {
  1: { badge: "bg-accent text-accent-foreground", step: "border-accent bg-[#382d1d] pb-6", score: "text-amber-200" },
  2: { badge: "bg-slate-200 text-slate-800", step: "border-slate-200 bg-[#252d38] pb-4", score: "text-slate-200" },
  3: { badge: "bg-orange-300 text-orange-950", step: "border-orange-300 bg-[#39261f] pb-2", score: "text-orange-200" },
};

/** Le portrait reste visible si WebGL ou les textures ne sont pas disponibles. */
function PodiumSkin({ name, rank }: { name: string; rank: PodiumRank }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    let alive = true;
    let viewer: SkinViewer;
    try {
      viewer = new SkinViewer({ canvas: canvas.current, width: 112, height: 160, zoom: 0.96 });
    } catch {
      return;
    }
    viewer.controls.enabled = false;
    viewer.globalLight.intensity = 3;
    viewer.cameraLight.intensity = 0.7;
    viewer.playerObject.rotation.y = rank === 2 ? 0.32 : rank === 3 ? -0.32 : 0;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) viewer.animation = new IdleAnimation();

    async function load() {
      const look = await api.playerLook(name).catch(() => null);
      if (!alive) return;
      if (look?.texture) {
        try {
          await viewer.loadSkin(look.texture, { model: look.model === "slim" ? "slim" : "default" });
          if (!alive) return;
          setReady(true);
          if (look.cape) void viewer.loadCape(look.cape).catch(() => {});
          return;
        } catch {
          // Essayer la texture publique si celle du profil est illisible.
        }
      }
      if (!alive) return;
      await viewer.loadSkin(`https://minotar.net/skin/${encodeURIComponent(name)}`);
      if (alive) setReady(true);
    }
    void load().catch(() => {});
    return () => {
      alive = false;
      viewer.dispose();
    };
  }, [name, rank]);
  return (
    <span className={cn("pointer-events-none relative grid w-28 place-items-center", rank === 1 ? "h-40 short:h-32" : "h-32 short:h-28")}>
      {!ready && <NetworkHead name={name} size={64} className="shadow-lg" />}
      <canvas ref={canvas} aria-hidden className={cn("absolute inset-0 mx-auto block !h-full !w-auto drop-shadow-lg", !ready && "invisible")} />
    </span>
  );
}

function Podium({
  board,
  entries,
  me,
  onOpen,
}: {
  board: LeaderboardBoard;
  entries: { row: LeaderboardRow; rank: number }[];
  me: { uuid: string; name: string };
  onOpen: (name: string) => void;
}) {
  const key = columnsOf(board).find((stat) => stat.key === board.sortKey)!;
  return (
    <section aria-label={`Podium ${board.name}`} className="mt-5 short:mt-4">
      <ol aria-label="Podium" className="mx-auto flex max-w-[800px] items-end justify-center gap-2 px-[6%]">
        {entries.map(({ row, rank }) => {
          const meta = PODIUM[rank as PodiumRank];
          const value = formatValue(row.values[board.sortKey], key.format);
          return (
            <li key={row.name} className={cn("min-w-0 max-w-64 flex-1", rank === 1 ? "order-2" : rank === 2 ? "order-1" : "order-3")}>
              <button
                type="button"
                onClick={() => onOpen(row.name)}
                aria-label={`${rank}${rank === 1 ? "er" : "e"} : ${row.name}, ${value} ${key.label.toLowerCase()}`}
                title={row.name}
                className="group flex w-full flex-col items-center rounded-t-lg text-center"
              >
                <PodiumSkin key={rank} name={row.name} rank={rank as PodiumRank} />
                <span
                  className={cn(
                    "relative -mt-2 flex w-full flex-col items-center gap-1 rounded-t-lg border-t-4 px-2 pt-2 shadow-lg group-hover:brightness-125",
                    meta.step,
                  )}
                >
                  <span className="flex max-w-full items-center gap-2 text-sm font-bold text-white">
                    <RankLabel rank={rank} podium />
                    <span className="truncate">{row.name}</span>
                    {isMe(row, me) && <span className="text-[10px] text-white/80">Toi</span>}
                  </span>
                  <span className={cn("max-w-full truncate text-xs font-semibold", meta.score)}>
                    {value} {key.label.toLowerCase()}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Rang du tableau : petit bloc d'or, de fer ou de cuivre pour les trois premiers (tri du site), numéro sinon. */
function RankLabel({ rank, podium }: { rank: number; podium: boolean }) {
  if (podium && rank <= 3) {
    const meta = PODIUM[rank as PodiumRank];
    return (
      <span
        className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-md text-[13px] font-black tabular-nums mira:rounded-full", meta.badge)}
      >
        <span className="sr-only">Rang </span>
        {rank}
      </span>
    );
  }
  return <span className="font-pixel text-[13px] text-muted-foreground">{rank}</span>;
}

function SortHeader({ stat, sort, onSort }: { stat: LeaderboardStat; sort: Sort; onSort: (key: string) => void }) {
  const active = sort.key === stat.key;
  return (
    <th scope="col" aria-sort={active ? (sort.ascending ? "ascending" : "descending") : undefined} className="px-3 py-2 text-right font-semibold">
      <button
        type="button"
        onClick={() => onSort(stat.key)}
        className={cn(
          "ml-auto flex items-center gap-1 whitespace-nowrap transition-colors hover:text-foreground",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {stat.label}
        {active && (sort.ascending ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />)}
      </button>
    </th>
  );
}

/**
 * Classement du réseau, les mêmes tableaux que sur clovergames.fr : un onglet par tableau, les
 * trois premiers sur un podium, puis les 100 premiers par pages de 25, triables par colonne. Un
 * pseudo ouvre le profil du joueur ; « Ma place » mène à la ligne du compte actif.
 */
export function LeaderboardScreen({
  me,
  onOpenPlayer,
  onOpenLink,
  services = api,
}: {
  me: { uuid: string; name: string };
  onOpenPlayer: (name: string) => void;
  onOpenLink: (url: string) => void;
  services?: Pick<typeof api, "leaderboard">;
}) {
  const [boards, setBoards] = useState<LeaderboardBoard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const table = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setError(null);
    services
      .leaderboard()
      .then(setBoards)
      .catch((reason) => setError(String(reason)));
  }, [services]);
  useEffect(load, [load]);

  const board = boards?.find((entry) => entry.id === boardId) ?? boards?.[0] ?? null;
  const activeSort: Sort | null = board ? (sort ?? { key: board.sortKey, ascending: board.ascending }) : null;
  const ranked = board ? rankRows(board, activeSort) : [];
  const wanted = fold(query.trim());
  const shown = wanted ? ranked.filter(({ row }) => fold(row.name).includes(wanted)) : ranked;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const mine = ranked.find(({ row }) => isMe(row, me)) ?? null;
  const defaultOrder = board !== null && activeSort !== null && activeSort.key === board.sortKey && activeSort.ascending === board.ascending;
  const podium = !wanted && defaultOrder && current === 0 ? ranked.slice(0, 3) : [];

  const openBoard = (id: string) => {
    setBoardId(id);
    setSort(null);
    setPage(0);
  };
  const sortBy = (key: string) => {
    if (!activeSort) return;
    setSort(activeSort.key === key ? { key, ascending: !activeSort.ascending } : { key, ascending: false });
    setPage(0);
  };
  const showMine = () => {
    if (!mine) return;
    setQuery("");
    setPage(Math.floor((mine.rank - 1) / PAGE_SIZE));
    requestAnimationFrame(() => {
      const button = table.current?.querySelector<HTMLButtonElement>("#leaderboard-me button");
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "center" });
    });
  };
  const changePage = (index: number) => {
    setPage(index);
    requestAnimationFrame(() => {
      table.current?.focus({ preventScroll: true });
      table.current?.scrollIntoView({ block: "start" });
    });
  };

  if (error && !boards) {
    return (
      <main className="flex min-h-0 flex-1 items-center justify-center px-10">
        <EmptyState
          className="w-full max-w-lg"
          title="Classement indisponible"
          hint={error}
          action={
            <button type="button" onClick={load} className={secondaryButton}>
              <RotateCcw className="size-4" aria-hidden />
              Réessayer
            </button>
          }
        />
      </main>
    );
  }

  const columns = board ? columnsOf(board) : [];
  const accent = (board?.color && COLORS[board.color]) || COLORS.primary;
  return (
    <main className="page-body min-h-0 min-w-0 flex-1 overflow-y-auto">
      <PageHeader
        title="Classement"
        actions={
          <>
            <SearchField
              label="Chercher un joueur"
              placeholder="Chercher un joueur"
              value={query}
              maxLength={16}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
              className="w-56"
            />
            <button
              type="button"
              onClick={showMine}
              disabled={!mine}
              title={!mine && board ? "Tu n'es pas dans les 100 premiers de ce classement" : undefined}
              className={cn(secondaryButton, "h-10")}
            >
              <LocateFixed className="size-4" aria-hidden />
              {mine ? `Ma place : ${mine.rank}${mine.rank === 1 ? "er" : "e"}` : board ? "Hors du top 100" : "Ma place"}
            </button>
          </>
        }
      />

      {!boards ? (
        <div className="mt-6 flex flex-col gap-4">
          <Skeleton className="h-10 w-full max-w-96" />
          <Skeleton className="h-[220px]" />
          <Skeleton className="h-[320px]" />
        </div>
      ) : boards.length === 0 || !board ? (
        <EmptyState className="mt-8" title="Aucun classement pour le moment" hint="Les classements apparaîtront ici dès qu'ils seront publiés sur le site." />
      ) : (
        <>
          <Tabs
            label="Classements"
            className="mt-5 short:mt-4"
            value={board.id}
            onChange={openBoard}
            items={boards.map((entry) => ({ id: entry.id, label: entry.name, Icon: (entry.icon && ICONS[entry.icon]) || Trophy }))}
          />

          {podium.length > 0 && <Podium board={board} entries={podium} me={me} onOpen={onOpenPlayer} />}

          {shown.length === 0 ? (
            <EmptyState
              className="mt-6"
              title={wanted ? "Aucun joueur trouvé" : "Personne n'est encore classé"}
              hint={wanted ? `Aucun pseudo ne contient « ${query.trim()} » dans les 100 premiers.` : undefined}
              action={wanted && <button type="button" className={secondaryButton} onClick={() => setQuery("")}>Effacer la recherche</button>}
            />
          ) : (
            <>
              <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-2 short:mt-4">
                <SectionTitle icon={Trophy}>
                  {wanted ? (shown.length === 1 ? "1 joueur trouvé" : `${shown.length} joueurs trouvés`) : `Top ${ranked.length} · ${board.name}`}
                </SectionTitle>
                {!defaultOrder && (
                  <button
                    type="button"
                    className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setSort(null);
                      setPage(0);
                    }}
                  >
                    <RotateCcw className="size-3.5" aria-hidden />
                    Tri par défaut
                  </button>
                )}
              </div>
              <div ref={table} tabIndex={-1} className="panel scroll-mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-[13px]">
                  <caption className="sr-only">
                    Classement {board.name}, page {current + 1} sur {pages}
                  </caption>
                  <thead className="bg-sunken text-xs">
                    <tr>
                      <th scope="col" className="w-14 px-3 py-2.5 text-center font-semibold text-muted-foreground">
                        #
                      </th>
                      <th scope="col" className="px-3 py-2 text-left font-semibold text-muted-foreground">
                        Joueur
                      </th>
                      {columns.map((stat) => (
                        <SortHeader key={stat.key} stat={stat} sort={activeSort!} onSort={sortBy} />
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(({ row, rank }) => {
                      const self = isMe(row, me);
                      return (
                        <tr
                          key={`${row.uuid ?? ""}${row.name}`}
                          id={self ? "leaderboard-me" : undefined}
                          className={cn(
                            "border-t border-border transition-colors hover:bg-white/[0.03]",
                            self && "bg-primary/10 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary/60",
                          )}
                        >
                          <td className="px-3 py-2 text-center">
                            <RankLabel rank={rank} podium={defaultOrder} />
                          </td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => onOpenPlayer(row.name)}
                              title={`Voir le profil de ${row.name}`}
                              className="group flex min-w-0 items-center gap-2.5 text-left"
                            >
                              <NetworkHead name={row.name} size={28} loading="lazy" />
                              <span className="truncate font-bold underline-offset-2 group-hover:underline">{row.name}</span>
                              {self && <span className="shrink-0 rounded bg-primary/15 px-1.5 py-px text-[10px] font-bold text-primary">Toi</span>}
                            </button>
                          </td>
                          {columns.map((stat) => (
                            <td
                              key={stat.key}
                              className={cn("px-3 py-2 text-right tabular-nums", stat.key === activeSort?.key ? "font-bold" : "text-muted-foreground")}
                              style={stat.key === activeSort?.key ? { color: accent } : undefined}
                            >
                              {formatValue(row.values[stat.key], stat.format)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <footer className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpenLink(`${SITE_URL}/leaderboard`)}
              className="flex items-center gap-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              Voir sur le site
              <ArrowUpRight className="size-3.5" aria-hidden />
            </button>
            {pages > 1 && (
              <nav aria-label="Pages du classement" className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => changePage(current - 1)}
                  disabled={current === 0}
                  aria-label="Page précédente"
                  className={cn(secondaryButton, "h-8 px-2")}
                >
                  <ChevronLeft className="size-4" aria-hidden />
                </button>
                <span className="tabular-nums text-muted-foreground">
                  Page {current + 1} sur {pages}
                </span>
                <button
                  type="button"
                  onClick={() => changePage(current + 1)}
                  disabled={current >= pages - 1}
                  aria-label="Page suivante"
                  className={cn(secondaryButton, "h-8 px-2")}
                >
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              </nav>
            )}
          </footer>
        </>
      )}
    </main>
  );
}
