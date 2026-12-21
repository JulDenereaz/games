// The parallax backdrop: a snowy mountain range, two rows of hills and a forest line, drawn in the
// same pixel-art style as the world in front (shaded from the top-left, outlined edges, leafy
// clumps). Each layer is painted once per 128 px wide segment and kept, so a frame only copies
// images. Time of day is applied afterwards as a tint over all of them (see render.js).
import { P, rgb, mix, shade } from './palette.js';
import { fbm1, hash2 } from './noise.js';

const SEG = 128;      // segment width (layer pixels)
const M = 2;          // painted margin on each side, so outlines join up across segments
const CACHE = 96;     // segments kept

// palette colour → pixel value for a Uint32 ImageData buffer (little-endian ABGR)
const px = (hex) => { const [r, g, b] = rgb(hex); return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0; };
// four shades (0 darkest → 3 lightest), pulled toward the haze colour with distance
const ramp = (cols, haze, k) => cols.map((c) => px(mix(c, haze, k)));
const fromBase = (c) => [shade(c, 0.74), shade(c, 0.87), c, shade(c, 1.16)];

// 4×4 ordered dither: dith(x, y, t) is true on a share t (0..1) of the pixels, evenly spread
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dith = (x, y, t) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 < t;

class Buf {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint32Array(w * h); }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.d[y * this.w + x] : 0; }
}

// ---------------------------------------------------------------------------------------------
// Mountains: ridges lit on the left faces, shadowed on the right, rock streaks, snow caps.

const MT = fromBase(P.mountain).map(px);
const SNOW = [shade(P.mountainSnow, 0.8), shade(P.mountainSnow, 0.9), P.mountainSnow, '#ffffff'].map(px);
const MT_HAZE = px(mix(P.mountain, P.sky1, 0.35));

function mountainH(wx, seed) {
  const n = fbm1(wx / 110, seed, 3);
  const ridge = 1 - Math.abs(2 * n - 1);
  return ridge * 70 + fbm1(wx / 30, seed + 3, 2) * 12;
}

