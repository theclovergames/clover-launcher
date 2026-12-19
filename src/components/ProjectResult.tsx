import { Download } from "lucide-react";
import type { ReactNode } from "react";

import { LoaderBadges } from "@/components/LoaderBadges";
import { ModIcon } from "@/components/ModIcon";
import { formatSize } from "@/lib/utils";
import type { ModrinthHit } from "@/types";

const number = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });

export function ProjectResult({ hit, onOpen, onOpenAuthor, types, actions, error }: {
  hit: ModrinthHit;
  onOpen: () => void;
  onOpenAuthor?: () => void;
  types?: string;
  actions?: ReactNode;
  error?: string;
}) {
  const byline = `par ${hit.author}`;
  return (
    <li className="relative flex min-h-26 items-center gap-5 px-4 py-4 [contain-intrinsic-size:auto_104px] [content-visibility:auto]">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Ouvrir la page de ${hit.title}`}
        className="absolute inset-0 panel transition-colors hover:border-primary/60 hover:bg-card-hover focus-visible:-outline-offset-2"
      />
      <ModIcon src={hit.iconUrl} className="pointer-events-none relative size-14" />
      <div className="pointer-events-none relative flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="flex items-baseline gap-2 text-base leading-5 font-bold">
          <span className="truncate" title={hit.title}>{hit.title}</span>
          {onOpenAuthor ? (
            <button type="button" onClick={onOpenAuthor} title={hit.author} className="pointer-events-auto max-w-[40%] shrink-0 truncate rounded-sm text-xs font-medium text-primary underline-offset-2 hover:underline">
              {byline}
            </button>
          ) : !types && hit.author && (
            <span className="max-w-[40%] shrink-0 truncate text-xs font-normal text-muted-foreground">{byline}</span>
          )}
        </p>
        <p className="line-clamp-2 text-[13px] leading-[1.4] text-muted-foreground">{hit.description}</p>
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
          {types && <><span className="font-semibold">{types}</span><span aria-hidden>·</span></>}
          <Download className="size-3" aria-hidden />
          {number.format(hit.downloads)} téléchargements
          {hit.size != null && ` · ${formatSize(hit.size)}`}
          <LoaderBadges loaders={hit.loaders} className="ml-1.5" />
        </p>
        {error && <p className="text-xs text-error">{error}</p>}
      </div>
      {actions}
    </li>
  );
}
