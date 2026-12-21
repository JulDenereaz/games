// Draws the world into a small low-resolution canvas, then scales it up by a whole number so
// every pixel stays crisp.
import { TS, CAT, REACH, LIGHT, INTERACT } from './tuning.js';
import { B, W, BLOCKS } from './blocks.js';
import { atlas, sprite, catSprite, variantName, itemSpriteName } from './art.js';
import { item } from './items.js';
import { P, rgb, mix } from './palette.js';
import { fbm1, rng, hash2 } from './noise.js';
import { surfaceY } from './worldgen.js';
import { nightAmount, duskAmount, skyColors } from './daynight.js';

const WALL_SPRITE = { [W.DIRT]: 'dirtWall', [W.STONE]: 'stoneWall' };
const ink = rgb(P.ink);
const inkA = (a) => `rgba(${ink[0]},${ink[1]},${ink[2]},${a})`;

// Leaves round their corners where the crown meets open air.
function leafName(world, tx, ty) {
  const leafy = (x, y) => { const t = world.get(x, y); return t === B.LEAVES || t === B.LOG || BLOCKS[t].solid; };
  const u = leafy(tx, ty - 1), d = leafy(tx, ty + 1), l = leafy(tx - 1, ty), r = leafy(tx + 1, ty);
  const m = (!u && !l ? 1 : 0) | (!u && !r ? 2 : 0) | (!d && !l ? 4 : 0) | (!d && !r ? 8 : 0);
  const base = variantName('leaves', tx, ty);
  return m ? `${base}~${m}` : base;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = document.createElement('canvas');
    this.v = this.view.getContext('2d');
    this.cam = { x: 0, y: 0 };
    this.lead = 0;
    this.scale = 3;
    this.dpr = 1;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = (this.dpr = window.devicePixelRatio || 1);
    const cw = this.canvas.clientWidth || innerWidth, ch = this.canvas.clientHeight || innerHeight;
    const dw = Math.round(cw * dpr), dh = Math.round(ch * dpr);
    // whole-number scale that shows about 30 tiles across (and at least ~12 tiles down)
    this.scale = Math.max(1, Math.min(Math.round(dw / 480), Math.floor(dh / 190)));
    this.canvas.width = dw; this.canvas.height = dh;
    this.view.width = Math.ceil(dw / this.scale); this.view.height = Math.ceil(dh / this.scale);
    this.ctx.imageSmoothingEnabled = false;
    this.v.imageSmoothingEnabled = false;
    // the darkness layer: filled each frame, with holes cut where there is light
    this.dark = this.dark || document.createElement('canvas');
    this.dark.width = this.view.width; this.dark.height = this.view.height;
    this.d = this.dark.getContext('2d');
    // the sky (with sun, moon and stars) has its own canvas behind everything else, so the
    // moon's glow stays in the sky and the hills and trees in front of it hide it
    this.skyC = this.skyC || document.createElement('canvas');
    this.skyC.width = this.view.width; this.skyC.height = this.view.height;
    this.s = this.skyC.getContext('2d');
    if (!this.stars) {
      const r = rng(4242);
      this.stars = Array.from({ length: 90 }, () => [r(), r() * 0.7, r() * 6]);
    }
    if (!this.lightMask) {
      const m = (this.lightMask = document.createElement('canvas'));
      m.width = m.height = 128;
      const mc = m.getContext('2d');
      const gr = mc.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      mc.fillStyle = gr; mc.fillRect(0, 0, 128, 128);
    }
  }

  get w() { return this.view.width; }
  get h() { return this.view.height; }

  // CSS pixel position on the canvas → world pixels
  toWorld(mx, my) {
    return { x: this.cam.x + (mx * this.dpr) / this.scale, y: this.cam.y + (my * this.dpr) / this.scale };
  }

  follow(cat, dt, snap = false) {
    // lead a little in the direction the cat is moving (not where it faces: it turns toward
    // the mouse when aiming, and the view should not flip with it)
    const lead = Math.max(-36, Math.min(36, cat.vx * 0.22));
    this.lead = snap ? lead : this.lead + (lead - this.lead) * Math.min(1, dt * 2.5);
    const tx = cat.cx - this.w / 2 + this.lead;
    const ty = cat.cy - this.h * 0.56 + Math.max(0, cat.vy) * 0.12;
    if (snap) { this.cam.x = tx; this.cam.y = ty; return; }
    this.cam.x += (tx - this.cam.x) * Math.min(1, dt * 4.5);
    this.cam.y += (ty - this.cam.y) * Math.min(1, dt * (cat.vy > 200 ? 9 : 5));
  }

  draw(g) {
    const { world, cat, critters, drops, dig, time, seed } = g;
    const v = this.v, W_ = this.w, H = this.h;
    const cx = Math.round(this.cam.x), cy = Math.round(this.cam.y);

    // sky and two layers of distant hills (parallax)
    const clock = g.clock ?? 0.2, night = nightAmount(clock), dusk = duskAmount(clock);
    v.clearRect(0, 0, W_, H);
    this.sky(clock, night, time);
    const tint = (c, k) => mix(mix(c, P.night1, night * k), P.dusk1, dusk * 0.25);
    // four background layers, each moving a little faster than the one behind it. They sit on the
    // average ground level around the camera (eased), so they peek over the land wherever you are.
    let avg = 0;
    const ctx0 = Math.floor((cx + W_ / 2) / TS);
    for (let k = -4; k <= 4; k++) avg += surfaceY(ctx0 + k * 12, seed);
    avg = (avg / 9) * TS;
    this.groundRef = this.groundRef == null || Math.abs(this.groundRef - avg) > 60 * TS ? avg : this.groundRef + (avg - this.groundRef) * 0.02;
    this.mountains(cx, cy, 0.08, 0.12, tint(P.mountain, 0.7), tint(P.mountainSnow, 0.7), seed + 40);
    this.hills(cx, cy, 0.2, 0.25, tint(P.hillFar, 0.75), seed + 50, 45, 0.4);
    this.hills(cx, cy, 0.4, 0.4, tint(P.hillNear, 0.8), seed + 60, 35, 0.44);
    this.forest(cx, cy, 0.6, 0.55, tint(P.forest, 0.85), tint(P.forestDark, 0.85), seed + 70);

    const tx0 = Math.floor(cx / TS) - 1, ty0 = Math.floor(cy / TS) - 1;
    const tx1 = Math.floor((cx + W_) / TS) + 1, ty1 = Math.floor((cy + H) / TS) + 1;
    const torches = [];
    const flick = Math.floor(time * 6) % 2;

    // walls and blocks (water later, over the entities)
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const id = world.get(tx, ty);
        const bl = BLOCKS[id];
        const sx = tx * TS - cx, sy = ty * TS - cy;
        if (!bl.solid) {
          const w = world.wall(tx, ty);
          if (w) sprite(v, variantName(WALL_SPRITE[w], tx, ty), sx, sy);
        }
        if (id === B.AIR || id === B.WATER) continue;
        if (id === B.TORCH) { sprite(v, flick ? 'torch1' : 'torch', sx, sy); torches.push([sx + 8, sy + 5]); continue; }
        if (id === B.LEAVES) { sprite(v, leafName(world, tx, ty), sx, sy); continue; }
        sprite(v, variantName(bl.sprite, tx, ty), sx, sy);
        if (bl.solid) {
          // a soft dark edge where a block meets open space
          v.fillStyle = inkA(0.45);
          if (!BLOCKS[world.get(tx, ty - 1)].solid) v.fillRect(sx, sy, TS, 1);
          if (!BLOCKS[world.get(tx, ty + 1)].solid) v.fillRect(sx, sy + TS - 1, TS, 1);
          if (!BLOCKS[world.get(tx - 1, ty)].solid) v.fillRect(sx, sy, 1, TS);
          if (!BLOCKS[world.get(tx + 1, ty)].solid) v.fillRect(sx + TS - 1, sy, 1, TS);
        }
      }
    }

    // dropped items, bobbing
    for (const d of drops.list) {
      const bob = Math.round(Math.sin(d.age * 4) * 1);
      sprite(v, itemSpriteName(item(d.id).sprite), d.x - cx, d.y - cy + bob, 8, 8);
    }
    for (const m of critters.list) sprite(v, critters.sprite(m), Math.round(m.x + m.w / 2 - 6 - cx), Math.round(m.y + m.h - 8 - cy) + (m.kind === 'mouse' ? 1 : 0));

    // friends' cats (multiplayer), then this player's cat (sprite bottom-centre on the hitbox bottom-centre)
    for (const o of g.others || []) {
      const bed = o.state === 'sleep' && world.get(Math.floor((o.x + o.w / 2) / TS), Math.floor((o.y + o.h / 2) / TS)) === B.BED;
      catSprite(v, o.coat, `cat_${o.anim}${o.face > 0 ? 'R' : 'L'}`, Math.round(o.x + o.w / 2 - 12 - cx), Math.round(o.y + o.h - 24 + o.oy - (bed ? 3 : 0) - cy));
    }
    const blink = g.hurtT > 0 && Math.floor(time * 20) % 2;
    const onBed = cat.state === 'sleep' && world.get(Math.floor(cat.cx / TS), Math.floor(cat.cy / TS)) === B.BED;
    if (!blink) sprite(v, cat.sprite(), Math.round(cat.cx - 12 - cx), Math.round(cat.y + cat.h - 24 + cat.offY - (onBed ? 3 : 0) - cy));

    // a meal on the ground in front of the cat, getting smaller with each bite
    if (cat.state === 'eat' && g.eating) {
      const left = Math.max(0.15, cat.busyT / INTERACT.eatTime);         // share still uneaten
      const fx = Math.round(cat.cx + cat.face * 9 - 4 - cx), fy = Math.round(cat.y + cat.h - 7 - cy);
      const keep = Math.ceil(8 * left);
      v.save();
      v.beginPath();
      v.rect(cat.face > 0 ? fx + 8 - keep : fx, fy, keep, 8);           // eaten from the cat's side
      v.clip();
      sprite(v, itemSpriteName(item(g.eating.id).sprite), fx, fy, 8, 8);
      v.restore();
      // crumbs on each chomp
      if (Math.floor(time * 6) % 2) {
        v.fillStyle = P.cream;
        v.fillRect(fx + 4 - cat.face * 3, fy + 2, 1, 1);
        v.fillRect(fx + 4 + cat.face, fy, 1, 1);
      }
    }

    // Zzz drifting up from a sleeping cat
    if (cat.state === 'sleep') {
      for (let i = 0; i < 3; i++) {
        const p = (time * 0.6 + i / 3) % 1;
        const zx = Math.round(cat.cx + 4 + p * 10 + Math.sin(p * 6 + i) * 2 - cx), zy = Math.round(cat.y - 4 - p * 22 - cy);
        const s = p < 0.5 ? 2 : 3;                       // z grows as it rises
        v.globalAlpha = 1 - p;
        v.fillStyle = P.ink; v.fillRect(zx + 1, zy + 1, s, 1); v.fillRect(zx + 1, zy + s, s, 1);
        v.fillStyle = P.cream;
        v.fillRect(zx, zy, s, 1); v.fillRect(zx, zy + s - 1, s, 1);
        for (let j = 1; j < s - 1; j++) v.fillRect(zx + s - 1 - j, zy + j, 1, 1);
        v.globalAlpha = 1;
      }
    }
    // claw scratches flying off the post
    if (cat.state === 'scratch' && Math.floor(time * 9) % 2) {
      v.fillStyle = P.sand3;
      const fx = Math.round(cat.cx + cat.face * 9 - cx);
      v.fillRect(fx + cat.face * 2, Math.round(cat.y - 2 - cy), 1, 1);
      v.fillRect(fx + cat.face * 4, Math.round(cat.y + 2 - cy), 1, 1);
    }

    // digging cracks and the target box
    if (dig.target) {
      const sx = dig.target.tx * TS - cx, sy = dig.target.ty * TS - cy;
      if (dig.progress > 0) sprite(v, 'crack' + Math.min(3, Math.floor(dig.progress * 4)), sx, sy);
      v.strokeStyle = dig.target.ok ? 'rgba(251,231,198,0.8)' : 'rgba(210,79,67,0.8)';
      v.lineWidth = 1;
      v.strokeRect(sx + 0.5, sy + 0.5, TS - 1, TS - 1);
    }

    // water over everything that swims in it
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (world.get(tx, ty) !== B.WATER) continue;
      const top = world.get(tx, ty - 1) !== B.WATER;
      v.globalAlpha = 0.78;
      sprite(v, variantName(top ? 'waterTop' : 'water', tx + Math.floor(time * 1.5), ty), tx * TS - cx, ty * TS - cy);
      v.globalAlpha = 1;
    }

    // darkness: night on the surface, depth underground. Torches and the cat's eyes cut through it.
    const depth = cat.cy / TS - surfaceY(Math.floor(cat.cx / TS), seed);
    const under = Math.max(0, Math.min(1, (depth - 4) / 30));            // 0 at the surface → 1 deep down
    const depthA = LIGHT.depthDark * Math.max(0, Math.min(1, (depth - 6) / 60));
    const nightA = LIGHT.nightDark * night * (1 - under);
    const dark = 1 - (1 - depthA) * (1 - nightA);
    // torches a little off-screen still light the edges
    for (let ty = ty0 - 4; ty <= ty1 + 4; ty++) for (let tx = tx0 - 4; tx <= tx1 + 4; tx++) {
      if ((tx >= tx0 && tx <= tx1 && ty >= ty0 && ty <= ty1) || world.get(tx, ty) !== B.TORCH) continue;
      torches.push([tx * TS + 8 - cx, ty * TS + 5 - cy]);
    }
    if (dark > 0.01) {
      const d = this.d;
      d.globalCompositeOperation = 'source-over';
      d.clearRect(0, 0, W_, H);
      d.globalAlpha = dark;
      d.fillStyle = P.nightShade; d.fillRect(0, 0, W_, H);
      d.globalAlpha = 1;
      d.globalCompositeOperation = 'destination-out';
      const R = LIGHT.torchRadius * (flick ? 1.03 : 1);
      for (const [x, y] of torches) d.drawImage(this.lightMask, x - R, y - R, R * 2, R * 2);
      const S = LIGHT.catSight;
      d.globalAlpha = 0.75;
      d.drawImage(this.lightMask, Math.round(cat.cx - cx) - S, Math.round(cat.cy - cy) - S, S * 2, S * 2);
      // friends glow a little too, so you can find each other in the dark
      d.globalAlpha = 0.45;
      for (const o of g.others || []) d.drawImage(this.lightMask, Math.round(o.x + o.w / 2 - cx) - S * 0.6, Math.round(o.y + o.h / 2 - cy) - S * 0.6, S * 1.2, S * 1.2);
      d.globalAlpha = 1;
      // darken the world only where something is drawn, and the sky behind it separately
      v.globalCompositeOperation = 'source-atop';
      v.drawImage(this.dark, 0, 0);
      v.globalCompositeOperation = 'source-over';
      this.s.drawImage(this.dark, 0, 0);
    }
    this.moon(nightA);
    if (torches.length) {
      v.globalCompositeOperation = 'lighter';
      v.globalAlpha = 0.5 + (flick ? 0.05 : 0);
      for (const [x, y] of torches) v.drawImage(atlas.glow, x - 48, y - 48);
      v.globalAlpha = 1;
      v.globalCompositeOperation = 'source-over';
    }

    // paw swipe: three claw marks fading out
    if (g.swipeFx) {
      const f = g.swipeFx, a = Math.min(1, f.t / (CAT.swipeShow * 0.6));
      const px = -f.ny, py = f.nx; // perpendicular
      v.fillStyle = `rgba(251,231,198,${0.85 * a})`;
      for (let k = -1; k <= 1; k++) for (let i = -3; i <= 3; i++) {
        const x = f.x + px * k * 4 + f.nx * i * 0.6 + px * i * 0.9, y = f.y + py * k * 4 + f.ny * i * 0.6 + py * i * 0.9;
        v.fillRect(Math.round(x - cx), Math.round(y - cy), 1, 1);
      }
    }

    // pounce wind-up meter
    if (cat.state === 'charge') {
      const k = cat.charge / CAT.chargeMax;
      const bx = Math.round(cat.cx - 8 - cx), by = Math.round(cat.y - 12 - cy);
      v.fillStyle = P.ink; v.fillRect(bx - 1, by - 1, 18, 4);
      v.fillStyle = P.ui2; v.fillRect(bx, by, 16, 2);
      const plan = cat.planPounce(world, g.aim);
      v.fillStyle = plan.reach ? P.flame3 : P.flame2; v.fillRect(bx, by, Math.round(16 * k), 2);
      // where on the meter the target becomes reachable
      if (plan.needK <= 1) { v.fillStyle = P.cream; v.fillRect(bx + Math.round(16 * plan.needK), by - 1, 1, 4); }
      // the landing block and the path the leap will take
      const col = plan.reach ? P.cream : P.red2;
      if (plan.block) {
        v.strokeStyle = col; v.lineWidth = 1;
        v.strokeRect(plan.block.tx * TS - cx + 0.5, plan.block.ty * TS - cy + 0.5, TS - 1, TS - 1);
      }
      let x = cat.cx, y = cat.y + cat.h, vx = plan.vx, vy = plan.vy;
      const dt = 1 / 60;
      for (let i = 1; i < 120; i++) {
        vy = Math.min(vy + CAT.gravity * (vy > 0 ? CAT.fallGravity : 1) * dt, CAT.maxFall);
        x += vx * dt; y += vy * dt;
        if (vy > 0 && plan.block && y >= plan.landY) break;
        if (BLOCKS[world.get(Math.floor(x / TS), Math.floor((y - 2) / TS))].solid) break;
        if (i % 4) continue;
        const px = Math.round(x - cx), py = Math.round(y - 5 - cy);
        v.fillStyle = inkA(0.5); v.fillRect(px, py + 1, 2, 2);
        v.fillStyle = col; v.fillRect(px, py, 2, 2);
      }
    }

    if (g.debug) {
      v.strokeStyle = '#ff0'; v.strokeRect(Math.round(cat.x - cx) + 0.5, Math.round(cat.y - cy) + 0.5, cat.w - 1, cat.h - 1);
      v.strokeStyle = 'rgba(255,255,255,0.3)';
      v.beginPath(); v.arc(cat.cx - cx, cat.cy - cy, REACH, 0, Math.PI * 2); v.stroke();
    }
  }

  // Sky gradient, stars, sun and moon.
  sky(clock, night, time) {
    const v = this.s, [c0, c1, c2] = skyColors(clock);
    const g = v.createLinearGradient(0, 0, 0, this.h);
    g.addColorStop(0, c0); g.addColorStop(0.6, c1); g.addColorStop(1, c2);
    v.fillStyle = g; v.fillRect(0, 0, this.w, this.h);
    if (night > 0.05) {
      for (const [sx, sy, ph] of this.stars) {
        const tw = 0.6 + 0.4 * Math.sin(time * 1.7 + ph);
        v.globalAlpha = night * tw;
        v.fillStyle = P.star;
        v.fillRect(Math.round(sx * this.w), Math.round(sy * this.h), 1, 1);
      }
      v.globalAlpha = 1;
    }
    // the sun crosses the sky during the day (0 → 0.5), the moon at night (0.5 → 1)
    const arc = (t) => ({ x: this.w * (0.08 + 0.84 * t), y: Math.max(12, this.h * (0.42 - 0.4 * Math.sin(Math.PI * t))) });
    const disc = (x, y, r, col) => { v.fillStyle = col; for (let dy = -r; dy <= r; dy++) { const w = Math.round(Math.sqrt(r * r - dy * dy)); v.fillRect(Math.round(x) - w, Math.round(y) + dy, w * 2 + 1, 1); } };
    this.moonPos = null;
    if (clock < 0.53) {
      const p = arc(clock / 0.53);
      disc(p.x, p.y, 10, P.sunEdge); disc(p.x, p.y, 8, P.sun);
    } else {
      const p = arc((clock - 0.53) / 0.47);
      this.moonPos = p;      // drawn by moon(), after the night has darkened the sky
    }
  }

  // The moon and its soft halo, on top of the darkened sky (so it stays bright at night) but
  // behind the background layers, which are drawn on the view canvas above it.
  moon(nightA) {
    const p = this.moonPos;
    if (!p) return;
    const v = this.s, x = Math.round(p.x), y = Math.round(p.y);
    const disc = (cx, cy, r, col) => { v.fillStyle = col; for (let dy = -r; dy <= r; dy++) { const w = Math.round(Math.sqrt(r * r - dy * dy)); v.fillRect(cx - w, cy + dy, w * 2 + 1, 1); } };
    if (nightA > 0.05) {
      const gr = v.createRadialGradient(x, y, 0, x, y, 22);
      gr.addColorStop(0, P.moon); gr.addColorStop(1, 'rgba(0,0,0,0)');
      v.globalAlpha = 0.22 * Math.min(1, nightA / LIGHT.nightDark);
      v.fillStyle = gr; v.fillRect(x - 22, y - 22, 44, 44);
      v.globalAlpha = 1;
    }
    disc(x, y, 7, P.moonShade); disc(x - 1, y - 1, 6, P.moon);
    v.fillStyle = P.moonShade; v.fillRect(x + 1, y - 2, 2, 2); v.fillRect(x - 3, y + 1, 2, 1);
  }

  // Where a background layer sits on screen: far layers stay near a fixed height, near layers
  // follow the real ground line (minus a lift so they peek out above it).
  layerBase(cy, follow, at, lift) {
    const screenGround = this.groundRef - cy;
    return this.h * at * (1 - follow) + (screenGround - lift) * follow;
  }

  // Far mountain range: sharp ridges, snow on the highest peaks.
  mountains(cx, cy, par, parY, color, snow, seed) {
    const v = this.v;
    const base = this.layerBase(cy, parY, 0.36, 0);
    for (let sx = 0; sx < this.w; sx++) {
      const wx = cx * par + sx;
      const n = fbm1(wx / 110, seed, 3);
      const ridge = 1 - Math.abs(2 * n - 1);                 // turns soft noise into peaks
      const hgt = ridge * 70 + fbm1(wx / 30, seed + 3, 2) * 12;
      const top = Math.round(base - hgt);
      if (top >= this.h) continue;
      v.fillStyle = color; v.fillRect(sx, top, 1, this.h - top);
      if (hgt > 66) { v.fillStyle = snow; v.fillRect(sx, top, 1, Math.min(2 + Math.round((hgt - 66) / 2), 7)); }
    }
  }

  // Near forest line: rows of round tree crowns.
  forest(cx, cy, par, parY, color, dark, seed) {
    const v = this.v;
    const base = this.layerBase(cy, parY, 0.5, 12);
    const SP = 14;                                           // spacing between trees
    for (let sx = 0; sx < this.w; sx++) {
      const wx = cx * par + sx;
      const ground = base - fbm1(wx / 120, seed, 2) * 30;
      let top = ground, trunk = false;
      const i0 = Math.floor(wx / SP);
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const tx = i * SP + hash2(i, 0, seed) * 6;            // tree centre
        const r = 7 + hash2(i, 1, seed) * 5;                  // crown radius
        const ch = ground - 14 - hash2(i, 2, seed) * 16;      // crown centre height
        const d = wx - tx;
        if (Math.abs(d) < r) top = Math.min(top, ch - Math.sqrt(r * r - d * d));
        if (Math.abs(d) < 1.2) trunk = true;
      }
      const t = Math.round(top);
      if (t >= this.h) continue;
      v.fillStyle = color; v.fillRect(sx, t, 1, this.h - t);
      v.fillStyle = dark; v.fillRect(sx, Math.round(ground) - 3, 1, this.h - Math.round(ground) + 3);
      if (trunk) v.fillRect(sx, t + 4, 1, Math.max(0, Math.round(ground) - t - 4));
    }
  }

  hills(cx, cy, par, parY, color, seed, amp, at) {
    const v = this.v;
    const base = this.layerBase(cy, parY, at, 6);
    v.fillStyle = color;
    for (let sx = 0; sx < this.w; sx++) {
      const wx = cx * par + sx;
      const top = Math.round(base - fbm1(wx / 90, seed, 3) * amp);
      if (top < this.h) v.fillRect(sx, top, 1, this.h - top);
    }
  }

  present() {
    this.ctx.drawImage(this.skyC, 0, 0, this.view.width * this.scale, this.view.height * this.scale);
    this.ctx.drawImage(this.view, 0, 0, this.view.width * this.scale, this.view.height * this.scale);
  }
}
