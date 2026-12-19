import { ArrowUpRight, BookOpen, List } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { NewsArt } from "@/components/NewsArtwork";
import { Page, PageHeader, SectionTitle } from "@/components/Page";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { secondaryButton } from "@/lib/buttons";
import { changelogLabel, newsLabel, readerTitle, relatedNews, type ReaderTarget } from "@/lib/news";
import { openLink, safeHtml } from "@/lib/safe-html";
import { cn } from "@/lib/utils";
import type { NewsPage } from "@/types";

type Services = Pick<typeof api, "blogArticle" | "changelogArticle" | "minecraftArticle">;
type Loaded = { html: string; title: string; image: string | null; author: string | null };
type Link = ReturnType<typeof relatedNews>[number];

const KIND_LABELS: Record<string, string> = { release: "Nouvelle version", snapshot: "Snapshot", news: "Annonce" };
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** Le sommaire référence les titres déjà filtrés, sans réinterpréter le HTML distant. */
function Contents({ headings, scroll }: { headings: HTMLElement[]; scroll: RefObject<HTMLElement | null> }) {
  const [active, setActive] = useState(-1);
  useEffect(() => {
    const root = scroll.current;
    if (!root) return;
    const update = () => {
      if (root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 1) {
        // Plusieurs titres proches de la fin peuvent partager la même position de défilement.
        const focused = headings.findIndex(
          (heading) => heading === document.activeElement && heading.getBoundingClientRect().top >= root.getBoundingClientRect().top,
        );
        setActive(focused >= 0 ? focused : headings.length - 1);
        return;
      }
      const top = root.getBoundingClientRect().top + 36;
      let index = -1;
      for (let i = 0; i < headings.length && headings[i].getBoundingClientRect().top <= top; i++) index = i;
      setActive(index);
    };
    update();
    root.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(root);
    if (headings[0].parentElement) resize.observe(headings[0].parentElement);
    return () => {
      resize.disconnect();
      root.removeEventListener("scroll", update);
    };
  }, [headings, scroll]);

  const jump = (index: number) => {
    const root = scroll.current;
    if (!root) return;
    setActive(index);
    if (index < 0) root.scrollTop = 0;
    else {
      const heading = headings[index];
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start" });
    }
  };

  return (
    <nav aria-labelledby="reader-contents" className="panel flex flex-col gap-3 p-4">
      <SectionTitle id="reader-contents" icon={List}>
        Dans cet article
      </SectionTitle>
      <ol className="max-h-56 overflow-y-auto">
        {["Début de l’article", ...headings.map((heading) => heading.textContent?.trim())].map((title, i) => (
          <li key={i}>
            <button
              type="button"
              aria-current={active === i - 1 ? "location" : undefined}
              onClick={() => jump(i - 1)}
              className="block w-full border-l-2 border-border px-3 py-2 text-left text-[13px] leading-snug font-semibold wrap-anywhere text-muted-foreground transition-colors hover:text-foreground aria-[current=location]:border-primary aria-[current=location]:bg-primary/10 aria-[current=location]:text-primary"
            >
              {title}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function MoreArticles({ links, onRead }: { links: Link[]; onRead: (target: ReaderTarget) => void }) {
  return (
    <section aria-labelledby="reader-more" className="panel p-4">
      <SectionTitle id="reader-more" icon={BookOpen}>
        À lire aussi
      </SectionTitle>
      <ul className="mt-2 divide-y divide-border">
        {links.map(({ key, target, entry }) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => onRead(target)}
              className="group flex w-full items-center gap-3 rounded-sm py-3 text-left"
              title={entry.item.title}
            >
              <NewsArt card={entry} compact />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-[11px] font-semibold text-muted-foreground">{newsLabel(entry)}</span>
                <span className="line-clamp-2 text-[13px] leading-snug font-bold wrap-anywhere group-hover:text-accent">{entry.item.title}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Une instance par publication. La liste reste montée sous le lecteur. */
export function ArticleScreen({
  target,
  page,
  onRead,
  onOpenLink,
  services = api,
}: {
  target: ReaderTarget;
  page: NewsPage | null;
  onRead: (target: ReaderTarget) => void;
  onOpenLink: (url: string) => void;
  services?: Services;
}) {
  const scroll = useRef<HTMLElement>(null);
  const article = useRef<HTMLElement>(null);
  const [headings, setHeadings] = useState<HTMLElement[]>([]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);
  const links = useMemo(() => relatedNews(page, target), [page, target]);
  useEffect(() => {
    let alive = true;
    const request: Promise<Loaded> =
      target.source === "minecraft"
        ? services.minecraftArticle(target.item.id).then((article) => ({ html: article.html, title: article.title, image: null, author: null }))
        : target.source === "clover"
          ? services.blogArticle(target.slug)
          : services.changelogArticle(target.item.slug);
    request.then((value) => alive && setLoaded(value)).catch((reason) => alive && setError(String(reason)));
    return () => {
      alive = false;
    };
  }, [target, services]);

  const html = useMemo(() => ({ __html: loaded ? safeHtml(loaded.html) : "" }), [loaded]);
  useLayoutEffect(() => {
    const body = article.current;
    if (!body) return;
    const titles = Array.from(body.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5")).filter((node) => node.textContent?.trim());
    const sections = titles.filter((node) => node.matches("h1,h2"));
    setHeadings(sections.length >= 2 ? sections : titles);
  }, [html]);

  const label =
    target.source === "clover"
      ? (target.category ?? "Clover Games")
      : target.source === "changelog"
        ? `Changelog · ${changelogLabel(target.item)}`
        : (KIND_LABELS[target.item.kind] ?? "Annonce");
  const date = dateFormat.format(new Date(target.source === "clover" ? target.publishedAt : target.item.publishedAt));
  const sidebar = headings.length > 0 || links.length > 0;

  return (
    <Page ref={scroll} className="@container/reader">
      <div className={cn("mx-auto w-full", !loaded || sidebar ? "max-w-[1296px]" : "max-w-[860px]")}>
        <PageHeader
          title={loaded?.title ?? readerTitle(target)}
          subtitle={`${label} · ${date}${loaded?.author ? ` · par ${loaded.author}` : ""}`}
          actions={
            target.source !== "minecraft" && (
              <button type="button" onClick={() => onOpenLink(target.source === "clover" ? target.url : target.item.url)} className={secondaryButton}>
                Voir sur le site
                <ArrowUpRight className="size-4" aria-hidden />
              </button>
            )
          }
        />
        {error ? (
          <p role="alert" className="mt-16 text-center text-sm text-muted-foreground">
            {error}
          </p>
        ) : !loaded ? (
          <p role="status" className="mt-16 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Spinner className="size-4" aria-hidden />
            {target.source === "minecraft"
              ? "Chargement de la note de version…"
              : target.source === "changelog"
                ? "Chargement du changelog…"
                : "Chargement de l'article…"}
          </p>
        ) : (
          <div
            className={cn(
              "mt-6 grid items-start gap-6",
              sidebar && "@min-[820px]/reader:grid-cols-[minmax(0,1fr)_clamp(276px,30%,380px)] @min-[1100px]/reader:gap-9",
            )}
          >
            <div className="flex min-w-0 flex-col gap-6">
              {loaded.image && !coverFailed && (
                <img src={loaded.image} alt="" onError={() => setCoverFailed(true)} className="mc-frame aspect-[16/6] w-full object-cover" />
              )}
              <article
                ref={article}
                className="prose prose-invert max-w-none wrap-anywhere select-text prose-headings:scroll-mt-5 prose-headings:font-display prose-headings:font-normal prose-a:text-primary prose-code:rounded prose-code:bg-secondary prose-code:px-1 prose-code:py-0.5 prose-code:before:content-none prose-code:after:content-none prose-img:rounded-md"
                onClick={(event) => openLink(event, onOpenLink)}
                onAuxClick={(event) => openLink(event, onOpenLink)}
                dangerouslySetInnerHTML={html}
              />
            </div>
            {sidebar && (
              <aside aria-label="Navigation de l’article" className="flex min-w-0 flex-col gap-4 @min-[820px]/reader:sticky @min-[820px]/reader:top-4">
                {headings.length > 0 && <Contents headings={headings} scroll={scroll} />}
                {links.length > 0 && <MoreArticles links={links} onRead={onRead} />}
              </aside>
            )}
          </div>
        )}
      </div>
    </Page>
  );
}
