// Draws every sprite of the game from the shared palette into one atlas canvas.
// All sprites use the same tools and the same light direction (top-left), so they look like one set.
import { P, shade, rgb, COATS } from './palette.js';
import { rng, noise2 } from './noise.js';

// ---------------------------------------------------------------------------------------------
// A tiny pixel grid with drawing helpers. Colours are palette strings; null = transparent.
class Grid {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Array(w * h).fill(null); }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x, y) { return this.in(x, y) ? this.px[y * this.w + x] : null; }
  set(x, y, c) { x |= 0; y |= 0; if (this.in(x, y)) this.px[y * this.w + x] = c; }
  fill(c) { this.px.fill(c); return this; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  ellipse(cx, cy, rx, ry, c) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) this.set(x, y, c);
    }
  }
  // Paint only pixels already painted (used for shading inside a shape).
  ellipseOver(cx, cy, rx, ry, c) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1 && this.get(x, y)) this.set(x, y, c);
    }
  }
  line(x0, y0, x1, y1, c, th = 1) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      const o = (th - 1) / 2;
      this.rect(Math.round(x - o), Math.round(y - o), th, th, c);
    }
  }
  poly(pts, c, th = 1) { for (let i = 0; i < pts.length - 1; i++) this.line(...pts[i], ...pts[i + 1], c, th); }
  tri(ax, ay, bx, by, cx, cy, c) {
    const s = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const px = x + 0.5, py = y + 0.5;
      const d1 = s(px, py, ax, ay, bx, by), d2 = s(px, py, bx, by, cx, cy), d3 = s(px, py, cx, cy, ax, ay);
      const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(neg && pos)) this.set(x, y, c);
    }
  }
  // Dark outline around the painted silhouette (4-neighbourhood).
  outline(c = P.ink) {
    const add = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.get(x, y)) continue;
      if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push([x, y]);
    }
    for (const [x, y] of add) this.set(x, y, c);
    return this;
  }
  map(fn) { this.px = this.px.map((c) => (c ? fn(c) : c)); return this; }
  flipX() {
    const g = new Grid(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) g.set(this.w - 1 - x, y, this.get(x, y));
    return g;
  }
  copy() { const g = new Grid(this.w, this.h); g.px = this.px.slice(); return g; }
  // Quarter turn clockwise (square grids only).
  rot90() {
    const g = new Grid(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) g.set(this.h - 1 - y, x, this.get(x, y));
    return g;
  }
  shift(dx, dy) {
    const g = new Grid(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) g.set(x + dx, y + dy, this.get(x, y));
    return g;
  }
}

// ---------------------------------------------------------------------------------------------
// Shared material tools.

// Fill with clumpy noise between a list of shades (dark → light).
function fillNoise(g, shades, r, scale = 3, grain = 0.35, seed = 1) {
  const off = r() * 1000;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const v = (1 - grain) * noise2(x / scale + off, y / scale + off, seed) + grain * r();
    g.set(x, y, shades[Math.min(shades.length - 1, Math.floor(v * shades.length))]);
  }
}
function speckle(g, c, chance, r) {
  for (let i = 0; i < g.px.length; i++) if (g.px[i] && r() < chance) g.px[i] = c;
}
// Small rounded lump lit from the top-left: used for pebbles, ore nuggets, cobbles.
function lump(g, x, y, w, h, dark, mid, light) {
  g.rect(x, y, w, h, mid);
  g.rect(x, y + h - 1, w, 1, dark);
  g.rect(x + w - 1, y, 1, h, dark);
  g.set(x, y, light);
  if (w > 2) g.set(x + 1, y, light);
}

// ---------------------------------------------------------------------------------------------
// Tiles (16×16)

function dirt(r) {
  const g = new Grid(16, 16);
  fillNoise(g, [P.dirt1, P.dirt2, P.dirt2], r, 3, 0.4);
  speckle(g, P.dirt0, 0.06, r);
  speckle(g, P.dirt3, 0.04, r);
  for (let i = 0; i < 2; i++) lump(g, 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 12), 2 + (r() < 0.5 ? 1 : 0), 2, P.stone1, P.stone2, P.stone3);
  return g;
}

function grass(r) {
  const g = dirt(r);
  for (let x = 0; x < 16; x++) {
    const len = 3 + Math.floor(r() * 3) + (x % 5 === 2 ? 1 : 0);
    for (let y = 0; y < len; y++) g.set(x, y, y === 0 ? (r() < 0.45 ? P.grass3 : P.grass2) : y === len - 1 ? P.grass1 : P.grass2);
    g.set(x, len, r() < 0.6 ? P.grass0 : g.get(x, len));
  }
  for (let i = 0; i < 4; i++) g.set(Math.floor(r() * 16), 1 + Math.floor(r() * 2), P.grass3);
  return g;
}

// snow on the ground: a soft white cap over dirt, lumpy where it meets the earth
function snow(r) {
  const g = dirt(r);
  for (let x = 0; x < 16; x++) {
    const len = 4 + Math.floor(r() * 2) + (x % 6 === 3 ? 1 : 0);
    for (let y = 0; y < len; y++) g.set(x, y, y === 0 ? P.snow3 : y === len - 1 ? P.snow1 : r() < 0.15 ? P.snow3 : P.snow2);
    if (r() < 0.5) g.set(x, len, P.snow0);
  }
  for (let i = 0; i < 3; i++) g.set(Math.floor(r() * 16), 1 + Math.floor(r() * 2), P.snow1);
  return g;
}

// pine needles: two drooping boughs per tile, lit on top, dark underneath, a dusting of snow
function pine(r) {
  const g = new Grid(16, 16);
  for (let layer = 0; layer < 2; layer++) {
    const y0 = layer * 8;
    for (let x = 0; x < 16; x++) {
      // each bough hangs lower at its tips: the top edge curves down toward both sides
      const edge = Math.abs(x - 7.5) / 7.5;
      const top = y0 + Math.round(edge * edge * 3) + (r() < 0.2 ? 1 : 0);
      for (let y = top; y < y0 + 8; y++) {
        const d = y - top, bottom = y0 + 7 - y;
        let c = d === 0 ? P.pine3 : d === 1 ? P.pine2 : bottom === 0 ? P.pine0 : P.pine1;
        if (d > 1 && bottom > 0 && r() < 0.12) c = P.pine2;
        g.set(x, y, c);
      }
      if (r() < 0.35) g.set(x, top, P.snow2);
    }
  }
  return g;
}

// one blade of grass from the ground up, leaning and bending a little
function blade(g, x, h, lean, cols, r) {
  let fx = x;
  for (let i = 0; i < h; i++) {
    const y = 15 - i;
    const t = i / h;
    g.set(Math.round(fx), y, t > 0.75 ? cols[3] : t > 0.4 ? cols[2] : t > 0.15 ? cols[1] : cols[0]);
    fx += lean * t * 0.5;
  }
}

