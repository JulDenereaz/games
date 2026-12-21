// Shadows from the sun and the moon. The light comes from the sun's (or the moon's) place in the
// sky; ground, trunks and tree crowns block it on its way down. One sweep, row by row from the top:
// each cell takes what the light lost before reaching the row above (read a little toward the
// light, so shadows slant), plus what it loses crossing this cell. Ground blocks the light within a
// tile or so (slopes facing away fall in shade); only the ground's skin shows the shade;
// leaves let some through; a shadow fades the further it gets from what casts it.
import { B, BLOCKS } from './blocks.js';
import { TS, SHADOW } from './tuning.js';

// Where the light comes from, from the clock: the sun crosses the sky from left to right during the
// day (clock 0 → 0.53), the moon at night. Returns { angle, strength }: angle in radians above the
// right horizon (π/2 is straight overhead), strength 0..1 of the shadows' darkness.
export function lightAt(clock) {
  const sun = clock < 0.53;
  const t = sun ? clock / 0.53 : (clock - 0.53) / 0.47;
  const height = Math.sin(Math.PI * t);                       // 0 on the horizon → 1 overhead
  const rise = Math.min(1, height / SHADOW.fadeIn);
  const strength = (sun ? SHADOW.sun : SHADOW.moon) * rise * rise * (3 - 2 * rise);
  const angle = Math.max(SHADOW.lowest, Math.min(Math.PI - SHADOW.lowest, Math.PI * (1 - t)));
  return { angle, strength };
}

// How much of the light one tile stops, per pixel crossed
const OPACITY = new Float32Array(BLOCKS.length);
for (let id = 0; id < BLOCKS.length; id++) {
  const bl = BLOCKS[id];
  OPACITY[id] = !bl ? 0 : id === B.LEAVES ? SHADOW.leaves : id === B.PINE ? SHADOW.pine : id === B.LOG ? SHADOW.log
    : id === B.WATER ? SHADOW.water : bl.solid ? 1 : 0;
}

// Fill `out` (w × h cells of `cell` px; the top-left cell's corner at world pixel x0, y0) with the
// shade in each cell, 0 (lit) .. 1 (full shadow). Cells above the area count as lit.
export function shadeMap(world, x0, y0, w, h, cell, angle, out) {
  const sin = Math.sin(angle), cot = Math.cos(angle) / sin;
  const seg = cell / sin;                                     // light path across one row of cells
  const keep = Math.exp(-seg / SHADOW.reach);                 // shadows fade with distance
  const k = 1 / SHADOW.depth;
  // one row up, the light was this many cells toward the light (a fraction: read two cells)
  const shift = cot, s0 = Math.floor(shift), f = shift - s0;
  // the tiles under the area, looked up once
  const tx0 = Math.floor(x0 / TS), ty0 = Math.floor(y0 / TS);
  const tw = Math.floor((x0 + w * cell - 1) / TS) - tx0 + 1, th = Math.floor((y0 + h * cell - 1) / TS) - ty0 + 1;
  const op = new Float32Array(tw * th);
  for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) op[j * tw + i] = OPACITY[world.get(tx0 + i, ty0 + j)];
  const colTile = new Int32Array(w);
  for (let x = 0; x < w; x++) colTile[x] = Math.floor((x0 + x * cell) / TS) - tx0;
  // the light lost so far, in "pixels of ground" (1 = full shadow at SHADOW.depth)
  let prev = new Float32Array(w), row = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    const tRow = (Math.floor((y0 + y * cell) / TS) - ty0) * tw;
    for (let x = 0; x < w; x++) {
      let a = 0;
      if (y > 0) {
        const xa = Math.min(w - 1, Math.max(0, x + s0)), xb = Math.min(w - 1, Math.max(0, x + s0 + 1));
        a = (prev[xa] * (1 - f) + prev[xb] * f) * keep;
      }
      a += op[tRow + colTile[x]] * seg * k;
      if (a > 1.5) a = 1.5;
      row[x] = a;
      out[y * w + x] = a > 1 ? 1 : a;
    }
    const t = prev; prev = row; row = t;
  }
  // Inside the ground only the skin shows the shade, the shade of the open air touching it (a
  // shadow falls on the ground's surface; the earth below keeps its colour): each ground cell takes
  // the shade of the nearest open cell, fading out with the distance to it.
  const dist = new Float32Array(w * h), BIG = 1e6;
  for (let y = 0; y < h; y++) {
    const tRow = (Math.floor((y0 + y * cell) / TS) - ty0) * tw;
    for (let x = 0; x < w; x++) dist[y * w + x] = op[tRow + colTile[x]] >= 1 ? BIG : 0;
  }
  const near = (i, j) => { if (dist[j] + 1 < dist[i]) { dist[i] = dist[j] + 1; out[i] = out[j]; } };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {       // forward pass, then back
    const i = y * w + x;
    if (!dist[i]) continue;
    if (x > 0) near(i, i - 1);
    if (y > 0) near(i, i - w);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (!dist[i]) continue;
    if (x < w - 1) near(i, i + 1);
    if (y < h - 1) near(i, i + w);
  }
  for (let i = 0; i < w * h; i++) {
    if (!dist[i]) continue;
    const keep = dist[i] >= BIG ? 0 : 1 - (dist[i] * cell - SHADOW.skin) / SHADOW.skinFade;
    out[i] *= keep >= 1 ? 1 : keep <= 0 ? 0 : keep;
  }
  return out;
}
