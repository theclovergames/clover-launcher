import { ArrowRight, ArrowUpRight, ClipboardList, Clover, CloudOff, Newspaper, Pickaxe, RefreshCw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { useCallback, useEffect, useMemo, useState } from "react";

import { EmptyState } from "@/components/EmptyState";
import { ArticleScreen } from "@/screens/ArticleScreen";
import { NewsArt } from "@/components/NewsArtwork";
import { Page, SectionTitle } from "@/components/Page";
import { SearchField } from "@/components/SearchField";
import { SegmentBar } from "@/components/SegmentBar";
import { api } from "@/lib/api";
import type { Scene } from "@/lib/appearance";
import { primaryButton, secondaryButton, slidingSegment } from "@/lib/buttons";
import { newsEntries, newsLabel, newsSummary, readerTarget, readerKey, type NewsEntry as Card, type NewsFilter as Filter, type ReaderTarget } from "@/lib/news";
import { cn } from "@/lib/utils";
import type { NewsPage } from "@/types";

type Services = Pick<typeof api, "newsPage" | "blogArticle" | "changelogArticle" | "minecraftArticle">;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tout" },
  { id: "clover", label: "Clover Games" },
  { id: "minecraft", label: "Minecraft" },
];
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/**
 * Actualités : blog, changelogs et annonces officielles de Minecraft (en anglais,
 * comme Mojang les publie, sauf si le site les traduit). Articles et notes se lisent dans le launcher
 * (`onRead`) ; les autres annonces Minecraft s'ouvrent sur minecraft.net.
 */
