import type { ReactNode } from "react";

/** Les groupes des paramètres du launcher et de l'instance partagent la même grille. */
export function SettingRow({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="panel grid grid-cols-1 gap-3 p-4 @min-[560px]/settings:grid-cols-[minmax(175px,32%)_minmax(0,1fr)] @min-[560px]/settings:gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-display text-lg leading-tight">{title}</h3>
        {hint && <p className="text-xs leading-relaxed text-muted-foreground wrap-anywhere">{hint}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
    </section>
  );
}
