import type { ReactNode } from "react";

import { loaderLabel } from "@/components/LoaderBadges";
import { Tabs } from "@/components/Tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { minecraftRange, type modpackOptions } from "@/lib/game-versions";
import type { ModpackSelection, ModpackVersion } from "@/types";

/** Version d'un modpack à installer : numéro, chargeurs, versions de Minecraft ; `versions` à `null` pendant la lecture. */
export function ModpackVersionSelect({ options, onChange, className, detailed = false, action }: {
  options: ReturnType<typeof modpackOptions>;
  onChange: (choice: Partial<ModpackSelection>) => void;
  className?: string;
  detailed?: boolean;
  action?: ReactNode;
}) {
  const { loaders, versions, selection } = options;
  const value = selection?.version;
  const selected = detailed ? versions?.find((version) => version.id === value) : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {loaders.length > 1 && selection && (
        <Tabs
          label="Chargeur du modpack"
          value={selection.loader}
          items={loaders.map((id) => ({ id, label: loaderLabel(id) }))}
          onChange={(loader) => onChange({ loader, version: selection.version })}
        />
      )}
      <div className={action ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2" : undefined}>
        <Select value={value ?? ""} onValueChange={(version) => version && onChange({ loader: selection?.loader, version })} disabled={!versions?.length}>
          <SelectTrigger aria-label="Version du modpack" className={className}>
            <SelectValue placeholder={versions ? "Aucune version installable" : "Lecture des versions…"}>
              {selected && selection ? <VersionDetails version={selected} loader={selection.loader} /> : undefined}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {versions?.map((version) => (
              <SelectItem key={version.id} value={version.id} textValue={detailed ? version.number : undefined}>
                {detailed && selection ? <VersionDetails version={version} loader={selection.loader} /> : (
                  <>
                    {version.number} · {selection && loaderLabel(selection.loader)} · {compatibleMinecraft(version)}
                    {!version.release && " · bêta"}
                  </>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {action}
      </div>
    </div>
  );
}

function compatibleMinecraft(version: ModpackVersion): string {
  return minecraftRange(version.gameVersions) ?? version.gameVersions.join(", ");
}

function VersionDetails({ version, loader }: { version: ModpackVersion; loader: ModpackSelection["loader"] }) {
  const minecraft = compatibleMinecraft(version);
  const details = [minecraft && `Minecraft ${minecraft}`, loaderLabel(loader)].filter(Boolean).join(" · ");
  return (
    <span className="flex min-w-0 flex-col gap-0.5 text-left">
      <span className="truncate font-semibold leading-tight">
        {version.number}{!version.release && <span className="ml-1.5 text-[11px] font-medium text-muted-foreground">Bêta</span>}
      </span>
      {details && <span className="truncate text-[11px] leading-tight text-muted-foreground">{details}</span>}
    </span>
  );
}
