/** Faces latérales, dessus et dessous. Les couleurs servent aussi avant la première installation. */
type Surface = readonly [side: string, color: number, top?: string, bottom?: string];
export const BLOCKS = {
  grass: ["grass_block_side", 0x846043, "grass_block_top", "dirt"],
  dirt: ["dirt", 0x835b40],
  stone: ["stone", 0x898989],
  cobble: ["cobblestone", 0x737373],
  log: ["oak_log", 0x624a2b, "oak_log_top"],
  birch: ["birch_log", 0xe7e2d7, "birch_log_top"],
  leaves: ["oak_leaves", 0x49832d],
  foliage: ["birch_leaves", 0x679945],
  planks: ["oak_planks", 0xae8b52],
  roof: ["spruce_planks", 0x62432e],
  window: ["glass", 0xb9dbeb],
  sand: ["sand", 0xe4d79a],
  sandstone: ["sandstone", 0xd7c389, "sandstone_top"],
  cut: ["cut_sandstone", 0xe8d598],
  orange: ["orange_terracotta", 0xb55a29],
  cactus: ["cactus_side", 0x498326, "cactus_top"],
  rack: ["netherrack", 0x762e2e],
  brick: ["nether_bricks", 0x351b22],
  lava: ["lava_still", 0xff6c00],
  glow: ["glowstone", 0xffd979],
  magma: ["magma", 0xb04e15],
  obsidian: ["obsidian", 0x20172e],
  end: ["end_stone", 0xdcdca6],
  chorus: ["chorus_plant", 0x74517a],
  bud: ["chorus_flower", 0x916394],
  tall: ["short_grass", 0x72a939],
  red: ["poppy", 0xe63429],
  yellow: ["dandelion", 0xffe128],
  bush: ["dead_bush", 0x935c34],
  water: ["water", 0x239ca8],
  fall: ["cascade", 0x74e4de],
  blossom: ["blossom", 0xf58ba8],
  plaster: ["plaster", 0xffe6bc],
  shingle: ["shingle", 0xb34632],
  lantern: ["lantern", 0xffcf65],
  blue: ["lapis", 0x197e93],
  palm: ["palm", 0x51965b],
  portal: ["portal", 0x9733fd],
  basalt: ["basalt", 0x323049],
  crimson: ["crimson", 0xeb393b],
  crystal: ["crystal", 0xb172fb],
  rune: ["rune", 0x72ffff],
  paving: ["paving", 0xada18f],
  iris: ["iris", 0x9a8cff],
  lily: ["lily", 0x80be57],
  copper: ["copper", 0xe9a64a],
  moss: ["moss", 0x609938],
  violet: ["violet", 0x493264],
} satisfies Record<string, Surface>;

export type Block = keyof typeof BLOCKS;
export const surface = (id: Block): Surface => BLOCKS[id];
export const plant = (id: Block) => ["red", "yellow", "tall", "bush", "iris"].includes(id);
export const cell = (x: number, y: number, z: number) => x + 128 * (y + 128 * z);
export const towers = [{ x: -7, z: -14, height: 5 }, { x: 8, z: -18, height: 6 }];
export type TerrainScene = "grove" | "village" | "desert" | "nether" | "end";
type Tile = { x: number; y: number; z: number; id: Block };
export type Detail = Tile & { w: number; h: number; d: number };
export type Halo = { x: number; y: number; z: number; color: number; size: number };

/** Un pas de la grille vaut huit pixels de skin. L'origine est au niveau des pieds.
 * Les bâtiments et le terrain partagent une grille. Les petits volumes sont ajoutés
 * après le retrait des faces cachées, dans la même géométrie. */
function builder() {
  const tiles = new Map<number, Tile>();
  const details: Detail[] = [];
  const lights: Halo[] = [];
  let seed = 164;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const put = (x: number, y: number, z: number, id: Block) => tiles.set(cell(x, y, z), { x, y, z, id });
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, id: Block) =>
    details.push({ x, y, z, w, h, d, id });
  const halo = (x: number, y: number, z: number, color: number, size: number) => lights.push({ x, y, z, color, size });
  function lamp(x: number, y: number, z: number) {
    box(x, y, z, 0.46, 0.09, 0.46, "roof");
    box(x, y + 0.09, z, 0.37, 0.42, 0.37, "lantern");
    box(x, y + 0.51, z, 0.46, 0.12, 0.46, "roof");
    box(x, y + 0.63, z, 0.19, 0.12, 0.19, "roof");
    halo(x, y + 0.3, z + 0.31, 0xffaa44, 2.4);
  }
  function patch(x: number, y: number, z: number, radius: number, id: Block) {
    for (let dx = -radius; dx <= radius; dx++) for (let dz = -radius; dz <= radius; dz++) {
      if (Math.hypot(dx, dz) < radius + 0.65 - random() * 0.8) put(x + dx, y, z + dz, id);
    }
  }
  return { tiles, details, lights, random, put, box, lamp, halo, patch };
}
type Builder = ReturnType<typeof builder>;

