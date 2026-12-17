/**
 * Navigation du launcher : une pile de pages. Le menu repart d'une pile neuve ; une sous-page ou un
 * lien d'un écran à l'autre s'empile, et « Retour » ramène exactement d'où l'on vient (la page d'une
 * instance et son onglet compris).
 */
import type { ContentKind } from "@/lib/content-kinds";
import { readerTitle, type ReaderTarget } from "./news.ts";
import type { ContentFolder, CreatorKind, CreatorRef, Tab } from "@/types";

/** Onglet de la page d'une instance. */
export type InstanceSection = "overview" | "mods" | ContentFolder | "settings";

/** Mod dont la page est ouverte, dans le catalogue Clover ou parmi les mods du joueur. */
export type OpenMod = { list: "catalogue" | "personal"; id: string };

/** Projet ouvert depuis Découvrir : son titre et son logo s'affichent avant que sa page arrive. */
export type OpenProject = { id: string; title: string; icon: string | null; kind?: ContentKind; external?: string | null };

export type Route =
  | { tab: Exclude<Tab, "instances" | "discover" | "messages" | "player" | "shop" | "news"> }
  | { tab: "instances"; instance?: string; section?: InstanceSection; mod?: OpenMod }
  /** `minecraft` filtre les modpacks par version. `page` est le numéro de la page de résultats. */
  | { tab: "discover"; kind: ContentKind; target?: string; world?: string; minecraft?: string; page?: number; creator?: CreatorRef; creatorTab?: CreatorKind; project?: OpenProject }
  /** `friend` : UUID de l'ami dont la conversation est ouverte ; `group` : identifiant du groupe ouvert. */
  | { tab: "messages"; friend?: string; group?: number }
  /** Profil d'un autre joueur, ouvert depuis le Classement, les Messages ou les amis. */
  | { tab: "player"; name: string }
  /** `article` : article ouvert, lu dans le launcher. */
  | { tab: "news"; article?: ReaderTarget }
  /** `category` : slug de la catégorie ouverte ; `product` : fiche ouverte, son nom pour le fil d'Ariane. */
  | { tab: "shop"; category?: string; product?: OpenProduct };

/** Produit de la boutique dont la fiche est ouverte. */
export type OpenProduct = { id: string; name: string };

/** Le profil d'un autre joueur nécessite aussi son pseudo. */
export type NavTab = Exclude<Tab, "player">;

export const route = (tab: NavTab): Route => (tab === "discover" ? { tab, kind: "mod" } : { tab } as Route);

function discoverList({ project: _project, creator: _creator, creatorTab: _creatorTab, ...list }: Extract<Route, { tab: "discover" }>): Route {
  return { ...list, target: list.target, world: list.world, minecraft: list.minecraft };
}

/** Page qui contient celle-ci (la liste au-dessus d'une fiche, l'instance au-dessus de son mod). */
export function parent(current: Route): Route | null {
  if (current.tab === "instances") {
    if (current.mod) return { tab: "instances", instance: current.instance, section: current.section };
    if (current.instance) return { tab: "instances" };
  }
  if (current.tab === "discover" && current.project) {
    const { project: _, ...page } = current;
    return current.creator ? page : discoverList(current);
  }
  if (current.tab === "discover" && current.creator) {
    return discoverList(current);
  }
  if (current.tab === "shop" && current.product) return { tab: "shop", category: current.category };
  if (current.tab === "news" && current.article) return { tab: "news" };
  return null;
}

/** Pile après « Retour » : la page d'avant, sinon celle qui contient la page ouverte. */
export function back(stack: Route[]): Route[] {
  if (stack.length > 1) return stack.slice(0, -1);
  const up = parent(stack[0]);
  return up ? [up] : stack;
}

export const canGoBack = (stack: Route[]) => stack.length > 1 || parent(stack[0]) !== null;

export type PanelTab = "console" | "settings";

const isPanel = (tab: Tab): tab is PanelTab => tab === "console" || tab === "settings";

