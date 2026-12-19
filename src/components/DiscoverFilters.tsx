import { Check, ChevronDown, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";

import { SearchField } from "@/components/SearchField";
import { Tabs } from "@/components/Tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { secondaryButton } from "@/lib/buttons";
import { CATEGORIES, type ContentKind, LOADER_FILTERS, sortsFor } from "@/lib/content-kinds";
import { filterCategories, matchesVersion, toggleCategory } from "@/lib/search-filters";
import { cn } from "@/lib/utils";
import type { AvailableVersion, InstanceEntry, SearchFilters, SearchSort } from "@/types";

const popup = "max-h-[min(26rem,var(--radix-popover-content-available-height))] gap-3 p-3";
const chip = "flex items-center gap-1 rounded-md bg-primary/15 px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/25";

/** Un modpack crée sa propre instance. Sa version peut donc différer de celles déjà installées. */
function ModpackVersions({ value, onChange, instances }: {
  value?: string;
  onChange: (version?: string) => void;
  instances: InstanceEntry[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [versions, setVersions] = useState<AvailableVersion[]>();
  const [snapshots, setSnapshots] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const known = instances.flatMap(({ minecraft }) => minecraft ? [minecraft] : []);
  const available = versions?.filter((version) => snapshots || !version.snapshot).map(({ id }) => id) ?? [];
  const ids = [...new Set([...(value ? [value] : []), ...known, ...available])];
  const matches = ids.filter((id) => matchesVersion(id, query.trim()));
  const show = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setQuery("");
    if (versions || loading) return;
    setLoading(true);
    setFailed(false);
    api.instanceVersions()
      .then(setVersions)
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };
  const select = (id?: string) => {
    onChange(id);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Version de Minecraft" className={cn(secondaryButton, "h-8", value && "text-primary")}>
          {value ? `Minecraft ${value}` : "Version"}
          <ChevronDown className="size-3.5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="Version du modpack" collisionPadding={12} className={cn(popup, "w-72")}>
        <SearchField label="Rechercher une version" placeholder="Version de Minecraft…" value={query} onChange={(event) => setQuery(event.target.value)} />
        {versions?.some((version) => version.snapshot) && (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={snapshots} onCheckedChange={setSnapshots} aria-label="Afficher les snapshots" />
            Afficher les snapshots
          </label>
        )}
        <div className="min-h-0 overflow-y-auto">
          <button type="button" className="flex w-full items-center justify-between rounded-md px-2 py-2 text-xs font-semibold hover:bg-secondary" onClick={() => select()}>
            Toutes les versions
            {!value && <Check className="size-4 text-primary" aria-hidden />}
          </button>
          {matches.map((id) => (
            <button type="button" key={id} aria-pressed={id === value} onClick={() => select(id)} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs hover:bg-secondary aria-pressed:text-primary">
              <span className="font-pixel">{id}</span>
              {known.includes(id) && <span className="text-[11px] text-muted-foreground">Mes instances</span>}
              {id === value && <Check className="ml-auto size-4" aria-hidden />}
            </button>
          ))}
          {!matches.length && !loading && !failed && <p role="status" className="p-2 text-xs text-muted-foreground">Aucune version trouvée.</p>}
        </div>
        {loading && <p role="status" className="text-xs text-muted-foreground">Chargement des versions…</p>}
        {failed && <p role="status" className="text-xs text-muted-foreground">Liste indisponible. Seules les versions connues sont proposées.</p>}
      </PopoverContent>
    </Popover>
  );
}

type Props = {
  kind: ContentKind;
  filters: SearchFilters;
  onChange: (patch: Partial<SearchFilters>) => void;
  instanceLoader: string | null;
  instances: InstanceEntry[];
  minecraft?: string;
  onVersion: (version?: string) => void;
  onReset: () => void;
  total?: number;
};

export function DiscoverFilters({ kind, filters, onChange, instanceLoader, instances, minecraft, onVersion, onReset, total }: Props) {
  const [categoryQuery, setCategoryQuery] = useState("");
  const groups = CATEGORIES[kind];
  const visible = filterCategories(groups, categoryQuery);
  const loaders = LOADER_FILTERS[kind] ?? [];
  const isLoader = (category: string) => loaders.some(([id]) => id === category);
  const loader = filters.categories.find(isLoader);
  const others = filters.categories.filter((category) => !isLoader(category));
  const label = (category: string) => groups.flatMap((group) => group.items).find(([id]) => id === category)?.[1] ?? category;
  const toggle = (category: string) => onChange({ categories: toggleCategory(groups, filters.categories, category) });
  const active = filters.sort !== "relevance" || !!filters.categories.length || !!minecraft;

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.sort} onValueChange={(sort: SearchSort) => onChange({ sort })}>
          <SelectTrigger aria-label="Trier par" className="h-8 w-44 text-[13px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {sortsFor(kind).map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
        {loaders.length > 0 && (
          <Tabs
            label="Chargeur de mods"
            className="self-center"
            value={loader ?? "all"}
            onChange={(value) => onChange({ categories: value === "all" ? others : [...others, value] })}
            items={[{ id: "all", label: "Tous" }, ...loaders.map(([id, label]) => ({ id, label }))]}
          />
        )}
        {instanceLoader && (
          <span className="flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs text-muted-foreground" title="Le chargeur dépend de l’instance choisie dans « Pour ».">
            Chargeur <span className="font-semibold text-foreground">{instanceLoader}</span>
          </span>
        )}
        {kind === "modpack" && <ModpackVersions value={minecraft} onChange={onVersion} instances={instances} />}
        <Popover onOpenChange={(open) => { if (open) setCategoryQuery(""); }}>
          <PopoverTrigger asChild>
            <button type="button" className={cn(secondaryButton, "h-8")}>
              <SlidersHorizontal className="size-3.5" aria-hidden />
              Catégories
              {!!others.length && <span className="rounded bg-primary px-1.5 text-xs text-primary-foreground">{others.length}</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" aria-label="Filtrer par catégorie" collisionPadding={12} className={cn(popup, "w-[380px]")}>
            <SearchField label="Rechercher une catégorie" placeholder="Rechercher une catégorie…" value={categoryQuery} onChange={(event) => setCategoryQuery(event.target.value)} />
            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
              {visible.map((group) => (
                <div key={group.title}>
                  <p className="mb-1.5 flex justify-between text-xs font-semibold text-muted-foreground">
                    {group.title}
                    {group.exclusive && <span className="font-normal">Un seul choix</span>}
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {group.items.map(([id, name]) => {
                      const selected = others.includes(id);
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => toggle(id)}
                            className={cn("flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold", selected ? "bg-primary text-primary-foreground" : "bg-secondary hover:text-primary")}
                          >
                            {selected && <Check className="size-3.5" aria-hidden />}
                            {name}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {!visible.length && <p role="status" className="py-2 text-center text-xs text-muted-foreground">Aucune catégorie trouvée.</p>}
            </div>
            {!!others.length && (
              <button type="button" onClick={() => onChange({ categories: loader ? [loader] : [] })} className="self-start text-xs font-semibold text-primary hover:underline">
                Effacer les catégories
              </button>
            )}
          </PopoverContent>
        </Popover>
        <span role="status" className="ml-auto text-xs text-muted-foreground tabular-nums">
          {total != null && `${total.toLocaleString("fr-FR")} résultat${total > 1 ? "s" : ""}`}
        </span>
      </div>
      {active && (
        <div className="flex flex-wrap items-center gap-1.5">
          {others.slice(0, 4).map((category) => (
            <button key={category} type="button" onClick={() => toggle(category)} aria-label={`Retirer le filtre ${label(category)}`} className={chip}>
              {label(category)}
              <X className="size-3" aria-hidden />
            </button>
          ))}
          {others.length > 4 && <span className="text-xs text-muted-foreground" title={others.slice(4).map(label).join(", ")}>+{others.length - 4}</span>}
          <button type="button" onClick={onReset} className="flex items-center gap-1.5 rounded px-2 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
            <RotateCcw className="size-3" aria-hidden />
            Réinitialiser les filtres
          </button>
        </div>
      )}
    </div>
  );
}
