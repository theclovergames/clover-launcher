import { ArrowUpRight, TrendingDown, TrendingUp } from "lucide-react";
import { useRef, useState } from "react";

import { formatDuration, recentActivityChart, type RecentActivityRange } from "@/lib/play-history";
import { SegmentBar } from "@/components/SegmentBar";
import { Spinner } from "@/components/ui/spinner";
import { slidingSegment } from "@/lib/buttons";
import { cn } from "@/lib/utils";
import type { PlaySession } from "@/types";

const weekdayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const fullDayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const shortDateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });

const RANGES: Record<RecentActivityRange, string> = { week: "7 jours", quarter: "3 mois" };

/** Haut de l'échelle : au quart d'heure sous une heure, à l'heure au-delà ; une heure sans partie. */
const scaleTop = (max: number) => (max <= 0 ? 3600 : max < 3600 ? Math.ceil(max / 900) * 900 : Math.ceil(max / 3600) * 3600);
const parties = (count: number) => `${count} partie${count > 1 ? "s" : ""}`;

/** Temps joué par jour ou par semaine, avec le détail des barres au survol et au clavier. */
export function RecentActivity({ sessions, onOpen }: { sessions: PlaySession[] | null; onOpen: () => void }) {
  const [range, setRange] = useState<RecentActivityRange>("week");

  return (
    <section aria-labelledby="home-activity-title" className="tile flex shrink-0 flex-col gap-3 p-4 short:gap-2 short:p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="home-activity-title" className="font-display text-xl leading-none">
          <button type="button" onClick={onOpen} title="Voir toute mon activité" className="flex min-h-7 items-center gap-1 rounded-sm hover:text-primary">
            Ton activité
            <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden />
          </button>
        </h2>
        <SegmentBar role="group" aria-label="Période d'activité" value={range} className="shrink-0 gap-0.5 p-0.5 [--mc-radius:5px]">
          {(Object.keys(RANGES) as RecentActivityRange[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={range === id}
              onClick={() => setRange(id)}
              className={cn(slidingSegment(range === id), "min-h-6 px-2 py-0.5 text-[11px]")}
            >
              {RANGES[id]}
            </button>
          ))}
        </SegmentBar>
      </div>
      {sessions === null ? (
        <p role="status" className="flex h-32 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-4" />
          Chargement de ton activité…
        </p>
      ) : (
        <ActivityChart key={range} sessions={sessions} range={range} />
      )}
    </section>
  );
}