export function terrain(scene: TerrainScene) {
  const world = builder();
  const { put, random, tiles, details, lights } = world;
  // Élargir le sol vers l'horizon. La première rangée reste libre pour la rotation du personnage.
  for (let z = 9; z >= -30; z--) {
    const span = Math.ceil((15 - z) * 0.85);
    for (let x = -span; x <= span; x++) {
      const r = Math.hypot(x, z);
      const side = Math.abs(x);
      const noise = Math.sin(x * 0.7 - z * 0.34) + Math.cos(z * 0.6 + x * 0.27) + random() * 0.6;
      let y = 0;
      let id: Block;
      if (scene === "grove") {
        const pond = z < -2 && z > -12 && side < 6 + noise;
        y = pond ? 0 : Math.max(0, Math.floor((-z - 10) * 0.29 + noise));
        if (z >= -2) y = 0;
        id = pond ? "water" : side < 2 && z >= -2 ? "planks" : random() < 0.4 ? "moss" : "grass";
        if (!pond && side >= 2 && random() < 0.57) put(x, y, z, random() < 0.68 ? "tall" : random() < 0.5 ? "iris" : "yellow");
      } else if (scene === "village") {
        y = Math.max(0, Math.floor((-z - 19) * 0.33 + noise));
        id = side < 3 || z < -5 ? (random() < 0.18 ? "cobble" : "paving") : "grass";
        if (id === "grass" && random() < 0.48) put(x, y, z, random() > 0.5 ? "tall" : "red");
      } else if (scene === "desert") {
        const shore = Math.hypot(x - 6, z + 5) < 5.2 + noise * 0.32;
        y = z < -12 ? Math.max(0, Math.floor((-z - 12) * 0.16 + noise)) : 0;
        id = shore ? "water" : "sand";
        if (side > 2 && !shore && random() < 0.045) put(x, y, z, "bush");
      } else if (scene === "nether") {
        const ledge = (side <= 2 && z >= -4) || (r < 3.75 + noise * 0.48) || (x >= 2 && x < 9 && z <= -5 && z >= -10);
        y = ledge ? 0 : -2;
        id = !ledge ? "lava" : side < 2 ? "brick" : random() < 0.22 ? "magma" : "basalt";
      } else {
        if (r > 4.7 + noise * 0.34 && !(side < 3 && z > 0)) continue;
        id = r < 2.65 ? "violet" : r < 3.5 ? "obsidian" : "end";
      }
      put(x, y - 1, z, id);
      if (id !== "lava" && id !== "water") {
        const rock = scene === "nether" ? "rack" : scene === "end" ? "end" : scene === "desert" ? "sandstone" : "dirt";
        for (let i = 2; i <= 4; i++) put(x, y - i, z, rock);
      }
    }
  }
  const decorate = { grove, village, desert, nether, end };
  decorate[scene](world);
  return { tiles, details, lights };
}