function tallGrass(r) {
  const g = new Grid(16, 16), cols = [P.grass0, P.grass1, P.grass2, P.grass3];
  for (let x = 0; x < 16; x++) {
    blade(g, x, 8 + Math.floor(r() * 5), (r() - 0.5) * 1.6, cols, r);
    if (r() < 0.4) blade(g, x + (r() < 0.5 ? 0.4 : -0.4), 5 + Math.floor(r() * 4), (r() - 0.5) * 2, cols, r);
  }
  for (let i = 0; i < 3; i++) { const x = 1 + Math.floor(r() * 14); g.set(x, 3 + Math.floor(r() * 3), P.sand2); }   // seed heads
  return g;
}

function flowers(r) {
  const g = new Grid(16, 16), cols = [P.grass0, P.grass1, P.grass2, P.grass3];
  for (let x = 0; x < 16; x++) blade(g, x, 4 + Math.floor(r() * 4), (r() - 0.5) * 1.4, cols, r);
  const petals = [P.petalY, P.petalW, P.petalP, P.petalB];
  for (let i = 0; i < 4; i++) {
    const x = 1 + Math.floor(r() * 14), h = 7 + Math.floor(r() * 4), c = petals[Math.floor(r() * 4)];
    for (let y = 15; y > 15 - h; y--) g.set(x, y, P.grass1);
    const y = 15 - h;
    g.set(x - 1, y, c); g.set(x + 1, y, c); g.set(x, y - 1, c); g.set(x, y + 1, c); g.set(x, y, P.flame2);
  }
  return g;
}

// reeds: tall stiff stalks, a few with brown cattail heads
function reeds(r) {
  const g = new Grid(16, 16), cols = [P.grass0, P.grass1, P.grass1, P.grass2];
  for (let x = 1; x < 16; x += 2 + Math.floor(r() * 2)) {
    const h = 11 + Math.floor(r() * 5);
    blade(g, x, h, (r() - 0.5) * 0.6, cols, r);
    if (r() < 0.55) { const top = 16 - h; g.rect(x, top + 1, 1, 3, P.reed1); g.set(x, top + 3, P.reed0); g.set(x, top, P.grass2); }
  }
  for (let x = 0; x < 16; x++) if (r() < 0.5) blade(g, x, 4 + Math.floor(r() * 4), (r() - 0.5) * 2.4, cols, r);
  return g;
}

function crack(g, r, len, c) {
  let x = 2 + Math.floor(r() * 12), y = 2 + Math.floor(r() * 12);
  for (let i = 0; i < len; i++) {
    g.set(x, y, c);
    if (g.get(x - 1, y - 1) !== c) g.set(x - 1, y - 1, g.get(x - 1, y - 1) === c ? c : P.stone3);
    x += r() < 0.5 ? 1 : -1; if (r() < 0.6) y += r() < 0.5 ? 1 : -1;
  }
}

function stone(r) {
  const g = new Grid(16, 16);
  fillNoise(g, [P.stone1, P.stone2, P.stone2, P.stone2], r, 4, 0.25);
  for (let i = 0; i < 3; i++) crack(g, r, 4 + Math.floor(r() * 3), P.stone0);
  speckle(g, P.stone3, 0.03, r);
  return g;
}

function sand(r) {
  const g = new Grid(16, 16);
  fillNoise(g, [P.sand1, P.sand2, P.sand2], r, 3, 0.4);
  speckle(g, P.sand0, 0.05, r);
  speckle(g, P.sand3, 0.06, r);
  const y0 = 4 + Math.floor(r() * 8);
  for (let x = 0; x < 16; x++) if ((x + y0) % 5 !== 0) g.set(x, y0 + Math.round(Math.sin(x / 2.5) * 1), P.sand1);
  return g;
}

function water(r, top) {
  const g = new Grid(16, 16).fill(P.water1);
  for (let k = 0; k < 3; k++) {
    const y0 = 3 + k * 5 + Math.floor(r() * 2), x0 = Math.floor(r() * 16);
    for (let i = 0; i < 5; i++) g.set((x0 + i) % 16, y0 + (i === 0 || i === 4 ? 1 : 0), P.water2);
  }
  speckle(g, P.water0, 0.05, r);
  if (top) {
    g.rect(0, 0, 16, 1, P.water3);
    g.rect(0, 1, 16, 1, P.water2);
    for (let x = 0; x < 16; x += 4) g.set(x + 1, 2, P.water2);
  }
  return g;
}

function log(r) {
  const g = new Grid(16, 16);
  g.rect(3, 0, 10, 16, P.wood1);
  for (let x = 4; x < 12; x += 2 + Math.floor(r() * 2)) {
    for (let y = 0; y < 16; y++) if (r() < 0.82) g.set(x, y, P.wood0);
  }
  g.rect(4, 0, 1, 16, P.wood2);
  for (let y = 0; y < 16; y++) if (r() < 0.3) g.set(5, y, P.wood2);
  g.rect(12, 0, 1, 16, P.wood0);
  if (r() < 0.5) { const ky = 4 + Math.floor(r() * 8); g.rect(7, ky, 3, 2, P.wood0); g.set(7, ky, P.wood2); }
  g.rect(2, 0, 1, 16, P.ink);
  g.rect(13, 0, 1, 16, P.ink);
  return g;
}

function leaves(r) {
  const g = new Grid(16, 16).fill(P.leaf1);
  for (let i = 0; i < 7; i++) {
    const cx = r() * 16, cy = r() * 16, rad = 2.5 + r() * 2;
    g.ellipseOver(cx + 0.8, cy + 0.8, rad, rad, P.leaf0);
    g.ellipseOver(cx, cy, rad, rad, P.leaf2);
    g.ellipseOver(cx - rad * 0.35, cy - rad * 0.35, rad * 0.45, rad * 0.45, P.leaf3);
  }
  for (let i = 0; i < 16; i++) {
    if (r() < 0.25) g.set(i, 0, null);
    if (r() < 0.25) g.set(i, 15, null);
    if (r() < 0.25) g.set(0, i, null);
    if (r() < 0.25) g.set(15, i, null);
  }
  return g;
}

function planks(r) {
  const g = new Grid(16, 16);
  for (let b = 0; b < 4; b++) {
    const y = b * 4;
    g.rect(0, y, 16, 4, P.wood2);
    g.rect(0, y, 16, 1, P.wood3);
    g.rect(0, y + 3, 16, 1, P.wood1);
    const sx = 2 + Math.floor(r() * 12);
    g.rect(sx, y, 1, 4, P.wood0);
    g.set(sx + 1, y + 1, P.wood3);
    for (let i = 0; i < 3; i++) g.set(Math.floor(r() * 16), y + 1 + Math.floor(r() * 2), P.wood1);
    g.set(sx === 1 ? 13 : 1, y + 1, P.wood0);
  }
  return g;
}

