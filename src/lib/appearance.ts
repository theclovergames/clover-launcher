/** Les boutons et le fond de l’accueil ont chacun leur palette. */

export const ACCENTS = {
  emerald: { label: "Émeraude", color: "var(--emerald)" },
  diamond: { label: "Diamant", color: "var(--diamond)" },
  lapis: { label: "Lapis", color: "var(--lapis)" },
  amethyst: { label: "Améthyste", color: "var(--amethyst)" },
  cherry: { label: "Cerisier", color: "var(--cherry)" },
  copper: { label: "Cuivre", color: "var(--copper)" },
} as const;

export type Accent = keyof typeof ACCENTS;

/** Le haut du ciel sert aussi de couleur de repli derrière les textes blancs. */
export const SCENES = {
  forest: { label: "Forêt", color: "#31574e", horizon: "#a9d8b7", ridge: "#356864", shore: "#102e2a", sun: "#ffedb9" },
  lagoon: { label: "Lagon", color: "#265d70", horizon: "#93e2e4", ridge: "#27718b", shore: "#0c2e44", sun: "#fff1bd" },
  slate: { label: "Ardoise", color: "#414b5e", horizon: "#b1c9df", ridge: "#526484", shore: "#1a243a", sun: "#edf7ff" },
  iris: { label: "Iris", color: "#544978", horizon: "#e5b4db", ridge: "#725e9b", shore: "#221c42", sun: "#ffddd8" },
  berry: { label: "Baie", color: "#764562", horizon: "#ffa897", ridge: "#a35673", shore: "#371d36", sun: "#ffe6b5" },
  clay: { label: "Argile", color: "#79503d", horizon: "#ffcb81", ridge: "#a45940", shore: "#391e20", sun: "#fff4b8" },
} as const;

export type Scene = keyof typeof SCENES;

/** Animations réduites, par le système ou par le réglage du launcher (classe posée par `App`). */
export const reducedMotion = () => document.documentElement.classList.contains("reduce-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Valeur enregistrée inconnue (réglage d'une version plus récente) : celle par défaut. */
export const sceneOf = (value = ""): Scene => Object.prototype.hasOwnProperty.call(SCENES, value) ? value as Scene : "forest";
export const accent = (value: string | undefined): Accent => (value && value in ACCENTS ? (value as Accent) : "emerald");