/** Ponton sous les cerisiers, face à la cascade. */
function grove({ put, box, patch, lamp, random, halo }: Builder) {
  for (let x = -18; x <= 18; x++) {
    const h = Math.round(3 + 1.5 * Math.sin(x * 0.73));
    for (let y = 0; y < h; y++) put(x, y, -13, y === h - 1 ? "moss" : "stone");
    if (x % 3 !== 0 || Math.abs(x) < 4) continue;
    const top = 7 + Math.floor(random() * 5);
    for (let y = 0; y < top; y++) put(x, y, -16, x % 2 ? "birch" : "log");
    for (let y = top - 3; y < top + 1; y++) patch(x, y, -16, 2, y === top ? "foliage" : "leaves");
  }
  for (let x = 2; x <= 6; x++) {
    const h = x === 2 || x === 6 ? 4 : x === 3 ? 5 : 6;
    for (let y = -1; y < h; y++) put(x, y, -12, x === 2 || x === 6 ? "moss" : "fall");
  }
  for (let i = 0; i < 22; i++) {
    const x = 2.5 + random() * 3;
    box(x, 0, -11.48 + random() * 0.1, 0.025 + random() * 0.12, 1 + random() * (x < 3.5 ? 4 : 5), 0.08, "water");
  }
  for (let i = 0; i < 36; i++) box(2.6 + random() * 2.9, random() * 0.26, -11.2 + random(), 0.4, 0.12, 0.4, "fall");
  halo(4, 0.1, -10.6, 0x75fff9, 6);
  for (const [x, z] of [[-5, -4], [6, -6], [-9, -9]]) {
    for (let y = -1; y <= 7; y++) put(x, y, z, "log");
    const dir = x < 0 ? 1 : -1;
    for (let i = 1; i < 4; i++) put(x + dir * i, 4 + i, z, "log");
    for (let y = 6; y <= 9; y++) {
      patch(x + dir, y, z, y === 6 ? 3 : 4, "blossom");
      if (y === 6) patch(x, 5, z, 2, "blossom");
      patch(x, y, z + 3, 3, "blossom");
    }
    for (let i = 0; i < 30; i++) {
      const tx = x + random() * 4.8 - 2.4, tz = z + random() * 4;
      box(tx, 4.4 + random(), tz, 0.35, 1.6, 0.36, "blossom");
    }
    const tx = x + dir * 1.7;
    box(tx, 4.3, z, 0.07, 1.8, 0.07, "roof");
    lamp(tx, 3.6, z);
  }
  for (let i = 0; i < 18; i++) {
    const x = (random() * 2.6 + 2.2) * (i % 2 ? 1 : -1);
    const z = -0.5 - random() * 2.7;
    box(x, -0.7, z, 0.7, 0.85 + random() * 0.45, 0.79, "moss");
  }
  for (const side of [-1, 1]) for (const z of [-2, 1.8, 5]) {
    const x = side * 1.84;
    box(x, -1.5, z, 0.5, 2.35, 0.5, "log");
    box(x, 0.81, z, 0.56, 0.1, 0.56, "planks");
    if (z === -2) lamp(x, 0.91, z);
  }
  for (let i = 0; i < 42; i++) {
    const x = random() * 10 - 5, z = -3 - random() * 6;
    if (Math.abs(x) < 1.5) continue;
    box(x, 0.01, z, 0.47, 0.035, 0.47, "lily");
    if (i % 3 === 0) box(x, 0.05, z, 0.19, 0.15, 0.19, "blossom");
  }
  for (let i = 0; i < 52; i++) box(random() * 3 - 1.5, 0.01, random() * 7 - 2, 0.09, 0.015, 0.08, "blossom");
}

