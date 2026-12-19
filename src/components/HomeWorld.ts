import type { SkinViewer } from "skinview3d";
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute,
  Fog, Mesh, MeshLambertMaterial, NearestFilter, PCFSoftShadowMap, PointLight, Sprite, SpriteMaterial, Vector3,
} from "three";

import { buildCamp } from "@/components/Camp";
import { sceneryMotion } from "@/components/SceneryMotion";
import { api } from "@/lib/api";
import { BLOCKS, cell, plant, surface, terrain, towers, type Block, type Halo, type TerrainScene } from "@/lib/scenery";
import { pixel } from "@/lib/scenery-pixels";

export type WorldLight = { night: number; dusk: number; cover: number; lit: boolean };
const BLOCK_SIZE = 8;
const SIZE = 16;
const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const tint: Record<string, string> = {
  grass_block_top: "#88bb56", grass_block_side_overlay: "#88bb56", short_grass: "#84bc4e",
  oak_leaves: "#68a435", birch_leaves: "#80a755",
};
const textures = new Map<string, number>();
for (const [side, color, top, bottom] of (Object.keys(BLOCKS) as Block[]).map(surface)) {
  textures.set(side, color);
  if (top) textures.set(top, color);
  if (bottom) textures.set(bottom, color);
}
const names = [...textures.keys()];
const GRID = Math.ceil(Math.sqrt(names.length));

/** L'atlas reste en mémoire. Les cases absentes gardent un motif local avant le premier lancement. */
function atlas(redraw: () => void, version?: string | null) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE * GRID;
  const ctx = canvas.getContext("2d")!;
  const map = new CanvasTexture(canvas);
  let disposed = false;
  map.addEventListener("dispose", () => { disposed = true; });
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  const tile = document.createElement("canvas");
  tile.width = tile.height = SIZE;
  const brush = tile.getContext("2d")!;
  const paint = (name: string, image: HTMLImageElement, x: number, y: number) => {
    brush.clearRect(0, 0, SIZE, SIZE);
    brush.drawImage(image, 0, 0, SIZE, SIZE, 0, 0, SIZE, SIZE);
    if (tint[name]) {
      brush.globalCompositeOperation = "multiply";
      brush.fillStyle = tint[name];
      brush.fillRect(0, 0, SIZE, SIZE);
      brush.globalCompositeOperation = "destination-in";
      brush.drawImage(image, 0, 0, SIZE, SIZE, 0, 0, SIZE, SIZE);
      brush.globalCompositeOperation = "source-over";
    }
    ctx.drawImage(tile, x, y);
  };
  names.forEach((name, i) => {
    const x = i % GRID * SIZE, y = Math.floor(i / GRID) * SIZE;
    const base = textures.get(name)!;
    const image = ctx.createImageData(SIZE, SIZE);
    for (let j = 0; j < SIZE * SIZE; j++) {
      const color = pixel(name, base, j % SIZE, Math.floor(j / SIZE));
      if (color === null) continue;
      image.data.set([color >> 16, (color >> 8) & 255, color & 255, 255], j * 4);
    }
    ctx.putImageData(image, x, y);
  });
  if (version) void api.sceneryTextures(version).then(async (tiles) => {
    if (disposed || !tiles) return;
    const images = new Map<string, HTMLImageElement>();
    await Promise.all(Object.entries(tiles).map(async ([name, url]) => {
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
        images.set(name, image);
      } catch {
        // Une texture abîmée ne doit pas masquer les autres blocs.
      }
    }));
    if (disposed) return;
    names.forEach((name, i) => {
      const x = i % GRID * SIZE, y = Math.floor(i / GRID) * SIZE;
      const image = images.get(name);
      if (!image || name === "glass") return;
      ctx.clearRect(x, y, SIZE, SIZE);
      paint(name, image, x, y);
      const overlay = images.get("grass_block_side_overlay");
      if (name === "grass_block_side" && overlay) paint("grass_block_side_overlay", overlay, x, y);
    });
    map.needsUpdate = true;
    redraw();
  }).catch(() => {
    // Le motif local reste utilisable même si le client est en cours de réparation.
  });
  return map;
}

