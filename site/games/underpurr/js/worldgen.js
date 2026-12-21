// Builds one chunk of the world from the seed. The same seed always gives the same world.
import { B, W, BLOCKS } from './blocks.js';
import { CHUNK_W, WORLD_H, WATER_Y, BIOMES as BI } from './tuning.js';
import { hash2, noise1, noise2, fbm1, fbm2 } from './noise.js';

// ---------------------------------------------------------------------------------------------
// Biomes. Each has its own ground shape; near a border the shapes blend so the land joins up.

export const BIOME_NAMES = ['forest', 'meadow', 'snow', 'marsh'];
const smoothstep = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// How much of each biome is at column x: { forest, meadow, snow, marsh }, adding up to 1.
export function biomeWeights(x, seed) {
  const cold = noise1(x / BI.scale, seed + 40), wet = noise1(x / BI.scale + 50, seed + 41), e = BI.blend;
  const snow = smoothstep(BI.snowBelow + e, BI.snowBelow - e, cold), rest = 1 - snow;
  const marsh = rest * smoothstep(BI.marshAbove - e, BI.marshAbove + e, wet);
  const meadow = rest * smoothstep(BI.meadowBelow + e, BI.meadowBelow - e, wet);
  return { forest: Math.max(0, rest - marsh - meadow), meadow, snow, marsh };
}

export function biomeAt(x, seed) {
  const w = biomeWeights(x, seed);
  let best = 'forest';
  for (const k of BIOME_NAMES) if (w[k] > w[best]) best = k;
  return best;
}

export function surfaceY(x, seed) {
  // sharpened weights: each biome keeps its own shape until close to a border, then the two
  // shapes blend over a few dozen columns
  const w = biomeWeights(x, seed);
  let sum = 0;
  for (const k of BIOME_NAMES) { w[k] = w[k] ** 3; sum += w[k]; }
  for (const k of BIOME_NAMES) w[k] /= sum;
  const big = fbm1(x / 110, seed, 4) - 0.5;
  let h = 0;
  if (w.forest) h += w.forest * (84 + big * 70 + (noise1(x / 17, seed + 7) - 0.5) * 6);
  // meadow: gentle rolling fields
  if (w.meadow) h += w.meadow * (86 + big * 34 + (noise1(x / 23, seed + 7) - 0.5) * 5);
  // snowy hills: higher and hillier
  if (w.snow) h += w.snow * (76 + big * 84 + (noise1(x / 13, seed + 8) - 0.5) * 11);
  // marsh: low and flat, about half of it just under the water line (shallow ponds)
  if (w.marsh) h += w.marsh * (WATER_Y + 1 + (noise1(x / 9, seed + 9) - 0.5) * 5 + (noise1(x / 31, seed + 10) - 0.5) * 3);
  return Math.floor(h);
}

function dirtDepth(x, seed) { return 3 + Math.floor(noise1(x / 9, seed + 9) * 4); }

// Sand on the banks: this column or one close by is under the water line.
function nearWater(x, seed) {
  for (let o = -3; o <= 3; o++) if (surfaceY(x + o, seed) > WATER_Y) return true;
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

// Trees: leafy ones in the forest (a few in meadows and marshes), pines on the snowy hills.
const TREES = { forest: 0.17, meadow: 0.03, snow: 0.13, marsh: 0.04 };
function treeAt(x, seed) {
  const h = hash2(x, 1, seed + 20);
  if (h > 0.17) return null;
  const biome = biomeAt(x, seed);
  if (h > TREES[biome]) return null;
  for (let o = -2; o <= 2; o++) if (o && hash2(x + o, 1, seed + 20) < h) return null;
  const surf = surfaceY(x, seed);
  if (surf > WATER_Y || nearWater(x, seed)) return null;
  // no tree on a steep spot
  if (Math.abs(surfaceY(x - 1, seed) - surf) > 1 || Math.abs(surfaceY(x + 1, seed) - surf) > 1) return null;
  const pine = biome === 'snow';
  return { surf, pine, height: (pine ? 6 : 4) + Math.floor(hash2(x, 2, seed + 20) * 4) };
}

// The plant on top of a surface column, if any (an id), from its biome and a couple of noises.
function plantAt(x, seed, biome, shore) {
  const r = hash2(x, 3, seed + 22), patch = noise1(x / 7, seed + 23);
  if (biome === 'meadow') return r < 0.16 ? B.FLOWERS : r < 0.85 ? B.TALL_GRASS : null;
  if (biome === 'forest') return patch > 0.62 && r < 0.8 ? B.TALL_GRASS : r < 0.03 ? B.FLOWERS : null;
  if (biome === 'marsh') return shore ? (r < 0.75 ? B.REEDS : null) : r < 0.45 ? B.TALL_GRASS : null;
  return null;                                   // nothing pokes through the snow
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
    const biome = biomeAt(x, seed), wet = surf > WATER_Y;     // water above this column
    // the top block: sandy banks by the water, except in the muddy marsh and on the snow
    const sandy = shore && (biome === 'forest' || biome === 'meadow');
    const top = sandy ? B.SAND : wet ? B.DIRT : biome === 'snow' ? B.SNOW : B.GRASS;
    const plant = wet ? null : plantAt(x, seed, biome, shore);
    for (let y = 0; y < WORLD_H; y++) {
      const i = y * CHUNK_W + lx;
      let t = B.AIR, w = W.NONE;
      if (y < surf) {
        t = y >= WATER_Y ? B.WATER : y === surf - 1 && plant ? plant : B.AIR;
      } else {
        const stoneLayer = y >= surf + dd;
        w = stoneLayer ? W.STONE : W.DIRT;
        if (y === surf) t = top;
        else if (!stoneLayer) t = sandy ? B.SAND : B.DIRT;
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
      if (id === B.LOG || tiles[i] === B.AIR || BLOCKS[tiles[i]].plant) tiles[i] = id;
    };
    for (let y = tr.surf - 1; y >= top; y--) put(x, y, B.LOG);
    if (tr.pine) {
      // a pointed crown in tiers, widest at the bottom, the trunk showing below it
      for (let dy = 0; dy < tr.height - 2; dy++) {
        const half = dy === 0 ? 0 : Math.max(1, Math.min(2, Math.ceil(dy / 2)) - (dy >= 3 && dy % 3 === 0 ? 1 : 0));
        for (let dx = -half; dx <= half; dx++) if (dx) put(x + dx, top + dy, B.PINE);
      }
      put(x, top - 1, B.PINE);
      continue;
    }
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
  for (let d = 0; d < 2000; d++) {
    for (const x of [d, -d]) {
      const s = surfaceY(x, seed);
      const mild = ['forest', 'meadow'].includes(biomeAt(x, seed));     // start somewhere friendly
      if (mild && !nearWater(x, seed) && !treeAt(x, seed) && !treeAt(x - 1, seed) && !treeAt(x + 1, seed)) return { tx: x, ty: s - 1 };
    }
  }
  return { tx: 0, ty: surfaceY(0, seed) - 1 };
}