function cobble(r) {
  const g = new Grid(16, 16).fill(P.stone0);
  const stones = [[0, 0, 7, 5], [8, 0, 8, 4], [0, 6, 5, 5], [6, 5, 6, 6], [13, 5, 3, 5], [0, 12, 8, 4], [9, 12, 7, 4], [12, 10, 4, 2]];
  for (const [x, y, w, h] of stones) {
    const jx = r() < 0.5 ? 0 : 1;
    g.rect(x + jx, y, w - 1 - jx, h - 1, P.stone2);
    g.rect(x + jx, y + h - 2, w - 1 - jx, 1, P.stone1);
    g.rect(x + w - 2, y, 1, h - 1, P.stone1);
    g.set(x + jx, y, P.stone3); g.set(x + jx + 1, y, P.stone3); g.set(x + jx, y + 1, P.stone3);
  }
  speckle(g, P.stone1, 0.04, r);
  return g;
}

function ore(r, dark, mid, light) {
  const g = stone(r);
  for (let i = 0; i < 4; i++) {
    const x = 1 + Math.floor(r() * 12), y = 1 + Math.floor(r() * 12);
    const w = 2 + Math.floor(r() * 2), h = 2;
    g.rect(x - 1, y + 1, w + 1, h, P.stone0);
    lump(g, x, y, w, h, dark, mid, light);
  }
  return g;
}

function bedrock(r) {
  const g = new Grid(16, 16);
  fillNoise(g, [P.ink, P.stone0, P.stone0, P.stone1], r, 3, 0.4);
  return g;
}

function post() {
  const g = new Grid(16, 16);
  g.rect(2, 13, 12, 3, P.wood2); g.rect(2, 13, 12, 1, P.wood3); g.rect(2, 15, 12, 1, P.wood1);
  g.rect(6, 2, 4, 11, P.sand2);
  for (let y = 2; y < 13; y++) { g.set(6 + ((y * 2) % 4), y, P.sand1); g.set(9, y, P.sand0); }
  g.rect(6, 2, 1, 11, P.sand3);
  g.rect(4, 1, 8, 2, P.wood2); g.rect(4, 1, 8, 1, P.wood3);
  g.line(11, 3, 12, 7, P.cream);
  g.rect(11, 7, 3, 3, P.red1); g.set(11, 7, P.red2);
  return g.outline();
}

function kiln(r) {
  const g = new Grid(16, 16);
  g.ellipse(8, 9, 6.5, 6, P.stone2); g.rect(2, 9, 13, 7, P.stone2);
  g.rect(10, 0, 3, 5, P.stone1); g.set(10, 0, P.stone3);
  for (let i = 0; i < 18; i++) { const x = 2 + Math.floor(r() * 12), y = 4 + Math.floor(r() * 11); if (g.get(x, y)) g.set(x, y, r() < 0.5 ? P.stone1 : P.stone3); }
  g.ellipseOver(5, 6, 2, 2, P.stone3);
  g.rect(5, 9, 6, 6, P.ink);
  g.rect(6, 12, 4, 3, P.flame1); g.rect(7, 13, 2, 2, P.flame2); g.set(7, 11, P.flame1);
  g.rect(2, 15, 13, 1, P.stone1);
  return g.outline();
}

function torch(frame) {
  const g = new Grid(16, 16);
  g.rect(7, 7, 2, 9, P.wood2); g.rect(8, 7, 1, 9, P.wood1);
  g.rect(6, 7, 4, 2, P.coal1);
  const o = frame ? 0.5 : 0;
  g.ellipse(8 + o, 4.5, 2.6, 3.4 - o, P.flame1);
  g.ellipse(8 + o, 5.2, 1.7, 2.3, P.flame2);
  g.rect(7 + (frame ? 1 : 0), 5, 1, 2, P.flame3);
  return g.outline();
}

function bed() {
  const g = new Grid(16, 16);
  g.ellipse(8, 12, 7.5, 3.8, P.red1);
  g.ellipseOver(8, 10.5, 7.5, 2.2, P.red2);
  g.ellipse(8, 11.6, 5, 2, P.cream);
  g.rect(3, 15, 10, 1, P.red0);
  g.set(4, 9, P.cream);
  return g.outline();
}

function crackOverlay(stage) {
  const g = new Grid(16, 16), r = rng(77);
  const c = 'rgba(42,30,36,0.85)';
  const lines = [3, 5, 8, 12][stage];
  for (let l = 0; l < lines; l++) {
    let x = 8, y = 8;
    const dx = r() < 0.5 ? -1 : 1, dy = r() < 0.5 ? -1 : 1;
    for (let i = 0; i < 3 + stage * 2; i++) {
      g.set(x, y, c);
      if (r() < 0.6) x += dx; if (r() < 0.6) y += dy;
    }
  }
  return g;
}

// ---------------------------------------------------------------------------------------------
// Items (16×16)

function stick() {
  const g = new Grid(16, 16);
  g.line(3, 13, 12, 3, P.wood2, 2);
  g.line(3, 12, 11, 3, P.wood3);
  g.set(7, 7, P.wood1); g.set(9, 6, P.leaf2);
  return g.outline();
}
function coal() {
  const g = new Grid(16, 16);
  g.ellipse(8, 9, 5, 4, P.coal1); g.ellipseOver(9, 10, 4, 3, P.coal);
  g.set(5, 7, P.stone3); g.set(6, 6, P.stone2);
  return g.outline();
}
function ingot(dark, mid, light) {
  const g = new Grid(16, 16);
  g.rect(3, 8, 10, 4, mid); g.rect(4, 6, 8, 2, light); g.rect(3, 11, 10, 1, dark); g.rect(12, 8, 1, 4, dark);
  g.set(5, 6, P.cream);
  return g.outline();
}
function claws(dark, mid, light, band) {
  const g = new Grid(16, 16);
  for (let i = 0; i < 3; i++) {
    const x = 3 + i * 4;
    g.poly([[x, 11], [x, 7], [x + 1, 4], [x + 3, 2]], mid, 2);
    g.poly([[x, 10], [x, 7], [x + 1, 4]], light);
    g.set(x + 3, 2, dark);
  }
  g.rect(2, 11, 12, 3, band); g.rect(2, 11, 12, 1, shade(band, 1.3)); g.rect(2, 13, 12, 1, shade(band, 0.7));
  return g.outline();
}
function mouseItem() {
  const g = new Grid(16, 16);
  g.poly([[3, 11], [1, 9], [2, 6]], P.pink);
  g.ellipse(8, 10.5, 5, 3, P.mouse1); g.ellipseOver(8, 9.5, 4.5, 2, P.mouse2);
  g.ellipse(11.5, 7.5, 1.6, 1.6, P.pink);
  g.set(14, 10, P.pink);
  g.outline();
  g.set(12, 9, P.ink);
  return g;
}
function fishItem() {
  const g = new Grid(16, 16);
  g.tri(11, 9, 15, 5, 15, 13, P.fishFin);
  g.ellipse(7, 9, 5.5, 3, P.fish1); g.ellipseOver(7, 10.5, 5, 1.6, P.fish2);
  g.rect(6, 6, 3, 1, P.fishFin);
  g.outline();
  g.set(4, 8, P.ink);
  return g;
}