function geometry({ tiles: grid, details }: ReturnType<typeof terrain>, scene: TerrainScene) {
  const cube = new BoxGeometry();
  const { position, normal, uv } = cube.attributes;
  const vertices: number[] = [], normals: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const clear = (id: Block | undefined) => !id || plant(id) || id === "leaves" || id === "foliage" || id === "blossom" || id === "palm";
  const quad = (start: number) => indices.push(start, start + 2, start + 1, start + 2, start + 3, start + 1);
  const sample = (name: string, u: number, v: number) => {
    const index = names.indexOf(name);
    uvs.push((index % GRID + 0.005 + u * 0.99) / GRID, 1 - (Math.floor(index / GRID) + 0.995 - v * 0.99) / GRID);
  };
  for (const { id, x, y, z } of grid.values()) {
    const [side, , top, bottom] = surface(id);
    if (plant(id)) {
      for (const direction of [-1, 1]) {
        quad(vertices.length / 3);
        for (let i = 0; i < 4; i++) {
          const u = i % 2, v = i < 2 ? 1 : 0;
          vertices.push(x + (u - 0.5) * 0.84, y + v, z + direction * (u - 0.5) * 0.84);
          normals.push(0, 1, 0);
          colors.push(1, 1, 1);
          sample(side, u, v);
        }
      }
      continue;
    }
    const variation = 0.97 + 0.03 * Math.cos(x * 312 + y * 280 + z * 211);
    faces.forEach(([dx, dy, dz], face) => {
      const adjacent = cell(x + dx, y + dy, z + dz);
      const other = grid.get(adjacent)?.id;
      if (!clear(other) || id === other || (dy < 0 && y < -2 && scene !== "end")) return;
      const texture = dy > 0 ? top ?? side : dy < 0 ? bottom ?? top ?? side : side;
      quad(vertices.length / 3);
      for (let i = face * 4; i < face * 4 + 4; i++) {
        const a = position.getX(i), b = position.getY(i), c = position.getZ(i);
        vertices.push(x + a, y + 0.5 + b, z + c);
        normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
        sample(texture, uv.getX(i), uv.getY(i));
        // Occlusion des coins par les deux blocs voisins de cette face.
        const first = dx ? cell(0, b * 2, 0) : cell(a * 2, 0, 0);
        const second = dz ? cell(0, b * 2, 0) : cell(0, 0, c * 2);
        const occlusion = Number(!clear(grid.get(adjacent + first)?.id)) + Number(!clear(grid.get(adjacent + second)?.id));
        const shade = variation * (dy ? 1 : dx ? 0.79 : 0.94) * (1 - 0.21 * occlusion);
        colors.push(shade, shade, shade);
      }
    });
  }
  for (const { id, x, y, z, w, h, d } of details) {
    const [side, , top] = surface(id);
    for (let i = 0; i < position.count; i++) {
      if (i % 4 === 0) quad(vertices.length / 3);
      vertices.push(x + position.getX(i) * w, y + (0.5 + position.getY(i)) * h, z + position.getZ(i) * d);
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      sample(normal.getY(i) && top ? top : side, uv.getX(i), uv.getY(i));
      const shade = normal.getY(i) ? 1 : normal.getX(i) ? 0.77 : 0.92;
      colors.push(shade, shade, shade);
    }
  }
  cube.dispose();
  const mesh = new BufferGeometry();
  mesh.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  mesh.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  mesh.setAttribute("color", new Float32BufferAttribute(colors, 3));
  mesh.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  return mesh;
}

// L'émission des matériaux reste indépendante des ombres du personnage.
const emission: Record<string, string> = {
  lantern: "#ffb447", glowstone: "#ff962c", lava_still: "#ff4500", portal: "#6612a2",
  crystal: "#6431b3", rune: "#30afc4", blossom: "#3d1124", cascade: "#0c2431", water: "#024249",
};

