// Draws the world into a small low-resolution canvas, then scales it up by a whole number so
// every pixel stays crisp.
import { TS, CAT, REACH, LIGHT, INTERACT, BACKDROP, SHADOW, TOUCH } from './tuning.js';
import { B, W, BLOCKS } from './blocks.js';
import { atlas, sprite, catSprite, variantName, itemSpriteName } from './art.js';
import { item } from './items.js';
import { P, rgb, mix } from './palette.js';
import { fbm1, rng, hash2 } from './noise.js';
import { surfaceY } from './worldgen.js';
import { nightAmount, duskAmount, skyColors } from './daynight.js';
import { Backdrop } from './background.js';
import { lightAt, shadeMap } from './shadows.js';

const WALL_SPRITE = { [W.DIRT]: 'dirtWall', [W.STONE]: 'stoneWall' };
const ink = rgb(P.ink);
const inkA = (a) => `rgba(${ink[0]},${ink[1]},${ink[2]},${a})`;

// Leaves round their corners where the crown meets open air.
// A plant tile with its upper half pushed sideways by `sway` px (a cat brushing through).
function plantSprite(v, name, x, y, sway) {
  const s = atlas.map[name];
  if (!s) return;
  if (!sway) { v.drawImage(atlas.canvas, s.x, s.y, s.w, s.h, x, y, s.w, s.h); return; }
  v.drawImage(atlas.canvas, s.x, s.y, s.w, 9, x + sway, y, s.w, 9);
  v.drawImage(atlas.canvas, s.x, s.y + 9, s.w, s.h - 9, x, y + 9, s.w, s.h - 9);
}

function leafName(world, tx, ty, kind = 'leaves') {
  const leafy = (x, y) => { const t = world.get(x, y); return t === B.LEAVES || t === B.PINE || t === B.LOG || BLOCKS[t].solid; };
  const u = leafy(tx, ty - 1), d = leafy(tx, ty + 1), l = leafy(tx - 1, ty), r = leafy(tx + 1, ty);
  const m = (!u && !l ? 1 : 0) | (!u && !r ? 2 : 0) | (!d && !l ? 4 : 0) | (!d && !r ? 8 : 0);
  const base = variantName(kind, tx, ty);
  return m ? `${base}~${m}` : base;
}

