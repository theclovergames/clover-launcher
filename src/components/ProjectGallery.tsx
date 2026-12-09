import { ChevronLeft, ChevronRight, ExternalLink, ZoomIn, ZoomOut } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, useLayoutEffect, useRef, useState } from "react";

import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { secondaryButton } from "@/lib/buttons";
import { cn } from "@/lib/utils";
import type { ModrinthProject } from "@/types";

const FIT = 100;
const MAX_ZOOM = 300;
const ZOOM_STEP = 25;

type Props = { images: ModrinthProject["gallery"]; onOpenLink: (url: string) => void };
type Point = { x: number; y: number };
type ZoomView = { zoom: number; center: Point };

function visibleCenter(pane: HTMLDivElement): Point {
  return {
    x: (pane.scrollLeft + pane.clientWidth / 2) / pane.scrollWidth,
    y: (pane.scrollTop + pane.clientHeight / 2) / pane.scrollHeight,
  };
}

export function ProjectGallery({ images, onOpenLink }: Props) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(FIT);
  const [previousView, setPreviousView] = useState<ZoomView | null>(null);
  const strip = useRef<HTMLUListElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const center = useRef({ x: 0.5, y: 0.5 });
  const total = images.length;
  const position = Math.min(index, total - 1);
  const image = images[position];
  const src = image.rawUrl || image.url;
  const title = image.title || `Image ${position + 1}`;
  const count = total > 1 && <span aria-live="polite" className="shrink-0 text-xs tabular-nums text-muted-foreground">{position + 1} / {total}</span>;

  const resetZoom = () => {
    center.current = { x: 0.5, y: 0.5 };
    setPreviousView(null);
    setZoom(FIT);
  };
  const select = (next: number) => {
    if (next === position) return;
    resetZoom();
    setIndex(next);
  };
  const step = (direction: -1 | 1) => select((position + direction + total) % total);
  const changeZoom = (next: number) => {
    const pane = viewport.current;
    if (next === FIT) {
      resetZoom();
    } else if (pane) {
      center.current = visibleCenter(pane);
      setPreviousView(null);
      setZoom(next);
    }
  };
  const clickZoom = (event: MouseEvent<HTMLButtonElement>) => {
    const pane = viewport.current;
    if (!pane) return;
    if (previousView) {
      center.current = previousView.center;
      setZoom(previousView.zoom);
      setPreviousView(null);
      return;
    }
    if (zoom === MAX_ZOOM) return;

    const before = visibleCenter(pane);
    setPreviousView({ zoom, center: before });
    const frame = event.currentTarget.getBoundingClientRect();
    center.current = event.detail === 0 ? before : {
      x: (event.clientX - frame.left) / frame.width,
      y: (event.clientY - frame.top) / frame.height,
    };
    setZoom(Math.min(zoom * 2, MAX_ZOOM));
  };

  useLayoutEffect(() => {
    const pane = viewport.current;
    if (!pane) return;
    pane.scrollTo({
      left: zoom === FIT ? 0 : center.current.x * pane.scrollWidth - pane.clientWidth / 2,
      top: zoom === FIT ? 0 : center.current.y * pane.scrollHeight - pane.clientHeight / 2,
    });
  }, [zoom, position]);

  useLayoutEffect(() => {
    const list = strip.current;
    const item = list?.children[position] as HTMLElement | undefined;
    if (!list || !item) return;
    const start = item.offsetLeft - 4;
    const end = item.offsetLeft + item.offsetWidth + 4;
    if (start < list.scrollLeft) list.scrollLeft = start;
    if (end > list.scrollLeft + list.clientWidth) list.scrollLeft = end - list.clientWidth;
  }, [position]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (total < 2 || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
    if (zoom > FIT && viewport.current?.contains(event.target as Node)) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      step(event.key === "ArrowLeft" ? -1 : 1);
    }
  };

  const arrows = total > 1 && <GalleryArrows step={step} />;
  const browser = /^https?:\/\//i.test(src) && (
    <button type="button" onClick={() => onOpenLink(src)} aria-label="Ouvrir l’image dans le navigateur" className={cn(secondaryButton, "h-8 shrink-0 gap-1.5 px-2.5 text-xs")}>
      <ExternalLink className="size-3.5" aria-hidden />
      Navigateur
    </button>
  );
  const zoomButton = cn(secondaryButton, "h-8 min-w-8 px-2");
  const clickZoomUnavailable = zoom === MAX_ZOOM && !previousView;

  return (
    <div className="flex flex-col gap-2.5" onKeyDown={onKeyDown}>
      <Dialog onOpenChange={(open) => { if (open) resetZoom(); }}>
        <figure className="overflow-hidden rounded-lg border border-border bg-sunken">
          <div className="relative">
            <DialogTrigger asChild>
              <button type="button" aria-label="Agrandir l’image" className="block w-full cursor-zoom-in focus-visible:-outline-offset-4">
                <img src={src} alt={title} className="aspect-video max-h-[44vh] w-full object-contain" />
              </button>
            </DialogTrigger>
            {arrows}
          </div>
          <figcaption className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border px-3 py-1.5">
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{image.title}</span>
            {count}
            {browser}
          </figcaption>
        </figure>

        <DialogContent className="mc-frame max-h-[calc(100vh-2rem)] gap-3 overflow-y-auto border-[var(--mc-outline)] bg-card p-3 ring-0 sm:max-w-[min(1120px,94vw)]">
          <DialogTitle className="truncate pr-10 text-sm font-semibold">{title}</DialogTitle>
          <div className="relative min-w-0 overflow-hidden rounded-md border border-border bg-sunken">
            <div
              ref={viewport}
              role="region"
              aria-label="Image agrandie"
              tabIndex={zoom > FIT ? 0 : undefined}
              className={cn("h-[min(64vh,680px)] overscroll-contain focus-visible:-outline-offset-2", zoom > FIT ? "overflow-auto" : "overflow-hidden")}
            >
              <button
                type="button"
                aria-label={previousView ? "Revenir au zoom précédent" : "Zoomer sur l’image"}
                aria-disabled={clickZoomUnavailable || undefined}
                onClick={clickZoom}
                className={cn("block focus-visible:-outline-offset-2", previousView ? "cursor-zoom-out" : "cursor-zoom-in aria-disabled:cursor-default")}
                style={{ width: `${zoom}%`, height: `${zoom}%` }}
              >
                <img src={src} alt={title} className="h-full w-full object-contain" />
              </button>
            </div>
            {arrows}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Zoom" className="flex items-center gap-1.5">
              <button type="button" aria-label="Dézoomer" disabled={zoom === FIT} onClick={() => changeZoom(zoom - ZOOM_STEP)} className={zoomButton}>
                <ZoomOut className="size-4" aria-hidden />
              </button>
              <button type="button" aria-label="Rétablir le zoom à 100 %" onClick={resetZoom} className={cn(zoomButton, "min-w-16 text-xs tabular-nums")}>
                <span aria-live="polite">{zoom} %</span>
              </button>
              <button type="button" aria-label="Zoomer" disabled={zoom === MAX_ZOOM} onClick={() => changeZoom(zoom + ZOOM_STEP)} className={zoomButton}>
                <ZoomIn className="size-4" aria-hidden />
              </button>
            </div>
            <div className="flex items-center gap-3">
              {count}
              {browser}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {total > 1 && (
        <ul ref={strip} className="relative flex gap-2 overflow-x-auto overscroll-contain p-1">
          {images.map((other, number) => (
            <li key={`${other.url}-${number}`} className="shrink-0">
              <button
                type="button"
                aria-label={other.title || `Image ${number + 1}`}
                aria-pressed={number === position}
                onClick={() => select(number)}
                className={cn(
                  "block overflow-hidden rounded-md border border-border opacity-60 transition-opacity hover:opacity-100",
                  number === position && "opacity-100 outline-2 outline-offset-2 outline-primary outline-solid",
                )}
              >
                <img src={other.url} alt="" loading="lazy" className="h-12 w-20 object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GalleryArrows({ step }: { step: (direction: -1 | 1) => void }) {
  const arrow = cn(secondaryButton, "absolute top-1/2 z-10 size-9 -translate-y-1/2 bg-card/95 px-0 hover:text-primary");
  return (
    <>
      <button type="button" aria-label="Image précédente" onClick={() => step(-1)} className={cn(arrow, "left-3")}>
        <ChevronLeft className="size-5" aria-hidden />
      </button>
      <button type="button" aria-label="Image suivante" onClick={() => step(1)} className={cn(arrow, "right-3")}>
        <ChevronRight className="size-5" aria-hidden />
      </button>
    </>
  );
}
