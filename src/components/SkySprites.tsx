import type { CSSProperties } from "react";
import { cells } from "@/lib/pixels";
import { cn } from "@/lib/utils";
import { SkyMob, type MobKind } from "./SkyMobs";

type Palette = Record<string, string>;
type Frames = readonly (readonly string[])[];
type Raster = { frames: Frames; palette: Palette; mob?: never };
type Articulated = { mob: MobKind; frames?: never; palette?: never };

/**
 * Sprite en pixels : une couleur par lettre de `palette`. Avec deux images, elles alternent toutes
 * les `period` secondes (pattes, ailes, tentacules) ; animations réduites, la première reste.
 */
export function Sprite({ frames, palette, mob, unit, period = 0.6, flip, still, className, style }: (Raster | Articulated) & { unit: number; period?: number; flip?: boolean; still?: boolean; className?: string; style?: CSSProperties }) {
  if (mob) return <SkyMob kind={mob} unit={unit} period={period} flip={flip} still={still} className={className} style={style} />;
  const images = still ? [frames[0]] : frames;
  const width = Math.max(...images.flatMap((frame) => frame.map((row) => row.length)));
  const height = Math.max(...images.map((frame) => frame.length));
  const paint = (frame: readonly string[]) =>
    Object.entries(palette).map(([mark, color]) => {
      const path = cells(frame, mark);
      return path && <path key={mark} d={path} fill={color} />;
    });
  return (
    <svg
      width={width * unit}
      height={height * unit}
      viewBox={`0 0 ${width} ${height}`}
      shapeRendering="crispEdges"
      className={cn("block", className)}
      style={flip ? { transform: "scaleX(-1)", ...style } : style}
    >
      {images.length === 1 ? (
        paint(images[0])
      ) : (
        <>
          <g className="sky-flap" style={{ animationDuration: `${period}s` }}>
            {paint(images[0])}
          </g>
          <g className="sky-flap sky-flap-alt" style={{ animationDuration: `${period}s`, animationDelay: `${-period / 2}s` }}>
            {paint(images[1])}
          </g>
        </>
      )}
    </svg>
  );
}

/** Les deux dernières lignes de `rows` remplacées : pattes en marche. */
const stride = (rows: readonly string[], legs: readonly string[]) => [...rows.slice(0, rows.length - legs.length), ...legs];

/** Villageois de profil, tourné vers la droite : grand nez, sourcil unique, bras croisés dans les manches. */
function villager(hat: boolean) {
  const rows = [
    hat ? "...hHHHHHHh..." : "..............",
    hat ? "...hhhohohh..." : "..............",
    hat ? ".hHHHHHhHHhhh." : "...xssssSSS...",
    hat ? ".oooooooooooo." : "...xsssSSSS...",
    "...xsssssSS...",
    "...xsssdddd...",
    "...xspssegSnN.",
    "...xspxsSSSnN.",
    "...xsssssssnN.",
    "...xxsssxxxNN.",
    "...xxssssSS...",
    "...xxxxssxx...",
    "....RrraSSr...",
    "....Rrrraar...",
    "....Rrraaaaaar",
    "....RraaaSSsar",
    "....RrrrrxxrrR",
    "....RRrRRRR...",
    "....dddddHo...",
    "....Rrrraar...",
    "....Rrrrraa...",
    "....RrRrraa...",
    "....RrRrrra...",
    "....RRRRRRR...",
    ".....llLl.....",
    ".....llLl.....",
    ".....llLl.....",
    ".....llLl.....",
    ".....LLLL.....",
  ];
  return [rows, stride(rows, ["....ll..ll....", "....ll..ll....", "...ll....ll...", "...LL....LL..."])];
}
const VILLAGER_SKIN = {
  s: "#c27a54", S: "#f0ac75", x: "#8d4639", p: "#de8958", d: "#422129",
  e: "#fff1bd", g: "#166151", n: "#c98055", N: "#8d4836", l: "#57322a", L: "#291d2b", H: "#ffde67", o: "#8b4625",
};
const FARMER = { frames: villager(true), palette: { ...VILLAGER_SKIN, h: "#efa635", r: "#91402c", R: "#502533", a: "#bf6941" } };
const NITWIT = { frames: villager(false), palette: { ...VILLAGER_SKIN, r: "#3d824c", R: "#214039", a: "#85b751" } };

