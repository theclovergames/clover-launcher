import { FileText, Images, Info as InfoIcon, Link2, ExternalLink, RotateCcw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { SectionTitle } from "@/components/Page";
import { LoaderBadges, loaderLabel } from "@/components/LoaderBadges";
import { ModIcon } from "@/components/ModIcon";
import { ProjectCredits } from "@/components/ProjectCredits";
import { ProjectGallery } from "@/components/ProjectGallery";
import { secondaryButton } from "@/lib/buttons";
import { minecraftRange, MODPACK_LOADERS } from "@/lib/game-versions";
import { openLink, safeHtml } from "@/lib/safe-html";
import { cn } from "@/lib/utils";
import type { CreatorRef, CreatorSource, ModrinthKind, ModrinthProject } from "@/types";

const number = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });
const card = "panel min-w-0 p-4";

/** Mise en forme des textes longs, reprise de la fiche produit du site. */
const prose = cn(
  "prose prose-sm prose-invert max-w-none",
  "prose-headings:font-bold prose-headings:tracking-tight prose-h1:text-2xl prose-h2:text-xl prose-h3:text-lg",
  "prose-a:text-primary prose-a:no-underline hover:prose-a:underline",
  "prose-code:rounded prose-code:bg-muted prose-code:px-1.5 prose-code:py-0.5 prose-code:text-sm prose-code:before:content-none prose-code:after:content-none",
  "prose-pre:border prose-pre:border-border prose-pre:bg-muted",
  "prose-blockquote:border-l-primary prose-blockquote:text-muted-foreground",
  "prose-img:inline-block prose-img:rounded-xl prose-hr:border-border prose-li:my-1.5",
);

type Props = {
  /** Identifiant ou slug Modrinth. */
  project: string;
  name: string;
  icon: string | null;
  version: string | null;
  /** Résumé du catalogue, rédigé en français ; celui de Modrinth sinon. */
  summary?: string;
  /** Avertissement propre au mod : pas disponible, mauvaise version… */
  notice?: ReactNode;
  /** Interrupteur et boutons du mod, fournis par l'écran Mods. */
  actions?: ReactNode;
  load: (project: string) => Promise<ModrinthProject>;
  onOpenLink: (url: string) => void;
  onOpenCreator?: (creator: CreatorRef) => void;
  creatorSource?: CreatorSource;
  /** Type du projet, pour le lien vers sa page Modrinth. */
  kind?: ModrinthKind;
};

type State = { kind: "loading" } | { kind: "ready"; page: ModrinthProject } | { kind: "error"; message: string };

