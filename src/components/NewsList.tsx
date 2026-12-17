import { ArrowRight, ChevronRight, Newspaper } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import type { MinecraftNewsItem, NewsItem } from "@/types";

const dayMonth = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });
const dayMonthYear = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
/** Moins d'une semaine : l'article est signalé « Nouveau ». */
const FRESH_DAYS = 7;

const daysAgo = (published: Date, now: Date) =>
  Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(published.getFullYear(), published.getMonth(), published.getDate()).getTime()) / 86_400_000);

/** « Aujourd'hui », « Hier », « Il y a 3 jours », puis la date (avec l'année si ce n'est pas celle en cours). */
function when(publishedAt: string, now: Date) {
  const published = new Date(publishedAt);
  const days = daysAgo(published, now);
  if (days <= 0) return "Aujourd'hui";
  if (days === 1) return "Hier";
  if (days < FRESH_DAYS) return `Il y a ${days} jours`;
  return (published.getFullYear() === now.getFullYear() ? dayMonth : dayMonthYear).format(published);
}

/** L'image entière reste lisible même si le site a déjà inscrit le titre sur la bannière. */
function Banner({ item, lead }: { item: NewsItem; lead: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn(
      "relative isolate grid h-11 w-[76px] shrink-0 place-items-center overflow-hidden rounded-md bg-sunken",
      lead && "news-roomy:h-auto news-roomy:min-h-0 news-roomy:w-full news-roomy:flex-1 news-roomy:rounded-lg",
    )}>
      {item.image && !failed ? (
        <>
          {lead && <img src={item.image} alt="" className="absolute inset-0 -z-10 size-full scale-110 object-cover opacity-50 blur-xl" />}
          <img src={item.image} alt="" draggable={false} onError={() => setFailed(true)} className="absolute inset-0 size-full object-contain" />
        </>
      ) : (
        <Newspaper className={cn("size-6 text-muted-foreground", lead && "news-roomy:size-10")} aria-hidden />
      )}
    </span>
  );
}

/** Annonce de Minecraft présentée comme un article, sous la catégorie « Minecraft ». */
const fromMinecraft = (item: MinecraftNewsItem): NewsItem => ({ title: item.title, excerpt: item.summary, category: "Minecraft", image: item.image, url: item.url ?? item.id, publishedAt: item.publishedAt });

function Meta({ item, now }: { item: NewsItem; now: Date }) {
  const published = new Date(item.publishedAt);
  const dated = Number.isFinite(published.getTime());
  const fresh = dated && daysAgo(published, now) < FRESH_DAYS;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[11px] whitespace-nowrap text-muted-foreground">
      {fresh && <span className="rounded-sm bg-accent px-1.5 text-[10px] font-bold text-accent-foreground uppercase">Nouveau</span>}
      {item.category && <span className="truncate font-bold text-accent">{item.category}</span>}
      {dated && <time dateTime={item.publishedAt} className="shrink-0" title={dayMonthYear.format(published)}>{when(item.publishedAt, now)}</time>}
    </span>
  );
}

type Props = {
  news: NewsItem[];
  minecraft?: MinecraftNewsItem[];
  onOpen: (item: NewsItem) => void;
  onOpenMinecraft?: (item: MinecraftNewsItem) => void;
  onAll: () => void;
};

export function NewsList({ news, minecraft = [], onOpen, onOpenMinecraft, onAll }: Props) {
  const now = new Date();
  const articles = [
    ...news.map((item) => ({ item, open: () => onOpen(item) })),
    ...(onOpenMinecraft ? minecraft.filter((item) => item.readable || item.url).map((item) => ({ item: fromMinecraft(item), open: () => onOpenMinecraft(item) })) : []),
  ];
  const list = useRef<HTMLUListElement>(null);
  const [count, setCount] = useState(1);

  // Réserver la une, puis une ligne entière de 64 px par article supplémentaire.
  useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      setCount(1 + Math.max(0, Math.floor((entry.contentRect.height - 210) / 64)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <section aria-labelledby="news-title" className="tile flex min-h-30 min-w-0 flex-1 flex-col gap-2 p-4 [container:news/size] short:p-3 min-[1600px]:row-span-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="news-title" className="font-display text-xl leading-none">Actualités</h2>
        <button type="button" onClick={onAll} className="flex min-h-6 items-center gap-1.5 rounded-sm text-xs font-semibold text-foreground/70 hover:text-foreground">
          Tout lire
          <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </div>
      <ul ref={list} className="flex min-h-0 flex-1 flex-col">
        {articles.length === 0 && (
          <li className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground">
            <Newspaper className="size-6" aria-hidden />
            Aucune actualité pour le moment.
          </li>
        )}
        {articles.slice(0, count).map(({ item, open }, index) => {
          const lead = index === 0;
          return (
            <li key={item.url} className={lead ? "min-h-0 flex-1" : "h-16 shrink-0 border-t border-border"}>
              <button
                type="button"
                onClick={open}
                className={cn(
                  "group flex size-full min-w-0 items-center gap-3 rounded-md text-left",
                  lead && "news-roomy:flex-col news-roomy:items-stretch news-roomy:gap-2.5",
                  lead && articles.length > 1 && count > 1 && "pb-2.5",
                )}
              >
                <Banner key={item.image} item={item} lead={lead} />
                <span className={cn("flex min-w-0 flex-1 items-center gap-2", lead && "news-roomy:flex-none")}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span title={item.title} className={cn("line-clamp-2 text-xs leading-snug font-semibold wrap-anywhere group-hover:text-accent", lead && "news-roomy:text-[15px] news-roomy:font-bold news-roomy:text-balance")}>{item.title}</span>
                    <Meta item={item} now={now} />
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-accent" aria-hidden />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
