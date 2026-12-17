/** Textures des mobs du décor : surfaces en pixels, articulées dans `SkyMobs`. */
export const MOB_GEOMETRY = {
  zombie: { width: 27, height: 32, scale: 1 },
  husk: { width: 27, height: 32, scale: 1 },
  skeleton: { width: 38, height: 32, scale: 1 },
  creeper: { width: 21, height: 26, scale: 1 },
  spider: { width: 36, height: 18, scale: 0.62 },
} as const;
export type MobKind = keyof typeof MOB_GEOMETRY;

export const MOB_ART = {
  zombie: {
    palette: { g: "#77a650", G: "#4e7437", l: "#afca6c", h: "#2b4934", k: "#202a1b", m: "#394a29", s: "#249d9c", S: "#177477", z: "#38b3ac", t: "#527d60", p: "#494276", P: "#353450", q: "#615584", b: "#49344a", B: "#303334" },
    parts: {
      head: ["GgGllglg", "hGGglggl", "hGgggglg", "GGgGhghh", "hGgggGkk", "GGmGgggg", "hGgGgmmm", "hhGGGgmG"],
      torso: ["Sttg", "Sszt", "Sszz", "Sssz", "Sszz", "Ssss", "SSss", "SsSz", "Ssss", "Sssg", "SSsg", "PSSs"],
      arm: ["Szzzzlgllggg", "Sssszggglggl", "SsSssgGgggGg", "SSSSsGGhGGhh"],
      leg: ["Ppq", "Ppp", "Ppq", "Ppq", "Ppp", "Ppp", "PPp", "Ppq", "Ppp", "PPp", "Bbb", "BBB"],
    },
  },
  skeleton: {
    palette: { b: "#d4d0c2", l: "#ede8d8", B: "#aaa798", d: "#797b70", k: "#383c35", W: "#b38a4b", w: "#79562e", D: "#4d371f", t: "#e5ded0", f: "#d6d2c7" },
    parts: {
      head: ["Bbblllll", "dbblbbbl", "dbBbbbbb", "BbblbBkk", "dBbbbBkk", "dBbbbkbB", "dBbBdkbk", "ddBbbBbb"],
      torso: ["...Bb...", ".bllllb.", "..BdBd..", ".bbbllB.", "...Bb...", ".Bbbblb.", "...Bd...", ".BbbbBB.", "...Bb...", "...Bd...", "..Bbbb..", "..dBBd.."],
      leg: ["Bl", "Bl", "Bb", "Bl", "dB", "Bb", "Bl", "Bl", "Bb", "Bb", "Bb", "dB"],
      arm: ["bllbblb", "BBdBBBb"],
      bow: ["W.......", "wW......", ".wW.....", "..wW....", "..wW....", "...wW...", "...wW...", "....wW..", "....wW..", "....Dw..", "....Dw..", "....Dw..", "....Dw..", "....wW..", "....wW..", "...wW...", "...wW...", "..wW....", "..wW....", ".wW.....", "wW......", "W......."],
    },
  },
  creeper: {
    palette: { g: "#66b445", G: "#408745", l: "#94d74e", L: "#d0ea6e", h: "#28512c", k: "#141824" },
    parts: {
      head: ["GglLLglL", "hgGlgGlg", "GglgGGgl", "hGlkkGkk", "GlGkkgkk", "gGglgkgl", "hGlGkkkG", "hGhgkGkG"],
      torso: ["hGhG", "hGgl", "GglL", "hGgg", "glGg", "GGLl", "hglG", "GgGg", "hgLl", "GgGl", "Gglg", "hGGh"],
      leg: ["hglg", "GgGl", "hGlL", "GggG", "hGgG", "khhk"],
    },
  },
  spider: {
    palette: { a: "#352f2b", A: "#403832", l: "#826975", h: "#252421", H: "#302b26", k: "#171a18", e: "#ed323a", r: "#bf1c38", E: "#ff8b57" },
    parts: {
      abdomen: ["..lAlAlAAl...", ".AAlAAAlAAAA.", "AlAAaAAaAaaaA", "AaaAAAAaAaaaa", "AaaAaaaaaaaaa", "HaaaaaaHaaaHa", "HaaHHaaHHaaHH", ".HHHHHHHHHHH.", "..hhhhhhhhh.."],
      head: [".AAAAaaa.", "HaHaHEeEe", "haaaheheh", "hHhHEErEE", ".hhheerre", "..kk.kk.."],
    },
  },
} as const;

export const HUSK_PALETTE = { ...MOB_ART.zombie.palette, g: "#a5926f", G: "#837453", l: "#b7a47b", h: "#665d44", k: "#2e2b22", m: "#544a33", s: "#776044", S: "#554b36", z: "#8f7854", t: "#9c8e67", p: "#61533d", P: "#433e31", q: "#766449", b: "#454034", B: "#302d26" };

/** Hanche, genou et pied, les quatre pattes lointaines puis les quatre proches. */
export const SPIDER_LEGS = [
  [15, 10, 11, 6, 7, 17], [17, 10, 15, 6, 13, 17], [19, 10, 22, 6, 24, 17], [21, 10, 25, 6, 29, 17],
  [15, 10, 12, 7, 8, 17], [17, 10, 16, 6, 14, 17], [19, 10, 23, 6, 26, 17], [21, 10, 26, 7, 30, 17],
] as const;