function ActivityChart({ sessions, range }: { sessions: PlaySession[]; range: RecentActivityRange }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const label = RANGES[range];
  const weekly = range === "quarter";
  const { bars, count, total, sessions: played, daysPlayed, previous, longest, streak } = recentActivityChart(sessions, new Date(), range);
  const top = scaleTop(Math.max(...bars.map((bar) => bar.seconds)));
  const delta = total - previous;
  const last = bars.length - 1;
  const shownIndex = hovered ?? focused;
  const shown = shownIndex === null ? null : bars[shownIndex];
  const columns = { gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` };
  const height = (seconds: number) => (seconds ? `max(4px, ${(seconds / top) * 100}%)` : "2px");
  const barDate = ({ start, end }: (typeof bars)[number]) => {
    if (!weekly) return fullDayFormat.format(start);
    if (start.getTime() === end.getTime()) return `Semaine du ${shortDateFormat.format(start)}`;
    return `Du ${shortDateFormat.format(start)} au ${shortDateFormat.format(end)}`;
  };

  return (
    <>
      <div className="flex items-center gap-3">
        <div className="flex w-[41%] shrink-0 flex-col gap-1">
          <span className="font-display text-[28px] leading-none">{total >= 60 ? formatDuration(total) : total ? "< 1 min" : "0 min"}</span>
          <span className="text-[11px] text-muted-foreground">{daysPlayed ? `${daysPlayed} jour${daysPlayed > 1 ? "s" : ""} sur ${count}` : `Pas joué sur ${label}`}</span>
          {Math.abs(delta) >= 60 && (
            <span className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground" title="Par rapport à la période précédente">
              {delta > 0 ? <TrendingUp className="size-3.5 shrink-0 text-primary" aria-hidden /> : <TrendingDown className="size-3.5 shrink-0" aria-hidden />}
              {delta > 0 ? "+" : "−"} {formatDuration(Math.abs(delta))}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="relative h-14 tall:h-[72px] short:h-12" onMouseLeave={() => setHovered(null)}>
            <span aria-hidden className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
            <div role="group" aria-label={`Temps de jeu par ${weekly ? "semaine" : "jour"} sur ${label}`} className="absolute inset-0 grid gap-x-1 border-b border-border" style={columns}>
              {bars.map((bar, index) => (
                <button
                  key={bar.start.getTime()}
                  ref={(node) => { buttons.current[index] = node; }}
                  type="button"
                  aria-label={`${barDate(bar)} : ${bar.seconds ? `${formatDuration(bar.seconds)}, ${parties(bar.sessions)}` : "pas joué"}`}
                  tabIndex={index === (active ?? last) ? 0 : -1}
                  onMouseEnter={() => setHovered(index)}
                  onFocus={() => {
                    setHovered(null);
                    setFocused(index);
                    setActive(index);
                  }}
                  onBlur={() => setFocused(null)}
                  onKeyDown={(event) => {
                    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[event.key];
                    if (next === undefined) return;
                    event.preventDefault();
                    buttons.current[Math.min(last, Math.max(0, next))]?.focus();
                  }}
                  className="flex h-full cursor-default items-end justify-center outline-none"
                >
                  <span
                    className={cn("w-full max-w-4 rounded-t-[3px] transition-[filter,box-shadow]", bar.seconds ? "bg-primary" : "bg-secondary", shownIndex === index && "ring-1 ring-accent brightness-110")}
                    style={{ height: height(bar.seconds) }}
                  />
                </button>
              ))}
            </div>
            {shown && shownIndex !== null && (
              <div
                aria-hidden
                className="pointer-events-none absolute z-10 flex -translate-x-1/2 flex-col gap-0.5 rounded-md border border-border bg-sunken px-2.5 py-1.5 text-[11px] whitespace-nowrap shadow-lg"
                style={{
                  left: `clamp(72px, ${((shownIndex + 0.5) / bars.length) * 100}%, calc(100% - 72px))`,
                  bottom: `calc(${shown.seconds ? Math.max(0, (shown.seconds / top) * 100) : 0}% + 8px)`,
                }}
              >
                <span className="text-muted-foreground">{barDate(shown)}</span>
                <span className="font-semibold">{shown.seconds ? `${formatDuration(shown.seconds)} · ${parties(shown.sessions)}` : "Pas joué"}</span>
              </div>
            )}
          </div>
          <div aria-hidden className="grid gap-x-1 text-[10px] leading-none text-muted-foreground" style={columns}>
            {bars.map((bar, index) => (
              <span
                key={bar.start.getTime()}
                className={cn("justify-self-center whitespace-nowrap", weekly && index === 0 && "justify-self-start", weekly && index === last && "justify-self-end", index === last && "font-semibold text-foreground")}
              >
                {weekly ? (index % 6 === 0 ? shortDateFormat.format(bar.start) : "") : weekdayFormat.format(bar.start).charAt(0).toUpperCase()}
              </span>
            ))}
          </div>
        </div>
      </div>
      {sessions.length === 0 ? (
        <p className="border-t border-border pt-2 text-xs text-muted-foreground">Tes parties apparaîtront ici une fois terminées.</p>
      ) : (
        <dl className="grid grid-cols-3 divide-x divide-border border-t border-border pt-3 text-center short:pt-2">
          {[
            ["Parties", played ? String(played) : "—"],
            ["Série", streak ? `${streak} jour${streak > 1 ? "s" : ""}` : "—"],
            ["Plus longue", longest ? formatDuration(longest) : "—"],
          ].map(([name, value]) => (
            <div key={name} className="flex min-w-0 flex-col gap-0.5">
              <dt className="truncate text-[11px] text-muted-foreground">{name}</dt>
              <dd className="truncate text-[13px] font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