/** Maisons à colombages, pavés et guirlande de fanions. */
function village({ put, box, patch, lamp, random, halo }: Builder) {
  function house(cx: number, z: number, height: number, roof: Block) {
    for (let x = -3; x <= 3; x++) {
      const wall = Math.abs(x) === 3;
      const top = height + 3 - Math.abs(x);
      for (let y = 0; y < top; y++) {
        const glass = Math.abs(x) === 2 && (y === 2 || y === height - 1);
        const door = x === 0 && y <= 2;
        put(cx + x, y, z, wall || y === 3 ? "log" : door ? "planks" : glass ? "window" : y === 0 ? "cobble" : "plaster");
        if (wall) for (let i = 1; i < 6; i++) put(cx + x, y, z - i, i === 5 || y === 3 ? "log" : "plaster");
        if (!glass) continue;
        box(cx + x, y - 0.1, z + 0.65, 1.36, 0.16, 0.42, "roof");
        box(cx + x, y, z + 0.52, 0.08, 1, 0.1, "roof");
        box(cx + x, y + 0.47, z + 0.52, 1, 0.08, 0.1, "roof");
        halo(cx + x, y + 0.5, z + 0.67, 0xff982f, 2.8);
      }
    }
    for (let x = -4; x <= 4; x++) {
      const y = height + 3 - Math.abs(x);
      for (let i = -6; i <= 1; i++) put(cx + x, y, z + i, roof);
      box(cx + x, y - 0.16, z + 1.46, 1.04, 0.26, 0.21, "roof");
      if (Math.abs(x) < 4) box(cx + x, height - 0.14, z + 0.55, 1, 0.26, 0.16, "roof");
    }
    // Porte à deux ferrures, poignée en cuivre et croisée au pignon.
    for (const y of [0.62, 2.34]) box(cx, y, z + 0.53, 0.86, 0.095, 0.07, "roof");
    box(cx + 0.3, 1.23, z + 0.57, 0.13, 0.16, 0.11, "copper");
    box(cx, height + 0.12, z + 0.56, 1, 1.21, 0.12, "window");
    box(cx, height + 0.12, z + 0.64, 0.11, 1.21, 0.1, "roof");
    box(cx, height + 0.68, z + 0.64, 1, 0.1, 0.1, "roof");
    for (const sign of [-1, 1]) {
      box(cx + sign * 0.68, 0, z + 0.58, 0.23, height, 0.18, "roof");
      box(cx + sign * 1.4, height, z + 0.57, 0.21, 2, 0.2, "roof");
    }
    box(cx, 2.8, z + 1, 2.4, 0.25, 1.4, roof);
    box(cx, 0, z + 0.82, 2, 0.25, 0.75, "paving");
    box(cx + 2, height + 2, z - 2, 0.83, 2, 0.86, "cobble");
    box(cx + 2, height + 4, z - 2, 1.1, 0.32, 1.12, roof);
    lamp(cx - 1, 1.7, z + 0.94);
  }
  house(-5, -10, 5, "shingle");
  house(5, -12, 5, "blue");
  house(-5, -22, 4, "blue");
  house(6, -24, 4, "shingle");
  for (let x = -17; x <= 17; x++) {
    const height = 9 - Math.round(Math.abs(x - 1) * 0.48 + random());
    for (let y = 0; y < height; y++) put(x, y, -29, y >= height - 2 ? "plaster" : "stone");
  }
  for (const s of [-1, 1]) {
    const x = s * 3.34;
    box(x, 0, -3, 0.25, 3.8, 0.25, "log");
    box(x, 0, -3, 0.6, 0.65, 0.6, "cobble");
    box(x - s * 0.35, 3.42, -3, 1.33, 0.2, 0.26, "roof");
    lamp(x - s * 0.78, 2.7, -3);
    for (let z = -5; z < 5; z++) {
      box(s * 3.07, 0, z, 0.73, 0.38, 1, "planks");
      box(s * 3.07, 0.38, z, 0.7, 0.2, 1, "moss");
      for (let i = 0; i < 5; i++) {
        const tx = s * (2.79 + random() * 0.58), tz = z + random() - 0.5;
        box(tx, 0.58, tz, 0.09, 0.3, 0.09, "leaves");
        box(tx, 0.81 + random() * 0.15, tz, 0.22, 0.22, 0.2, i % 2 ? "blossom" : "crimson");
      }
    }
    for (let y = 0; y < 6; y++) put(s * 7, y, -3, "log");
    for (let y = 5; y < 9; y++) patch(s * 7, y, -3, y === 5 ? 2 : 3, "leaves");
  }
  for (let i = -24; i <= 24; i++) {
    const x = i / 5, y = 6.05 + x * x * 0.035;
    box(x, y, -7, 0.21, 0.075, 0.06, "roof");
    if (i % 5 !== 0) continue;
    const color: Block = i % 3 === 0 ? "copper" : i % 2 === 0 ? "blue" : "crimson";
    for (let j = 0; j < 3; j++) box(x, y - 0.24 * (j + 1), -7, 0.68 - j * 0.22, 0.25, 0.07, color);
  }
}

