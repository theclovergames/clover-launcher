import type { Scene } from "./appearance";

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
  path: ["dirt_path_top", 0xb6995a],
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
} satisfies Record<string, Surface>;

export type Block = keyof typeof BLOCKS;
export const surface = (id: Block): Surface => BLOCKS[id];
export const plant = (id: Block) => id === "red" || id === "yellow" || id === "tall" || id === "bush";
// Les trois coordonnées restent dans [-64, 63] pour toute la scène.
export const cell = (x: number, y: number, z: number) => x + 128 * (y + 128 * z);

export const towers = [
  { x: -6, z: -16, height: 5 },
  { x: 5, z: -11, height: 4 },
];

export type TerrainScene = Exclude<Scene, "forest" | "grove">;

export function terrain(scene: TerrainScene) {
  const tiles = new Map<number, { x: number; y: number; z: number; id: Block }>();
  const put = (x: number, y: number, z: number, id: Block) => tiles.set(cell(x, y, z), { x, y, z, id });
  let seed = 164;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const desert = scene === "desert";
  const nether = scene === "nether";
  const end = scene === "end";
  const temperate = scene === "village";
  const heights = new Map<number, number>();
  const level = (x: number, z: number) => heights.get(cell(x, 0, z)) ?? 0;
  // Le joueur est en (0, 0, 0), la caméra regarde vers les Z négatifs.
  for (let x = -32; x <= 32; x++) for (let z = -42; z <= 6; z++) {
    const distance = Math.hypot(x, z);
    const hills = Math.sin(x * 0.26 + z * 0.09) + Math.cos(z * 0.31) + Math.sin((x + z) * 0.54) * 0.36;
    const river = Math.abs(z + 9 + Math.cos(x * 0.36) * 3);
    const shore = nether && river < 3;
    let h = Math.floor(Math.max(0, distance - 5) * 0.23 + hills * 1.65 + random() * 0.55);
    if ((end && distance < 20) || distance <= 6 || (scene === "village" && z > -16 && Math.abs(x) < 14)) h = 0;
    else if (shore) h = -1;
    else h = Math.max(0, h);
    heights.set(cell(x, 0, z), h);
    const path = scene === "village" && Math.abs(x - Math.round(Math.sin(z * 0.24) * 2)) <= 1;
    const surface = end ? "end" : nether ? (shore ? "lava" : random() < 0.045 ? "magma" : "rack") :
      desert ? "sand" : path ? "path" : "grass";
    put(x, h - 1, z, surface);
    for (let j = 2; j <= 5; j++) put(x, h - j, z, end ? "end" : nether ? "rack" : desert ? "sandstone" : j === 2 ? "dirt" : "stone");
    if (distance < 2.4 || shore || path || (z > -4 && Math.abs(x) < 3)) continue;
    if (temperate && random() < 0.24) {
      put(x, h, z, random() < 0.8 ? "tall" : random() < 0.5 ? "red" : "yellow");
    } else if (desert && random() < 0.04) put(x, h, z, "bush");
  }

  function tree(x: number, z: number, birch: boolean) {
    const bottom = level(x, z);
    if (bottom < 0) return;
    const h = bottom + (birch ? 6 : 4 + Math.floor(random() * 2));
    for (let y = h - 2; y <= h + 1; y++) {
      const radius = y < h ? 2 : 1;
      for (let a = -radius; a <= radius; a++) for (let b = -radius; b <= radius; b++) {
        if (Math.abs(a * b) === radius * radius && (y > h || random() < 0.5)) continue;
        put(x + a, y, z + b, birch ? "foliage" : "leaves");
      }
    }
    for (let y = bottom; y < h; y++) put(x, y, z, birch ? "birch" : "log");
  }

  for (let x = -28; x <= 28; x += 4) for (let z = -36; z < -4; z += 4) {
    const u = x + Math.floor(random() * 3) - 1;
    if (z > -16 && Math.abs(u) < 12) continue;
    if (temperate && random() < 0.62) tree(u, z, random() < 0.24);
    if (desert && random() < 0.38) for (let j = 0; j < 3; j++) put(u, level(u, z) + j, z, "cactus");
    if (end && z < -20 && random() < 0.25) {
      const y = level(u, z);
      for (let j = 0; j < 4; j++) put(u, y + j, z, "chorus");
      put(u + 1, y + 2, z, "chorus");
      put(u, y + 4, z, "bud");
      put(u + 1, y + 3, z, "bud");
    }
  }

  for (const side of [-1, 1]) {
    const cx = side * 7;
    const cz = side < 0 ? -9 : -12;
    if (scene === "village") {
      for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
        for (let y = 0; y < 5; y++) {
          const wall = Math.abs(x) === 3 || Math.abs(z) === 3;
          if (!wall) {
            tiles.delete(cell(cx + x, y, cz + z));
            continue;
          }
          const window = (y === 1 || y === 2) && (Math.abs(x) === 2 || Math.abs(z) === 2);
          const door = x === 0 && z === 3 && y < 2;
          put(cx + x, y, cz + z, Math.abs(x * z) === 9 ? "log" : door ? "roof" : y === 0 ? "cobble" : window ? "window" : "planks");
        }
      }
      for (let i = 0; i <= 4; i++) for (let x = i - 4; x <= 4 - i; x++) for (let z = -4; z <= 4; z++)
        put(cx + x, 5 + i, cz + z, Math.abs(x) === 4 - i || Math.abs(z) === 4 ? "roof" : "planks");
      for (let y = 6; y < 10; y++) put(cx + 2, y, cz, "cobble");
      tree(side * 4, -18, false);
    }
    if (desert) {
      const x = side * 5;
      for (let a = -2; a <= 2; a++) for (let z = -15; z <= -11; z++) for (let y = 0; y <= 8; y++)
        put(x + a, y, z, y === 8 ? "cut" : (Math.abs(a) === 1 && y >= 4 && y <= 5) || (a === 0 && (y === 3 || y === 6)) ? "orange" : "sandstone");
      for (let i = 0; i < 9; i++) for (let j = i - 9; j <= 9 - i; j++)
        put(j, i, -14 - i, "sandstone");
      for (let y = 0; y < 3; y++) put(side * 3, y, side < 0 ? -4 : -7, "cactus");
    }
    if (nether) {
      for (let y = 0; y < 18; y++) put(side * 6, y, -10, "lava");
      for (let i = 0; i < 3; i++) put(side * 3, i, -4, i === 2 ? "glow" : "brick");
    }
  }
  if (nether) {
    for (let x = -16; x <= 16; x++) {
      for (let j = 0; j < 3; j++) put(x, 6 + j, -17, "brick");
      if (Math.abs(x % 7) <= 1) for (let y = 0; y < 6; y++) put(x, y, -17, "brick");
      if (x % 3 === 0) put(x, 9, -17, "brick");
    }
  }
  if (end) for (const { x, z, height } of towers) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (let y = 0; y < height; y++) put(x + i, y, z + j, "obsidian");
    }
  }
  return tiles;
}
