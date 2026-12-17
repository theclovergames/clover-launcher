import type { SkinViewer } from "skinview3d";
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute,
  Fog, Mesh, MeshLambertMaterial, NearestFilter, PCFSoftShadowMap, PlaneGeometry, ShadowMaterial, Vector3,
} from "three";

import { buildCamp } from "@/components/Camp";
import { api } from "@/lib/api";
import type { Scene } from "@/lib/appearance";
import { BLOCKS, cell, plant, surface, terrain, towers, type Block, type TerrainScene } from "@/lib/scenery";

export type WorldLight = { night: number; dusk: number; cover: number; lit: boolean };
const SIZE = 16;
const GRID = 8;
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

/** L'atlas reste en mémoire. Les cases absentes gardent un motif local avant le premier lancement. */
function atlas(redraw: () => void, version?: string | null) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE * GRID;
  const ctx = canvas.getContext("2d")!;
  const map = new CanvasTexture(canvas);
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
    const flower = name === "poppy" || name === "dandelion";
    const tuft = name === "short_grass" || name === "dead_bush";
    for (let j = 0; j < 256; j++) {
      const row = Math.floor(j / SIZE);
      const col = j % SIZE;
      const stem = col === 7 || col === 8;
      if (flower && !(row >= 5 && row < 9 && col >= 5 && col <= 10) && !(row >= 9 && stem)) continue;
      if (tuft && (row < 6 + (col * 7) % 10 || col % 3 === 0)) continue;
      const color = flower && row >= 9 ? "#579538" : tint[name] ?? (name === "grass_block_side" && row < 3 ? "#78aa41" : base);
      ctx.fillStyle = "#" + new Color(color).multiplyScalar(0.68 + 0.41 * (Math.sin(j * 197 + i) * 43758.5453 % 1 + 1) / 2).getHexString();
      ctx.fillRect(x + j % SIZE, y + row, 1, 1);
    }
  });
  if (version) void api.sceneryTextures(version).then(async (tiles) => {
    if (!tiles) return;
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
    names.forEach((name, i) => {
      const x = i % GRID * SIZE, y = Math.floor(i / GRID) * SIZE;
      const image = images.get(name);
      if (!image) return;
      ctx.clearRect(x, y, SIZE, SIZE);
      if (name === "glass") {
        ctx.fillStyle = "#665646";
        ctx.fillRect(x, y, SIZE, SIZE);
      }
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

function geometry(scene: TerrainScene) {
  const grid = terrain(scene);
  const cube = new BoxGeometry();
  const { position, normal, uv } = cube.attributes;
  const vertices: number[] = [], normals: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const clear = (id: Block | undefined) => !id || plant(id) || id === "leaves" || id === "foliage" || id === "window";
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
    faces.forEach(([dx, dy, dz], face) => {
      const adjacent = cell(x + dx, y + dy, z + dz);
      const other = grid.get(adjacent)?.id;
      if (!clear(other) || id === other || (dy < 0 && y < -2)) return;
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
        const shade = (dy ? 1 : dx ? 0.76 : 0.9) * (1 - 0.19 * occlusion);
        colors.push(shade, shade, shade);
      }
    });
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

function ground(biome: Exclude<Scene, "forest">, redraw: () => void, version?: string | null) {
  if (biome === "grove") {
    // Le sol de la capture reçoit uniquement l'ombre du joueur.
    const plane = new PlaneGeometry(14, 14).rotateX(-Math.PI / 2);
    return new Mesh(plane, new ShadowMaterial({ opacity: 0.48, color: 0x170f18 }));
  }
  const map = atlas(redraw, version);
  const material = new MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.4, side: DoubleSide });
  // Seules les vitres émettent de la lumière le soir.
  if (biome === "village") {
    const mask = document.createElement("canvas");
    mask.width = mask.height = GRID;
    const brush = mask.getContext("2d")!;
    const glass = names.indexOf("glass");
    brush.fillStyle = "#ffb644";
    brush.fillRect(glass % GRID, Math.floor(glass / GRID), 1, 1);
    material.emissiveMap = new CanvasTexture(mask);
    material.emissiveMap.magFilter = material.emissiveMap.minFilter = NearestFilter;
  }
  return new Mesh(geometry(biome), material);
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
export function buildWorld(viewer: SkinViewer, biome: Scene, sky: HTMLElement, redraw: () => void, version?: string | null) {
  if (biome === "forest") {
    const moon = new DirectionalLight(0x56b6ff, 5.2);
    enableShadows(viewer, moon, 46, 512);
    return buildCamp(viewer, moon, redraw);
  }
  const { scene, controls, camera } = viewer;
  const world = ground(biome, redraw, version);
  const { material } = world;
  const captured = material instanceof ShadowMaterial;
  world.scale.setScalar(SIZE);
  world.position.y = -SIZE;
  world.receiveShadow = true;
  world.castShadow = !captured;
  scene.add(world);
  const fog = new Fog(0xbde2ff, 175, 740);
  if (!captured) scene.fog = fog;
  const sun = new DirectionalLight(0xffefd7, 1.65);
  sun.position.set(-68, 128, 48);
  // Conserver la clairière dans le champ même après un tour complet du personnage.
  const project = () => {
    if (biome !== "end") return;
    camera.updateMatrixWorld();
    towers.forEach(({ x, height, z }, i) => {
      const p = world.localToWorld(new Vector3(x, height + 0.65, z)).project(camera);
      sky.style.setProperty(`--crystal-${i}-x`, `${50 * (1 + p.x)}%`);
      sky.style.setProperty(`--crystal-${i}-y`, `${50 * (1 - p.y)}%`);
    });
  };
  const orbit = () => {
    const angle = controls.getAzimuthalAngle();
    if (captured) {
      // La lumière reste du côté ensoleillé du chemin quand on fait tourner le skin.
      sun.position.set(82, 138, -35).applyAxisAngle(camera.up, angle);
    } else {
      world.rotation.y = biome === "end" ? angle : angle - 0.16 * Math.sin(angle) - 0.06;
    }
    project();
    redraw();
  };
  controls.minPolarAngle = controls.maxPolarAngle = Math.PI / 2 - 0.11;
  controls.update();
  orbit();
  controls.addEventListener("change", orbit);
  camera.far = 980;
  camera.updateProjectionMatrix();

  enableShadows(viewer, sun, captured ? 42 : 100, captured ? 512 : 1024);
  scene.add(sun);
  viewer.cameraLight.decay = 0;
  viewer.cameraLight.intensity = 0.82;
  let last: WorldLight | undefined;
  function light({ night, cover, dusk, lit }: WorldLight) {
    if (last && last.night === night && last.cover === cover && last.dusk === dusk && last.lit === lit) return;
    last = { night, cover, dusk, lit };
    if (!captured && biome === "village") material.emissive.setHex(lit ? 0xffffff : 0);
    const fixed = biome === "nether" || biome === "end";
    const dark = fixed ? 0 : night;
    fog.color.setHex(biome === "nether" ? 0x7d201e : biome === "end" ? 0x24103e : 0xbde2ff);
    if (!fixed) fog.color.lerp(new Color(0xffab6f), dusk).lerp(new Color(0x192644), dark).lerp(new Color(0x8597ae), cover * 0.52);
    viewer.globalLight.color.setHex(0xffffff).lerp(new Color(0xa3b7ff), dark);
    viewer.globalLight.intensity = 1.95 - dark * 0.18;
    sun.intensity = fixed ? 1.2 : (1.45 - dark * 0.86) * (1 - 0.6 * cover);
    if (captured) material.opacity = 0.48 - 0.23 * dark - 0.12 * cover;
    else material.color.setHex(0xffffff).lerp(new Color(0x839ad1), dark);
    redraw();
  }

  return {
    light,
    project,
    dispose() {
      controls.removeEventListener("change", orbit);
      scene.remove(world, sun);
      world.geometry.dispose();
      if (!captured) {
        material.emissiveMap?.dispose();
        material.map?.dispose();
      }
      material.dispose();
      sun.shadow.dispose();
    },
  };
}
