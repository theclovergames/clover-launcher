import type { InstanceEntry, InstanceKind } from "../types";
import type { CategoryGroup } from "./content-kinds";
import type { VersionFamily } from "./game-versions";
import { instanceType, loaderSummary } from "./instances.ts";
import { fold } from "./utils.ts";

const words = (query: string) => fold(query).trim().split(/\s+/).filter(Boolean);
const versionNumber = /^\d+\.\d+(?:\.\d+)?$/;

/** « 1.21 » inclut ses correctifs, mais « 1.21.1 » ne doit pas proposer la 1.21.11. */
export function matchesVersion(id: string, query: string) {
  if (!versionNumber.test(query)) return fold(id).includes(fold(query));
  if (query.split(".").length === 3) return id === query;
  return id === query || id.startsWith(query + ".") || id.startsWith(query + "-");
}

function matchesInstance(entry: InstanceEntry, terms: string[], family = "") {
  const text = fold([entry.name, family, entry.minecraft, instanceType(entry), loaderSummary(entry)].join(" "));
  return terms.every((term) => versionNumber.test(term)
    ? matchesVersion(entry.minecraft ?? "", term) || entry.loader === term
    : text.includes(term));
}

export type InstanceFilters = {
  query: string;
  type: InstanceKind | "all";
  state: "all" | "installed" | "missing" | "running" | "pinned";
  sort: "recent" | "name" | "version";
};

export function filterInstances(entries: InstanceEntry[], filters: InstanceFilters, running: string[]) {
  const terms = words(filters.query);
  return entries.filter((entry) => {
    if (filters.type !== "all" && instanceType(entry) !== filters.type) return false;
    if (filters.state === "installed" && !entry.installed) return false;
    if (filters.state === "missing" && entry.installed) return false;
    if (filters.state === "pinned" && !entry.pinned) return false;
    if (filters.state === "running" && !running.includes(entry.id)) return false;
    return matchesInstance(entry, terms);
  }).sort((a, b) => {
    const pinned = Number(!!b.pinned) - Number(!!a.pinned);
    if (pinned) return pinned;
    if (filters.sort === "name") return a.name.localeCompare(b.name, "fr", { numeric: true });
    if (filters.sort === "version") return (b.minecraft ?? "").localeCompare(a.minecraft ?? "", "en", { numeric: true });
    return (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0);
  });
}

export type VersionScope = "all" | "with" | "without";

/** Filtrer les versions avant de choisir l’instance au clic sur la carte. */
export function filterFamilies(families: VersionFamily[], entries: InstanceEntry[], query: string, scope: VersionScope) {
  const terms = words(query);
  const byVersion = new Map<string, InstanceEntry[]>();
  for (const entry of entries) {
    if (!entry.minecraft) continue;
    const group = byVersion.get(entry.minecraft) ?? [];
    group.push(entry);
    byVersion.set(entry.minecraft, group);
  }
  return families.flatMap((family) => {
    const members: InstanceEntry[] = [];
    const versions = family.versions.filter((id) => {
      const existing = byVersion.get(id) ?? [];
      if (existing.length) {
        if (scope === "without") return false;
        const matching = existing.filter((entry) => matchesInstance(entry, terms, family.id));
        members.push(...matching);
        return matching.length > 0;
      }
      return scope !== "with" && terms.every((word) => matchesVersion(id, word) || matchesVersion(family.id, word));
    });
    return versions.length ? [{ ...family, versions, members }] : [];
  });
}

export function filterCategories(groups: CategoryGroup[], query: string) {
  const terms = words(query);
  return groups.map((group) => ({
    ...group,
    items: group.items.filter(([id, label]) => {
      const text = fold([group.title, label, id].join(" "));
      return terms.every((word) => text.includes(word));
    }),
  })).filter((group) => group.items.length > 0);
}

export function toggleCategory(groups: CategoryGroup[], selected: string[], value: string) {
  if (selected.includes(value)) return selected.filter((item) => item !== value);
  const group = groups.find((group) => group.exclusive && group.items.some(([id]) => id === value));
  const others = group ? selected.filter((item) => !group.items.some(([id]) => id === item)) : selected;
  return [...others, value];
}
