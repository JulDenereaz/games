// What is behind the tower: sky, sun, moon, stars, clouds and three rows of city, and the ground.
import { P, rgba, mix } from './palette.js';
import { rng, hash2 } from './noise.js';
import { nightAmount, duskAmount, skyColors } from './daynight.js';

const SEG = 960;       // px: each row of buildings repeats after this
const ROWS = [
  { par: 0.12, day: P.cityFar, night: P.cityFarN, min: 50, max: 150, w: [14, 34], seed: 11 },
  { par: 0.25, day: P.cityMid, night: P.cityMidN, min: 30, max: 110, w: [18, 44], seed: 23 },
  { par: 0.45, day: P.cityNear, night: P.cityNearN, min: 16, max: 66, w: [24, 56], seed: 37 },
];

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// One row painted twice, by day and by night with lit windows.
function paintRow(row, seed) {
  const H = row.max + 24, out = [canvas(SEG, H), canvas(SEG, H)];
  out.forEach((c, night) => {
    const g = c.getContext('2d'), r = rng(seed * 101 + row.seed), base = night ? row.night : row.day;
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const lo = mix(base, P.ink, 0.12), hi = mix(base, night ? P.night2 : P.white, 0.2);
    for (let x = 0; x < SEG;) {
      let w = Math.round(row.w[0] + r() * (row.w[1] - row.w[0]));
      if (SEG - x - w < row.w[0]) w = SEG - x;
      const tall = r() ** 1.8, h = Math.round(row.min + tall * (row.max - row.min)), y = H - h, kind = r();
      R(x, y, w, h, base); R(x, y, 1, h, hi); R(x + w - 2, y, 2, h, lo);
      if (kind < 0.25) { R(x + 4, y - 5, w - 8, 5, base); R(x + (w >> 1), y - 16, 1, 11, base); }
      else if (kind < 0.4) { R(x + 4, y - 7, 8, 6, lo); R(x + 5, y - 9, 6, 2, lo); }         // water tank
      else if (kind < 0.55) for (let i = 0; i < 5; i++) R(x + 2 + i * 2, y - 2 - i * 2, Math.max(1, w - 4 - i * 4), 2, base);
      for (let wy = y + 5; wy < H - 5; wy += 6) for (let wx = x + 4; wx < x + w - 4; wx += 5) {
        const lit = r() < 0.34, warm = r() < 0.7;      // the same draws by day and by night, so both match
        R(wx, wy, 2, 3, night ? (lit ? (warm ? P.gold : P.lamp) : mix(base, P.ink, 0.25)) : (lit ? hi : lo));
      }
      x += w;
    }
  });
  return { ...row, H, canvases: out };
}

function paintCloud(seed) {
  const c = canvas(90, 26), g = c.getContext('2d'), r = rng(seed);
  const puffs = Array.from({ length: 6 }, (_, i) => [12 + i * 12 + r() * 5, 17 - (i > 0 && i < 5 ? r() * 6 : 0), 6 + r() * 5]);
  for (const [col, dy] of [[P.cloud0, 2], [P.cloud1, 0]]) {
    g.fillStyle = col;
    for (const [x, y, s] of puffs) for (let j = -s; j <= s; j++) {
      if (y + j + dy > 20 + dy) continue;
      const hw = Math.round(Math.sqrt(s * s - j * j) * 1.4);
      g.fillRect(Math.round(x - hw), Math.round(y + j + dy), hw * 2, 1);
    }
  }
  return c;
}

export class City {
  constructor(seed) {
    this.rows = ROWS.map((r) => paintRow(r, seed));
    this.clouds = [1, 2, 3].map((i) => paintCloud(seed + i));
    const r = rng(seed + 5);
    this.stars = Array.from({ length: 110 }, () => [r(), r() * 0.8, r() * 6]);
    this.ground = this.paintGround(seed);
  }

  paintGround(seed) {
    const c = canvas(320, 400), g = c.getContext('2d');
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    R(0, 0, 320, 400, P.dirt1);
    for (let y = 8; y < 400; y += 4) for (let x = 0; x < 320; x += 4) {
      const v = hash2(x >> 2, y >> 2, seed), deep = y / 400;
      if (v < 0.12) R(x, y, 5, 2, P.dirt2);
      else if (v > 0.88 - deep * 0.06) R(x, y, 4, 2, P.dirt0);
      else if (v > 0.5 && v < 0.505 + deep * 0.03) { R(x - 3, y, 9, 5, P.stone1); R(x - 2, y - 1, 6, 1, P.stone2); }
    }
    R(0, 0, 320, 2, P.path2); R(0, 2, 320, 5, P.path1); R(0, 7, 320, 1, P.path0);
    for (let x = 0; x < 320; x += 20) R(x, 0, 1, 7, P.path0);
    return c;
  }