const CHICKEN_BODY = [
  "wWwwwwwwwwWWW..", ".wWwwWWWWWWww..", "..swwWwwwWwws..", "..sswwwwwwwss..",
  "...ssssssss....", ".....oo..y.....", ".....o...o.....", "....ooo..ooo...",
];
const CHICKEN = {
  frames: [
    [".........rrr...", "........wWWWW..", "........wWWWW..", "........wWWkWyy", "WW......wWWWWoo", "wWW.....swwrr..", ".wWWwwwwwwwrr..", ...CHICKEN_BODY],
    ["...............", "...............", "..........rrr..", ".........wWWWW.", "WW.......wWWWk.", "wWW......wWWWyy", ".wWWwwwwwswwwoo", "wWwwwwwwwwWrr..", ".wWwwWWWWWWrr..", ...CHICKEN_BODY.slice(2)],
  ],
  palette: { W: "#fffef3", w: "#f3ebde", s: "#ae98a3", k: "#281823", y: "#ffce32", r: "#de3328", o: "#d97923" },
};

const BEE_BODY = [
  "..hhbbhhbbhhhh..", "..yybbyybbyyyh..", ".oyyBByyBByWkh..",
  "koyyBByyBBykky..", ".oyyBByyBByyro..", "..ooBBooBBoooB..", "....k..k..k.....",
];
const BEE = {
  frames: [
    ["....WW..WW......", "...WwwWWwwW...k.", "....wwWwwW...k..", "......ww....k...", ...BEE_BODY],
    ["................", "..............k.", "..WWWWWWW....k..", "...wwwwwww..k...", ...BEE_BODY],
  ],
  palette: { y: "#ffbe21", h: "#fff17c", o: "#d5791d", b: "#8a502b", B: "#4b2929", k: "#1d172b", r: "#fc8441", W: "#f5ffff", w: "#a7e8ffe0" },
};

const CAMEL_BODY = [
  "...............h..h....", "...............chhhh...", "..............Cccchh...", "..............Ccckechhh", "..............Cccchccdk",
  "..............Cccchhddd", ".....hhh......Ccch.....", "....hccch.....Ccch.....", "...hccccchhh..Cchh.....",
  "..hcccccchcchhCch......", ".CccccccccccccccC......", "CCcCcccccccccccCC......", "C.CccCcccccccccCC......",
  "d.CCCCcccccchhCC.......", "..CCdddddddCCdCC.......",
];
const CAMEL = {
  frames: [
    [...CAMEL_BODY, ...Array(7).fill("..Cc.dd.....dd.Cc......"), "..dd.kk.....kk.dd......"],
    [...CAMEL_BODY, ...Array(3).fill("..Cc.dd.....dd.Cc......"), ...Array(4).fill(".Cc...dd...dd...Cc....."), ".dd...kk...kk...dd....."],
  ],
  palette: { c: "#c77a32", C: "#984529", h: "#ffd584", e: "#fff1cb", k: "#341d26", d: "#682d24" },
};

const RABBIT = {
  frames: [[
    ".....h.h...", ".....p.p...", ".....p.p...", ".....rhhh..", "....Crhrhh.", "..hhhrrrke.",
    ".hrrrrrrrpC", "wrrhhrrrCC.", "wCrrrrrrC..", ".CCChh.CCh.",
  ]],
  palette: { h: "#ffdfae", r: "#ce8247", C: "#874334", p: "#fd977d", k: "#251725", e: "#fff3cd", w: "#fff7e2" },
};