/** Page d'un mod : ce que le launcher sait déjà, complété par sa page Modrinth (galerie, liens). */
export function ModPage({ project, name, icon, version, summary, notice, actions, load, onOpenLink, onOpenCreator, creatorSource = "modrinth", kind = "mod" }: Props) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setState({ kind: "loading" });
    load(project).then(
      (page) => current && setState({ kind: "ready", page }),
      (reason) => current && setState({ kind: "error", message: String(reason) }),
    );
    return () => {
      current = false;
    };
  }, [project, load, attempt]);

  const page = state.kind === "ready" ? state.page : null;
  const loaders = page?.loaders?.filter((loader) => kind !== "modpack" || MODPACK_LOADERS.some((supported) => supported === loader));
  const descriptionHtml = useMemo(() => (page?.descriptionHtml ? safeHtml(page.descriptionHtml) : ""), [page]);

  return (
    <div className="flex flex-col gap-4">
      <header className={cn(card, "p-5")}>
        <div className="flex flex-wrap items-center gap-4">
          <ModIcon src={page?.iconUrl ?? icon} className="size-16 [--mc-radius:8px]" />
          <div className="flex min-w-0 flex-1 basis-36 flex-col gap-2">
            <h1 className="page-title">{name}</h1>
            {(version || loaders?.length) ? (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {version && <span className="font-pixel text-[10px]">{version}</span>}
                <LoaderBadges loaders={loaders} />
              </p>
            ) : null}
          </div>
          {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {notice}
        {(summary ?? page?.description) && <p className="mt-4 max-w-[70ch] text-sm leading-relaxed">{summary ?? page?.description}</p>}
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          {state.kind !== "ready" || state.page.gallery.length > 0 ? (
            <section aria-label="Images" aria-busy={state.kind === "loading"} className={cn(card, "order-1")}>
              {state.kind === "loading" && (
                <p className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Spinner className="size-4" aria-hidden />
                  Chargement de la page…
                </p>
              )}
              {state.kind === "error" && (
                <div className="flex min-h-40 flex-col items-center justify-center gap-3 px-6 text-center">
                  <p className="text-sm text-error">Impossible de charger la page du projet : {state.message}</p>
                  <button type="button" onClick={() => setAttempt((count) => count + 1)} className={secondaryButton}>
                    <RotateCcw className="size-4" aria-hidden />
                    Réessayer
                  </button>
                </div>
              )}
              {state.kind === "ready" && (
                <>
                  <SectionTitle className="mb-3" icon={Images}>Galerie</SectionTitle>
                  <div className="mx-auto max-w-[720px]">
                    <ProjectGallery key={project} images={state.page.gallery} onOpenLink={onOpenLink} />
                  </div>
                </>
              )}
            </section>
          ) : null}

          {descriptionHtml && (
            <section aria-labelledby="mod-description" className={cn(card, "order-3 flex flex-col gap-3")}>
              <SectionTitle id="mod-description" icon={FileText}>Description</SectionTitle>
              <div
                className={cn(prose, "select-text")}
                // HTML nettoyé côté Rust, puis filtré ici par liste blanche.
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                onClick={(event) => openLink(event, onOpenLink)}
                onAuxClick={(event) => openLink(event, onOpenLink)}
              />
            </section>
          )}
        </div>

        {page && (
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            <ProjectCredits page={page} source={creatorSource} onOpen={onOpenCreator} className={cn(card, "order-2")} />
            <Details page={page} version={version} kind={kind} loaders={loaders} onOpenLink={onOpenLink} />
          </div>
        )}
      </div>
    </div>
  );
}

function Details({ page, version, kind, loaders, onOpenLink }: { page: ModrinthProject; version: string | null; kind: ModrinthKind; loaders?: string[]; onOpenLink: (url: string) => void }) {
  // Licence maison (« LicenseRef-Polyform-Shield-1.0.0 ») : Modrinth ne donne pas de nom.
  const license = page.license && (page.license.name || page.license.id.replace(/^LicenseRef-/, "").replace(/-/g, " "));
  const minecraft = minecraftRange(page.gameVersions ?? []);
  const links: [string, string | null][] = [
    page.pageUrl ? ["Page CurseForge", page.pageUrl] : ["Page Modrinth", `https://modrinth.com/${kind}/${page.slug}`],
    ["Code source", page.sourceUrl],
    ["Signaler un bug", page.issuesUrl],
    ["Wiki", page.wikiUrl],
    ["Discord", page.discordUrl],
  ];

  return (
    <>
      <section aria-label="Informations du projet" className={cn(card, "order-4")}>
        <SectionTitle className="mb-3" icon={InfoIcon}>Informations</SectionTitle>
        <dl className="flex flex-col gap-3 text-[13px]">
          {version && <Info label="Version installée">{version}</Info>}
          {loaders && loaders.length > 0 && <Info label="Chargeurs">{loaders.map(loaderLabel).join(", ")}</Info>}
          {minecraft && <Info label="Minecraft">{minecraft}</Info>}
          {license && <Info label="Licence">{license}</Info>}
          <Info label="Téléchargements">{number.format(page.downloads)}</Info>
          <Info label="Mis à jour">{day.format(new Date(page.updated))}</Info>
        </dl>
      </section>
      <section aria-label="Liens du projet" className={cn(card, "order-5")}>
        <SectionTitle className="mb-3" icon={Link2}>Liens</SectionTitle>
        <ul className="flex flex-col gap-1.5">
          {links.map(([label, url]) => url && (
            <li key={label}>
              <button type="button" onClick={() => onOpenLink(url)} className={cn(secondaryButton, "w-full justify-start")}>
                <ExternalLink className="size-4" aria-hidden />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words font-semibold">{children}</dd>
    </div>
  );
}