  // Everything behind the tower. cam: the world px at the top left; groundY: street level on screen.
  drawSky(g, w, h, cam, groundY, hour, t) {
    const n = nightAmount(hour), d = duskAmount(hour), cols = skyColors(hour);
    if (groundY <= 0) return;                 // only earth to see
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, cols[0]); grad.addColorStop(0.55, cols[1]); grad.addColorStop(1, cols[2]);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    if (n > 0.05) for (const [x, y, p] of this.stars) {
      g.globalAlpha = n * (0.55 + 0.45 * Math.sin(t * 1.5 + p));
      g.fillStyle = P.star; g.fillRect(Math.floor(x * w), Math.floor(y * h), 1, 1);
    }
    g.globalAlpha = 1;
    this.disc(g, w, h, (hour - 5.5) / 14.5, 11, P.sun, P.sunEdge);
    this.disc(g, w, h, ((hour + 24 - 19) % 24) / 11.5, 9, P.moon, P.moonShade);
    // clouds
    g.globalAlpha = 0.85 - n * 0.65;
    for (let i = 0; i < 7; i++) {
      const c = this.clouds[i % 3], span = w + 200;
      const x = (((i * 173 + t * (2 + (i % 3)) - cam.x * 0.06) % span) + span) % span - 100;
      g.drawImage(c, Math.round(x), Math.round(h * 0.08 + ((i * 47) % 90) - (cam.y + h) * 0.05));
    }
    g.globalAlpha = 1;
    // rows of buildings, slower the farther away
    const rest = h * 0.78;
    for (const row of this.rows) {
      const base = Math.round(rest + (groundY - rest) * row.par * 1.6 + (row.par - 0.45) * 60);
      const top = base - row.H, ox = Math.floor(((cam.x * row.par) % SEG + SEG) % SEG);
      if (top > h) continue;
      row.canvases.forEach((c, night) => {
        const a = night ? n : 1;
        if (!a) return;
        g.globalAlpha = a;
        for (let x = -ox; x < w; x += SEG) g.drawImage(c, x, top);
        g.fillStyle = night ? row.night : row.day;
        if (base < h) g.fillRect(0, base, w, h - base);
      });
      g.globalAlpha = 1;
      if (d > 0.02) { g.fillStyle = rgba(P.dusk1, d * 0.16); g.fillRect(0, Math.max(0, top), w, h); }
    }
  }

  // Sun or moon on its arc: p goes 0 → 1 across the sky.
  disc(g, w, h, p, r, col, edge) {
    if (p <= 0 || p >= 1) return;
    const x = Math.round(w * (0.05 + 0.9 * p)), y = Math.round(h * (0.75 - 0.62 * Math.sin(p * Math.PI)));
    for (const [rr, c] of [[r, edge], [r - 2, col]]) {
      g.fillStyle = c;
      for (let j = -rr; j <= rr; j++) { const hw = Math.round(Math.sqrt(rr * rr - j * j)); g.fillRect(x - hw, y + j, hw * 2, 1); }
    }
  }

  drawGround(g, w, h, cam, groundY) {
    if (groundY >= h) return;
    const ox = ((Math.round(cam.x) % 320) + 320) % 320;
    for (let x = -ox; x < w; x += 320) g.drawImage(this.ground, x, groundY);
    if (groundY + 400 < h) { g.fillStyle = P.dirt0; g.fillRect(0, groundY + 400, w, h); }
  }

  // Trees and street lamps along the pavement, outside the lot. X: world px → screen px.
  drawStreet(g, w, X, groundY, lot0, lot1) {
    const R = (x, y, ww, hh, c) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); };
    for (let i = -14; i < 34; i++) {
      const wx = i * 58 + 20;
      if (wx > lot0 && wx < lot1) continue;
      const x = X(wx);
      if (x < -30 || x > w + 30) continue;
      if (i % 3) {
        const tall = Math.floor(hash2(i, 3, 9) * 8);
        R(x - 1, groundY - 16 - tall, 3, 16 + tall, P.wood1);
        for (const [dx, dy, r, c] of [[0, -22, 11, P.leaf0], [-2, -24, 9, P.leaf1], [-3, -27, 6, P.leaf2], [-4, -29, 3, P.leaf3]]) {
          g.fillStyle = c;
          for (let j = -r; j <= r; j++) { const hw = Math.round(Math.sqrt(r * r - j * j)); g.fillRect(x + dx - hw, groundY + dy - tall + j, hw * 2, 1); }
        }
      } else R(x, groundY - 30, 2, 30, P.metal0), R(x - 3, groundY - 33, 8, 3, P.metal0), R(x - 2, groundY - 30, 6, 2, P.lamp);
    }
  }
  lampPositions(lot0, lot1) {
    const out = [];
    for (let i = -12; i < 34; i += 3) { const wx = i * 58 + 20; if (!(wx > lot0 && wx < lot1)) out.push(wx + 1); }
    return out;
  }
}