/** Modèles articulés de la planche de conception. */
const ZOMBIE = { mob: "zombie" } satisfies Articulated;
const HUSK = { mob: "husk" } satisfies Articulated;
const SKELETON = { mob: "skeleton" } satisfies Articulated;
const CREEPER = { mob: "creeper" } satisfies Articulated;
const SPIDER = { mob: "spider" } satisfies Articulated;

/**
 * Ghast de face, comme en jeu : corps blanc moucheté de gris, yeux clos et traînées de larmes, petite
 * bouche et cinq tentacules qui ondulent. En colère (`GHAST_ANGRY`), il ouvre ses yeux
 * rouges et sa grande bouche pour cracher.
 */
const GHAST_FACE = [
  "lsssssssssssssss",
  "lggggggggggggggs",
  "lgggssgggggggggs",
  "lggggggggggssggs",
  "lggggggggggggggs",
  "lgkkkkggggkkkkgs",
  "lgmtmmggggmmtmgs",
  "lggtggggggggtggs",
  "lggtggggggggtggs",
  "lggggggggggggggs",
  "lggggkkkkkkggggs",
  "lgggggkkkkgggggs",
  "lggggggggggggggs",
  "lgggggggggggssgs",
  "lsssssssssssssss",
  "GGGGGGGGGGGGGGGG",
];
const GHAST_ANGRY_FACE = [
  ...GHAST_FACE.slice(0, 5),
  "ggkkkkggggkkkkgg",
  "ggkrrkggggkrrkgg",
  "ggkkkkggggkkkkgg",
  "gggtgsggggggtggg",
  "ggggkkkkkkkkgggg",
  "ggggkrrrrrrkgggg",
  "ggggkkkkkkkkgggg",
  ...GHAST_FACE.slice(12),
];
/** Tentacules : trois devant (blancs), deux derrière (gris) ; `sway` décale le bout de la moitié d'entre eux. */
function tentacles(lengths: number[], sway: boolean) {
  const columns: [number, string][] = [
    [1, "g"],
    [4, "G"],
    [7, "g"],
    [10, "G"],
    [13, "g"],
  ];
  return Array.from({ length: Math.max(...lengths) }, (_, y) => {
    const row = [..."................"];
    columns.forEach(([x, mark], index) => {
      if (y >= lengths[index]) return;
      const at = sway && index % 2 === 0 && y > lengths[index] / 2 ? x + 1 : x;
      row[at] = row[at + 1] = y === lengths[index] - 1 ? "G" : mark;
    });
    return row.join("");
  });
}
const GHAST_PALETTE = { g: "#fff5ed", s: "#e7d4d7", l: "#c5b7cd", G: "#b094a7", k: "#462d46", m: "#947b95", t: "#a497b7", r: "#d83a2a" };
const GHAST = { frames: [[...GHAST_FACE, ...tentacles([9, 7, 12, 9, 10], false)], [...GHAST_FACE, ...tentacles([10, 8, 11, 7, 11], true)]], palette: GHAST_PALETTE };
const GHAST_ANGRY = { frames: [[...GHAST_ANGRY_FACE, ...tentacles([9, 7, 12, 9, 10], false)], [...GHAST_ANGRY_FACE, ...tentacles([10, 8, 11, 7, 11], true)]], palette: GHAST_PALETTE };

/**
 * Arpenteur, comme en jeu sur la lave : gros corps rouge carré moucheté de clair, œil sombre et
 * bouche à l'avant, filaments violet sombre dressés sur le dessus qui ondulent, et deux
 * pattes courtes qui balancent depuis la hanche, l'une après l'autre (celle de derrière plus sombre).
 */