function lightMap() {
  const mask = document.createElement("canvas");
  mask.width = mask.height = GRID;
  const brush = mask.getContext("2d")!;
  names.forEach((name, i) => {
    brush.fillStyle = emission[name] ?? "#000";
    brush.fillRect(i % GRID, Math.floor(i / GRID), 1, 1);
  });
  const map = new CanvasTexture(mask);
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  const glass = names.indexOf("glass");
  const windows = (lit: boolean) => {
    brush.fillStyle = lit ? "#ffa336" : "#471905";
    brush.fillRect(glass % GRID, Math.floor(glass / GRID), 1, 1);
    map.needsUpdate = true;
  };
  return { map, windows };
}

function halos(lights: Halo[]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const falloff = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  falloff.addColorStop(0, "#ffffffd0");
  falloff.addColorStop(0.35, "#ffffff47");
  falloff.addColorStop(1, "#ffffff00");
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new CanvasTexture(canvas);
  const sprites = lights.map(({ x, y, z, size, color }) => {
    const sprite = new Sprite(new SpriteMaterial({
      color, map: texture, depthWrite: false, transparent: true, fog: false,
    }));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(size);
    return sprite;
  });
  return { sprites, dispose() {
    texture.dispose();
    for (const sprite of sprites) sprite.material.dispose();
  } };
}

function enableShadows(viewer: SkinViewer, sun: DirectionalLight, span: number, size: number) {
  sun.castShadow = true;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 330 });
  sun.shadow.normalBias = 0.18;
  sun.shadow.bias = -0.0005;
  viewer.renderer.shadowMap.enabled = true;
  viewer.renderer.shadowMap.type = PCFSoftShadowMap;
  viewer.playerObject.traverse((part) => { part.castShadow = true; });
}

/** Le modèle fait 32 pixels de haut, soit deux blocs. Le sol touche la base des jambes. */
export function buildCampWorld(viewer: SkinViewer, redraw: () => void, onUnavailable: () => void) {
  const moon = new DirectionalLight(0x56b6ff, 5.2);
  enableShadows(viewer, moon, 46, 512);
  return buildCamp(viewer, moon, redraw, onUnavailable);
}

