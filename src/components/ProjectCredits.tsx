import { ChevronRight, UserRound, UsersRound } from "lucide-react";

import { ModIcon } from "@/components/ModIcon";
import { projectCreator } from "@/lib/creators";
import type { CreatorRef, CreatorSource, ModrinthProject, ProjectMember } from "@/types";

type Props = {
  page: ModrinthProject;
  source: CreatorSource;
  onOpen?: (creator: CreatorRef) => void;
  className: string;
};

export function ProjectCredits({ page, source, onOpen, className }: Props) {
  const organization: CreatorRef | null = page.organization && source === "modrinth" ? {
    id: page.organization.id,
    name: page.organization.name,
    avatarUrl: page.organization.iconUrl,
    source,
    organization: true,
  } : null;
  const members: ProjectMember[] = page.members?.length
    ? page.members
    : page.author && page.author !== organization?.name
      ? [{ id: page.authorId ?? null, name: page.author, avatarUrl: null, role: null }]
      : [];
  if (!organization && members.length === 0) return null;

  return (
    <section className={className} aria-label="Équipe du projet">
      <h2 className="mb-3 font-display text-lg">Équipe</h2>
      {organization && (
        <CreditRow name={organization.name} avatarUrl={organization.avatarUrl} role="Organisation" organization onOpen={onOpen && (() => onOpen(organization))} />
      )}
      {members.length > 0 && (
        <ul aria-label="Contributeurs" tabIndex={members.length > 5 ? 0 : undefined} className="mt-1 flex max-h-72 flex-col gap-1 overflow-y-auto overscroll-contain focus-visible:-outline-offset-2">
          {members.map(({ id, name, avatarUrl, role }) => {
            const creator = projectCreator(source, name, id);
            return (
              <li key={id ?? name}>
                <CreditRow name={name} avatarUrl={avatarUrl} role={role} onOpen={onOpen && creator ? () => onOpen({ ...creator, avatarUrl }) : undefined} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function CreditRow({ name, avatarUrl, role, organization = false, onOpen }: {
  name: string;
  avatarUrl?: string | null;
  role?: string | null;
  organization?: boolean;
  onOpen?: () => void;
}) {
  const Icon = organization ? UsersRound : UserRound;
  const content = (
    <>
      <ModIcon key={avatarUrl} src={avatarUrl ?? null} fallback={<Icon className="size-4 text-muted-foreground" />} className="size-9" />
      <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
        <span className="max-w-full truncate text-[13px] font-semibold">{name}</span>
        {role && <span className="max-w-full truncate text-xs text-muted-foreground">{role}</span>}
      </span>
    </>
  );
  const row = "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left";
  return onOpen ? (
    <button type="button" onClick={onOpen} className={`${row} hover:bg-white/5 hover:text-primary focus-visible:-outline-offset-2`}>
      {content}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  ) : <div className={row}>{content}</div>;
}