function strider(step: 1 | -1) {
  const c = canvas(24, 32);
  const leg = (direction: number, mark: string) => {
    for (let width = 0; width < 4; width++) c.line(9 + width, 20, 9 + width + direction * 3, 31, mark);
  };
  leg(-step, "D");
  c.rect(3, 6, 16, 14, "b");
  c.rect(3, 18, 16, 2, "B");
  c.rect(3, 6, 1, 12, "B");
  for (const [x, y] of [[5, 8], [9, 7], [7, 12], [12, 10], [15, 15], [10, 16], [5, 15], [14, 7]]) c.set(x, y, "l");
  c.rect(3, 6, 16, 1, "l");
  c.rect(15, 9, 4, 2, "w");
  c.rect(16, 9, 2, 2, "k");
  c.rect(13, 14, 6, 1, "m");
  for (let index = 0; index < 6; index++) {
    const x = Math.round(4 + index * 2.6);
    const lean = (index % 2 ? 1 : -1) * step;
    c.line(x, 5, x + lean, 1, "f");
    c.set(x + lean, 0, "F");
  }
  leg(step, "L");
  return c.rows();
}
const STRIDER = {
  frames: [strider(1), strider(-1)],
  palette: { b: "#c03637", B: "#751d39", l: "#ff7853", w: "#fff4d6", k: "#1b0f0f", m: "#5c1a12", f: "#3a1a24", F: "#6b2f45", L: "#a8402e", D: "#7e2f22" },
};

/** Enderman de face : yeux violets, bras et jambes interminables. */
const ENDERMAN = {
  frames: [
    [
      "..hhhhhhhh..",
      ...Array.from({ length: 3 }, () => "..hkkkkkkK.."),
      "..pPpkkpPp..",
      "..hkkkkkkK..",
      "..hkkkkkkK..",
      "..KKKKKKKK..",
      ...Array.from({ length: 12 }, () => "hKkKkkkkKkkK"),
      ...Array.from({ length: 18 }, () => "hK.kK..kK.kK"),
      ...Array.from({ length: 12 }, () => "...kK..kK..."),
    ],
  ],
  palette: { k: "#191328", K: "#0d0916", h: "#493264", p: "#f590ff", P: "#fff0ff" },
};

/** Grille à dessiner par rectangles et par traits, rendue en lignes pour `Sprite`. */
function canvas(width: number, height: number) {
  const grid = Array.from({ length: height }, () => Array<string>(width).fill("."));
  const set = (x: number, y: number, mark: string) => {
    if (y >= 0 && y < height && x >= 0 && x < width) grid[y][x] = mark;
  };
  return {
    set,
    rect(x: number, y: number, w: number, h: number, mark: string) {
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) set(x + dx, y + dy, mark);
    },
    line(x0: number, y0: number, x1: number, y1: number, mark: string) {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let step = 0; step <= steps; step++) set(Math.round(x0 + ((x1 - x0) * step) / steps), Math.round(y0 + ((y1 - y0) * step) / steps), mark);
    },
    get: (x: number, y: number) => grid[y]?.[x],
    rows: () => grid.map((row) => row.join("")),
  };
}

/**
 * Ender Dragon de profil, tourné vers la droite : grandes ailes de chauve-souris (membrane sombre,
 * os noirs, bord festonné) levées puis baissées, piques sur le dos, la queue et la tête, yeux violets.
 * Le corps occupe les mêmes lignes dans les deux images : seules les ailes bougent.
 */
/**
 * Enderman de profil, vers la droite, en marche : un pas (jambe et bras de devant écartés, ceux de
 * derrière, plus sombres, à l'opposé), puis les jambes qui se croisent ; l'œil violet sur le côté.
 */
function endermanWalk() {
  const draw = (stride: 1 | 0) => {
    const c = canvas(14, 50);
    const limb = (x0: number, y0: number, x1: number, y1: number, mark: string) => {
      c.line(x0, y0, x1, y1, mark);
      c.line(x0 + 1, y0, x1 + 1, y1, mark);
    };
    limb(5, 20, 5 - 4 * stride, 49, "K");
    limb(4, 9, 4 + 3 * stride, 37, "K");
    c.rect(3, 0, 8, 8, "k");
    c.rect(3, 0, 8, 1, "h");
    c.set(9, 4, "p");
    c.set(10, 4, "P");
    c.rect(5, 8, 4, 12, "k");
    limb(6, 20, 6 + 4 * stride, 49, "k");
    limb(8, 9, 8 - 3 * stride, 37, "k");
    return c.rows();
  };
  return [draw(1), draw(0)];
}
const ENDERMAN_WALK = { frames: endermanWalk(), palette: ENDERMAN.palette };

