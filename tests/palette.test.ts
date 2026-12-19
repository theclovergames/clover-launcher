import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ACCENTS, SCENES } from "../src/lib/appearance.ts";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

function color(name: string) {
  const match = css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`, "i"));
  assert.ok(match, name);
  return match[1];
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function checkContrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  const ratio = (light + 0.05) / (dark + 0.05);
  assert.ok(ratio >= 4.5, `${a} sur ${b} : ${ratio.toFixed(2)}`);
}

test("les textes principaux, secondaires et les alertes restent lisibles sur chaque surface", () => {
  for (const surface of ["canvas", "sunken", "background", "card", "card-hover", "secondary"]) {
    for (const text of ["foreground", "muted-foreground", "accent", "error"]) {
      checkContrast(color(text), color(surface));
    }
  }
  checkContrast("#ffffff", color("destructive"));
});

test("les six accents gardent le contraste du texte sur les cartes et les boutons", () => {
  for (const id of Object.keys(ACCENTS)) {
    checkContrast(color(id), color("primary-foreground"));
    for (const surface of ["background", "card", "card-hover", "secondary"]) {
      checkContrast(color(id), color(surface));
    }
  }
});

test("les textes blancs restent lisibles sur chaque fond de l’accueil", () => {
  for (const { color, shore } of Object.values(SCENES)) {
    checkContrast("#ffffff", color);
    checkContrast("#ffffff", shore);
  }
});

test("la version reste lisible sur toute la hauteur des boutons Jouer et Fermer", () => {
  for (const edge of ["top", "bottom"]) {
    checkContrast(color("gold-ink"), color(`gold-${edge}`));
    checkContrast("#ffffff", color(`stop-${edge}`));
  }
});
