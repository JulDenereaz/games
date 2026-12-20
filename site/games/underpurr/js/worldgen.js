// Builds one chunk of the world from the seed. The same seed always gives the same world.
import { B, W } from './blocks.js';
import { CHUNK_W, WORLD_H, WATER_Y } from './tuning.js';
import { hash2, noise1, noise2, fbm1, fbm2 } from './noise.js';

export function surfaceY(x, seed) {
  const h = 84 + (fbm1(x / 110, seed, 4) - 0.5) * 70 + (noise1(x / 17, seed + 7) - 0.5) * 6;
  return Math.floor(h);
}

function dirtDepth(x, seed) { return 3 + Math.floor(noise1(x / 9, seed + 9) * 4); }

// Sand on the banks: this column or one close by is under the water line.
function nearWater(x, seed) {
  for (let o = -3; o <= 3; o++) if (surfaceY(x + o, seed) >= WATER_Y) return true;
  return false;
}

function isCave(x, y, surf, seed) {
  const depth = y - surf;
  if (depth < 6) return false;
  if (Math.abs(x) < 7 && depth < 22) return false;          // keep the spawn solid
  if (surf >= WATER_Y - 1 && depth < 14) return false;      // don't drain ponds
  const d = Math.min(1, depth / 70);
  if (Math.abs(noise2(x / 22, y / 10, seed + 3) - 0.5) < 0.028 + 0.016 * d) return true;
  if (Math.abs(noise2(x / 14, y / 24, seed + 4) - 0.5) < 0.022 + 0.012 * d) return true;
  return fbm2(x / 30, y / 18, seed + 5) > 0.72 - 0.08 * d;
}

function treeAt(x, seed) {
  const h = hash2(x, 1, seed + 20);
  if (h > 0.17) return null;
  for (let o = -2; o <= 2; o++) if (o && hash2(x + o, 1, seed + 20) < h) return null;
  const surf = surfaceY(x, seed);
  if (nearWater(x, seed)) return null;
  // no tree on a steep spot
  if (Math.abs(surfaceY(x - 1, seed) - surf) > 1 || Math.abs(surfaceY(x + 1, seed) - surf) > 1) return null;
  return { surf, height: 4 + Math.floor(hash2(x, 2, seed + 20) * 4) };
}

export function generateChunk(cx, seed) {
  const tiles = new Uint8Array(CHUNK_W * WORLD_H);
  const walls = new Uint8Array(CHUNK_W * WORLD_H);
  const x0 = cx * CHUNK_W;
  for (let lx = 0; lx < CHUNK_W; lx++) {
    const x = x0 + lx;
    const surf = surfaceY(x, seed);
    const dd = dirtDepth(x, seed);
    const shore = nearWater(x, seed);
    for (let y = 0; y < WORLD_H; y++) {
      const i = y * CHUNK_W + lx;
      let t = B.AIR, w = W.NONE;
      if (y < surf) {
        t = y >= WATER_Y ? B.WATER : B.AIR;
      } else {
        const stoneLayer = y >= surf + dd;
        w = stoneLayer ? W.STONE : W.DIRT;
        if (y === surf) t = shore ? B.SAND : B.GRASS;
        else if (!stoneLayer) t = shore ? B.SAND : B.DIRT;
        else {
          t = B.STONE;
          if (noise2(x / 4, y / 4, seed + 11) > 0.84 && y > surf + 4) t = B.COAL_ORE;
          else if (y > 105 && noise2(x / 4, y / 4, seed + 12) > 0.855) t = B.COPPER_ORE;
          else if (y > 140 && noise2(x / 3.5, y / 3.5, seed + 13) > 0.865) t = B.IRON_ORE;
        }
        if (isCave(x, y, surf, seed)) t = B.AIR;
        if (y >= WORLD_H - 1 || (y >= WORLD_H - 4 && hash2(x, y, seed + 30) < (y - (WORLD_H - 5)) / 4)) t = B.BEDROCK;
      }
      tiles[i] = t; walls[i] = w;
    }
  }
  // trees, including those rooted in neighbouring chunks whose crowns reach into this one
  for (let x = x0 - 2; x < x0 + CHUNK_W + 2; x++) {
    const tr = treeAt(x, seed);
    if (!tr) continue;
    const top = tr.surf - tr.height;
    const put = (tx, ty, id) => {
      const lx = tx - x0;
      if (lx < 0 || lx >= CHUNK_W || ty < 0) return;
      const i = ty * CHUNK_W + lx;
      if (id === B.LOG || tiles[i] === B.AIR) tiles[i] = id;
    };
    for (let y = tr.surf - 1; y >= top; y--) put(x, y, B.LOG);
    const crown = [[-1, 1, -2], [-2, 2, -1], [-2, 2, 0], [-2, 2, 1], [-1, 1, 2]];
    for (const [a, b, dy] of crown) for (let dx = a; dx <= b; dx++) {
      if (dx === 0 && dy >= 0) continue;
      if (Math.abs(dx) === 2 && hash2(x + dx, top + dy, seed + 21) < 0.3) continue;
      put(x + dx, top + dy, B.LEAVES);
    }
  }
  return { tiles, walls };
}

// A dry, open spot on the surface near x for the cat to start.
export function findSpawn(seed) {
  for (let d = 0; d < 400; d++) {
    for (const x of [d, -d]) {
      const s = surfaceY(x, seed);
      if (!nearWater(x, seed) && !treeAt(x, seed) && !treeAt(x - 1, seed) && !treeAt(x + 1, seed)) return { tx: x, ty: s - 1 };
    }
  }
  return { tx: 0, ty: surfaceY(0, seed) - 1 };
}