export function NewsScreen({
  onOpenLink,
  onRead,
  article,
  initial = null,
  scene = "forest",
  services = api,
}: {
  onOpenLink: (url: string) => void;
  article?: ReaderTarget | null;
  /** Ouvre la page de l'article (ArticleScreen). */
  onRead: (target: ReaderTarget) => void;
  /** Contenu déjà connu (planche des maquettes) : pas de chargement. */
  initial?: NewsPage | null;
  scene?: Scene;
  services?: Services;
}) {
  const [page, setPage] = useState<NewsPage | null>(initial);
  const [loading, setLoading] = useState(initial === null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(() => {
    setLoading(true);
    services
      .newsPage()
      .then(setPage)
      .catch(() => setPage({ blog: null, changelog: null, minecraft: null }))
      .finally(() => setLoading(false));
  }, [services]);
  useEffect(() => {
    if (initial === null) load();
  }, [initial, load]);

  const cards = useMemo(() => newsEntries(page, filter, query), [page, filter, query]);
  const searching = Boolean(query.trim());
  const featured = searching ? null : cards[0];
  const remaining = featured ? cards.slice(1) : cards;
  const missing: string[] = [];
  if (page && filter !== "minecraft") {
    if (!page.blog) missing.push("blog");
    if (!page.changelog) missing.push("changelogs");
  }
  if (page && filter !== "clover" && !page.minecraft) missing.push("annonces Minecraft");

  const renderCard = (card: Card) => (
    <NewsCard
      key={card.key}
      card={card}
      featured={card === featured}
      scene={scene}
      english={card.source === "minecraft" && !page?.minecraft?.translated}
      onOpen={() => {
        const target = readerTarget(card);
        if (target) onRead(target);
        else if (card.item.url) onOpenLink(card.item.url);
      }}
    />
  );

  const list = (
    <Page
      title="Actualités"
      className="gap-5 short:gap-4"
      actions={
        <>
          <SearchField
            label="Chercher une actualité"
            placeholder="Chercher une actualité"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="w-60"
          />
          <button type="button" onClick={load} disabled={loading} className={cn(secondaryButton, "h-10")} aria-label="Actualiser" title="Actualiser">
            <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden />
            <span className="max-[900px]:hidden">Actualiser</span>
          </button>
        </>
      }
    >
      <SegmentBar role="group" aria-label="Source" value={filter} className="shrink-0 self-start">
        {FILTERS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={slidingSegment(filter === id)}>
            {id === "clover" && <Clover className="size-3.5" aria-hidden />}
            {id === "minecraft" && <Pickaxe className="size-3.5" aria-hidden />}
            {label}
          </button>
        ))}
      </SegmentBar>

      {missing.length > 0 && (
        <p role="status" className="panel flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
          <CloudOff className="size-4 shrink-0" aria-hidden />
          {missing.length === 1 ? "Source indisponible" : "Sources indisponibles"} — {missing.join(", ")}
        </p>
      )}

      {loading && page === null ? (
        <p role="status" className="mt-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" aria-hidden />
          Chargement des actualités…
        </p>
      ) : cards.length === 0 ? (
        <EmptyState
          title={searching ? "Aucune actualité trouvée" : "Aucune actualité à afficher pour le moment"}
          action={
            searching && (
              <button type="button" onClick={() => setQuery("")} className={secondaryButton}>
                Effacer la recherche
              </button>
            )
          }
        />
      ) : (
        <>
          {featured && renderCard(featured)}
          {remaining.length > 0 && (
            <section aria-labelledby="publications-title" className="flex flex-col gap-3">
              <SectionTitle id="publications-title" icon={Newspaper}>
                {searching ? (remaining.length === 1 ? "1 résultat" : `${remaining.length} résultats`) : "Publications précédentes"}
              </SectionTitle>
              <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,386px),1fr))] gap-3">
                {remaining.map((card) => (
                  <li key={card.key} className="min-w-0">
                    {renderCard(card)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Page>
  );

  // Conserver les filtres et la position de la liste, et partager son fil avec le lecteur.
  return (
    <>
      <div className={article ? "hidden" : "contents"}>{list}</div>
      {article && <ArticleScreen key={readerKey(article)} target={article} page={page} onRead={onRead} onOpenLink={onOpenLink} services={services} />}
    </>
  );
}

function NewsCard({ card, featured, english, scene, onOpen }: { card: Card; featured: boolean; english: boolean; scene: Scene; onOpen: () => void }) {
  const inside = Boolean(readerTarget(card));
  const unavailable = !inside && !card.item.url;
  const action = !inside
    ? "Lire sur le site"
    : card.source === "changelog"
      ? "Lire le changelog"
      : card.source === "minecraft"
        ? "Lire la note de version"
        : "Lire l’article";
  const Icon = card.source === "clover" ? Clover : card.source === "changelog" ? ClipboardList : Pickaxe;
  const Arrow = inside ? ArrowRight : ArrowUpRight;
  const text = newsSummary(card);
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={unavailable}
      className={cn(
        "panel group relative flex w-full items-center gap-3.5 overflow-hidden text-left transition-colors hover:border-primary/60",
        featured ? "min-h-52 shrink-0 px-7 py-6 short:min-h-44 short:px-5 short:py-4" : "h-full min-h-32 p-3 pr-4 hover:bg-card-hover",
      )}
    >
      <NewsArt card={card} featured={featured} scene={scene} />
      <span className={cn("relative flex min-w-0 flex-col items-start gap-1.5", featured ? "w-[56%] gap-2" : "flex-1")}>
        <span className="flex max-w-full items-center gap-1.5 text-xs font-semibold">
          <Icon className={cn("size-3.5 shrink-0", card.source === "minecraft" ? "text-accent" : "text-primary")} aria-hidden />
          <span className="truncate" title={newsLabel(card)}>
            {newsLabel(card)}
          </span>
          {english && <span className="rounded bg-secondary px-1 text-[10px] text-muted-foreground">EN</span>}
        </span>
        <span
          lang={english ? "en" : undefined}
          className={cn(
            "line-clamp-2 wrap-anywhere",
            featured ? "font-display text-[30px] leading-[1.08] short:text-2xl" : "text-[15px] leading-snug font-bold group-hover:text-accent",
          )}
        >
          {card.item.title}
        </span>
        {text && (
          <span
            lang={english ? "en" : undefined}
            className={cn("wrap-anywhere text-muted-foreground", featured ? "line-clamp-2 text-sm" : "line-clamp-1 text-xs")}
          >
            {text}
          </span>
        )}
        <span className={cn("flex w-full items-center gap-3 text-xs text-muted-foreground", featured ? "flex-wrap pt-2" : "mt-auto justify-between")}>
          {unavailable && <span>Article indisponible</span>}
          {featured && !unavailable && (
            <span className={primaryButton}>
              {action}
              <Arrow className="size-4" aria-hidden />
            </span>
          )}
          <time dateTime={card.date}>{dateFormat.format(new Date(card.date))}</time>
          {!featured && !unavailable && (
            <>
              <span className="sr-only">{action}</span>
              <Arrow className="size-4 shrink-0 group-hover:text-foreground" aria-hidden />
            </>
          )}
        </span>
      </span>
    </button>
  );
}
