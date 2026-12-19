import type { LucideIcon } from "lucide-react";
import { forwardRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

type HeaderProps = { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode };

/** Les actions gardent leur place à droite tant que le titre dispose d'une colonne lisible. */
export function PageHeader({ title, subtitle, actions }: HeaderProps) {
  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-5 gap-y-3">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1.5 wrap-anywhere">
        {title && <h1 className="page-title">{title}</h1>}
        {subtitle && <p className="text-[13px] leading-5 text-pretty text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ id, icon: Icon, children, className }: { id?: string; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={cn("flex min-w-0 items-center gap-2 font-display text-xl leading-tight wrap-anywhere", className)}>
      {Icon && <Icon aria-hidden className="size-[18px] shrink-0 text-primary" />}
      {children}
    </h2>
  );
}

/** Le contenu défile, sauf pour les écrans qui font défiler leurs propres colonnes. */
export const Page = forwardRef<HTMLElement, HeaderProps & { fixed?: boolean; className?: string; children: ReactNode }>(function Page(
  { title, subtitle, actions, fixed, className, children },
  ref,
) {
  return (
    <main ref={ref} className={cn("page-body flex min-h-0 min-w-0 flex-1 flex-col", !fixed && "overflow-y-auto", className)}>
      {(title || actions) && <PageHeader title={title} subtitle={subtitle} actions={actions} />}
      {children}
    </main>
  );
});