// HUD icons
function heart(fill) { // 2 full, 1 half, 0 empty
  const g = new Grid(9, 8);
  const shape = (c) => { g.ellipse(2.6, 2.6, 2.4, 2.4, c); g.ellipse(6.4, 2.6, 2.4, 2.4, c); g.tri(0.2, 3, 8.8, 3, 4.5, 7.6, c); };
  shape(P.ui2);
  if (fill) {
    const save = g.px.slice();
    shape(P.red1); g.ellipseOver(2.4, 2.2, 1.2, 1.2, P.red2);
    if (fill === 1) for (let y = 0; y < 8; y++) for (let x = 5; x < 9; x++) g.px[y * 9 + x] = save[y * 9 + x];
  }
  return g.outline();
}
function bone(fill) {
  const g = new Grid(10, 7);
  const shape = (c) => { g.tri(7, 3.5, 10, 0.5, 10, 6.5, c); g.ellipse(4.5, 3.5, 4.2, 2.5, c); };
  shape(P.ui2);
  if (fill) {
    const save = g.px.slice();
    shape(P.fish1); g.ellipseOver(4, 4.5, 3.5, 1.2, P.fish2);
    if (fill === 1) for (let y = 0; y < 7; y++) for (let x = 5; x < 10; x++) g.px[y * 10 + x] = save[y * 10 + x];
  }
  g.outline();
  g.set(2, 3, P.ink);
  return g;
}

// ---------------------------------------------------------------------------------------------
// Critters (12×8, facing right)

function mouseFrame(f) {
  const g = new Grid(12, 8);
  g.poly([[3, 5], [1, 4], [0, 2]], P.pink);
  g.ellipse(5.5, 5, 3.5, 2.2, P.mouse1); g.ellipseOver(5.5, 4.3, 3, 1.4, P.mouse2);
  g.ellipse(9, 4.6, 1.8, 1.6, P.mouse2);
  g.ellipse(8.2, 2.4, 1.2, 1.2, P.pink);
  g.set(11, 5, P.pink);
  g.set(f ? 4 : 3, 7, P.mouse1); g.set(f ? 7 : 8, 7, P.mouse1);
  g.outline();
  g.set(9, 4, P.ink);
  return g;
}
function fishFrame(f) {
  const g = new Grid(12, 8);
  g.tri(3, 4, 0, f ? 0.5 : 1.5, 0, f ? 6.5 : 7.5, P.fishFin);
  g.ellipse(6.5, 4, 4.5, 2.4, P.fish1); g.ellipseOver(6.5, 5.2, 4, 1.2, P.fish2);
  g.rect(5, 1, 3, 1, P.fishFin);
  g.outline();
  g.set(9, 3, P.ink);
  return g;
}

// Birds: a sparrow (brown, streaked wings) and a robin (grey-brown with a red breast).
// Poses: stand, peck (head down at the ground), fly0 (wings up), fly1 (wings down).
const BIRD_COLS = {
  sparrow: { back: P.bird1, wing: P.bird0, light: P.bird2, belly: P.birdBelly },
  robin: { back: P.robinBack, wing: P.bird0, light: P.bird2, belly: P.robin },
};
function birdFrame(pose, c) {
  const g = new Grid(12, 8), fly = pose.startsWith('fly'), peck = pose === 'peck';
  const by = fly ? 4.5 : 5;
  g.poly(peck ? [[3, 4.5], [0.5, 2], [1, 4.5]] : [[3, by], [0, by - 1.5], [0.5, by + 0.8]], c.wing);    // tail
  g.ellipse(5.5, by, 3.3, fly ? 1.7 : 2, c.back);
  g.ellipseOver(6.3, by + 0.9, 2.4, 1, c.belly);
  const hx = peck ? 9 : 8.6, hy = peck ? 5.6 : fly ? 3.6 : 3.2;
  g.ellipse(hx, hy, 1.8, 1.6, c.back);
  g.ellipseOver(hx + 0.6, hy + 0.9, 1.1, 0.8, c.belly);
  if (pose === 'fly0') { g.tri(3.5, 4, 7.5, 4, 4.5, 0, c.wing); g.tri(4.5, 3.5, 6.5, 3.5, 5, 1.5, c.light); }
  else if (pose === 'fly1') { g.tri(3.5, 5, 7.5, 5, 5, 8, c.wing); g.tri(4.5, 5.5, 6.5, 5.5, 5.2, 7, c.light); }
  else { g.ellipseOver(4.6, by - 0.4, 2.2, 1.1, c.wing); g.set(4, by - 1, c.light); }
  if (!fly) { g.set(5, 7, P.beak); g.set(7, 7, P.beak); }
  g.outline();
  g.set(Math.round(hx + 0.4), Math.round(hy - 0.5), P.ink);                                  // eye
  g.set(Math.round(hx + 2), Math.round(hy + 0.2), P.beak);                                    // beak
  if (peck) g.set(Math.round(hx + 2), Math.round(hy + 1.2), P.beak);
  return g;
}
function birdItem() {
  const g = new Grid(16, 16), c = BIRD_COLS.sparrow;
  g.poly([[4, 10], [0.5, 8], [1, 11.5]], c.wing);
  g.ellipse(8, 10.5, 5, 3, c.back); g.ellipseOver(8.5, 12, 4, 1.4, c.belly);
  g.ellipseOver(7, 9.5, 3.2, 1.4, c.wing);
  g.ellipse(12.5, 9, 2.2, 2, c.back);
  g.outline();
  g.set(13, 8, P.ink); g.set(15, 9, P.beak);
  return g;
}

// ---------------------------------------------------------------------------------------------
// The cat (24×24 cells, facing right, ground line at y = 23). A ginger tabby.