/** Oasis à l'ombre des palmes, temple à gradins et stèles incrustées. */
function desert({ put, box, lamp, random }: Builder) {
  for (let i = 0; i < 10; i++) {
    const radius = 9 - i;
    for (let x = -radius; x <= radius; x++) {
      put(x + 3, i, -19 - i, i === 9 ? "copper" : "cut");
      for (const s of [-1, 1]) put(s * radius + 3, i, -19 - i - Math.abs(x), "sandstone");
    }
    box(3, i + 0.87, -18.46 - i, 2 * radius + 1, 0.13, 0.25, "sandstone");
  }
  for (const s of [-1, 1]) {
    const x = 3 + s * 4;
    for (let y = 0; y <= 6; y++) for (let dx = -1; dx <= 1; dx++) {
      const motif = Math.abs(dx) + Math.abs(y - 3);
      put(x + dx, y, -17, motif === 1 || y === 5 ? "orange" : motif === 0 ? "blue" : "cut");
    }
    box(x, 6.76, -17, 3.54, 0.32, 1.5, "cut");
    box(x, 6.5, -17, 3.1, 0.27, 1.12, "copper");
  }
  for (let x = 2; x <= 4; x++) for (let y = 0; y < 4; y++) put(x, y, -17, "roof");
  for (const x of [2, 4]) box(x, 0, -16.46, 0.18, 3.92, 0.14, "log");
  for (const y of [0.7, 3.1]) box(3, y, -16.35, 2.92, 0.2, 0.11, "copper");
  box(3, 1.8, -16.37, 0.58, 0.58, 0.19, "blue");
  box(3, 4, -17, 4.9, 0.5, 1.32, "orange");
  for (const x of [1, 5]) {
    box(x, 0, -17, 0.9, 4, 1.2, "sandstone");
    box(x, 0, -16.3, 0.78, 0.74, 0.94, "blue");
    lamp(x, 0.74, -16.3);
  }
  for (const [x, z, h] of [[-4, -6, 5], [7, -11, 5], [-9, -14, 5]]) {
    for (let j = 0; j < h; j++) {
      const tx = x + (x < 0 ? 1 : -1) * (1 - j / h);
      box(tx, j, z, 0.61, 1, 0.64, "log");
      box(tx, j + 0.72, z, 0.74, 0.19, 0.74, "planks");
    }
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      for (let j = 0; j < 5; j++) {
        const r = 0.64 * j;
        box(x + Math.cos(a) * r, h + 0.6 * Math.sin(j * 1.02) + i % 2 * 0.47, z + Math.sin(a) * r, 1 - j * 0.1, 0.51, 0.79, i % 2 ? "palm" : "leaves");
      }
    }
    put(x, h, z, "palm");
  }
  for (const [x, z, h] of [[-3, -10, 2], [4, 1, 1], [-3, 2, 1], [-7, -11, 2]]) {
    for (let y = 0; y < h; y++) put(x, y, z, "cactus");
    box(x + 0.54, h - 1, z, 0.46, 0.54, 0.5, "cactus");
    box(x + 0.71, h - 0.6, z, 0.4, 0.8, 0.42, "cactus");
    box(x, h, z, 0.4, 0.2, 0.4, "blossom");
  }
  for (let i = 0; i < 52; i++) {
    const x = random() * 8 - 4, z = random() * 6 - 1;
    if (Math.abs(x) > 1.3 && (x < 0 || z > 0.6)) box(x, 0, z, 0.1 + random() * 0.25, 0.09, 0.18, "sandstone");
  }
  for (let i = 0; i < 4; i++) box(-3, 0.36 * i, -1.5, 1.47 - i * 0.21, 0.36, 1.47 - i * 0.21, i === 2 ? "blue" : "cut");
  lamp(-3, 1.44, -1.5);
}

