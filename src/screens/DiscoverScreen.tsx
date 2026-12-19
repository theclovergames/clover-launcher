import { Boxes, Check, ExternalLink, FileUp, Globe, Layers, Palette, Play, Puzzle, Sun } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { usePageVisible } from "@/components/PageLayer";
import { acceptsMods, InstancePicker } from "@/components/InstancePicker";
import { ModpackVersionSelect } from "@/components/ModpackVersionSelect";
import { Page } from "@/components/Page";
import { ProjectResult } from "@/components/ProjectResult";
import { DiscoverFilters } from "@/components/DiscoverFilters";
import { SearchField } from "@/components/SearchField";
import { SearchPagination } from "@/components/SearchPagination";
import { Tabs } from "@/components/Tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { primaryButton, secondaryButton } from "@/lib/buttons";
import { CONTENT_KINDS, type ContentKind, contentTab, type ContentTab, installKey, KIND_ORDER, kindAllowed, needsLoader } from "@/lib/content-kinds";
import { projectCreator } from "@/lib/creators";
import { MODPACK_LOADERS, modpackOptions, opensWorldsDirectly } from "@/lib/game-versions";
import { modLoader } from "@/lib/instances";
import { DISCOVER_PAGE_SIZE } from "@/lib/pagination";
import type { OpenProject, Route } from "@/lib/routes";
import { cn, formatSize } from "@/lib/utils";
import { type Confirmation, ConfirmDialog, ModpackDialog, type ModpackRequest } from "@/screens/Dialogs";
import { CreatorScreen, type CreatorCatalog } from "@/screens/CreatorScreen";
import { ModPage } from "@/screens/ModPage";
import type { ContentEntry, CreatorProject, CreatorRef, ImportedModpack, InstanceEntry, ModpackSelection, ModpackVersion, ModrinthHit, ModrinthPage, ModrinthProject, SearchFilters } from "@/types";

const NO_FILTERS: SearchFilters = { sort: "relevance", categories: [] };

const ICONS: Record<ContentTab, ComponentType<{ className?: string }>> = {
  mod: Puzzle,
  shader: Sun,
  resourcepack: Palette,
  datapack: Layers,
  world: Globe,
  modpack: Boxes,
};

export type DiscoverRoute = Extract<Route, { tab: "discover" }>;

type Props = {
  route: DiscoverRoute;
  /** Même page, autre type, autre instance ou autre monde : la page est remplacée, pas empilée. */
  onRoute: (route: DiscoverRoute) => void;
  /** Ouvre la page d'un projet. */
  onOpenProject: (project: OpenProject) => void;
  onOpenCreator: (creator: CreatorRef) => void;
  loadCreator: (creator: CreatorRef) => Promise<CreatorProject[]>;
  instances: InstanceEntry[];
  /** Instance visée sans autre choix : celle choisie dans le launcher. */
  defaultTarget: string;
  /** Projets déjà installés de ce type (dans `world` pour un datapack). */
  installed: (kind: ContentKind, instance: string, world?: string) => Promise<string[]>;
  search: (kind: ContentKind, query: string, filters: SearchFilters, offset: number, instance: string) => Promise<ModrinthPage>;
  /**
   * Installe le projet ; rejette avec un message à afficher. Un monde renvoie le nom de son dossier.
   * `pack` : version et chargeur choisis pour le modpack.
   */
  onInstall: (kind: ContentKind, projectId: string, instance: string, world?: string, pack?: ModpackSelection) => Promise<string | void>;
  /** Installations en cours (`installKey`), tenues par `App` : elles survivent à un retour sur cet écran. */
  installing: ReadonlySet<string>;
  /** Change après chaque installation, même finie après un départ de cet écran : les « installés » sont relus. */
  contentRevision?: number;
  /** Versions installables d'un modpack, pour en choisir une sur sa page. */
  modpackVersions: (project: string) => Promise<ModpackVersion[]>;
  /** Mondes de l'instance, cibles des datapacks. */
  worlds: (instance: string) => Promise<ContentEntry[]>;
  /** Avancement en cours : fichiers d'un modpack, octets d'un monde. */
  progress?: Partial<Record<ContentKind, [number, number]>>;
  /** Importe un modpack depuis un fichier ; `null` si le joueur annule. */
  onImportFile: () => Promise<ImportedModpack | null>;
  /** Page d'un projet (Modrinth, ou CurseForge pour un monde). */
  load: (kind: ContentKind, project: string) => Promise<ModrinthProject>;
  /** Lance l'instance dans ce monde ; absent si une partie démarre déjà. */
  onPlayWorld?: (instance: string, world: string) => void;
  onOpenLink: (url: string) => void;
};