// A 5×4 pixel heart (7×6 with its outline), for nuzzles.
const HEART = ['.##.##.', '#pr#rr#', '#rrrrr#', '.#rrr#.', '..#r#..', '...#...'];
function tinyHeart(v, x, y, big) {
  for (let j = 0; j < HEART.length; j++) for (let i = 0; i < 7; i++) {
    const c = HEART[j][i];
    if (c === '.') continue;
    v.fillStyle = c === '#' ? P.ink : c === 'p' ? P.pink : big ? P.red1 : P.red2;
    v.fillRect(x - 3 + i, y - 3 + j, 1, 1);
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = document.createElement('canvas');
    this.v = this.view.getContext('2d');
    this.cam = { x: 0, y: 0 };
    this.lead = 0;
    this.backdrop = new Backdrop();
    this.scale = 3;
    this.dpr = 1;
    this.touch = false;      // touch screens get a bigger picture, so the hotbar can be tapped
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = (this.dpr = window.devicePixelRatio || 1);
    const cw = this.canvas.clientWidth || innerWidth, ch = this.canvas.clientHeight || innerHeight;
    const dw = Math.round(cw * dpr), dh = Math.round(ch * dpr);
    // whole-number scale that shows about 30 tiles across (and at least ~12 tiles down)
    this.scale = Math.max(1, Math.min(Math.round(dw / 480), Math.floor(dh / 190)));
    if (this.touch) this.scale = Math.max(this.scale, Math.min(Math.ceil((TOUCH.slotSize * dpr) / 20), Math.floor(dw / TOUCH.minView)));
    document.documentElement.style.setProperty('--px', this.scale / dpr);   // one world px, in screen px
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
    // the backdrop layers, drawn here first so the time of day can tint them all at once
    this.bgC = this.bgC || document.createElement('canvas');
    this.bgC.width = this.view.width; this.bgC.height = this.view.height;
    this.bg = this.bgC.getContext('2d');
    // the shade from the sun and the moon, drawn at full view size before it darkens the world
    this.shadeC = this.shadeC || document.createElement('canvas');
    this.shadeC.width = this.view.width; this.shadeC.height = this.view.height;
    this.sh = this.shadeC.getContext('2d');
    this.sh.imageSmoothingEnabled = false;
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

  // Draw a cat sprite (24×24, through `draw(ctx, x, y)`), soaked-looking when wet > 0: darker,
  // bluish fur with a few wet shines, clumped into spikes along the back.
  wetCat(draw, x, y, wet) {
    if (wet <= 0.02) { draw(this.v, x, y); return; }
    if (!this.wetC) { this.wetC = document.createElement('canvas'); this.wetC.width = this.wetC.height = 26; this.wc = this.wetC.getContext('2d', { willReadFrequently: true }); }
    const c = this.wc, k = Math.min(1, wet * 1.6);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, 26, 26);
    draw(c, 1, 1);
    // wet fur clumps: little spikes sticking up where the back meets the air
    const img = c.getImageData(0, 0, 26, 26), d = img.data;
    const spikes = [];
    for (let px = 2; px < 24; px += 3) {
      for (let py = 1; py < 24; py++) {
        if (d[(py * 26 + px) * 4 + 3]) { if (py > 2 && d[((py + 1) * 26 + px) * 4 + 3]) spikes.push([px, py]); break; }
      }
    }
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = 0.42 * k; c.fillStyle = P.water0; c.fillRect(0, 0, 26, 26);
    c.globalAlpha = 0.5 * k; c.fillStyle = P.water3;
    for (let i = 0; i < spikes.length; i += 2) c.fillRect(spikes[i][0], spikes[i][1] + 1, 1, 1);    // shine
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    if (k > 0.35) {
      c.fillStyle = P.ink;
      for (let i = 1; i < spikes.length - 1; i += 2) c.fillRect(spikes[i][0], spikes[i][1] - 1, 1, 1);
    }
    this.v.drawImage(this.wetC, x - 1, y - 1);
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
    // look down only on a real fall: small drops and paddling must not jiggle the view
    const fall = cat.onGround || cat.water ? 0 : Math.max(0, cat.vy - 200);
    const ty = cat.cy - this.h * 0.56 + fall * 0.12;
    if (snap) { this.cam.x = tx; this.cam.y = this.camY = ty; return; }
    this.cam.x += (tx - this.cam.x) * Math.min(1, dt * 4.5);
    this.cam.y += (ty - this.cam.y) * Math.min(1, dt * (5 + Math.min(1, fall / 100) * 4));
  }

  // whole pixels to draw at; vertically it only moves past a small margin, so a camera
  // hovering around a half pixel does not flick the whole screen up and down
  pixelCam() {
    if (this.camY === undefined || Math.abs(this.cam.y - this.camY) > 0.7) this.camY = Math.round(this.cam.y);
    return { cx: Math.round(this.cam.x), cy: this.camY };
  }

  draw(g) {
    const { world, cat, critters, drops, dig, time, seed } = g;
    const v = this.v, W_ = this.w, H = this.h;
    const { cx, cy } = this.pixelCam();

    // sky and two layers of distant hills (parallax)
    const clock = g.clock ?? 0.2, night = nightAmount(clock), dusk = duskAmount(clock);
    v.clearRect(0, 0, W_, H);
    this.sky(clock, night, time);
    // four background layers, each moving a little faster than the one behind it, sideways and up
    // and down; they follow the camera only, so they never drift while the view stands still.
    const b = this.bg;
    b.clearRect(0, 0, W_, H);
    this.backdrop.draw(b, cx, W_, H, seed, (L) => this.layerBase(cy, L.parY, L.at, L.lift));
    // evening and night colours over the whole backdrop
    b.globalCompositeOperation = 'source-atop';
    if (night > 0) { b.globalAlpha = night * 0.78; b.fillStyle = P.night1; b.fillRect(0, 0, W_, H); }
    if (dusk > 0) { b.globalAlpha = dusk * 0.25; b.fillStyle = P.dusk1; b.fillRect(0, 0, W_, H); }
    b.globalAlpha = 1;
    b.globalCompositeOperation = 'source-over';
    // (laid behind the world later, once the world has its shadows)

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
        if (id === B.PINE) { sprite(v, leafName(world, tx, ty, 'pine'), sx, sy); continue; }
        // a pine's trunk is hidden inside its crown (still a trunk to climb)
        if (id === B.LOG && world.get(tx - 1, ty) === B.PINE && world.get(tx + 1, ty) === B.PINE) {
          sprite(v, variantName('log', tx, ty), sx, sy); sprite(v, variantName('pine', tx, ty), sx, sy); continue;
        }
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
    const swimmers = [];                 // cats in the water, drawn again faintly through it
    for (const o of g.others || []) {
      const bed = o.state === 'sleep' && world.get(Math.floor((o.x + o.w / 2) / TS), Math.floor((o.y + o.h / 2) / TS)) === B.BED;
      const draw = () => this.wetCat((c, x, y) => catSprite(c, o.coat, `cat_${o.anim}${o.face > 0 ? 'R' : 'L'}`, x, y),
        Math.round(o.x + o.w / 2 - 12 - cx), Math.round(o.y + o.h - 24 + o.oy - (bed ? 3 : 0) - cy), o.wet || 0);
      draw();
      if (o.water) swimmers.push(draw);
    }
    const blink = g.hurtT > 0 && Math.floor(time * 20) % 2;
    const onBed = cat.state === 'sleep' && world.get(Math.floor(cat.cx / TS), Math.floor(cat.cy / TS)) === B.BED;
    if (!blink) {
      const draw = () => this.wetCat((c, x, y) => sprite(c, cat.sprite(), x, y), Math.round(cat.cx - 12 - cx), Math.round(cat.y + cat.h - 24 + cat.offY - (onBed ? 3 : 0) - cy), cat.wet);
      draw();
      if (cat.water) swimmers.push(draw);
    }

    // tall grass, flowers and reeds again in front of the cats inside them, so they hide in it;
    // the blades rustle while a cat moves through
    // (see-through enough that the player still sees their cat in there)
    const inPlants = [cat, ...(g.others || []).map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, vx: o.vx ?? 0 }))];
    v.globalAlpha = 0.6;
    for (const c of inPlants) {
      const ax = Math.floor(c.x / TS), bx = Math.floor((c.x + c.w - 1) / TS);
      const ay = Math.floor((c.y - 6) / TS), by = Math.floor((c.y + c.h - 1) / TS);
      for (let ty = ay; ty <= by; ty++) for (let tx = ax; tx <= bx; tx++) {
        const bl = BLOCKS[world.get(tx, ty)];
        if (!bl.plant) continue;
        const name = variantName(bl.sprite, tx, ty);
        const sway = Math.abs(c.vx) > 6 ? (Math.floor(time * 10) % 2 ? 1 : -1) : 0;
        plantSprite(v, name, tx * TS - cx, ty * TS - cy, sway);
      }
    }
    v.globalAlpha = 1;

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

    // little hearts floating up from cats nuzzling
    const nuzzlers = [];
    if (cat.state === 'nuzzle') nuzzlers.push([cat.cx, cat.y, cat.face]);
    for (const o of g.others || []) if (o.state === 'nuzzle') nuzzlers.push([o.x + o.w / 2, o.y, o.face]);
    for (const [hx, hy, face] of nuzzlers) {
      for (let i = 0; i < 3; i++) {
        const p = (time * 0.7 + i / 3) % 1;
        const x = Math.round(hx + face * 6 + Math.sin(p * 7 + i * 2) * 3 - cx), y = Math.round(hy - 6 - p * 20 - cy);
        v.globalAlpha = p < 0.7 ? 1 : (1 - p) / 0.3;
        tinyHeart(v, x, y, p > 0.35);
      }
      v.globalAlpha = 1;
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

    // the paddling paws seen through the water (above the surface it just lands on the cat itself)
    v.globalAlpha = 0.35;
    for (const draw of swimmers) draw();
    v.globalAlpha = 1;

    // splashes and drips (over the water, under the night)
    if (g.particles) g.particles.draw(v, cx, cy);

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
    const light = lightAt(clock);
    const shade = light.strength * (1 - under);
    if (shade > 0.01) this.shade(world, cx, cy, light.angle, shade, torches, flick);
    v.globalCompositeOperation = 'destination-over';
    v.drawImage(this.bgC, 0, 0);
    v.globalCompositeOperation = 'source-over';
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

  // Shadows from the sun or the moon (see shadows.js): worked out on a grid of SHADOW.cell px a
  // little larger than the view (so things just off-screen still cast theirs), lifted around
  // torches, then laid over everything drawn so far.
  shade(world, cx, cy, angle, strength, torches, flick) {
    const c = SHADOW.cell, m = 8 * TS;
    const x0 = Math.floor((cx - m) / c) * c, y0 = Math.floor((cy - m) / c) * c;
    const w = Math.ceil((this.w + 2 * m) / c) + 1, h = Math.ceil((this.h + m) / c) + 1;
    if (!this.shadeGrid || this.shadeGrid.width !== w || this.shadeGrid.height !== h) {
      this.shadeGrid = document.createElement('canvas');
      this.shadeGrid.width = w; this.shadeGrid.height = h;
      this.shadeImg = new ImageData(w, h);
      this.shadeVals = new Float32Array(w * h);
      const [r, g, b] = rgb(P.shadow), px = this.shadeImg.data;
      for (let i = 0; i < w * h; i++) { px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; }
    }
    const vals = shadeMap(world, x0, y0, w, h, c, angle, this.shadeVals), px = this.shadeImg.data;
    for (let i = 0; i < w * h; i++) px[i * 4 + 3] = vals[i] * 255;
    this.shadeGrid.getContext('2d').putImageData(this.shadeImg, 0, 0);
    const sh = this.sh;
    sh.globalCompositeOperation = 'source-over';
    sh.clearRect(0, 0, this.w, this.h);
    sh.drawImage(this.shadeGrid, x0 - cx, y0 - cy, w * c, h * c);
    sh.globalCompositeOperation = 'destination-out';
    const R = LIGHT.torchRadius * (flick ? 1.03 : 1);
    for (const [x, y] of torches) sh.drawImage(this.lightMask, x - R, y - R, R * 2, R * 2);
    const v = this.v;
    v.globalCompositeOperation = 'source-atop';
    v.globalAlpha = strength;
    v.drawImage(this.shadeC, 0, 0);
    v.globalAlpha = 1;
    v.globalCompositeOperation = 'source-over';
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
  // follow a reference ground line (minus a lift so they peek out above it). That line moves with
  // the camera, easing out far from the usual ground height so the layers stay in view.
  layerBase(cy, follow, at, lift) {
    const mid = this.h * 0.56 + CAT.h / 2;                       // where the cat's feet usually are
    const d = BACKDROP.groundRow * TS - cy - mid, S = BACKDROP.range;
    const screenGround = mid + S * Math.tanh(d / S);
    return this.h * at * (1 - follow) + (screenGround - lift) * follow;
  }

  present() {
    this.ctx.drawImage(this.skyC, 0, 0, this.view.width * this.scale, this.view.height * this.scale);
    this.ctx.drawImage(this.view, 0, 0, this.view.width * this.scale, this.view.height * this.scale);
  }
}
