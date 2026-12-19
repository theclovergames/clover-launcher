import { Check } from "lucide-react";
import { useId } from "react";

import { HomeLandscape } from "@/components/HomeLandscape";
import { SCENES, type Scene } from "@/lib/appearance";
import { cn } from "@/lib/utils";

export function SceneChoices({ scene, onChange, compact = false }: { scene: Scene; compact?: boolean; onChange: (scene: Scene) => void }) {
  const name = useId();
  return (
    <fieldset className={cn("grid min-w-0 gap-2", !compact && "grid-cols-3 @min-[940px]/settings:grid-cols-6")}>
      <legend className="sr-only">Fond de l’accueil</legend>
      {(Object.keys(SCENES) as Scene[]).map((id) => (
        <label key={id} title={compact ? SCENES[id].label : undefined} className="flex min-w-0 cursor-pointer flex-col items-center gap-1.5">
          <input
            type="radio"
            name={name}
            value={id}
            className="peer sr-only"
            checked={scene === id}
            onChange={() => onChange(id)}
          />
          <span
            style={{ backgroundColor: SCENES[id].color }}
            className={cn(
              compact ? "size-9" : "relative isolate h-14 w-full overflow-hidden",
              "grid place-items-center rounded-lg border text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
              scene === id ? "border-white" : "border-white/15 hover:border-white/60",
            )}
          >
            {!compact && <HomeLandscape scene={id} />}
            {scene === id && (
              <Check className={compact ? "size-5" : "size-7 rounded-full bg-black/65 p-1"} strokeWidth={3} aria-hidden />
            )}
          </span>
          <span className={compact ? "sr-only" : "text-xs font-semibold text-muted-foreground peer-checked:text-foreground"}>{SCENES[id].label}</span>
        </label>
      ))}
    </fieldset>
  );
}