type Results = { key: string; page: number; hits: ModrinthHit[]; total: number };

/**
 * Découvrir : tout le contenu à installer (mods, shaders, packs, datapacks, mondes, modpacks), pour
 * l'instance visée, qui n'est pas forcément celle que « Jouer » lance. Un résultat ouvre sa page.
 * Le texte et les filtres de chaque type restent quand on va et vient entre la liste et une page.
 */
export function DiscoverScreen(props: Props) {
  const { route, onRoute, instances, defaultTarget, installed, search, onInstall, installing, contentRevision, modpackVersions, worlds, progress, load, loadCreator, onPlayWorld, onOpenLink } = props;
  const kind = route.project?.kind ?? route.kind;
  const tab = contentTab(kind);
  const page = route.page ?? 1;
  const creator = route.creator;
  const browsingCreator = Boolean(creator && !route.project);
  const externalProject = Boolean(route.project?.external);
  const source = creator?.source ?? (kind === "world" || kind === "curseforge-mod" ? "curseforge" : "modrinth");
  const text = CONTENT_KINDS[kind];
  // Mods et shaders demandent un loader : une instance Vanilla visée cède la place à une autre.
  const choices = needsLoader(kind) ? instances.filter(acceptsMods) : instances;
  const instance = choices.find((entry) => entry.id === (route.target ?? defaultTarget)) ?? choices.find((entry) => entry.id === defaultTarget) ?? choices[0];
  const id = instance?.id ?? "";
  const minecraft = instance?.minecraft ?? "";
  const allowed = kindAllowed(kind, instance);

  // Le texte suit l’onglet. Chaque catalogue garde ses propres tris et catégories.
  const [modSource, setModSource] = useState<"mod" | "curseforge-mod">(route.kind === "curseforge-mod" ? route.kind : "mod");
  const [queries, setQueries] = useState<Partial<Record<ContentTab, string>>>({});
  const [filtersByKind, setFiltersByKind] = useState<Partial<Record<ContentKind, SearchFilters>>>({});
  const query = queries[tab] ?? "";
  const filters = filtersByKind[kind] ?? NO_FILTERS;
  const goToPage = (next: number) => {
    if (next === page) return;
    setSearchError(null);
    onRoute({ ...route, page: next === 1 ? undefined : next });
  };
  const setFilters = (patch: Partial<SearchFilters>) => {
    setFiltersByKind((current) => ({ ...current, [kind]: { ...filters, ...patch } }));
    goToPage(1);
  };
  /** Modpacks : version de Minecraft de la nouvelle instance voulue (panneau « Nouvelle instance »). */
  const packMinecraft = kind === "modpack" ? route.minecraft : undefined;
  const searchFilters = useMemo(() => (packMinecraft ? { ...filters, version: packMinecraft } : filters), [filters, packMinecraft]);

  const [results, setResults] = useState<Results | null>(null);
  const [searchError, setSearchError] = useState<{ key: string; page: number; message: string } | null>(null);
  const [searchRetry, setSearchRetry] = useState(0);
  const [creatorPage, setCreatorPage] = useState<{ creator: CreatorRef; catalog: CreatorCatalog } | null>(null);
  const [creatorRetry, setCreatorRetry] = useState(0);
  const [installedSet, setInstalledSet] = useState<{ key: string; projects: Set<string> } | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Record<string, string>>({});
  /** Dossier de chaque monde installé ici, pour y jouer aussitôt. */
  const [played, setPlayed] = useState<Record<string, string>>({});
  /** Mondes de l'instance visée ; ceux d'une autre instance ne sont jamais proposés. */
  const [worldState, setWorldState] = useState<{ instance: string; list: ContentEntry[] } | null>(null);
  const worldList = worldState?.instance === id ? worldState.list : null;
  const [imported, setImported] = useState<{ busy: true } | { busy: false; result?: ImportedModpack; error?: string } | null>(null);
  /** Versions du modpack ouvert (`null` : en lecture), et celle choisie pour chaque modpack. */
  const [packVersions, setPackVersions] = useState<{ project: string; list: ModpackVersion[] | null; error?: string } | null>(null);
  const [chosenPack, setChosenPack] = useState<Partial<Record<string, Partial<ModpackSelection>>>>({});
  const [asking, setAsking] = useState<Confirmation | null>(null);
  const [packRequest, setPackRequest] = useState<ModpackRequest | null>(null);
  /** Résultats déjà vus, pour la page d'un projet : lien externe, taille, catalogue Clover. */
  const seen = useRef(new Map<string, ModrinthHit>());
  const resultsList = useRef<HTMLDivElement>(null);
  const world = kind === "datapack" ? (route.world && worldList?.some((other) => other.name === route.world) ? route.world : (worldList?.[0]?.name ?? null)) : null;
  const searchKey = JSON.stringify([id, kind, minecraft, instance?.kind, query.trim(), searchFilters]);
  const resultSet = results?.key === searchKey ? results : null;
  const current = resultSet?.page === page ? resultSet : null;
  const lastPage = Math.max(1, Math.ceil((resultSet?.total ?? 0) / DISCOVER_PAGE_SIZE));
  const error = searchError?.key === searchKey && searchError.page === page ? searchError.message : null;
  const loading = allowed && !error && !current;

  useEffect(() => {
    if (!creator) return;
    let active = true;
    setCreatorPage(null);
    loadCreator(creator).then(
      (projects) => active && setCreatorPage({ creator, catalog: { projects } }),
      (reason) => active && setCreatorPage({ creator, catalog: { error: String(reason) } }),
    );
    return () => { active = false; };
  }, [creator, creatorRetry, loadCreator]);

  useEffect(() => {
    if (!allowed || !id || creator || route.project || current) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const { hits, totalHits } = await search(kind, query, searchFilters, (page - 1) * DISCOVER_PAGE_SIZE, id);
        if (!active) return;
        for (const hit of hits) seen.current.set(`${kind}:${hit.projectId}`, hit);
        setSearchError(null);
        setResults({ key: searchKey, page, hits, total: totalHits });
      } catch (reason) {
        if (active) setSearchError({ key: searchKey, page, message: String(reason) });
      }
    }, query && !resultSet ? 300 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [allowed, current, creator, id, kind, page, query, resultSet, route.project, search, searchFilters, searchKey, searchRetry]);

  useEffect(() => {
    if (resultsList.current) resultsList.current.scrollTop = 0;
  }, [page, searchKey]);

  const visiblePage = usePageVisible();
  useEffect(() => {
    if (visiblePage && !creator && !route.project && current && page > lastPage) {
      onRoute({ ...route, page: lastPage === 1 ? undefined : lastPage });
    }
  }, [visiblePage, creator, current, lastPage, onRoute, page, route]);

  const openedPack = kind === "modpack" && !externalProject ? route.project?.id : undefined;
  useEffect(() => {
    if (!openedPack) return;
    let alive = true;
    setPackVersions({ project: openedPack, list: null });
    modpackVersions(openedPack)
      .then((list) => alive && setPackVersions({ project: openedPack, list }))
      .catch((reason) => alive && setPackVersions({ project: openedPack, list: [], error: String(reason) }));
    return () => {
      alive = false;
    };
  }, [openedPack, modpackVersions]);

  useEffect(() => {
    if (kind !== "datapack" || !id || browsingCreator || externalProject) return;
    let alive = true;
    worlds(id)
      .then((list) => alive && setWorldState({ instance: id, list }))
      .catch(() => alive && setWorldState({ instance: id, list: [] }));
    return () => {
      alive = false;
    };
  }, [kind, id, worlds, browsingCreator, externalProject]);

  const installedKey = `${id}:${kind}:${world ?? ""}`;
  useEffect(() => {
    if (!allowed || !id || browsingCreator || externalProject || kind === "modpack" || kind === "world" || (kind === "datapack" && !world)) return;
    let alive = true;
    installed(kind, id, world ?? undefined)
      .then((projects) => alive && setInstalledSet({ key: installedKey, projects: new Set(projects) }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [allowed, id, kind, world, installedKey, installed, contentRevision, browsingCreator, externalProject]);

  const keyOf = (projectId: string) => installKey(kind, projectId, id, world);
  const installedHere = installedSet?.key === installedKey ? installedSet.projects : null;
  const isDone = (hit: ModrinthHit) => Boolean(hit.providedByClover) || Boolean(installedHere?.has(hit.projectId)) || added.has(keyOf(hit.projectId));

  const install = async (hit: ModrinthHit, pack?: ModpackSelection) => {
    const key = keyOf(hit.projectId);
    if (installing.has(key)) return;
    setFailed(({ [key]: _, ...rest }) => rest);
    try {
      const folder = await onInstall(kind, hit.projectId, id, world ?? undefined, pack);
      setAdded((current) => new Set(current).add(key));
      if (kind === "world" && folder) setPlayed((current) => ({ ...current, [key]: folder }));
    } catch (reason) {
      setFailed((current) => ({ ...current, [key]: String(reason) }));
    }
  };

  /** Instance déjà créée depuis ce modpack ; une plus ancienne que `modpack` est reconnue à son nom. */
  const existingPack = (hit: ModrinthHit) => instances.find((entry) => (entry.modpack ? entry.modpack === hit.projectId : entry.name === hit.title));
  /**
   * Modpack de la liste : sa version se choisit d'abord dans une fenêtre. Sur sa page, où elle est
   * déjà choisie, un modpack déjà installé demande confirmation : l'installer encore crée une
   * seconde instance.
   */
  const packLoader = MODPACK_LOADERS.find((loader) => filters.categories.includes(loader));
  const requestInstall = (hit: ModrinthHit, pack?: ModpackSelection) => {
    if (kind !== "modpack") return void install(hit);
    const existing = existingPack(hit);
    if (!route.project) {
      setPackRequest({ project: hit.projectId, title: hit.title, minecraft: packMinecraft, loader: packLoader, existing: existing?.name, onInstall: (chosen) => void install(hit, chosen) });
      return;
    }
    if (!pack) return;
    if (!existing) return void install(hit, pack);
    setAsking({
      title: "Modpack déjà installé",
      description: "Tu as déjà une instance de ce modpack. L'installer à nouveau en crée une seconde, sans toucher à la première.",
      detail: existing.name,
      confirm: "Installer quand même",
      action: "install",
      onConfirm: () => void install(hit, pack),
    });
  };
  const dialogs = (
    <>
      <ConfirmDialog ask={asking} onClose={() => setAsking(null)} />
      <ModpackDialog request={packRequest} versions={modpackVersions} onClose={() => setPackRequest(null)} />
    </>
  );

  const importFile = async () => {
    setImported({ busy: true });
    try {
      const result = await props.onImportFile();
      setImported(result ? { busy: false, result } : null);
    } catch (reason) {
      setImported({ busy: false, error: String(reason) });
    }
  };
  // Une fonction stable : la page d'un projet se recharge quand elle change.
  const loadPage = useCallback((project: string) => load(creator?.source === "curseforge" ? "world" : kind, project), [load, kind, creator?.source]);
  const importedName = imported && !imported.busy && imported.result && instances.find((entry) => entry.id === imported.result?.instance)?.name;

  /** Avancement affiché sur le bouton d'une installation en cours. */
  const busyText = () => {
    const [done, total] = progress?.[kind] ?? [0, 0];
    if (kind === "modpack" && total > 0) return `${done} / ${total}`;
    if (kind === "world" && total > 0) return `${Math.floor((done * 100) / total)} %`;
    return "Installation…";
  };

  /** Bouton d'installation d'un résultat, dans la liste et sur sa page. */
  const control = (hit: ModrinthHit, pack?: ModpackSelection, unavailable = false, className?: string) => {
    const key = keyOf(hit.projectId);
    if (hit.external) {
      const page = hit.external;
      return (
        <button type="button" onClick={() => onOpenLink(page)} title="Voir le projet sur CurseForge" className={cn(secondaryButton, "relative shrink-0")}>
          <ExternalLink className="size-4" aria-hidden />
          Sur CurseForge
        </button>
      );
    }
    const folder = played[key];
    if (kind === "world" && folder && onPlayWorld && opensWorldsDirectly(minecraft)) {
      return (
        <button type="button" onClick={() => onPlayWorld(id, folder)} aria-label={`Jouer dans ${hit.title}`} className={cn(primaryButton, "relative shrink-0")}>
          <Play className="size-4 fill-current" aria-hidden />
          Jouer
        </button>
      );
    }
    if (isDone(hit)) {
      return (
        <span className="relative flex h-9 shrink-0 items-center gap-1.5 px-2 text-[13px] font-semibold text-primary">
          <Check className="size-4" aria-hidden />
          {hit.providedByClover ? "Dans le catalogue Clover" : text.done}
        </span>
      );
    }
    const busy = installing.has(key);
    return (
      <button
        type="button"
        disabled={!allowed || busy || unavailable || (kind === "datapack" && !world)}
        onClick={() => requestInstall(hit, pack)}
        aria-label={`${text.install} : ${hit.title}`}
        className={cn(primaryButton, "relative shrink-0", className)}
      >
        {busy && <Spinner className="size-4" aria-hidden />}
        {busy ? busyText() : text.install}
      </button>
    );
  };

  const picker = kind !== "modpack" && choices.length > 0 && (
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      Pour
      <InstancePicker instances={choices} value={id} onChange={(target) => onRoute({ ...route, target, page: undefined })} label="Instance où installer" className="w-60" />
    </span>
  );

  if (creator && !route.project) {
    return (
      <CreatorScreen
        creator={creator}
        catalog={creatorPage?.creator === creator ? creatorPage.catalog : null}
        filter={route.creatorTab ?? "all"}
        onFilter={(filter) => props.onRoute({ ...route, creatorTab: filter === "all" ? undefined : filter })}
        onOpen={({ hit }, kind) => props.onOpenProject({ id: hit.projectId, title: hit.title, icon: hit.iconUrl, kind, external: hit.external })}
        onRetry={() => setCreatorRetry((attempt) => attempt + 1)}
      />
    );
  }

  if (route.project) {
    const project = route.project;
    const hit = (!creator ? seen.current.get(`${kind}:${project.id}`) : undefined) ?? { projectId: project.id, slug: project.id, title: project.title, description: "", author: "", iconUrl: project.icon, downloads: 0, external: project.external };
    const error = failed[keyOf(project.id)];
    // Modpack : la version à installer, la dernière stable (pour la version de Minecraft voulue) d'office.
    const versions = kind === "modpack" && packVersions?.project === project.id ? packVersions : null;
    const options = modpackOptions(versions?.list ?? null, packMinecraft, chosenPack[project.id] ?? { loader: packLoader });
    const noVersion = options.versions?.length === 0;
    const installation = kind === "modpack" && !externalProject && (
      <div role="group" aria-label="Installation du modpack" className="w-[23rem] min-w-0 max-w-full">
        <ModpackVersionSelect
          options={options}
          onChange={(choice) => setChosenPack((current) => ({ ...current, [project.id]: choice }))}
          className="h-11 w-full"
          detailed
          action={control(hit, options.selection, !options.selection, "h-11")}
        />
      </div>
    );
    return (
      <Page>
        <ModPage
          kind={kind === "world" || kind === "curseforge-mod" ? undefined : kind}
          project={project.id}
          name={project.title}
          icon={project.icon}
          version={null}
          notice={
            <>
              {kind !== "modpack" && !externalProject && instance && (
                <p className="mt-4 text-[13px] text-muted-foreground">
                  S'installe dans <span className="font-semibold text-foreground">{instance.name}</span>
                  {world && ` · monde ${worldList?.find((other) => other.name === world)?.level?.name ?? world}`}
                  {hit.size != null && ` · ${formatSize(hit.size)}`}
                </p>
              )}
              {noVersion && (
                <p className="mt-4 text-[13px] text-muted-foreground">
                  {versions?.error ?? "Aucune version pour Fabric, Forge ou NeoForge."}
                </p>
              )}
              {error && <p role="alert" className="mt-3 rounded-lg border border-error/30 bg-error/8 px-4 py-3 text-[13px] text-error">{error}</p>}
            </>
          }
          actions={installation || control(hit)}
          load={loadPage}
          onOpenLink={onOpenLink}
          creatorSource={source}
          onOpenCreator={props.onOpenCreator}
        />
        {dialogs}
      </Page>
    );
  }

  const noWorld = kind === "datapack" && worldList !== null && worldList.length === 0;

  return (
    <Page title="Découvrir" subtitle={<span className="compact-height:hidden">Mods, shaders, packs, mondes et modpacks à installer en un clic.</span>} actions={picker} fixed className="overflow-y-auto">
      <Tabs
        label="Type de contenu"
        className="mt-5 compact-height:mt-3 max-[1120px]:[&_button]:px-2 max-[1120px]:[&_button]:text-xs max-[1120px]:[&_button>svg]:hidden max-[900px]:[&_button]:flex-[1_0_21%]"
        value={tab}
        onChange={(next) => {
          if (next !== tab) onRoute({ tab: "discover", kind: next === "mod" ? modSource : next, target: route.target, minecraft: route.minecraft });
        }}
        items={KIND_ORDER.map((other) => ({ id: other, label: CONTENT_KINDS[other].label, Icon: ICONS[other] }))}
      />
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground compact-height:mt-2">{text.hint(minecraft)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <SearchField
          className="flex-1"
          label={`Rechercher des ${text.label.toLowerCase()}`}
          autoFocus
          value={query}
          disabled={!allowed}
          onChange={(event) => {
            const value = event.target.value;
            setQueries((all) => ({ ...all, [tab]: value }));
            goToPage(1);
          }}
          placeholder={text.placeholder}
        />
        {tab === "mod" && (
          <Select
            value={kind}
            onValueChange={(value) => {
              if (value !== "mod" && value !== "curseforge-mod") return;
              setModSource(value);
              onRoute({ ...route, kind: value, page: undefined });
            }}
          >
            <SelectTrigger aria-label="Source des mods" className="w-40 shrink-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mod">Modrinth</SelectItem>
              <SelectItem value="curseforge-mod">CurseForge</SelectItem>
            </SelectContent>
          </Select>
        )}
        {kind === "modpack" && (
          <button type="button" onClick={() => void importFile()} disabled={imported?.busy} className={cn(secondaryButton, "h-10 shrink-0")}>
            {imported?.busy ? <Spinner className="size-4" aria-hidden /> : <FileUp className="size-4" aria-hidden />}
            {imported?.busy ? (progress?.modpack ? `${progress.modpack[0]} / ${progress.modpack[1]}` : "Import…") : "Importer un fichier"}
          </button>
        )}
        {kind === "datapack" && worldList && worldList.length > 0 && (
          <Select value={world ?? undefined} onValueChange={(value) => value && props.onRoute({ ...route, world: value })}>
            <SelectTrigger aria-label="Monde" className="h-10 w-56">
              <SelectValue placeholder="Monde" />
            </SelectTrigger>
            <SelectContent>
              {worldList.map((other) => (
                <SelectItem key={other.name} value={other.name}>
                  {other.level?.name ?? other.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {allowed && (
        <DiscoverFilters
          kind={kind}
          filters={filters}
          onChange={setFilters}
          instanceLoader={tab === "mod" && instance ? modLoader(instance.kind) : null}
          minecraft={packMinecraft}
          instances={instances}
          total={current?.total}
          onVersion={(minecraft) => onRoute({ ...route, minecraft, page: undefined })}
          onReset={() => {
            setFiltersByKind((current) => ({ ...current, [kind]: NO_FILTERS }));
            setSearchError(null);
            onRoute({ ...route, minecraft: kind === "modpack" ? undefined : route.minecraft, page: undefined });
          }}
        />
      )}

      {kind === "modpack" && imported && !imported.busy && (imported.error || imported.result) && (
        <div role="status" className={cn("mt-3 rounded-lg border px-4 py-3 text-[13px] leading-relaxed", imported.error ? "border-error/30 bg-error/8 text-error" : "border-primary/30 bg-primary/8")}>
          {imported.error ?? (
            <>
              <p className="font-semibold text-primary">{importedName ? `L'instance « ${importedName} » est prête dans tes instances.` : "Le modpack est prêt dans tes instances."}</p>
              {imported.result && imported.result.missing.length > 0 && (
                <>
                  <p className="mt-1 text-muted-foreground">À télécharger toi-même sur CurseForge, puis à ajouter dans l'onglet Mods de l'instance :</p>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {imported.result.missing.map((entry) => (
                      <li key={entry.url}>
                        <button type="button" onClick={() => onOpenLink(entry.url)} className="flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-xs font-semibold hover:text-primary">
                          {entry.name}
                          <ExternalLink className="size-3" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      )}
      {noWorld && <p className="mt-3 text-xs text-error">Aucun monde dans {instance?.name ?? "cette instance"} : crée-en un en jeu, puis reviens ajouter des datapacks.</p>}

      <div ref={resultsList} className="mt-4 -mx-2 min-h-32 flex-1 overflow-y-auto px-2" aria-busy={loading}>
        {!allowed ? (
          <p className="px-3 py-10 text-center text-sm text-muted-foreground">
            {instance?.name ?? "Cette instance"} se lance sans mods. Choisis une autre instance pour y ajouter des {text.label.toLowerCase()}.
          </p>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 px-3 py-10 text-center text-sm">
            <p role="alert" className="text-error">{error}</p>
            <button type="button" className={secondaryButton} onClick={() => {
              setSearchError(null);
              setSearchRetry((attempt) => attempt + 1);
            }}>
              Réessayer
            </button>
          </div>
        ) : !current || page > lastPage ? (
          // Frappe en attente (300 ms) ou première recherche : pas de « Aucun résultat » qui clignote.
          <p role="status" className="flex items-center justify-center gap-2 px-3 py-10 text-sm text-muted-foreground">
            <Spinner className="size-4" aria-hidden />
            Recherche…
          </p>
        ) : current.hits.length === 0 ? (
          <p className="px-3 py-10 text-center text-sm text-muted-foreground">Aucun résultat{kind === "modpack" && !packMinecraft ? "" : ` pour Minecraft ${packMinecraft ?? minecraft}`}.</p>
        ) : (
          <ul className="flex flex-col gap-3 pb-2">
            {current.hits.map((hit) => {
              const author = projectCreator(source, hit.author, hit.authorId);
              return (
                <ProjectResult
                  key={hit.projectId}
                  hit={hit}
                  onOpen={() => props.onOpenProject({ id: hit.projectId, title: hit.title, icon: hit.iconUrl, external: hit.external })}
                  onOpenAuthor={author ? () => props.onOpenCreator(author) : undefined}
                  actions={control(hit)}
                  error={failed[keyOf(hit.projectId)]}
                />
              );
            })}
          </ul>
        )}

      </div>
      {allowed && lastPage > 1 && page <= lastPage && <SearchPagination page={page} total={lastPage} onChange={goToPage} />}
      {dialogs}
    </Page>
  );
}