function drawCat(pose, coat = COATS.ginger) {
  const pt = coat.points || coat.base, stripes = coat.stripes !== false;
  const g = new Grid(24, 24);
  const p = {
    body: { cx: 11.5, cy: 18.5, rx: 6.5, ry: 2.9 },
    head: { cx: 18, cy: 15, r: 3.1 },
    legs: [
      { a: [8, 19], b: [8, 23], far: true }, { a: [15, 19], b: [15, 23], far: true },
      { a: [10, 19], b: [10, 23] }, { a: [17, 19], b: [17, 23] },
    ],
    tail: [[5.5, 17.5], [3.5, 16], [2.5, 13.5], [3, 11]],
    eye: 'open', vertical: false,
    ...pose,
  };
  const { body: b, head: h } = p;
  // far legs and tail behind the body
  for (const l of p.legs) if (l.far) g.line(...l.a, ...l.b, coat.points || shade(coat.base, 0.85), 2);
  g.poly(p.tail, pt, 2);
  // body
  g.ellipse(b.cx, b.cy, b.rx, b.ry, coat.base);
  if (!p.vertical) {
    g.ellipseOver(b.cx - 0.5, b.cy - b.ry * 0.55, b.rx * 0.9, b.ry * 0.6, coat.light);
    g.ellipseOver(b.cx + 0.5, b.cy + b.ry * 0.85, b.rx * 0.7, b.ry * 0.35, coat.belly);
    if (stripes) for (let k = -1; k <= 1; k++) { const x = Math.round(b.cx + k * 3); g.set(x, Math.round(b.cy - b.ry + 0.6), coat.dark); g.set(x - 1, Math.round(b.cy - b.ry + 1.5), coat.dark); }
  } else {
    g.ellipseOver(b.cx - b.rx * 0.5, b.cy - 0.5, b.rx * 0.6, b.ry * 0.9, coat.light);
    g.ellipseOver(b.cx + b.rx * 0.75, b.cy + 0.5, b.rx * 0.35, b.ry * 0.7, coat.belly);
    if (stripes) for (let k = -1; k <= 1; k++) { const y = Math.round(b.cy + k * 3); g.set(Math.round(b.cx - b.rx + 0.6), y, coat.dark); g.set(Math.round(b.cx - b.rx + 1.5), y + 1, coat.dark); }
  }
  // tail rings
  if (stripes) for (let i = 1; i < p.tail.length; i++) g.set(Math.round(p.tail[i][0]), Math.round(p.tail[i][1]), coat.dark);
  // near legs with cream paws
  for (const l of p.legs) if (!l.far) {
    g.line(...l.a, ...l.b, coat.points || coat.light, 2);
    g.rect(Math.round(l.b[0] - 0.5), Math.round(l.b[1] - 0.5), 2, 1, coat.paws || (coat.points ? coat.points : coat.belly));
  }
  // head
  g.tri(h.cx - 2.8, h.cy - 1.5, h.cx - 0.6, h.cy - 2.6, h.cx - 2.2, h.cy - 5.4, pt);
  g.tri(h.cx + 0.2, h.cy - 2.6, h.cx + 2.6, h.cy - 1.4, h.cx + 1.6, h.cy - 5.2, pt);
  g.set(Math.round(h.cx - 2), Math.round(h.cy - 3.6), P.pink);
  g.ellipse(h.cx, h.cy, h.r + 0.3, h.r, coat.light);
  g.ellipseOver(h.cx - 1.2, h.cy - 1.2, 1.4, 1.2, coat.high);
  g.ellipse(h.cx + 2.2, h.cy + 1.1, 1.6, 1.1, coat.mask || coat.belly);
  if (stripes) {
    g.set(Math.round(h.cx - 0.5), Math.round(h.cy - h.r + 0.6), coat.dark);
    g.set(Math.round(h.cx + 0.5), Math.round(h.cy - h.r + 0.6), coat.dark);
  }
  g.outline();
  // face details after the outline
  const ex = Math.round(h.cx + 1), ey = Math.round(h.cy - 0.6);
  if (p.eye === 'open') { g.set(ex, ey, P.ink); g.set(ex, ey - 1, coat.eye || P.eye); }
  else g.set(ex, ey, coat.dark);
  g.set(Math.round(h.cx + 3.3), Math.round(h.cy + 0.3), P.pink);
  if (p.claws) for (const [x, y] of p.claws) g.set(x, y, P.cream);
  return g;
}

function legs(bx, fx, lift = [0, 0, 0, 0], top = 19, ground = 23, fxs = [0, 0, 0, 0]) {
  // back pair around bx, front pair around fx; fxs = foot x offsets [farBack, farFront, nearBack, nearFront]
  return [
    { a: [bx - 1, top], b: [bx - 1 + fxs[0], ground - lift[0]], far: true },
    { a: [fx - 2, top], b: [fx - 2 + fxs[1], ground - lift[1]], far: true },
    { a: [bx + 1, top], b: [bx + 1 + fxs[2], ground - lift[2]] },
    { a: [fx, top], b: [fx + fxs[3], ground - lift[3]] },
  ];
}

