import { ArrowRight, Newspaper } from "lucide-react";

import { NewsArtwork } from "@/components/NewsArtwork";
import { SectionTitle } from "@/components/Page";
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

/** Annonce de Minecraft présentée comme un article, sous la catégorie « Minecraft ». */
const fromMinecraft = (item: MinecraftNewsItem): NewsItem => ({ title: item.title, excerpt: item.summary, category: "Minecraft", image: item.image, url: item.url ?? item.id, publishedAt: item.publishedAt });

function Meta({ item, now }: { item: NewsItem; now: Date }) {
  const fresh = daysAgo(new Date(item.publishedAt), now) < FRESH_DAYS;
  return (
    <span className="flex min-w-0 max-w-full items-center gap-1.5 text-[11px] leading-4 whitespace-nowrap text-muted-foreground compact-height:hidden">
      {fresh && <span className="shrink-0 rounded-sm bg-accent px-1.5 py-px text-[10px] font-bold text-accent-foreground uppercase">Nouveau</span>}
      {!fresh && item.category && <span className="truncate text-[10px] font-bold tracking-widest text-accent uppercase">{item.category}</span>}
      {!fresh && item.category && <span aria-hidden>·</span>}
      <time className="shrink-0" dateTime={item.publishedAt} title={dayMonthYear.format(new Date(item.publishedAt))}>{when(item.publishedAt, now)}</time>
    </span>
  );
}

/** Le blog est prioritaire. Les annonces Minecraft complètent les places disponibles. */
export function NewsList({ news, minecraft = [], onOpen, onOpenMinecraft, onAll }: {
  news: NewsItem[];
  minecraft?: MinecraftNewsItem[];
  onOpen: (item: NewsItem) => void;
  onOpenMinecraft?: (item: MinecraftNewsItem) => void;
  onAll: () => void;
}) {
  const now = new Date();
  const articles = [
    ...news.map((item) => ({ item, open: () => onOpen(item) })),
    ...(onOpenMinecraft ? minecraft.map((item) => ({ item: fromMinecraft(item), open: () => onOpenMinecraft(item) })) : []),
  ].filter(({ item }) => Number.isFinite(Date.parse(item.publishedAt))).slice(0, 4);

  return (
    <section aria-labelledby="news-title" className="tile @container/news flex min-w-0 flex-col gap-3 p-4 short:gap-2 short:py-3 compact-height:gap-1 compact-height:px-3 compact-height:py-1.5">
      <div className="flex items-center justify-between gap-3">
        <SectionTitle id="news-title" icon={Newspaper}>Actualités</SectionTitle>
        <button type="button" onClick={onAll} className="flex h-7 shrink-0 items-center gap-1 rounded-sm text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
          Tout lire
          <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </div>
      {articles.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune actualité à afficher pour le moment.</p>
      ) : (
        <ul className="flex gap-3">
          {articles.map(({ item, open }) => (
            <li
              key={item.url}
              className="min-w-0 flex-1 @max-[510px]/news:[&:nth-child(2)]:hidden @max-[830px]/news:[&:nth-child(3)]:hidden @max-[1160px]/news:[&:nth-child(4)]:hidden"
            >
              <button
                type="button"
                onClick={open}
                title={item.title}
                className="group flex h-24 w-full items-center gap-3 rounded-lg bg-card p-2 pr-3 text-left transition-colors hover:bg-card-hover short:h-20 compact-height:h-12 compact-height:p-1.5"
              >
                <NewsArtwork image={item.image} blog={item.category !== "Minecraft"} className="relative h-full w-[29%] max-w-32 rounded-md bg-sunken" />
                <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                  <span className="line-clamp-2 text-sm leading-[18px] font-bold compact-height:text-[13px] compact-height:leading-4 wrap-anywhere transition-colors group-hover:text-accent">{item.title}</span>
                  <Meta item={item} now={now} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
