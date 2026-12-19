import { Inbox } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Liste vide : une phrase, une aide, et l'action qui la remplit. */
export function EmptyState({ title, hint, action, className }: { title: string; hint?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center panel gap-2 px-6 py-9 text-center wrap-anywhere", className)}>
      <Inbox aria-hidden className="mb-1 size-7 text-primary" />
      <p className="font-display text-xl leading-tight">{title}</p>
      {hint && <p className="max-w-md text-[13px] leading-relaxed text-muted-foreground">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
