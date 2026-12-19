/** Motifs de 16 × 16 pour les blocs locaux et les surfaces manquantes du client. */
function grain(x: number, y: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function shade(base: number, light: number) {
  const scale = (v: number) => Math.min(255, Math.max(0, Math.round(v * light)));
  return (scale(base >> 16) << 16) | (scale((base >> 8) & 255) << 8) | scale(base & 255);
}

export function pixel(name: string, base: number, x: number, y: number): number | null {
  const r = grain(x, y), chunk = grain(x >> 1, y >> 1);
  const wood = name === "oak_log" || name === "birch_log";
  const strip = Math.floor(y / 4);
  const joint = (x + (strip % 2) * 8) % 16;
  const edge = Math.min(x, y, 15 - x, 15 - y);
  const noise = 0.79 + chunk * 0.23 + r * 0.14;
  if (name === "glass" || name === "lantern") {
    if (!edge) return 0x984723;
    return shade(y < 10 ? 0xffc157 : 0xf3832e, 0.95 + r * 0.1);
  }
  if (name === "short_grass" || name === "dead_bush") {
    const blade = x + Math.floor((15 - y) * (x < 8 ? 0.3 : -0.3));
    return y > 3 + grain(blade, 2) * 10 && blade % 3 !== 1 ? shade(base, noise + (10 - y) * 0.042) : null;
  }
  if (name === "poppy" || name === "dandelion" || name === "iris") {
    if (Math.abs(x - 7) + Math.abs(y - 6) < 4) return r < 0.18 ? 0xffcd48 : shade(base, noise);
    if (y > 6 && (x === 7 || x === 8 || Math.abs(y - 14 + Math.abs(x - 7)) < 2)) return shade(0x67a831, noise);
    return null;
  }
  if (name === "blossom" || name.endsWith("_leaves") || name === "palm") {
    if (r < 0.09) return null;
    return shade(base, 0.57 + chunk * 0.55 + r * 0.3);
  }
  if (name === "grass_block_side" && y < 2 + grain(x, 3) * 4) return shade(0x67963c, noise);
  if (name === "water" || name === "cascade" || name === "lava_still") {
    const streak = name === "cascade" ? grain(x, y >> 3) : grain(x >> 2, y);
    const hot = name === "lava_still";
    if (streak > 0.89) return hot ? 0xffbf21 : name === "cascade" ? 0xd5fffc : 0x73dddb;
    return shade(hot ? 0xff5605 : base, 0.78 + 0.38 * streak + r * 0.1);
  }
  if (name === "portal") {
    const wave = Math.sin(Math.hypot(x - 6, y - 10) * 1.15 + 0.5 * (x + y));
    return r > 0.97 ? 0xff9dfa : shade(0xab30ff, 0.76 + 0.16 * wave + 0.24 * chunk);
  }
  if (name === "crystal" || name === "rune") return shade(base, 0.65 + x / 42 + (15 - y) / 34 + r * 0.07);
  if (name === "magma") return chunk > 0.74 ? 0xff9c13 : shade(0x64212c, noise);
  if (wood || name === "cactus_side" || name === "basalt") return shade(base, 0.57 + grain(x, 0) * 0.46 + 0.24 * chunk);
  if (name.endsWith("_planks")) {
    if (y % 4 === 3 || !joint) return shade(base, 0.55);
    return shade(base, 0.69 + grain(x >> 2, y) * 0.21 + grain(strip, 0) * 0.26 + r * 0.14);
  }
  if (name === "shingle" || name === "nether_bricks" || name === "lapis" || name === "sandstone") {
    const offset = (x + 4 * (strip % 2)) % 8;
    const seam = !offset || y % 4 === 3;
    return shade(base, noise * (seam ? 0.72 : 0.91 + 0.22 * grain(x - offset, strip)));
  }
  if (name === "cobblestone" || name === "paving") {
    const row = y >> 3, col = (x + row * 4) % 8;
    const line = !col || !(y % 8) || ((col === 1 || col === 7) && (y % 8 === 1 || y % 8 === 7));
    return shade(base, line ? noise * 0.61 : 0.61 + 0.36 * grain(x - col, row) + noise * 0.21);
  }
  if (name === "violet" || name === "cut_sandstone") return shade(base, !edge ? 0.66 : edge === 1 ? 1.04 : noise * 0.96);
  if (name === "sand" || name === "plaster") return shade(base, 0.59 + noise * 0.42);
  if (name === "obsidian" || name === "end_stone") return shade(base, chunk < 0.15 ? 0.64 : noise);
  return shade(base, noise);
}