/** Les anciens terrains ne sont plus montés sur l’accueil. */
export function buildWorld(viewer: SkinViewer, biome: TerrainScene, sky: HTMLElement, redraw: () => void, version?: string | null) {
  const { scene, controls, camera } = viewer;
  const layout = terrain(biome);
  const motion = sceneryMotion(biome);
  const glow = halos(layout.lights);
  const lights = lightMap();
  const map = atlas(redraw, version);
  const material = new MeshLambertMaterial({
    map, vertexColors: true, alphaTest: 0.4, side: DoubleSide, emissive: 0xffffff, emissiveMap: lights.map,
  });
  const world = new Mesh(geometry(layout, biome), material);
  world.scale.setScalar(BLOCK_SIZE);
  world.position.y = -16;
  world.receiveShadow = world.castShadow = true;
  world.add(motion.mesh, ...glow.sprites);
  const style = LIGHTING[biome];
  const fixed = biome === "nether" || biome === "end";
  const fog = new Fog(style.mist);
  scene.fog = fog;
  const sun = new DirectionalLight(style.sun);
  enableShadows(viewer, sun, 84, 1024);
  // La lumière frontale suit la caméra, le contre-jour suit le soleil du décor.
  const fill = new PointLight(fixed ? 0xffc7cf : 0xffe6c6, fixed ? 330 : 165, 60, 2);
  const local = new PointLight(style.lamp, style.power, 57, 2);
  scene.add(world, sun, local, fill);
  viewer.cameraLight.decay = 0;
  viewer.cameraLight.intensity = fixed ? 1.08 : 1.12;

  const project = () => {
    const distance = camera.position.length();
    fog.near = distance + 8;
    fog.far = distance + style.range;
    if (biome !== "end") return;
    camera.updateMatrixWorld();
    towers.forEach(({ x, height, z }, i) => {
      const p = world.localToWorld(new Vector3(x, height + 0.65, z)).project(camera);
      sky.style.setProperty(`--crystal-${i}-x`, `${50 * (1 + p.x)}%`);
      sky.style.setProperty(`--crystal-${i}-y`, `${50 * (1 - p.y)}%`);
    });
  };
  world.rotation.y = style.turn;
  sun.position.set(-96, 142, -48);
  fill.position.set(6, 15, 26);
  local.position.set(...style.at);
  controls.minPolarAngle = controls.maxPolarAngle = Math.PI / 2 - style.tilt;
  controls.update();
  project();

  let last: WorldLight | undefined;
  let brightness = 0.5;
  function light({ night, cover, dusk, lit }: WorldLight) {
    if (last && last.night === night && last.cover === cover && last.dusk === dusk && last.lit === lit) return;
    last = { night, cover, dusk, lit };
    if (biome === "village") lights.windows(lit);
    if (!fixed) fog.color.setHex(style.mist).lerp(new Color(0xff9063), dusk).lerp(new Color(0x444984), night).lerp(new Color(0x8793a7), cover * 0.45);
    const dark = fixed ? 0 : night;
    viewer.globalLight.color.setHex(style.ambient).lerp(new Color(0x9cacff), dark);
    viewer.globalLight.intensity = fixed ? 1.65 : 1.89 - dark * 0.32;
    sun.intensity = fixed ? 1.4 : (1.99 - dark * 0.84) * (1 - 0.6 * cover);
    sun.color.setHex(style.sun).lerp(new Color(0xff9461), fixed ? 0 : dusk).lerp(new Color(0x8db6ff), dark);
    material.color.setHex(0xffffff).lerp(new Color(0xd0d2ff), dark);
    brightness = fixed ? 0.51 : 0.18 + 0.41 * dark;
    for (const sprite of glow.sprites) sprite.material.opacity = brightness;
    redraw();
  }

  return {
    light,
    project,
    frame(t: number) {
      motion.frame(t);
      for (let i = 0; i < glow.sprites.length; i++) {
        glow.sprites[i].material.opacity = brightness * (0.93 + 0.12 * Math.sin(t * 3 + i * 7));
      }
    },
    dispose() {
      scene.remove(world, sun, local, fill);
      scene.fog = null;
      world.geometry.dispose();
      motion.dispose();
      glow.dispose();
      lights.map.dispose();
      map.dispose();
      material.dispose();
      sun.shadow.dispose();
    },
  };
}

type Lighting = {
  mist: number; range: number; ambient: number; sun: number; lamp: number;
  at: [number, number, number]; power: number; turn: number; tilt: number;
};

const LIGHTING: Record<TerrainScene, Lighting> = {
  grove: { mist: 0x85d5d4, range: 226, ambient: 0xd1e4ff, sun: 0xffe399, lamp: 0xffab59, at: [16, -2, -11], power: 315, turn: 0.025, tilt: 0.125 },
  village: { mist: 0x99cced, range: 293, ambient: 0xe7eeff, sun: 0xffda9b, lamp: 0xffae59, at: [-21, 8, -15], power: 340, turn: -0.045, tilt: 0.087 },
  desert: { mist: 0xffad5b, range: 350, ambient: 0xffdebf, sun: 0xffbd69, lamp: 0xffbb60, at: [-23, 3, -9], power: 260, turn: -0.033, tilt: 0.089 },
  nether: { mist: 0xc9381b, range: 268, ambient: 0xff8875, sun: 0xe4acff, lamp: 0xff6423, at: [-20, 1, -4], power: 900, turn: 0.035, tilt: 0.083 },
  end: { mist: 0x663aa4, range: 248, ambient: 0xc3b7ff, sun: 0xc090ff, lamp: 0x66edff, at: [23, 1, -8], power: 660, turn: 0, tilt: 0.092 },
};
