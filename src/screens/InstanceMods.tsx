import { Clover, Puzzle, Copy, FileUp, Plus, RefreshCw, RotateCcw, ShieldAlert, Trash2 } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { SectionTitle } from "@/components/Page";
import { EmptyState } from "@/components/EmptyState";
import { ModIcon } from "@/components/ModIcon";
import { SearchField } from "@/components/SearchField";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { primaryButton, secondaryButton } from "@/lib/buttons";
import { filterMods, formatModList, hasModUpdate, MOD_FILTERS, modState, type ModFilter } from "@/lib/mod-list";
import type { OpenMod } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { type Confirmation, ConfirmDialog } from "@/screens/Dialogs";
import { ModPage } from "@/screens/ModPage";
import type { CreatorRef, ModCategory, ModDependencyIssue, ModInfo, ModrinthProject, PersonalMod } from "@/types";

const CATEGORIES: { id: ModCategory; title: string; hint: string }[] = [
  { id: "performance", title: "Performance", hint: "Plus d'images par seconde, moins de mémoire. Activés par défaut." },
  { id: "visual", title: "Visuel", hint: "Shaders et rendu. Plus exigeants pour ta carte graphique." },
  { id: "comfort", title: "Confort", hint: "Petites aides d'interface, sans avantage en combat." },
];

/** Ce que font les interrupteurs et les boutons, dans la liste comme sur la page d'un mod. */
type Actions = {
  minecraftVersion: string;
  onToggle: (id: string, enabled: boolean) => void;
  onTogglePersonal: (id: string, enabled: boolean) => void;
  onUpdatePersonal: (id: string) => Promise<void>;
  onRollbackPersonal: (id: string) => Promise<void>;
  onRemovePersonal: (id: string) => void;
};

type Props = Actions & {
  /** Catalogue vérifié par Clover Games : seulement pour l'instance Clover Games. */
  catalogue?: ModInfo[] | null;
  loader: string;
  onNotice: (message: string) => void;
  onRestoreRecommended?: () => void;
  onRepairDependency: (issue: ModDependencyIssue) => Promise<void>;
  /** Mods ajoutés par le joueur ; `null` pendant leur lecture. */
  personal: PersonalMod[] | null;
  /** Message de la lecture qui a échoué (`personal` reste `null`), et de quoi la relancer. */
  error?: string | null;
  onRetry?: () => void;
  onAddFiles: (files: File[]) => void;
  /** Met à jour d'un coup les mods qui ont une version à installer. */
  onUpdateAll: () => Promise<void>;
  /** Ouvre Découvrir › Mods pour cette instance. */
  onAdd: () => void;
  onOpen: (mod: OpenMod) => void;
};

function statusText(mod: PersonalMod, minecraftVersion: string) {
  switch (mod.status.kind) {
    case "ok":
      return mod.newer && `Version ${mod.newer} disponible.`;
    case "update":
      return `Prévu pour Minecraft ${mod.status.builtFor}. Une version pour ${minecraftVersion} existe : ${mod.status.version}.`;
    case "outdated":
      return `Prévu pour Minecraft ${mod.status.builtFor} : il ne se chargera pas en ${minecraftVersion}.`;
    case "loader":
      return `Fait pour ${mod.status.loader} : il ne se chargera pas sur cette instance.`;
  }
}

const removal = (mod: PersonalMod, onRemove: (id: string) => void): Confirmation => ({
  title: `Supprimer ${mod.name} ?`,
  description: "Le fichier du mod ira dans la corbeille. Tu pourras l'en sortir, ou le réinstaller depuis Découvrir.",
  detail: mod.filename,
  confirm: "Supprimer",
  onConfirm: () => onRemove(mod.id),
});

function rollbackConfirmation(mod: PersonalMod, restore: (id: string) => void): Confirmation {
  return {
    title: `Revenir à la version précédente de ${mod.name} ?`,
    description: "Clover remettra le fichier conservé avant la dernière mise à jour. Le changement s’appliquera au prochain lancement de Minecraft.",
    confirm: "Revenir à la version précédente",
    action: "restore",
    onConfirm: () => restore(mod.id),
  };
}

/**
 * Onglet Mods de la page d'une instance : le catalogue Clover (instance Clover Games), puis les mods
 * ajoutés par le joueur. Tout s'applique au prochain lancement.
 */
