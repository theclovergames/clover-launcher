import { Search } from "lucide-react";
import type { InputHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/** Champ de recherche du launcher : loupe, fond enfoncé, contour de la couleur du thème au focus. */
export function SearchField({ label, className, ...input }: { label: string; className?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type">) {
  return (
    <label className={cn("group relative block min-w-0", className)}>
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground group-focus-within:text-primary" aria-hidden />
      <input
        type="search"
        {...input}
        className="h-10 w-full rounded-lg border border-border bg-sunken pr-3 pl-9 text-[13px] text-foreground outline-none select-text placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20 disabled:opacity-60"
      />
    </label>
  );
}
