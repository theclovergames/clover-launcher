/**
 * Règles du chat entre amis, montrées avant la première conversation, au launcher comme en jeu
 * (`Terms` et `CloverMenu.RULES` du mod, mêmes textes). L'accord est gardé par compte dans
 * `terms.json` : accepté d'un côté, il ne se redemande pas de l'autre.
 */

/** À monter avec `Terms.CHAT_VERSION` du mod quand les règles changent, pour les redemander. */
export const CHAT_RULES_VERSION = 1;

export const RULES_URL = "https://wiki.clovergames.fr/regles-et-aide/reglement";

/** L'essentiel du règlement pour le chat, d'après ses sections respect, langage et publicité. */
export const CHAT_RULES = [
  "Respecte tout le monde : ni harcèlement ni haine.",
  "Un langage correct, sans insultes.",
  "Ni spam ni messages en majuscules.",
  "Pas de publicité pour un autre serveur.",
  "Rien de personnel sur les autres joueurs.",
];