export function InstanceMods(props: Props) {
  const { catalogue, personal, onRestoreRecommended } = props;
  const [asking, setAsking] = useState<Confirmation | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ModFilter>("all");
  const filtered = Boolean(query.trim()) || filter !== "all";
  const curated = filterMods(catalogue ?? [], query, filter);
  const added = filterMods(personal ?? [], query, filter);
  const count = curated.length + added.length;
  const complete = personal !== null && catalogue !== null && !props.error;
  const askRestore = () => {
    if (!onRestoreRecommended) return;
    setAsking({
      title: "Reprendre les mods recommandés ?",
      description: "Cette instance suivra la sélection de Clover Games à chaque mise à jour du catalogue. Tes mods personnels garderont leurs réglages.",
      confirm: "Reprendre la sélection",
      action: "restore",
      onConfirm: onRestoreRecommended,
    });
  };
  const copy = async () => {
    try {
      const game = [props.minecraftVersion && `Minecraft ${props.minecraftVersion}`, props.loader].filter(Boolean).join(" · ");
      await navigator.clipboard.writeText(formatModList(game, curated, added));
      props.onNotice("Liste des mods copiée.");
    } catch {
      props.onNotice("La liste des mods n’a pas pu être copiée.");
    }
  };
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField label="Rechercher un mod dans l’instance" placeholder="Nom du mod ou fichier .jar…" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-44 flex-1" />
        <Select value={filter} onValueChange={(value) => setFilter(value as ModFilter)}>
          <SelectTrigger aria-label="Filtrer les mods par état" className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(MOD_FILTERS).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <button type="button" className={secondaryButton} disabled={!complete || count === 0} title="Copier les mods affichés avec leur version et leur état" onClick={() => void copy()}>
          <Copy className="size-4" aria-hidden />{filtered ? "Copier les résultats" : "Copier la liste"}
        </button>
      </div>
      {filtered && (
        <div className="flex items-center gap-3 text-[13px]">
          <span role="status">{complete && count === 0 ? "Aucun mod ne correspond." : `${count} mod${count > 1 ? "s" : ""} affiché${count > 1 ? "s" : ""}`}</span>
          <button type="button" className="text-primary underline" onClick={() => { setQuery(""); setFilter("all"); }}>Effacer les filtres</button>
        </div>
      )}
      <DependencyWarnings mods={personal ?? []} onRepair={props.onRepairDependency} />
      {catalogue === null && <p role="status" className="text-sm text-muted-foreground">Catalogue Clover indisponible.</p>}
      {catalogue && (!filtered || curated.length > 0) && (
        <Catalogue {...props} catalogue={catalogue} visible={curated} onRestore={onRestoreRecommended && askRestore} />
      )}
      {(!filtered || added.length > 0 || !personal || props.error) && (
        <Personal {...props} visible={added} onAsk={setAsking} titled={catalogue !== undefined} />
      )}
      <p className="text-xs text-muted-foreground">Les changements s'appliquent au prochain lancement.</p>
      <ConfirmDialog ask={asking} onClose={() => setAsking(null)} />
    </div>
  );
}

const DEPENDENCY_REASON: Record<ModDependencyIssue["reason"], string> = {
  missing: "Dépendance manquante",
  disabled: "Dépendance désactivée",
  incompatible: "Fichier incompatible avec cette instance",
  differentVersion: "Version requise absente",
};

function DependencyWarnings({ mods, onRepair }: { mods: PersonalMod[]; onRepair: (issue: ModDependencyIssue) => Promise<void> }) {
  const [pending, setPending] = useState<string | null>(null);
  const affected = mods.filter((mod) => mod.enabled && mod.dependencyIssues?.length);
  if (!affected.length) return null;

  const repair = async (issue: ModDependencyIssue, key: string) => {
    setPending(key);
    try {
      await onRepair(issue);
    } finally {
      setPending(null);
    }
  };
  return (
    <section aria-labelledby="dependency-warnings" className="rounded-lg border border-accent/30 bg-accent/8 px-4 py-3">
      <h2 id="dependency-warnings" className="flex items-center gap-2 text-sm font-bold">
        <ShieldAlert className="size-4 text-accent" aria-hidden />
        Dépendances à vérifier avant de jouer
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">Modrinth indique que ces mods ont besoin d’autres mods pour démarrer.</p>
      <ul className="mt-2 divide-y divide-border">
        {affected.flatMap((mod) => (mod.dependencyIssues ?? []).map((issue) => {
          const key = `${mod.id}/${issue.projectId}/${issue.versionId ?? ""}`;
          const label = issue.action?.kind === "install" ? "Installer" : "Activer";
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0 flex-1 text-[13px]">
                <p className="break-words"><strong>{mod.name}</strong> a besoin de <strong>{issue.name}</strong></p>
                <p className="text-xs text-muted-foreground">{DEPENDENCY_REASON[issue.reason]}</p>
              </div>
              {issue.action && (
                <button type="button" className={secondaryButton} disabled={pending !== null} onClick={() => void repair(issue, key)} aria-label={`${label} ${issue.name} pour ${mod.name}`}>
                  {pending === key ? "En cours…" : label}
                </button>
              )}
            </li>
          );
        }))}
      </ul>
    </section>
  );
}

