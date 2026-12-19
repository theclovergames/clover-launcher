import type { ChangelogItem, MinecraftNewsItem, NewsItem, NewsPage } from "../types.ts";
import { fold } from "./utils.ts";

export type NewsSource = "clover" | "changelog" | "minecraft";
export type NewsFilter = "all" | "clover" | "minecraft";
export type NewsEntry =
  | { source: "clover"; key: string; date: string; item: NewsItem }
  | { source: "changelog"; key: string; date: string; item: ChangelogItem }
  | { source: "minecraft"; key: string; date: string; item: MinecraftNewsItem };

/** Article à lire dans le launcher : blog, changelog de Clover Games ou note de version Minecraft. */
export type ReaderTarget =
  | { source: "clover"; slug: string; title: string; category: string | null; publishedAt: string; url: string }
  | { source: "changelog"; item: ChangelogItem }
  | { source: "minecraft"; item: MinecraftNewsItem };

/** Titre connu avant que l'article arrive. */
export const readerTitle = (target: ReaderTarget) => (target.source === "clover" ? target.title : target.item.title);

const CHANGELOG_LABELS = { launcher: "Launcher", site: "Site Web", minecraft: "Serveur Minecraft" };
const KIND_LABELS: Record<string, string> = { release: "Nouvelle version", snapshot: "Snapshot", news: "Annonce" };

export function changelogLabel(item: ChangelogItem): string {
  return `${CHANGELOG_LABELS[item.category]}${item.version ? ` · ${item.version}` : ""}`;
}

/** Une seule chronologie ; une source indisponible ou une date illisible n'efface pas les autres. */
export function newsEntries(page: NewsPage | null, filter: NewsFilter, query = ""): NewsEntry[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const entries: NewsEntry[] = [
    ...(page?.blog ?? []).map((item): NewsEntry => ({ source: "clover", key: `clover:${item.url}`, date: item.publishedAt, item })),
    ...(page?.changelog ?? []).map((item): NewsEntry => ({ source: "changelog", key: `changelog:${item.slug}`, date: item.publishedAt, item })),
    ...(page?.minecraft?.items ?? []).map((item): NewsEntry => ({ source: "minecraft", key: `minecraft:${item.id}`, date: item.publishedAt, item })),
  ];
  return entries
    .filter((entry) => {
      const group = entry.source === "minecraft" ? "minecraft" : "clover";
      if ((filter !== "all" && group !== filter) || !Number.isFinite(Date.parse(entry.date))) return false;
      if (!terms.length) return true;
      const source = group === "minecraft" ? "Minecraft" : "Clover Games";
      const text = fold([source, newsLabel(entry), entry.item.title, newsSummary(entry)].join(" "));
      return terms.every((term) => text.includes(term));
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

export function newsLabel(entry: NewsEntry) {
  if (entry.source === "changelog") return `Changelog · ${changelogLabel(entry.item)}`;
  if (entry.source === "minecraft") return KIND_LABELS[entry.item.kind] ?? "Annonce";
  return entry.item.category || "Blog";
}

export function newsSummary(entry: NewsEntry) {
  return entry.source === "minecraft" ? entry.item.summary : entry.item.excerpt;
}

export function readerTarget(entry: NewsEntry): ReaderTarget | null {
  if (entry.source === "changelog") return { source: "changelog", item: entry.item };
  if (entry.source === "minecraft") return entry.item.readable ? { source: "minecraft", item: entry.item } : null;
  const { slug, title, category, publishedAt, url } = entry.item;
  return slug ? { source: "clover", slug, title, category: category ?? null, publishedAt, url } : null;
}

export function readerKey(target: ReaderTarget) {
  if (target.source === "clover") return `clover:${target.slug}`;
  if (target.source === "changelog") return `changelog:${target.item.slug}`;
  return `minecraft:${target.item.id}`;
}

/** Même rubrique que la publication ouverte, en privilégiant son format de lecture. */
export function relatedNews(page: NewsPage | null, current: ReaderTarget) {
  const group = current.source === "minecraft" ? "minecraft" : "clover";
  const entries = newsEntries(page, group);
  const seen = new Set([readerKey(current)]);
  const links: { key: string; entry: NewsEntry; target: ReaderTarget }[] = [];
  for (const entry of entries.sort((a, b) => Number(b.source === current.source) - Number(a.source === current.source))) {
    const target = readerTarget(entry);
    if (!target) continue;
    const key = readerKey(target);
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ key, entry, target });
    if (links.length === 3) break;
  }
  return links;
}