const CAT_POSES = {};
// curled up into a ball, centred in the cell so it can be turned
const BALL = {
  body: { cx: 12, cy: 12.5, rx: 6, ry: 5.5 }, head: { cx: 15.5, cy: 10, r: 3 },
  legs: [{ a: [10, 15], b: [13, 16], far: true }, { a: [13, 15], b: [16, 15], far: true }, { a: [9, 16], b: [12, 17] }, { a: [14, 16], b: [17, 15] }],
  tail: [[6.5, 14], [7.5, 17], [11, 18], [15, 17.5]],
  eye: 'closed',
};
function definePoses() {
  const tailUp = (dx = 0) => [[5.5, 17.5], [3.5, 16], [2.5 + dx * 0.5, 13.5], [3 + dx, 11]];
  CAT_POSES.stand = {};
  CAT_POSES.idle1 = { tail: tailUp(1) };
  CAT_POSES.idle2 = { tail: tailUp(-1) };
  CAT_POSES.blink = { eye: 'closed' };
  CAT_POSES.sit = {
    body: { cx: 11, cy: 17.5, rx: 4.2, ry: 5.2 }, head: { cx: 13.5, cy: 10.5, r: 3.1 },
    legs: [{ a: [8, 19], b: [7, 23], far: true }, { a: [13, 18], b: [13, 23], far: true }, { a: [10, 20], b: [9, 23] }, { a: [15, 18], b: [15, 23] }],
    tail: [[7, 22], [4, 22.5], [2, 22], [1, 20]],
  };
  CAT_POSES.sit2 = { ...CAT_POSES.sit, tail: [[7, 22], [4, 22.5], [2, 21.5], [1.5, 19.5]], eye: 'closed' };
  for (let i = 0; i < 4; i++) {
    const s = Math.sin((i / 4) * Math.PI * 2), c = Math.cos((i / 4) * Math.PI * 2);
    CAT_POSES['walk' + i] = {
      legs: legs(9, 17, [c > 0.5 ? 1 : 0, c < -0.5 ? 1 : 0, c < -0.5 ? 1 : 0, c > 0.5 ? 1 : 0], 19, 23, [2 * s, -2 * s, -2 * s, 2 * s]),
      tail: tailUp(i % 2 ? 1 : 0),
    };
  }
  for (let i = 0; i < 6; i++) {
    const ph = (i / 6) * Math.PI * 2, s = Math.sin(ph), c = Math.cos(ph);
    const bob = c > 0 ? -1 : 0;
    CAT_POSES['trot' + i] = {
      body: { cx: 11.5, cy: 18.5 + bob, rx: 6.8, ry: 2.8 }, head: { cx: 18.5, cy: 15.5 + bob, r: 3.1 },
      legs: legs(9, 17, [c > 0.3 ? 2 : 0, c < -0.3 ? 2 : 0, c < -0.3 ? 2 : 0, c > 0.3 ? 2 : 0], 19 + bob, 23, [3 * s, -3 * s, -3 * s, 3 * s]),
      tail: [[5, 17.5 + bob], [3, 16.5 + bob], [1.5, 15 + bob], [0.5, 13 + bob + (i % 2)]],
    };
  }
  for (let i = 0; i < 2; i++) {
    CAT_POSES['crouch' + i] = {
      body: { cx: 11.5 - i * 0.5, cy: 20.5, rx: 7, ry: 2.4 }, head: { cx: 18.5, cy: 18.6, r: 3 },
      legs: [{ a: [7 - i, 21], b: [8 - i, 23], far: true }, { a: [15, 21], b: [17, 23], far: true }, { a: [9 - i, 21], b: [10 - i, 23] }, { a: [16, 21], b: [18, 23] }],
      tail: [[5 - i, 20], [3 - i, 19.5], [1, 19 - i], [0, 18 + i * 2]],
    };
  }
  // eating: standing, head down at the food in front, jaw working
  for (let i = 0; i < 2; i++) {
    CAT_POSES['eat' + i] = {
      body: { cx: 11, cy: 18 - i * 0.3, rx: 6.3, ry: 2.9 }, head: { cx: 18.5, cy: 19 + i, r: 3 },
      legs: [{ a: [7, 19], b: [7, 23], far: true }, { a: [14, 19], b: [14.5, 23], far: true }, { a: [9, 19], b: [9, 23] }, { a: [16, 19], b: [16, 23] }],
      tail: [[5, 17], [3, 15.5], [2.5 + i * 0.5, 13], [3 + i, 11]],
      eye: 'closed',
    };
  }
  // stepping up onto a ledge: rearing with the front paws on the edge (the edge is ~11 px up)…
  CAT_POSES.stepup0 = {
    body: { cx: 12, cy: 17, rx: 5.6, ry: 3.4 }, head: { cx: 18, cy: 8.5, r: 3.1 },
    legs: [{ a: [8, 18], b: [7, 23], far: true }, { a: [15, 14], b: [19, 11.5], far: true }, { a: [10, 18.5], b: [9.5, 23] }, { a: [16.5, 14.5], b: [20.5, 12] }],
    tail: [[6.5, 18], [4.5, 18.5], [3, 17.5], [2.5, 15.5]],
  };
  // …then up on the front legs, back legs pulled up under the belly
  CAT_POSES.stepup1 = {
    body: { cx: 12, cy: 17.5, rx: 6.3, ry: 3 }, head: { cx: 18.5, cy: 13.5, r: 3.1 },
    legs: [{ a: [8, 19], b: [11, 21.5], far: true }, { a: [15, 19], b: [16, 23], far: true }, { a: [10, 19.5], b: [13, 22] }, { a: [17, 19], b: [18, 23] }],
    tail: [[5.5, 17], [3.5, 15.5], [2.5, 13.5], [3, 11]],
  };
  // shaking off water: fur fluffed up, the whole body twisting side to side
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    CAT_POSES['shake' + i] = {
      body: { cx: 11.5 + s * 0.8, cy: 18, rx: 7, ry: 3.4 }, head: { cx: 18 - s * 0.9, cy: 14.5, r: 3.3 },
      legs: legs(9, 17, [0, 0, 0, 0], 19, 23, [-s, s, s, -s]),
      tail: [[5.5, 17.5], [3.5 + s, 15.5], [2.5 - s, 13], [3 + s * 2, 10.5]],
      eye: 'closed',
    };
  }
  // nuzzling a friend: head stretched forward and up, eyes shut, tail high, rubbing up and down
  for (let i = 0; i < 2; i++) {
    CAT_POSES['nuzzle' + i] = {
      body: { cx: 11.5, cy: 18 - i * 0.5, rx: 6.6, ry: 2.9 }, head: { cx: 19.5, cy: 13.5 + i, r: 3.1 },
      legs: [{ a: [8, 19], b: [7, 23], far: true }, { a: [15, 19], b: [16, 23], far: true }, { a: [10, 19], b: [9, 23] }, { a: [17, 19], b: [18, 23] }],
      tail: [[5.5, 17], [4, 14.5], [4 + i, 11.5], [5.5 + i, 9.5]],
      eye: 'closed',
    };
  }
  // swimming (the surface is at about y = 16 in the cell): body flat along the surface, chin up,
  // the front paws paddling in small circles under the chest, the hind legs kicking out behind,
  // the tail afloat
  for (let i = 0; i < 4; i++) {
    const ph = (i / 4) * Math.PI * 2, s = Math.sin(ph), c = Math.cos(ph);
    CAT_POSES['swim' + i] = {
      body: { cx: 11, cy: 15.5, rx: 7, ry: 2.5 }, head: { cx: 18.5, cy: 11.5 + (i % 2) * 0.4, r: 3.1 },
      legs: [
        { a: [7, 16.5], b: [3.5 + c, 18.5 + 0.7 * s], far: true }, { a: [15.5, 17], b: [17 - 1.8 * c, 19.5 - s], far: true },
        { a: [9, 17], b: [5 - c, 19 - 0.7 * s] }, { a: [17, 17], b: [18.5 + 1.8 * c, 19.5 + s] },
      ],
      tail: [[4.5, 15], [2.5, 14.5], [1, 14 + (i % 2) * 0.5], [-0.5, 14.5 - (i % 2) * 0.5]],
    };
  }
  // treading water: chin up, the paws slowly circling under the body, the tail drifting
  for (let i = 0; i < 4; i++) {
    const ph = (i / 4) * Math.PI * 2, s = Math.sin(ph), c = Math.cos(ph);
    CAT_POSES['tread' + i] = {
      body: { cx: 11.5, cy: 15.8, rx: 6.3, ry: 2.8 }, head: { cx: 18, cy: 11.2 + (i % 2) * 0.4, r: 3.1 },
      legs: [
        { a: [8, 17.5], b: [6.5 - c, 20 + 0.6 * s], far: true }, { a: [15, 17.5], b: [16 - 1.2 * c, 20.5 - 0.8 * s], far: true },
        { a: [10, 18], b: [8.5 + c, 20.5 - 0.6 * s] }, { a: [16.5, 17.5], b: [17.5 + 1.2 * c, 20.5 + 0.8 * s] },
      ],
      tail: [[5.5, 15.5], [3.5, 15], [2, 14.5 + (i >> 1) * 0.5], [0.5, 15 - (i >> 1)]],
    };
  }
  CAT_POSES.leap = {
    body: { cx: 12, cy: 13.5, rx: 8, ry: 2.6 }, head: { cx: 20, cy: 11.5, r: 3 },
    legs: [{ a: [8, 14], b: [2, 16], far: true }, { a: [16, 14], b: [22, 12.5], far: true }, { a: [9, 15], b: [3, 18] }, { a: [17, 15], b: [22.5, 15] }],
    tail: [[4.5, 13], [2.5, 12.5], [1, 11.5], [0, 10]],
  };
  CAT_POSES.fall = {
    body: { cx: 11.5, cy: 15.5, rx: 6.5, ry: 2.9 }, head: { cx: 18, cy: 12, r: 3.1 },
    legs: [{ a: [8, 16], b: [6, 21], far: true }, { a: [15, 16], b: [17, 21], far: true }, { a: [10, 17], b: [8, 22] }, { a: [17, 17], b: [19, 22] }],
    tail: [[5.5, 14.5], [3.5, 12.5], [3, 10], [4, 8]],
  };
  CAT_POSES.land = {
    body: { cx: 11.5, cy: 20.5, rx: 7.5, ry: 2.4 }, head: { cx: 18.5, cy: 17.5, r: 3.1 },
    legs: [{ a: [7, 21], b: [5, 23], far: true }, { a: [15, 21], b: [17, 23], far: true }, { a: [9, 21], b: [8, 23] }, { a: [17, 21], b: [19, 23] }],
    tail: [[5, 19.5], [3, 18], [2, 16], [2.5, 14]],
  };
  CAT_POSES.paw = {
    legs: [{ a: [8, 19], b: [8, 23], far: true }, { a: [15, 19], b: [15, 23], far: true }, { a: [10, 19], b: [10, 23] }, { a: [17, 18], b: [21, 15] }],
    claws: [[22, 14]],
  };
  CAT_POSES.paw2 = {
    legs: [{ a: [8, 19], b: [8, 23], far: true }, { a: [15, 19], b: [15, 23], far: true }, { a: [10, 19], b: [10, 23] }, { a: [17, 19], b: [21, 19] }],
    claws: [[22, 19]],
  };
  // up on the hind legs, scratching a post on the right
  for (let i = 0; i < 2; i++) {
    const u = i ? 2 : 0;
    CAT_POSES['scratch' + i] = {
      vertical: true,
      body: { cx: 11, cy: 15.5, rx: 3.4, ry: 6 }, head: { cx: 13, cy: 7.5, r: 3 },
      legs: [
        { a: [10, 20], b: [9, 23], far: true }, { a: [13, 11], b: [18, 8 + u], far: true },
        { a: [12, 20], b: [12, 23] }, { a: [13, 13], b: [18, 12 - u] },
      ],
      claws: [[19, 12 - u], [19, 8 + u]],
      tail: [[9, 20], [6, 21.5], [3.5, 20.5], [2.5, 18]],
    };
  }
  // climbing a tree trunk: centred on the trunk, paws gripping in a 4-step cycle
  // (near front + far hind reach up together, then the other pair)
  const REACH = [[-3, 1], [-1, -1], [1, -3], [-1, -1]];   // [pair A, pair B] y offsets per frame
  for (let i = 0; i < 4; i++) {
    const [a, b] = REACH[i], bob = i % 2 ? 0 : -1;
    CAT_POSES['climb' + i] = {
      vertical: true,
      body: { cx: 11.5, cy: 15 + bob, rx: 3, ry: 6.3 }, head: { cx: 13.5, cy: 6.5 + bob, r: 3 },
      legs: [
        { a: [12, 10], b: [16, 9 + b], far: true }, { a: [12, 19], b: [16, 19 + a], far: true },
        { a: [12, 11], b: [16, 11 + a] }, { a: [12, 20], b: [16, 21 + b] },
      ],
      claws: [[17, 11 + a], [17, 21 + b]],
      tail: [[10.5, 21], [9.5, 22.5], [9, 23.5], [8, 23.5]],
    };
  }
  // clinging to a wall on the right, body vertical
  for (let i = 0; i < 2; i++) {
    const o = i ? 1 : 0;
    CAT_POSES['cling' + i] = {
      vertical: true,
      body: { cx: 13, cy: 15, rx: 3, ry: 6.5 }, head: { cx: 15, cy: 6.5, r: 3 },
      legs: [
        { a: [14, 10], b: [18, 9 - o], far: true }, { a: [14, 19], b: [18, 18 + o], far: true },
        { a: [14, 12], b: [18, 12 + o] }, { a: [14, 20], b: [18, 21 - o] },
      ],
      claws: [[19, 12 + o], [19, 21 - o]],
      tail: [[12, 21], [10.5, 22.5], [9, 23], [7.5, 22]],
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Atlas packing

export const atlas = { canvas: null, map: {}, variants: {} };

function blit(ctx, g, x, y) {
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
    const c = g.px[j * g.w + i];
    if (c) { ctx.fillStyle = c; ctx.fillRect(x + i, y + j, 1, 1); }
  }
}

// Every cat sprite, in one coat: `cat_<pose><R|L>`.
function catSprites(coat, add) {
  for (const [name, pose] of Object.entries(CAT_POSES)) {
    const g = drawCat(pose, coat);
    add(`cat_${name}R`, g); add(`cat_${name}L`, g.flipX());
  }
  // asleep: the curled-up ball resting on the ground, breathing
  add('cat_sleep0R', drawCat(BALL, coat).shift(0, 4)); add('cat_sleep0L', drawCat(BALL, coat).shift(0, 4).flipX());
  const BREATH = { ...BALL, body: { ...BALL.body, rx: 6.4, ry: 5.8 } };
  add('cat_sleep1R', drawCat(BREATH, coat).shift(0, 4)); add('cat_sleep1L', drawCat(BREATH, coat).shift(0, 4).flipX());
  // the happy roll after catching something: the curled-up cat turned in quarter steps
  let ball = drawCat(BALL, coat);
  for (let i = 0; i < 4; i++) {
    const g = ball.shift(0, 4);                    // rest the ball on the ground line
    add(`cat_roll${i}R`, g); add(`cat_roll${i}L`, g.flipX());
    ball = ball.rot90();
  }
}

// Shelf-pack sprites into a 512-wide canvas; fills `map` with name -> rect.
function pack(sprites, map) {
  const W = 512; let x = 0, y = 0, rowH = 0;
  const placed = [];
  for (const [name, g] of sprites) {
    if (x + g.w > W) { x = 0; y += rowH + 1; rowH = 0; }
    placed.push([g, x, y]);
    map[name] = { x, y, w: g.w, h: g.h };
    x += g.w + 1; rowH = Math.max(rowH, g.h);
  }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = y + rowH + 1;
  const ctx = canvas.getContext('2d');
  for (const [g, px, py] of placed) blit(ctx, g, px, py);
  return canvas;
}

// Other players' cats: one small atlas per coat, built the first time that coat is seen.
const coatAtlases = new Map();
export function catSprite(ctx, coatId, name, dx, dy) {
  let a = coatAtlases.get(coatId);
  if (!a) {
    definePoses();
    const sprites = [];
    catSprites(COATS[coatId] || COATS.ginger, (n, g) => sprites.push([n, g]));
    a = { map: {} };
    a.canvas = pack(sprites, a.map);
    coatAtlases.set(coatId, a);
  }
  const s = a.map[name];
  if (s) ctx.drawImage(a.canvas, s.x, s.y, s.w, s.h, Math.round(dx), Math.round(dy), s.w, s.h);
}

export function buildArt(coat = COATS.ginger) {
  definePoses();
  atlas.map = {}; atlas.variants = {}; iconCache.clear();
  const sprites = []; // [name, grid]
  const add = (name, g) => sprites.push([name, g]);
  const variants = (name, fn, n, seed) => {
    for (let v = 0; v < n; v++) add(`${name}#${v}`, fn(rng(seed * 97 + v * 13 + 1)));
    atlas.variants[name] = n;
  };
  variants('grass', grass, 4, 1);
  variants('dirt', dirt, 4, 2);
  variants('stone', stone, 4, 3);
  variants('sand', sand, 3, 4);
  variants('log', log, 3, 6);
  variants('leaves', leaves, 3, 7);
  // rounded crown corners: bit 1 top-left, 2 top-right, 4 bottom-left, 8 bottom-right
  const CORNER = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [0, 2]];
  for (let v = 0; v < 3; v++) for (let m = 1; m < 16; m++) {
    const g = sprites.find(([n]) => n === `leaves#${v}`)[1].copy();
    for (let c = 0; c < 4; c++) if (m & (1 << c)) for (const [dx, dy] of CORNER) g.set(c & 1 ? 15 - dx : dx, c & 2 ? 15 - dy : dy, null);
    add(`leaves#${v}~${m}`, g);
  }
  variants('pine', pine, 3, 16);
  for (let v = 0; v < 3; v++) for (let m = 1; m < 16; m++) {
    const g = sprites.find(([n]) => n === `pine#${v}`)[1].copy();
    for (let c = 0; c < 4; c++) if (m & (1 << c)) for (const [dx, dy] of CORNER) g.set(c & 1 ? 15 - dx : dx, c & 2 ? 15 - dy : dy, null);
    add(`pine#${v}~${m}`, g);
  }
  variants('snow', snow, 4, 17);
  variants('tallGrass', tallGrass, 4, 18);
  variants('flowers', flowers, 4, 19);
  variants('reeds', reeds, 3, 20);
  variants('planks', planks, 2, 8);
  variants('cobble', cobble, 2, 9);
  variants('coalOre', (r) => ore(r, P.coal, P.coal1, P.stone3), 2, 10);
  variants('copperOre', (r) => ore(r, P.copper1, P.copper2, P.copper3), 2, 11);
  variants('ironOre', (r) => ore(r, P.iron1, P.iron2, P.iron3), 2, 12);
  variants('bedrock', bedrock, 2, 13);
  variants('water', (r) => water(r, false), 2, 14);
  variants('waterTop', (r) => water(r, true), 2, 15);
  // background walls: the same materials, darker
  const dim = (c) => shade(c, 0.5);
  variants('dirtWall', (r) => dirt(r).map(dim), 3, 2);
  variants('stoneWall', (r) => stone(r).map(dim), 3, 3);
  add('post', post()); add('kiln', kiln(rng(5))); add('bed', bed());
  add('torch', torch(0)); add('torch1', torch(1));
  for (let s = 0; s < 4; s++) add('crack' + s, crackOverlay(s));
  add('stick', stick()); add('coal', coal());
  add('copperIngot', ingot(P.copper1, P.copper2, P.copper3));
  add('ironIngot', ingot(P.iron1, P.iron2, P.iron3));
  add('twigClaws', claws(P.wood1, P.wood2, P.wood3, P.leaf2));
  add('stoneClaws', claws(P.stone1, P.stone2, P.stone3, P.wood1));
  add('copperClaws', claws(P.copper1, P.copper2, P.copper3, P.red1));
  add('ironClaws', claws(P.iron1, P.iron2, P.iron3, P.water1));
  add('mouseItem', mouseItem()); add('fishItem', fishItem()); add('birdItem', birdItem());
  for (const [sp, cols] of Object.entries(BIRD_COLS)) for (const pose of ['stand', 'peck', 'fly0', 'fly1']) {
    const g = birdFrame(pose, cols);
    add(`${sp}_${pose}R`, g); add(`${sp}_${pose}L`, g.flipX());
  }
  for (let f = 0; f < 3; f++) { add('heart' + f, heart(f)); add('bone' + f, bone(f)); }
  for (let f = 0; f < 2; f++) {
    const m = mouseFrame(f), fi = fishFrame(f);
    add(`mouse${f}R`, m); add(`mouse${f}L`, m.flipX());
    add(`fish${f}R`, fi); add(`fish${f}L`, fi.flipX());
  }
  catSprites(coat, add);

  atlas.canvas = pack(sprites, atlas.map);

  // soft light glow used around torches
  const glow = document.createElement('canvas');
  glow.width = glow.height = 96;
  const gc = glow.getContext('2d');
  const [r, gg, b] = rgb(P.flame2);
  const grad = gc.createRadialGradient(48, 48, 2, 48, 48, 48);
  grad.addColorStop(0, `rgba(${r},${gg},${b},0.55)`);
  grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  gc.fillStyle = grad; gc.fillRect(0, 0, 96, 96);
  atlas.glow = glow;
  return atlas;
}

