import { ChevronLeft, ChevronRight } from "lucide-react";
import { Tooltip } from "radix-ui";
import { type FormEvent, type ReactElement, useId, useRef, useState } from "react";

import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { primaryButton, secondaryButton } from "@/lib/buttons";
import { visiblePages } from "@/lib/pagination";
import { cn } from "@/lib/utils";

type Props = { page: number; total: number; onChange: (page: number) => void };

function PaginationTooltip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="top" sideOffset={9} className="z-50 rounded-md bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-md ring-1 ring-foreground/10">
          {label}
          <Tooltip.Arrow className="fill-popover" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function PageJump({ total, onChange, focusCurrentPage }: { total: number; onChange: Props["onChange"]; focusCurrentPage: () => void }) {
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const submitted = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();

  const go = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = field.current?.value.trim() ?? "";
    const next = Number(value);
    if (!/^\d+$/.test(value) || next < 1 || next > total) {
      setInvalid(true);
      field.current?.focus();
      return;
    }
    submitted.current = true;
    setOpen(false);
    onChange(next);
  };

  return (
    <Popover open={open} onOpenChange={(next) => {
      if (next) {
        submitted.current = false;
        setInvalid(false);
      }
      setOpen(next);
    }}>
      <PaginationTooltip label="Saisir un numéro de page">
        <PopoverTrigger asChild>
          <button type="button" aria-label="Aller à une page" className={cn(secondaryButton, "w-9 px-0 text-muted-foreground hover:text-foreground aria-expanded:text-primary")}>…</button>
        </PopoverTrigger>
      </PaginationTooltip>
      <PopoverContent
        side="top"
        sideOffset={10}
        aria-labelledby={`${id}-title`}
        className="w-60 p-3"
        onCloseAutoFocus={(event) => {
          if (submitted.current) {
            event.preventDefault();
            focusCurrentPage();
          }
        }}
      >
        <PopoverTitle id={`${id}-title`}>Aller à une page</PopoverTitle>
        <form className="flex items-center gap-2" onSubmit={go}>
          <input
            ref={field}
            type="text"
            inputMode="numeric"
            aria-label="Numéro de page"
            aria-describedby={`${id}-help`}
            aria-invalid={invalid || undefined}
            onChange={() => setInvalid(false)}
            className="h-9 min-w-0 flex-1 select-text rounded-md border border-border bg-sunken px-2.5 text-sm tabular-nums text-foreground outline-none focus:border-accent aria-invalid:border-error"
          />
          <button type="submit" className={primaryButton}>Aller</button>
        </form>
        <p id={`${id}-help`} role={invalid ? "alert" : undefined} className={cn("text-xs", invalid ? "text-error" : "text-muted-foreground")}>
          {invalid ? `Saisis un entier entre 1 et ${total}.` : `Pages 1 à ${total}`}
        </p>
      </PopoverContent>
    </Popover>
  );
}

export function SearchPagination({ page, total, onChange }: Props) {
  const activePage = useRef<HTMLButtonElement>(null);
  const focusCurrentPage = () => activePage.current?.focus({ preventScroll: true });
  const arrow = cn(secondaryButton, "w-9 px-0");
  return (
    <Tooltip.Provider delayDuration={350}>
      <nav aria-label="Pagination des résultats" className="flex shrink-0 flex-wrap items-center justify-center gap-1.5 border-t border-border pt-3">
        <PaginationTooltip label="Page précédente">
          <button type="button" className={arrow} aria-label="Page précédente" disabled={page === 1} onClick={() => onChange(page - 1)}>
            <ChevronLeft className="size-4" aria-hidden />
          </button>
        </PaginationTooltip>
        {visiblePages(page, total).map((number, index) => (
          number === null ? (
            <PageJump key={`gap-${index}`} total={total} onChange={onChange} focusCurrentPage={focusCurrentPage} />
          ) : (
            <button
              key={number}
              ref={number === page ? activePage : undefined}
              type="button"
              className={cn(number === page ? primaryButton : secondaryButton, "min-w-9 px-2 tabular-nums")}
              aria-label={`Page ${number}`}
              aria-current={page === number ? "page" : undefined}
              onClick={() => onChange(number)}
            >
              {number}
            </button>
          )
        ))}
        <PaginationTooltip label="Page suivante">
          <button type="button" className={arrow} aria-label="Page suivante" disabled={page === total} onClick={() => onChange(page + 1)}>
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </PaginationTooltip>
      </nav>
    </Tooltip.Provider>
  );
}