/** Chaussée de basalte et portail au-dessus du lac de lave. */
function nether({ put, box, halo, random }: Builder) {
  for (let x = -22; x <= 22; x++) {
    for (let y = 2; y <= 3; y++) put(x, y, -17, "brick");
    if (x % 2 === 0) put(x, 4, -17, "brick");
    if (x % 2 === 0) box(x, 2.67, -16.38, 1.98, 0.29, 0.44, "basalt");
    if (Math.abs((x + 3) % 7) < 2) {
      for (let y = -2; y <= 7; y++) put(x, y, -17, "brick");
      put(x, 8, -17, "basalt");
      if ((x + 3) % 7 === 0) {
        for (const sign of [-1, 1]) {
          box(x + sign, -2, -16.46, 0.47, 10.1, 0.45, "basalt");
          box(x + sign, 8.67, -17, 0.67, 0.92, 0.68, "brick");
        }
        box(x, 8.38, -17, 3.4, 0.38, 1.42, "basalt");
        for (const y of [5.4, 6.7]) box(x, y, -16.42, 0.42, 0.82, 0.22, "lantern");
        halo(x, 5.94, -15.98, 0xff7624, 3);
      }
    }
    for (let y = 9 + Math.round(random() * 5); y < 16; y++) put(x, y, -14, "rack");
  }
  for (const [x, z] of [[-5, -8], [-9, -18], [11, -16], [5, -24]]) {
    for (let y = -2; y < 16; y++) {
      put(x, y, z, "lava");
      put(x - 1, y, z - 1, "rack");
    }
    for (const y of [-0.5, 3.5, 7.5]) halo(x, y, z + 0.62, 0xff4a03, 5);
  }
  for (let x = 2; x <= 6; x++) for (let y = 0; y < 7; y++) {
    put(x, y, -7, x === 2 || x === 6 || y === 0 || y === 6 ? "obsidian" : "portal");
  }
  for (const x of [2, 6]) for (const y of [0, 6]) {
    box(x, y, -7, 1.32, 1.08, 1.34, "basalt");
    box(x, y + 0.3, -6.31, 0.41, 0.42, 0.09, "crystal");
  }
  halo(4, 3.5, -5.3, 0xaa2eff, 5);
  for (const x of [2.67, 5.33]) box(x, 1, -6.46, 0.17, 5, 0.11, "crystal");
  for (const x of [-4, -2, 2, 6]) {
    const y = x === -2 ? 5.8 : 4.9;
    for (let i = 0; i < 23; i++) box(x, y + 0.6 + i * 0.28, -5, i % 2 ? 0.08 : 0.22, 0.27, 0.11, "basalt");
    box(x, y, -5, 0.49, 0.61, 0.49, "magma");
    halo(x, y + 0.3, -4.62, 0xff7900, 2);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const x = s * (5 + random() * 3);
      box(x, -2, random() * 7 - 5, 0.8, 2 + random() * 5, 1, "basalt");
    }
    for (const z of [-3, 2]) {
      box(s * 2.4, -0.5, z, 0.85, 1.5, 0.85, "brick");
      box(s * 2.4, 0.93, z, 1.02, 0.28, 1.02, "basalt");
      box(s * 2.4, 1.22, z, 0.46, 0.55, 0.46, "glow");
      box(s * 2.4, 1.76, z, 0.62, 0.13, 0.62, "brick");
      box(s * 2.4, 1.89, z, 0.27, 0.18, 0.27, "basalt");
      halo(s * 2.4, 1.48, z + 0.32, 0xff6a00, 2.7);
    }
    for (let z = -4; z <= 7; z += 2) box(s * 1.59, 0, z, 0.09, 0.016, 1.8, "magma");
  }
}

/** Îlots suspendus, colonnes et anneau de pierres gravées. */
function end({ put, patch, box, halo, random }: Builder) {
  for (const [x, y, z, r] of [[-14, 5, -26, 4], [6, 3, -27, 2], [12, 3, -10, 3], [-4, 3, -23, 1], [-7, 5, -31, 1], [6, 6, -33, 1], [5, -1, -10, 2], [-5, -2, -8, 2]]) {
    for (let j = 0; j < r * 2; j++) patch(x, y - 1 - j, z, r - Math.floor(j / 2), j === 0 ? "end" : "violet");
    put(x, y - 1 - r * 2, z, "crystal");
    if (r >= 2) {
      put(x, y, z, "chorus");
      box(x, y + 1, z, 0.43, 1.24, 0.47, "chorus");
      box(x, y + 2, z, 0.82, 0.64, 0.82, "bud");
    }
  }
  for (const { x, z, height } of towers) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (let y = -8; y < height; y++) put(x + i, y, z + j, "obsidian");
    }
    for (const dx of [-1, 1]) box(x + dx, -4, z + 1.51, 0.14, height + 3, 0.14, "violet");
    box(x, height - 0.4, z, 3.38, 0.4, 3.38, "violet");
    box(x, height - 0.59, z, 3.12, 0.2, 3.12, "crystal");
    halo(x, height + 0.7, z + 0.35, 0xd65dff, 6);
  }
  for (let i = 0; i < 64; i++) {
    const a = i * Math.PI / 32;
    box(Math.sin(a) * 2.3, 0.015, Math.cos(a) * 2.3, 0.17, 0.015, 0.17, i % 4 === 0 ? "rune" : "crystal");
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 17; j++) {
      const x = s * (2.9 + random() * 1.1), z = random() * 4 - 2;
      const h = random() * 0.86 + 0.22;
      box(x, 0, z, 0.32, h, 0.34, j % 4 ? "crystal" : "rune");
      box(x, h, z, 0.18, 0.17, 0.18, "rune");
    }
    halo(s * 3.3, 0.9, 1, 0x8c45ff, 4);
  }
}