/** Garder montés la page et les panneaux qui la recouvrent, avec leurs champs et leur défilement. */
export function splitPanels(stack: Route[]) {
  const panels: PanelTab[] = [];
  for (let i = stack.length - 1; i >= 0; i--) {
    const { tab } = stack[i];
    if (!isPanel(tab)) return { current: stack[i], panels };
    panels.unshift(tab);
  }
  return { current: route("home"), panels };
}

/** Un second clic sur le bouton de la barre de titre retrouve la page précédente. */
export function togglePanel(stack: Route[], tab: PanelTab): Route[] {
  const active = stack[stack.length - 1].tab;
  if (active === tab) return stack.length > 1 ? back(stack) : [route("home")];
  // Revenir au panneau juste en dessous évite de les empiler à chaque alternance.
  if (isPanel(active) && stack[stack.length - 2]?.tab === tab) return back(stack);
  return [...stack, route(tab)];
}

/** Noms affichés dans le fil d'Ariane. */
export type Names = {
  tab: (tab: Tab) => string;
  instance: (id: string) => string;
  section: (section: InstanceSection) => string;
  kind: (kind: ContentKind) => string;
  mod: (mod: OpenMod) => string;
  /** Pseudo d'un ami, par son UUID. */
  friend: (uuid: string) => string;
  /** Nom d'un groupe d'amis, par son identifiant. */
  group: (id: number) => string;
};

/** Maillon du fil d'Ariane : son nom, et la page qu'il ouvre (absente pour la page ouverte). */
export type Crumb = { label: string; to?: Route };

/**
 * Chemin de la page dans le launcher : Instances › Survie 1.21 › Shaders, Découvrir › Mods › Sodium,
 * Messages › Kanname. Une conversation n'a pas de page parente : la liste reste à côté d'elle. Le
 * profil d'un joueur porte son pseudo seul : « Retour » ramène là d'où il a été ouvert.
 */
export function trail(current: Route, names: Names): Crumb[] {
  const crumbs: Crumb[] = [];
  if (current.tab === "instances") {
    crumbs.push({ label: names.tab("instances"), to: { tab: "instances" } });
    if (current.instance) {
      crumbs.push({ label: names.instance(current.instance), to: { tab: "instances", instance: current.instance } });
      if (current.section && current.section !== "overview") crumbs.push({ label: names.section(current.section), to: { tab: "instances", instance: current.instance, section: current.section } });
      if (current.mod) crumbs.push({ label: names.mod(current.mod) });
    }
  } else if (current.tab === "discover") {
    const list = discoverList(current);
    crumbs.push({ label: names.tab("discover"), to: list });
    if (current.creator) {
      crumbs.push({ label: current.creator.name, to: current.project ? parent(current) ?? undefined : undefined });
    } else {
      crumbs.push({ label: names.kind(current.kind), to: list });
    }
    if (current.project) crumbs.push({ label: current.project.title });
  } else if (current.tab === "messages") {
    crumbs.push({ label: names.tab("messages"), to: { tab: "messages" } });
    if (current.friend) crumbs.push({ label: names.friend(current.friend) });
    else if (current.group !== undefined) crumbs.push({ label: names.group(current.group) });
  } else if (current.tab === "player") {
    crumbs.push({ label: current.name });
  } else if (current.tab === "shop") {
    crumbs.push({ label: names.tab("shop"), to: { tab: "shop", category: current.category } });
    if (current.product) crumbs.push({ label: current.product.name });
  } else if (current.tab === "news") {
    crumbs.push({ label: names.tab("news"), to: { tab: "news" } });
    if (current.article) crumbs.push({ label: readerTitle(current.article) });
  } else {
    crumbs.push({ label: names.tab(current.tab) });
  }
  // Le dernier maillon est la page ouverte : il n'ouvre rien.
  const last = crumbs[crumbs.length - 1];
  crumbs[crumbs.length - 1] = { label: last.label };
  return crumbs;
}

/** Maillon du fil d'Ariane : dépile jusqu'à cette page si elle est dans la pile, sinon remplace la page ouverte. */
export function openFromCrumb(stack: Route[], target: Route): Route[] {
  const wanted = JSON.stringify(target);
  const index = stack.map((page) => JSON.stringify(page)).lastIndexOf(wanted);
  return index >= 0 ? stack.slice(0, index + 1) : [...stack.slice(0, -1), target];
}
