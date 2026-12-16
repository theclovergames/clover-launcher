import { useId } from "react";

import { Switch } from "@/components/ui/switch";
import type { InstanceKind } from "@/types";

export function ClientModSwitch({ kind, checked, onChange, disabled }: { kind: InstanceKind; checked: boolean; onChange: (enabled: boolean) => void; disabled: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-sm font-medium">Mod Clover</label>
        <p id={id + "-hint"} className="text-xs leading-snug text-muted-foreground">
          {kind === "vanilla" && "Utilise Fabric en arrière-plan si possible. "}
          Sans version native, un module Java local affiche les FPS et permet de zoomer sous OpenGL. Vérifie que le serveur l’autorise.
        </p>
      </div>
      <Switch id={id} aria-describedby={id + "-hint"} checked={checked} disabled={disabled} onCheckedChange={onChange} className="mt-0.5 shrink-0" />
    </div>
  );
}