const WING = 18;

/** Aile de l'Ender Dragon : sommet au-dessus de l'épaule, doigts jusqu'au bord festonné, vers l'arrière ; `flip` : baissée. */
function drawWing(c: ReturnType<typeof canvas>, top: number, flip: boolean) {
  const row = (y: number) => (flip ? top + WING - 1 - y : top + y);
  const apex = 33;
  const tips = [2, 11, 20, 29];
  for (let y = 0; y < WING; y++) for (let x = Math.round(apex - (apex - tips[0]) * Math.min(1, y / (WING - 2))); x <= 34; x++) c.set(x, row(y), "w");
  for (let index = 0; index < tips.length - 1; index++) {
    const [a, b] = [tips[index], tips[index + 1]];
    for (let x = a + 1; x < b; x++) {
      const depth = Math.round(3 * Math.sin((Math.PI * (x - a)) / (b - a)));
      for (let d = 0; d < depth; d++) c.set(x, row(WING - 1 - d), ".");
    }
  }
  for (const tip of tips) c.line(apex, row(0), tip, row(tip === tips[0] ? WING - 2 : WING - 1), "W");
  c.line(34, row(0), 34, row(WING - 1), "W");
}

function dragon() {
  const draw = (up: boolean) => {
    const c = canvas(60, WING * 2 + 9);
    const body = WING - 3;
    const wing = (top: number, flip: boolean) => drawWing(c, top, flip);
    if (up) wing(0, false);
    // Queue qui s'affine, corps, cou et tête.
    c.rect(0, body + 5, 10, 2, "k");
    c.rect(10, body + 4, 10, 4, "k");
    c.rect(20, body + 3, 16, 6, "k");
    c.rect(21, body + 8, 14, 1, "K");
    c.rect(36, body + 3, 8, 3, "k");
    c.rect(44, body + 1, 10, 5, "k");
    c.rect(54, body + 2, 4, 3, "k");
    c.rect(46, body + 6, 10, 1, "K");
    c.set(56, body + 2, "K");
    c.set(49, body + 2, "p");
    c.set(50, body + 2, "p");
    // Piques du dos, de la queue et de la nuque.
    for (let x = 2; x < 44; x += 3) c.set(x, (x < 10 ? body + 5 : x < 20 ? body + 4 : x < 36 ? body + 3 : body + 3) - 1, "g");
    c.set(45, body, "g");
    c.set(47, body, "g");
    // Pattes repliées.
    c.rect(23, body + 9, 2, 3, "K");
    c.rect(32, body + 9, 2, 3, "K");
    if (!up) wing(body + 6, true);
    return c.rows();
  };
  return [draw(true), draw(false)];
}
const DRAGON = { frames: dragon(), palette: { k: "#211631", K: "#0b0914", g: "#9674b1", W: "#150f26", w: "#57387a", p: "#ff88fe" } };

/** Tous les sprites, pour les relire en grand sur la planche (`?screen=sprites`). */
export const SKY_SPRITES = {
  Fermier: FARMER,
  Simplet: NITWIT,
  Poule: CHICKEN,
  Abeille: BEE,
  Dromadaire: CAMEL,
  Lapin: RABBIT,
  Zombie: ZOMBIE,
  Husk: HUSK,
  Squelette: SKELETON,
  Creeper: CREEPER,
  Araignée: SPIDER,
  Ghast: GHAST,
  "Ghast en colère": GHAST_ANGRY,
  Arpenteur: STRIDER,
  Enderman: ENDERMAN,
  "Enderman (marche)": ENDERMAN_WALK,
  "Ender Dragon": DRAGON,
};