function paintMountains(b, x0, seed, baseY) {
  const R = 4, hs = [];                          // heights, with room to smooth and look sideways
  for (let x = -R - 40; x <= b.w + R; x++) hs.push(mountainH(x0 + x, seed));
  const H = (x) => hs[x + R + 40];
  // smoothed slope: > 0 rising to the right, so the face is turned to the sun (upper left)
  const slope = (x) => (H(x + R) - H(x - R)) / (2 * R);
  for (let x = 0; x < b.w; x++) {
    const wx = x0 + x, h = H(x);
    const top = Math.round(baseY - h);
    const faceDepth = 22 + fbm1(wx / 17, seed + 7, 2) * 30;
    const snowLine = 57 + fbm1(wx / 19, seed + 9, 2) * 12;
    for (let y = Math.max(0, top); y < b.h; y++) {
      const d = y - top, above = baseY - y;
      // facets: the light/shadow edge leans down to the right, like light from the upper left
      const xs = Math.max(-R - 39, x - Math.round(d * 0.6));
      const sl = slope(xs);
      const shadow = sl < -0.08, lit = sl > 0.25;
      let c;
      if (above > snowLine || (above > snowLine - 3 && dith(x, y, (above - snowLine + 3) / 3))) {
        c = shadow ? SNOW[1] : lit ? SNOW[3] : SNOW[2];
        if (d === 0) c = shadow ? SNOW[1] : SNOW[3];
        else if (shadow && hash2(wx, y, seed + 5) < 0.06) c = SNOW[0];
      } else {
        const face = d < faceDepth || (d < faceDepth + 6 && dith(x, y, 1 - (d - faceDepth) / 6));
        c = !face ? MT[2] : shadow ? MT[1] : lit && d < 2 ? MT[3] : MT[2];
        if (d === 0) c = shadow ? MT[1] : MT[3];
        // rock streaks running down the slopes
        else if (hash2(Math.floor((wx - d * (sl < 0 ? -0.7 : 0.7)) / 3), Math.floor(d / 4), seed + 11) < 0.06) c = shadow ? MT[0] : MT[1];
        // distance haze at the foot of the range
        if (above < 26 && dith(x, y, Math.min(1, (26 - above) / 18))) c = MT_HAZE;
      }
      b.set(x, y, c);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Hills: soft rounded rows with a lit rim, a few tufts and bushes.

function makeHills(base, amp, haze) {
  const H = ramp(fromBase(base), P.sky1, haze);
  return (b, x0, seed, baseY) => {
    const hs = [];
    for (let x = -1; x <= b.w; x++) hs.push(fbm1((x0 + x) / 90, seed, 3) * amp);
    for (let x = 0; x < b.w; x++) {
      const wx = x0 + x, h = hs[x + 1], slope = hs[x + 2] - hs[x];
      const top = Math.round(baseY - h);
      for (let y = Math.max(0, top); y < b.h; y++) {
        const d = y - top;
        let c = H[2];
        if (d === 0) c = slope < -0.25 ? H[2] : H[3];
        else if (d === 1 && slope >= -0.25 && (x + y) % 2) c = H[3];
        else if (slope < -0.25 && d < 7) c = d < 5 || (x + y) % 2 ? H[1] : H[2];
        if (d > 2 && hash2(wx, y, seed + 3) < 0.035) c = H[1];
        if (d > 3 && hash2(wx >> 1, y, seed + 4) < 0.012) c = H[3];
        b.set(x, y, c);
      }
      // a small grass tuft on the rim now and then
      if (hash2(wx, 0, seed + 6) < 0.06 && top > 0) b.set(x, top - 1, H[3]);
    }
  };
}

// ---------------------------------------------------------------------------------------------
// Forest: two rows of leafy trees like the ones in the world, on a grassy bank.

const LEAF = [P.leaf0, P.leaf1, P.leaf2, P.leaf3];
const FRONT = { leaf: ramp(LEAF, P.hillNear, 0.3), wood: ramp([P.wood0, P.wood1, P.wood2, P.wood3], P.hillNear, 0.45),
  edge: px(mix(P.leaf0, P.hillNear, 0.15)) };
const BACK = { leaf: ramp(LEAF, P.hillNear, 0.55), wood: ramp([P.wood0, P.wood1, P.wood2, P.wood3], P.hillNear, 0.65),
  edge: px(mix(P.leaf0, P.hillNear, 0.45)) };
const GRASS = ramp([P.grass0, P.grass1, P.grass2, P.grass3], P.hillNear, 0.3);
const BANK = px(mix(P.forestDark, P.leaf0, 0.3));
const BANK2 = px(P.forestDark);

const groundY = (wx, seed, baseY) => baseY - fbm1(wx / 120, seed, 2) * 30;

// The crown of tree i: a few overlapping round clumps.
function crown(i, sp, seed, baseY, size) {
  const tx = i * sp + hash2(i, 0, seed) * sp * 0.45;
  const r = size * (0.75 + hash2(i, 1, seed) * 0.5);
  const trunk = 5 + hash2(i, 2, seed) * 10;
  const g = groundY(tx, seed, baseY);
  const cy = g - trunk - r;
  const blobs = [[tx, cy, r]];
  const n = 2 + Math.floor(hash2(i, 3, seed) * 3);
  for (let k = 0; k < n; k++) {
    const a = hash2(i, 10 + k, seed) * Math.PI - Math.PI;              // upper half, mostly
    const dist = r * (0.45 + hash2(i, 20 + k, seed) * 0.35);
    blobs.push([tx + Math.cos(a) * dist, cy + Math.sin(a) * dist * 0.8, r * (0.5 + hash2(i, 30 + k, seed) * 0.25)]);
  }
  return { tx: Math.round(tx), g, cy, r, blobs, bottom: cy + r * 0.6 };
}

function paintTrees(b, x0, seed, baseY, sp, size, pal) {
  const mask = new Uint8Array(b.w * b.h);
  const i0 = Math.floor((x0 - size * 2.5) / sp) - 1, i1 = Math.floor((x0 + b.w + size * 2.5) / sp) + 1;
  for (let i = i0; i <= i1; i++) {
    const t = crown(i, sp, seed, baseY, size);
    // trunk: two pixels, lit on the left
    const lx = t.tx - x0;
    for (let y = Math.round(t.bottom - 2); y < Math.round(t.g) + 2; y++) { b.set(lx, y, pal.wood[2]); b.set(lx + 1, y, pal.wood[1]); }
    // crown: base shade from the light (top-left), plus small clumps like the leaf tiles
    const R = t.r * 1.8;
    for (let y = Math.floor(t.cy - R); y <= Math.ceil(t.cy + R); y++) {
      if (y < 0 || y >= b.h) continue;
      for (let x = Math.floor(t.tx - R); x <= Math.ceil(t.tx + R); x++) {
        const bx = x - x0;
        if (bx < 0 || bx >= b.w) continue;
        let inside = false;
        for (const [ux, uy, ur] of t.blobs) if ((x - ux) ** 2 + (y - uy) ** 2 <= ur * ur) { inside = true; break; }
        if (!inside) continue;
        const light = (-(x - t.tx) - (y - t.cy) * 1.2) / t.r;         // > 0 toward the top-left
        let s = light > 0.55 ? 3 : light > -0.35 ? 2 : 1;
        // clumps on a 4 px grid, each lit on its upper-left
        const qx = Math.floor((x + (Math.floor(y / 4) % 2) * 2) / 4), qy = Math.floor(y / 4);
        const ccx = qx * 4 + 1.5 - (Math.floor(y / 4) % 2) * 2 + (hash2(qx, qy, seed + 1) - 0.5), ccy = qy * 4 + 1.5;
        const dd = (x - ccx) + (y - ccy);
        if (dd < -1.5) s += 1; else if (dd > 1.5) s -= 1;
        b.set(bx, y, pal.leaf[Math.max(0, Math.min(3, s))]);
        mask[y * b.w + bx] = 1;
      }
    }
  }
  // dark rim where a crown meets the sky (like the edges of blocks in front)
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!mask[y * b.w + x]) continue;
    const open = (xx, yy) => xx >= 0 && xx < b.w && yy >= 0 && yy < b.h && !mask[yy * b.w + xx];
    if (open(x, y - 1) || open(x - 1, y) || open(x + 1, y)) {
      if (open(x, y - 1) && !open(x - 1, y) && (x + y) % 3 === 0) continue;   // leave a few gaps: leafy, not inked
      b.set(x, y, pal.edge);
    }
  }
}

function paintForest(b, x0, seed, baseY) {
  paintTrees(b, x0, seed + 100, baseY - 6, 11, 5.5, BACK);
  paintTrees(b, x0, seed, baseY, 16, 7.5, FRONT);
  // the grassy bank the trees stand on
  for (let x = 0; x < b.w; x++) {
    const wx = x0 + x;
    const top = Math.round(groundY(wx, seed, baseY));
    const blade = hash2(wx, 0, seed + 8);
    for (let y = Math.max(0, top - (blade < 0.25 ? 1 : 0)); y < b.h; y++) {
      const d = y - top;
      let c = d < 0 ? GRASS[2] : d === 0 ? (blade < 0.5 ? GRASS[3] : GRASS[2]) : d < 3 ? GRASS[2]
        : d < 6 ? (dith(x, y, (6 - d) / 4) ? GRASS[1] : BANK) : dith(x, y, Math.max(0, (34 - d) / 30)) ? BANK : BANK2;
      // clumps of grass and darker hollows on the bank
      if (d > 3) {
        const k = hash2(Math.floor(wx / 3), Math.floor(y / 2), seed + 9);
        if (k < 0.05) c = GRASS[1]; else if (k > 0.97) c = GRASS[0];
      }
      b.set(x, y, c);
    }
  }
}

// ---------------------------------------------------------------------------------------------

// par / parY: how fast the layer moves sideways / up and down; at, lift: where it sits (see
// Renderer.layerBase); baseY: the layer's base line inside its segment image (H px tall); fill:
// the colour below the image.
const LAYERS = [
  { key: 'm', par: 0.08, parY: 0.12, at: 0.36, lift: 0, baseY: 92, H: 112, fill: MT_HAZE, seed: 40, paint: paintMountains },
  { key: 'h1', par: 0.2, parY: 0.25, at: 0.4, lift: 6, baseY: 52, H: 70, seed: 50, paint: makeHills(P.hillFar, 45, 0.1) },
  { key: 'h2', par: 0.4, parY: 0.4, at: 0.44, lift: 6, baseY: 42, H: 60, seed: 60, paint: makeHills(P.hillNear, 35, 0) },
  { key: 'f', par: 0.6, parY: 0.55, at: 0.5, lift: 12, baseY: 86, H: 150, fill: BANK2, seed: 70, paint: paintForest },
];
for (const L of LAYERS) {
  if (L.fill === undefined) {
    const H = ramp(fromBase(L.key === 'h1' ? P.hillFar : P.hillNear), P.sky1, L.key === 'h1' ? 0.1 : 0);
    L.fill = H[2];
  }
  const [r, g, b] = [L.fill & 255, (L.fill >> 8) & 255, (L.fill >> 16) & 255];
  L.fillCss = `rgb(${r},${g},${b})`;
}

export class Backdrop {
  constructor() { this.cache = new Map(); this.seed = null; }

  segment(L, s, seed) {
    const key = L.key + s;
    let c = this.cache.get(key);
    if (c) { this.cache.delete(key); this.cache.set(key, c); return c; }   // keep recently used ones last
    const b = new Buf(SEG + M * 2, L.H);
    L.paint(b, s * SEG - M, seed + L.seed, L.baseY);
    c = document.createElement('canvas');
    c.width = SEG; c.height = L.H;
    const img = new ImageData(new Uint8ClampedArray(b.d.buffer), b.w, b.h);
    c.getContext('2d').putImageData(img, -M, 0, M, 0, SEG, L.H);
    this.cache.set(key, c);
    if (this.cache.size > CACHE) this.cache.delete(this.cache.keys().next().value);
    return c;
  }

  // ctx: the canvas to draw into; base(L) → where the layer's base line is on screen
  draw(ctx, camX, w, h, seed, base) {
    if (seed !== this.seed) { this.cache.clear(); this.seed = seed; }
    for (const L of LAYERS) {
      const top = Math.round(base(L)) - L.baseY;
      if (top >= h) continue;
      const ox = Math.round(camX * L.par);
      for (let s = Math.floor(ox / SEG); s * SEG < ox + w; s++) ctx.drawImage(this.segment(L, s, seed), s * SEG - ox, top);
      if (top + L.H < h) { ctx.fillStyle = L.fillCss; ctx.fillRect(0, top + L.H, w, h - top - L.H); }
    }
  }
}