export function sprite(ctx, name, dx, dy, dw, dh) {
  const s = atlas.map[name];
  if (!s) return;
  ctx.drawImage(atlas.canvas, s.x, s.y, s.w, s.h, Math.round(dx), Math.round(dy), dw ?? s.w, dh ?? s.h);
}

// Sprite name for a block-like sprite at a tile position (picks a stable variant).
export function variantName(base, tx, ty) {
  const n = atlas.variants[base];
  if (!n) return base;
  const h = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
  return `${base}#${h % n}`;
}

// Item icon as a data URL (for the HTML inventory), scaled ×scale with crisp pixels.
const iconCache = new Map();
export function iconURL(name, scale = 2) {
  const key = name + '@' + scale;
  if (iconCache.has(key)) return iconCache.get(key);
  const s = atlas.map[name] || atlas.map[name + '#0'];
  const c = document.createElement('canvas');
  c.width = s.w * scale; c.height = s.h * scale;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(atlas.canvas, s.x, s.y, s.w, s.h, 0, 0, c.width, c.height);
  const url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}

// A cat in a given coat and pose, as a data URL (for the cat picker).
export function catPreviewURL(coat, pose = 'stand', scale = 4) {
  definePoses();
  const g = drawCat(CAT_POSES[pose], coat);
  const c = document.createElement('canvas');
  c.width = c.height = 24 * scale;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const col = g.get(x, y);
    if (col) { ctx.fillStyle = col; ctx.fillRect(x * scale, y * scale, scale, scale); }
  }
  return c.toDataURL();
}

// Atlas name of an item's icon.
export function itemSpriteName(spriteBase) {
  return atlas.map[spriteBase] ? spriteBase : `${spriteBase}#0`;
}
