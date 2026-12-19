import { UserRound, UsersRound } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/EmptyState";
import { ModIcon } from "@/components/ModIcon";
import { Page } from "@/components/Page";
import { ProjectResult } from "@/components/ProjectResult";
import { Tabs, type TabItem } from "@/components/Tabs";
import { secondaryButton } from "@/lib/buttons";
import { CREATOR_KINDS } from "@/lib/creators";
import type { CreatorKind, CreatorProject, CreatorRef } from "@/types";

export type CreatorCatalog = { projects: CreatorProject[] } | { error: string };
type Filter = CreatorKind | "all";

export function CreatorScreen({ creator, catalog, filter, onFilter, onOpen, onRetry }: {
  creator: CreatorRef;
  catalog: CreatorCatalog | null;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  onOpen: (project: CreatorProject, kind: CreatorKind) => void;
  onRetry: () => void;
}) {
  const projects = catalog && "projects" in catalog ? catalog.projects : [];
  const tabs: TabItem<Filter>[] = [{ id: "all", label: "Tous", count: projects.length }];
  for (const id of Object.keys(CREATOR_KINDS) as CreatorKind[]) {
    const count = projects.filter((project) => project.kinds.includes(id)).length;
    if (count > 0) tabs.push({ id, label: CREATOR_KINDS[id], count });
  }
  const active = tabs.some((item) => item.id === filter) ? filter : "all";
  const shown = active === "all" ? projects : projects.filter((project) => project.kinds.includes(active));
  const source = creator.source === "modrinth" ? "Modrinth" : "CurseForge";
  const Icon = creator.organization ? UsersRound : UserRound;

  return (
    <Page
      title={<span className="flex items-center gap-3"><ModIcon key={creator.id} src={creator.avatarUrl ?? null} fallback={<Icon className="size-5 text-muted-foreground" />} />{creator.name}</span>}
      subtitle={creator.organization ? `Organisation · ${source}` : source}
      fixed
    >
      {catalog === null ? (
        <p className="mt-8 flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
          <Spinner className="size-4" aria-hidden /> Chargement des projets…
        </p>
      ) : "error" in catalog ? (
        <div className="mt-8 flex flex-col items-center gap-3 text-center">
          <p role="alert" className="text-sm text-error">Impossible de charger les projets. {catalog.error}</p>
          <button type="button" onClick={onRetry} className={secondaryButton}>Réessayer</button>
        </div>
      ) : projects.length === 0 ? (
        <EmptyState className="mt-5" title="Aucun projet public dans les catégories de Découvrir" />
      ) : (
        <>
          <Tabs className="mt-5" label="Types de projets du créateur" items={tabs} value={active} onChange={onFilter} />
          <div className="mt-5 -mx-2 min-h-0 flex-1 overflow-y-auto px-2">
            <ul className="flex flex-col gap-3 pb-2">
              {shown.map((project) => (
                <ProjectResult
                  key={project.hit.projectId}
                  hit={project.hit}
                  types={project.kinds.map((kind) => CREATOR_KINDS[kind]).join(" · ")}
                  onOpen={() => onOpen(project, active === "all" ? project.kinds[0] : active)}
                />
              ))}
            </ul>
          </div>
        </>
      )}
    </Page>
  );
}