/** Fond d'une carte de mod : bouton qui ouvre sa page, ou simple fond s'il n'en a pas. */
function CardBack({ name, onOpen, className }: { name: string; onOpen?: () => void; className?: string }) {
  const base = cn("absolute inset-0 panel", className);
  return onOpen ? (
    <button type="button" onClick={onOpen} aria-label={`Ouvrir la page de ${name}`} className={cn(base, "transition-colors hover:border-primary/60 hover:bg-card-hover")} />
  ) : (
    <span aria-hidden className={base} />
  );
}

function Catalogue({ catalogue, visible, minecraftVersion, onToggle, onOpen, onRestore }: Props & { catalogue: ModInfo[]; visible: ModInfo[]; onRestore?: () => void }) {
  const on = catalogue.filter((mod) => mod.enabled && mod.available).length;
  return (
    <section aria-labelledby="mods-catalogue" className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <SectionTitle id="mods-catalogue" icon={Clover}>Catalogue Clover</SectionTitle>
          <p className="text-xs text-muted-foreground">
            {on} activé{on > 1 ? "s" : ""} · vérifiés par l'équipe Clover Games, mis à jour avec le serveur
          </p>
        </div>
        {onRestore && (
          <button type="button" className={secondaryButton} onClick={onRestore}>
            <RotateCcw className="size-4" aria-hidden />Reprendre les mods recommandés
          </button>
        )}
      </div>
      {visible.filter((mod) => mod.category === "client").map((mod) => (
        <div key={mod.id} className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 panel px-4 py-3">
          <strong className="text-sm">{mod.name}</strong>
          <span className="text-xs text-muted-foreground">{mod.version}</span>
          <span className="ml-auto text-xs text-primary">Inclus à chaque lancement</span>
        </div>
      ))}
      {CATEGORIES.map((category) => {
        const items = visible.filter((mod) => mod.category === category.id);
        if (items.length === 0) return null;
        return (
          <section key={category.id} aria-labelledby={`mods-${category.id}`} className="mt-4 flex flex-col gap-3">
            <div className="flex items-baseline gap-3">
              <h3 id={`mods-${category.id}`} className="text-sm font-semibold">
                {category.title}
              </h3>
              <p className="text-xs text-muted-foreground">{category.hint}</p>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-2.5">
              {items.map((mod) => (
                <li key={mod.id} className={cn("relative flex gap-4 px-4 py-3.5", !mod.available && "opacity-55")}>
                  <CardBack name={mod.name} onOpen={() => onOpen({ list: "catalogue", id: mod.id })} />
                  <div className="pointer-events-none relative flex min-w-0 flex-1 gap-4">
                    <ModIcon src={mod.icon} />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <label htmlFor={`mod-${mod.id}`} className="text-sm font-semibold">
                        {mod.name}
                      </label>
                      <p className="text-xs leading-snug text-muted-foreground">{mod.available ? mod.description : `Pas encore disponible pour Minecraft ${minecraftVersion}.`}</p>
                      {mod.available && mod.version && <p className="truncate font-pixel text-[10px] text-muted-foreground">{mod.version}</p>}
                    </div>
                  </div>
                  <Switch id={`mod-${mod.id}`} aria-label={mod.name} className="relative mt-0.5" checked={mod.available && mod.enabled} disabled={!mod.available} onCheckedChange={(checked) => onToggle(mod.id, checked)} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

function Personal({ personal, visible, error, onRetry, minecraftVersion, onTogglePersonal, onUpdatePersonal, onRollbackPersonal, onRemovePersonal, onAddFiles, onUpdateAll, onAdd, onOpen, onAsk, titled }: Props & { visible: PersonalMod[]; onAsk: (ask: Confirmation) => void; titled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [updating, setUpdating] = useState(false);
  const list = personal ?? [];
  const blocked = list.filter((mod) => modState(mod) === "unavailable").length;
  const updates = list.filter(hasModUpdate).length;
  const change = async (action: () => Promise<void>) => {
    setUpdating(true);
    try {
      await action();
    } finally {
      setUpdating(false);
    }
  };

  return (
    <section
      aria-labelledby="mods-personal"
      className="flex flex-col"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const files = [...event.dataTransfer.files].filter((file) => file.name.toLowerCase().endsWith(".jar"));
        if (files.length > 0) onAddFiles(files);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <SectionTitle id="mods-personal" icon={Puzzle}>{titled ? "Tes mods" : "Mods"}</SectionTitle>
          <p className="text-xs text-muted-foreground">
            {list.length} mod{list.length > 1 ? "s" : ""}
            {blocked > 0 && ` · ${blocked} ne peu${blocked > 1 ? "vent" : "t"} pas être chargé${blocked > 1 ? "s" : ""} en ${minecraftVersion}`}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          {updates > 0 && updates === visible.filter(hasModUpdate).length && (
            <button
              type="button"
              title="Mettre à jour tous les mods personnels de cette instance"
              disabled={updating}
              onClick={() => void change(onUpdateAll)}
              className={secondaryButton}
            >
              <RefreshCw className={cn("size-4", updating && "motion-safe:animate-spin")} aria-hidden />
              {updating ? "Mise à jour…" : `Tout mettre à jour (${updates})`}
            </button>
          )}
          <button type="button" onClick={() => input.current?.click()} className={secondaryButton}>
            <FileUp className="size-4" aria-hidden />
            Ajouter un fichier .jar
          </button>
          <button type="button" onClick={onAdd} className={primaryButton}>
            <Plus className="size-4" aria-hidden />
            Ajouter des mods
          </button>
        </div>
        <input
          ref={input}
          type="file"
          accept=".jar"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length > 0) onAddFiles(files);
            event.target.value = "";
          }}
        />
      </div>

      <div className="mt-4 flex items-start gap-3 rounded-lg border border-accent/30 bg-accent/8 px-4 py-3 text-[13px] leading-relaxed">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <p>Ces mods viennent de toi : ils ne sont pas vérifiés par l'équipe Clover Games. Les mods de triche sont interdits sur le serveur et repérés par l'anticheat.</p>
      </div>

      {error && (
        <div role="alert" className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-error/30 bg-error/8 px-4 py-3 text-[13px] text-error">
          <p>{error}</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className={secondaryButton}>
              <RefreshCw className="size-4" aria-hidden />
              Réessayer
            </button>
          )}
        </div>
      )}
      {personal === null ? (
        !error && (
          <p role="status" className="mt-4 text-[13px] text-muted-foreground">
            Lecture de tes mods…
          </p>
        )
      ) : list.length === 0 ? (
        <EmptyState
          className={cn("mt-4", dragging && "border-accent bg-accent/5")}
          title="Aucun mod ajouté"
          hint="Ajoute-en depuis Découvrir, ou glisse des fichiers .jar ici."
        />
      ) : visible.length > 0 && (
        <ul className={cn("mt-4 flex flex-col gap-2 rounded-lg", dragging && "outline-2 outline-offset-4 outline-accent outline-dashed")}>
          {visible.map((mod) => {
            const text = statusText(mod, minecraftVersion);
            const state = modState(mod);
            return (
              <li key={mod.id} className="relative flex items-center gap-4 px-4 py-3">
                <CardBack name={mod.name} onOpen={mod.projectId ? () => onOpen({ list: "personal", id: mod.id }) : undefined} className={cn(state === "unavailable" && "bg-background")} />
                <Switch className="relative" id={`personal-${mod.id}`} aria-label={mod.name} checked={state === "enabled"} disabled={state === "unavailable"} onCheckedChange={(checked) => onTogglePersonal(mod.id, checked)} />
                <ModIcon src={mod.icon} className={cn("pointer-events-none relative", state === "unavailable" && "opacity-60")} />
                <div className={cn("relative flex min-w-0 flex-1 flex-col gap-0.5", mod.projectId && "pointer-events-none")}>
                  <label htmlFor={`personal-${mod.id}`} className={cn("flex items-baseline gap-2 text-sm font-semibold", state === "unavailable" && "text-muted-foreground")}>
                    {mod.name}
                    {mod.version && <span className="truncate font-pixel text-[10px] font-normal text-muted-foreground">{mod.version}</span>}
                  </label>
                  {text && <p className={cn("text-xs leading-snug", hasModUpdate(mod) ? "text-accent" : "text-error")}>{text}</p>}
                  <p className="truncate text-[11px] text-muted-foreground">{mod.source ?? mod.filename}</p>
                </div>
                {hasModUpdate(mod) && (
                  <button type="button" disabled={updating} onClick={() => void change(() => onUpdatePersonal(mod.id))} className={cn(secondaryButton, "relative")}>
                    <RefreshCw className="size-4" aria-hidden />
                    Mettre à jour
                  </button>
                )}
                {mod.canRollback && (
                  <button
                    type="button"
                    disabled={updating}
                    aria-label={`Revenir à la version précédente de ${mod.name}`}
                    title="Revenir à la version précédente"
                    onClick={() => onAsk(rollbackConfirmation(mod, (id) => void change(() => onRollbackPersonal(id))))}
                    className={cn(secondaryButton, "relative w-9 px-0")}
                  >
                    <RotateCcw className="size-4" aria-hidden />
                  </button>
                )}
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => onAsk(removal(mod, onRemovePersonal))}
                  aria-label={`Supprimer ${mod.name}`}
                  title="Supprimer"
                  className="relative grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-error"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Page d'un mod de l'instance : sa page Modrinth, avec son interrupteur et ses boutons. */
export function ModDetail({
  open,
  catalogue,
  personal,
  minecraftVersion,
  onToggle,
  onTogglePersonal,
  onUpdatePersonal,
  onRollbackPersonal,
  onRemovePersonal,
  onRemoved,
  load,
  onOpenLink,
  onOpenCreator,
}: Actions & {
  open: OpenMod;
  catalogue?: ModInfo[];
  personal: PersonalMod[] | null;
  /** Le mod supprimé n'a plus de page : on revient à la liste. */
  onRemoved: () => void;
  load: (project: string) => Promise<ModrinthProject>;
  onOpenLink: (url: string) => void;
  onOpenCreator: (creator: CreatorRef) => void;
}) {
  const [asking, setAsking] = useState<Confirmation | null>(null);
  const [restoring, setRestoring] = useState(false);
  if (open.list === "catalogue") {
    const mod = catalogue?.find((other) => other.id === open.id);
    if (!mod || mod.category === "client") return null;
    return (
      <ModPage
        project={mod.id}
        name={mod.name}
        icon={mod.icon}
        version={mod.available ? mod.version : null}
        summary={mod.description}
        notice={!mod.available && <Notice tone="error">Pas encore disponible pour Minecraft {minecraftVersion}.</Notice>}
        actions={<PageSwitch id={mod.id} on={mod.available && mod.enabled} disabled={!mod.available} onChange={(checked) => onToggle(mod.id, checked)} />}
        load={load}
        onOpenLink={onOpenLink}
        onOpenCreator={onOpenCreator}
      />
    );
  }

  const mod = personal?.find((other) => other.id === open.id);
  if (!mod?.projectId) return null;
  const text = statusText(mod, minecraftVersion);
  const state = modState(mod);
  return (
    <>
      <ModPage
        project={mod.projectId}
        name={mod.name}
        icon={mod.icon}
        version={mod.version}
        notice={text && <Notice tone={hasModUpdate(mod) ? "accent" : "error"}>{text}</Notice>}
        actions={
          <>
            {hasModUpdate(mod) && (
              <button type="button" disabled={restoring} onClick={() => void onUpdatePersonal(mod.id)} className={secondaryButton}>
                <RefreshCw className="size-4" aria-hidden />
                Mettre à jour
              </button>
            )}
            {mod.canRollback && (
              <button type="button" disabled={restoring} className={secondaryButton} onClick={() => setAsking(rollbackConfirmation(mod, (id) => {
                setRestoring(true);
                void onRollbackPersonal(id).finally(() => setRestoring(false));
              }))}>
                <RotateCcw className="size-4" aria-hidden />
                Version précédente
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setAsking(
                  removal(mod, (id) => {
                    onRemovePersonal(id);
                    onRemoved();
                  }),
                )
              }
              className={cn(secondaryButton, "hover:text-error")}
            >
              <Trash2 className="size-4" aria-hidden />
              Supprimer
            </button>
            <PageSwitch id={mod.id} on={state === "enabled"} disabled={state === "unavailable"} onChange={(checked) => onTogglePersonal(mod.id, checked)} />
          </>
        }
        load={load}
        onOpenLink={onOpenLink}
        onOpenCreator={onOpenCreator}
      />
      <ConfirmDialog ask={asking} onClose={() => setAsking(null)} />
    </>
  );
}

function PageSwitch({ id, on, disabled, onChange }: { id: string; on: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label htmlFor={`page-${id}`} className="ml-2 flex items-center gap-2.5 py-2 pr-3 text-[13px] font-semibold">
      {on ? "Activé" : "Désactivé"}
      <Switch id={`page-${id}`} checked={on} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

function Notice({ tone, children }: { tone: "accent" | "error"; children: ReactNode }) {
  return <p className={cn("mt-5 rounded-lg border px-4 py-3 text-[13px] leading-relaxed", tone === "accent" ? "border-accent/30 bg-accent/8 text-accent" : "border-error/30 bg-error/8 text-error")}>{children}</p>;
}
