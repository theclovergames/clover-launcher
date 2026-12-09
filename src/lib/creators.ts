import type { CreatorKind, CreatorRef, CreatorSource } from "@/types";

export const CREATOR_KINDS: Record<CreatorKind, string> = {
  modpack: "Modpacks",
  mod: "Mods",
  datapack: "Datapacks",
  resourcepack: "Packs de ressources",
  shader: "Shaders",
  world: "Mondes",
};

export function projectCreator(source: CreatorSource, author?: string | null, authorId?: string | null): CreatorRef | null {
  const name = author?.trim();
  const id = authorId?.trim() || (source === "modrinth" ? name : undefined);
  return name && id ? { source, id, name } : null;
}
