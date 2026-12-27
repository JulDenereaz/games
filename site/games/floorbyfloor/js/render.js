// Draws the game: a small canvas at one pixel per world pixel, scaled up by a whole number.
// It only reads the simulation. World px: x to the right, y down, 0 at street level.
import { P, rgba } from './palette.js';
import { CELL, FLOOR_H, LOT_W, VIEW, PEOPLE } from './tuning.js';
import { ITEMS } from './rooms.js';
import { art, roomSprite, drawCab } from './art.js';
import { City } from './city.js';
import { nightAmount } from './daynight.js';
import { sectionStage } from './build.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Renderer {
  constructor(canvas, seed) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = document.createElement('canvas');
    this.v = this.view.getContext('2d');
    this.x = (LOT_W / 2) * CELL; this.y = -90;       // the world px in the middle of the screen
    this.reset(seed);
    this.scale = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  // Another tower: its own city, and the crane at its height.
  reset(seed, top = 0) {
    this.city = new City(seed);
    this.targetY = null;                             // where the camera is gliding to
    this.crane = { top: (Math.max(1, top) + 2.6) * FLOOR_H, x: null, load: 0 };
    this.lastT = undefined;
  }

  resize() {
    this.dpr = window.devicePixelRatio || 1;
    const cw = this.canvas.clientWidth || innerWidth, ch = this.canvas.clientHeight || innerHeight;
    this.canvas.width = Math.round(cw * this.dpr); this.canvas.height = Math.round(ch * this.dpr);
    if (!this.scale) this.scale = clamp(Math.round(this.canvas.width / (VIEW.cellsAcross * CELL)), VIEW.minScale, VIEW.maxScale);
    this.sizeView();
  }
  sizeView() {
    this.w = this.view.width = Math.ceil(this.canvas.width / this.scale);
    this.h = this.view.height = Math.ceil(this.canvas.height / this.scale);
    this.ctx.imageSmoothingEnabled = this.v.imageSmoothingEnabled = false;
  }
  // Zoom one step, keeping the spot under the pointer where it is.
  zoom(dir, sx, sy) {
    const s = clamp(this.scale + dir, VIEW.minScale, VIEW.maxScale);
    if (s === this.scale) return;
    const a = this.toWorld(sx, sy);
    this.scale = s; this.sizeView();
    const b = this.toWorld(sx, sy);
    this.x += a.x - b.x; this.y += a.y - b.y;
    this.targetY = null;
  }
  // Screen (CSS px) to world px, and back.
  toWorld(sx, sy) { return { x: this.x - this.w / 2 + (sx * this.dpr) / this.scale, y: this.y - this.h / 2 + (sy * this.dpr) / this.scale }; }
  toScreen(x, y) { return { x: ((x - this.x + this.w / 2) * this.scale) / this.dpr, y: ((y - this.y + this.h / 2) * this.scale) / this.dpr }; }

  pan(dx, dy) { this.x += dx; this.y += dy; if (dy) this.targetY = null; }
  glideTo(y) { this.targetY = y; }
  step(dt, tower) {
    if (this.targetY !== null) {
      this.y += (this.targetY - this.y) * Math.min(1, dt * VIEW.follow);
      if (Math.abs(this.targetY - this.y) < 0.5) { this.y = this.targetY; this.targetY = null; }
    }
    this.x = clamp(this.x, -VIEW.marginX * CELL / 2, (LOT_W + VIEW.marginX / 2) * CELL);
    this.y = clamp(this.y, -(tower.top() + VIEW.marginUp) * FLOOR_H, (VIEW.marginDown - tower.bottom()) * FLOOR_H);
  }

  draw(sim, fx, ghost) {
    const g = this.v, { w, h } = this, t = sim.tower;
    const cam = { x: Math.round(this.x - w / 2), y: Math.round(this.y - h / 2) + fx.bump };
    const X = (x) => Math.round(x) - cam.x, Y = (y) => Math.round(y) - cam.y;
    this.cam = cam; this.X = X; this.Y = Y;
    const groundY = Y(0), n = nightAmount(sim.hour), b = t.bounds();
    const lot0 = (b.x0 - 6) * CELL, lot1 = (b.x1 + 13) * CELL;

    this.city.drawSky(g, w, h, cam, groundY, sim.hour, fx.t);
    this.city.drawStreet(g, w, X, groundY, lot0, lot1);
    this.city.drawGround(g, w, h, cam, groundY);
    this.drawShaft(sim);
    this.drawCrane(sim, fx, b);
    this.drawHoist(sim, b);
    if (n > 0) {
      g.fillStyle = rgba(P.night0, n * 0.5); g.fillRect(0, 0, w, h);
      for (const x of this.city.lampPositions(lot0, lot1)) this.glow(X(x), groundY - 28, 34, n * 0.55);
    }

    const visible = (l) => Y(-l * FLOOR_H) > 0 && Y(-(l + 1) * FLOOR_H) < h;
    for (const s of t.sections) {
      if (!visible(s.level)) continue;
      const job = !s.built && sim.site.job(s.id);
      if (s.built) this.drawSection(s, fx, t, sim.site);
      else {
        this.blueprint(s.x0, s.x1, s.level, ghost?.hoverJob === s.id);
        if (job.done > 0) this.drawProgress(s, sim.site.progress(job), n);
      }
    }
    for (const i of t.items) {
      if (!visible(i.level)) continue;
      if (i.built) g.drawImage(roomSprite(i.type, i.level), X(i.x * CELL), Y(-(i.level + 1) * FLOOR_H));
      else this.drawItemJob(i, sim.site.progress(sim.site.job(i.id)), ghost?.hoverJob === i.id);
    }
    this.drawInside(sim, n, visible);
    this.drawCars(sim);
    for (const s of t.sections) if (s.built && visible(s.level)) { this.drawLights(s, fx); this.drawEdges(s, t); }
    this.drawRoof(t);
    this.drawPeople(sim, fx, visible);
    this.drawBuilders(sim, fx);
    this.drawParts(fx);
    if (ghost) this.drawGhost(ghost, fx);

    const c = this.ctx;
    c.drawImage(this.view, 0, 0, w * this.scale, h * this.scale);
    this.drawSigns(sim);
    this.drawTexts(fx);
  }

  glow(x, y, r, a) {
    if (!this.glowC) {
      this.glowC = document.createElement('canvas'); this.glowC.width = this.glowC.height = 64;
      const c = this.glowC.getContext('2d'), gr = c.createRadialGradient(32, 32, 1, 32, 32, 32);
      gr.addColorStop(0, rgba(P.lamp, 0.8)); gr.addColorStop(0.4, rgba(P.gold, 0.3)); gr.addColorStop(1, rgba(P.gold, 0));
      c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    }
    this.v.globalAlpha = a;
    this.v.drawImage(this.glowC, x - r, y - r, r * 2, r * 2);
    this.v.globalAlpha = 1;
  }

  cell(level, stage, x) { return (level < 0 ? art.under : art.cells)[stage][((x % 2) + 2) % 2]; }

  drawSection(s, fx, t, site) {
    const g = this.v, y = this.Y(-(s.level + 1) * FLOOR_H);
    for (let x = s.x0; x < s.x1; x++) {
      const i = t.itemAt(s.level, x);
      let from = 0;                                    // px of this cell already covered by a room
      if (i) from = i.built ? CELL : clamp(site.progress(site.job(i.id)) * i.w * CELL - (x - i.x) * CELL, 0, CELL);
      from = Math.round(from);
      if (from < CELL) g.drawImage(this.cell(s.level, 3, x), from, 0, CELL - from, FLOOR_H, this.X(x * CELL) + from, y, CELL - from, FLOOR_H);
    }
  }
  // New floors: rooms go from dark to lit one bay after the other.
  drawLights(s, fx) {
    if (!fx.lit.has(s.id)) return;
    const g = this.v, y = this.Y(-(s.level + 1) * FLOOR_H);
    let busy = false;
    for (let x = s.x0; x < s.x1; x++) {
      const l = fx.light(s.id, x - s.x0);
      if (l === 1) continue;
      busy = true;
      g.fillStyle = l === 0 ? rgba(P.night0, 0.5) : rgba(P.lamp, (l - 1) * 0.75);
      g.fillRect(this.X(x * CELL), y, CELL, FLOOR_H);
    }
    if (!busy) fx.lit.delete(s.id);
  }

  // A floor going up: every cell shows the last finished stage, with the next piece dropping in.
  drawProgress(s, p, n) {
    const g = this.v, { stage, front, dir } = sectionStage(s, p), y = this.Y(-(s.level + 1) * FLOOR_H);
    for (let x = s.x0; x < s.x1; x++) {
      const k = clamp(dir > 0 ? front - x : x + 1 - front, 0, 1), px = this.X(x * CELL);
      if (k < 1 && stage > 0) g.drawImage(this.cell(s.level, stage - 1, x), px, y);
      if (k <= 0) continue;
      if (k >= 1) { g.drawImage(this.cell(s.level, stage, x), px, y); continue; }
      if (s.level < 0) {                                          // dug and lined from the side
        const cw = Math.ceil(k * CELL), sx = dir > 0 ? 0 : CELL - cw;
        g.drawImage(this.cell(s.level, stage, x), sx, 0, cw, FLOOR_H, px + sx, y, cw, FLOOR_H);
      } else {
        g.globalAlpha = Math.min(1, k * 2.5);
        g.drawImage(this.cell(s.level, stage, x), px, y - Math.round((1 - Math.min(1, k * 1.3)) ** 2 * 22));
        g.globalAlpha = 1;
      }
    }
    if (n > 0.2 || s.level < 0) this.glow(this.X(front * CELL), y + 20, 40, Math.max(n, 0.5) * 0.6);
  }

  blueprint(x0, x1, level, hot, col = P.plan) {
    const g = this.v, x = this.X(x0 * CELL), y = this.Y(-(level + 1) * FLOOR_H), w = (x1 - x0) * CELL;
    g.fillStyle = rgba(P.planFill, hot ? 0.75 : 0.42); g.fillRect(x, y, w, FLOOR_H);
    g.fillStyle = rgba(col, 0.22);
    for (let i = CELL; i < w; i += CELL) g.fillRect(x + i, y, 1, FLOOR_H);
    for (let j = 10; j < FLOOR_H; j += 10) g.fillRect(x, y + j, w, 1);
    this.dashes(x, y, w, FLOOR_H, rgba(col, hot ? 1 : 0.75));
  }
  dashes(x, y, w, h, col, off = 0) {
    const g = this.v;
    g.fillStyle = col;
    for (let i = -off; i < w; i += 6) { const a = Math.max(0, i), n = Math.min(w, i + 4) - a; if (n > 0) { g.fillRect(x + a, y, n, 1); g.fillRect(x + a, y + h - 1, n, 1); } }
    for (let j = -off; j < h; j += 6) { const a = Math.max(0, j), n = Math.min(h, j + 4) - a; if (n > 0) { g.fillRect(x, y + a, 1, n); g.fillRect(x + w - 1, y + a, 1, n); } }
  }

  drawItemJob(i, p, hot) {
    const g = this.v, img = roomSprite(i.type, i.level), x = this.X(i.x * CELL), y = this.Y(-(i.level + 1) * FLOOR_H);
    const W = i.w * CELL, cut = Math.round(p * W);
    if (cut < W) {
      g.fillStyle = rgba(P.planFill, hot ? 0.8 : 0.5); g.fillRect(x + cut, y + 1, W - cut, FLOOR_H - 2);
      g.globalAlpha = 0.4; g.drawImage(img, cut, 0, W - cut, FLOOR_H, x + cut, y, W - cut, FLOOR_H); g.globalAlpha = 1;
      this.dashes(x, y, W, FLOOR_H, rgba(P.plan, hot ? 1 : 0.8));
    }
    if (cut > 0) {
      g.drawImage(img, 0, 0, cut, FLOOR_H, x, y, cut, FLOOR_H);
      if (cut < W) { g.fillStyle = P.wood3; g.fillRect(x + cut, y + 3, 2, 34); g.fillStyle = P.wood1; g.fillRect(x + cut - 5, y + 24, 12, 2); g.fillRect(x + cut + 5, y + 24, 1, 13); }
    }
  }

  // Outer walls, only where the building really ends.
  drawEdges(s, t) {
    const g = this.v, y = this.Y(-(s.level + 1) * FLOOR_H), e = t.extent(s.level, true);
    const [a, m, z] = s.level < 0 ? [P.stone0, P.stone1, P.stone2] : [P.brick0, P.brick1, P.brick3];
    for (const [on, x] of [[s.x0 === e.x0, this.X(s.x0 * CELL) - 2], [s.x1 === e.x1, this.X(s.x1 * CELL) - 2]]) {
      if (!on) continue;
      g.fillStyle = m; g.fillRect(x, y, 4, FLOOR_H);
      g.fillStyle = z; g.fillRect(x, y, 1, FLOOR_H);
      g.fillStyle = a; g.fillRect(x + 3, y, 1, FLOOR_H);
      for (let j = 4; j < FLOOR_H; j += 5) g.fillRect(x, y + j, 4, 1);
    }
  }
  // A parapet on every stretch with nothing on top.
  drawRoof(t) {
    const g = this.v;
    const on = (level, x) => t.sections.some((s) => s.level === level && x >= s.x0 && x < s.x1 && s.built);
    for (const s of t.sections) {
      if (!s.built || s.level < 0) continue;
      const y = this.Y(-(s.level + 1) * FLOOR_H);
      if (y < -10 || y > this.h + 10) continue;
      for (let x = s.x0; x < s.x1; x++) {
        if (on(s.level + 1, x)) continue;
        const px = this.X(x * CELL);
        g.fillStyle = P.brick2; g.fillRect(px, y - 4, CELL, 5);
        g.fillStyle = P.plaster3; g.fillRect(px, y - 5, CELL, 1);
        g.fillStyle = P.brick0; g.fillRect(px, y, CELL, 1); g.fillRect(px + (x % 2 ? 4 : 11), y - 4, 1, 4);
      }
    }
  }

  // The dug shaft of the hoist and the tunnels from it to the basements.
  drawShaft(sim) {
    const g = this.v, hx = sim.state.hoist.x * CELL, low = Math.min(0, ...sim.tower.sections.filter((s) => s.level < 0 && (s.built || sim.site.job(s.id).done > 0 || sim.site.crewOf(sim.site.job(s.id)).length)).map((s) => s.level));
    if (low === 0) return;
    g.fillStyle = P.dirt0;
    g.fillRect(this.X(hx) - 11, this.Y(0), 22, -low * FLOOR_H);
    for (let l = -1; l >= low; l--) {
      const e = sim.tower.extent(l);
      if (e) g.fillRect(this.X(e.x1 * CELL), this.Y(-l * FLOOR_H) - 24, hx - e.x1 * CELL, 24);
    }
  }

  drawHoist(sim, b) {
    const g = this.v, h = sim.state.hoist, x = this.X(h.x * CELL), t = sim.tower;
    const top = this.Y(-(Math.max(1, t.top()) + 1.4) * FLOOR_H), low = this.Y(-Math.min(0, t.bottom(), Math.floor(h.level)) * FLOOR_H);
    const R = (a, y, w, hh, c) => { g.fillStyle = c; g.fillRect(a, y, w, hh); };
    const y0 = Math.max(top, -10), y1 = Math.min(t.bottom() < 0 ? low : this.Y(0), this.h + 10);
    R(x - 9, y0, 2, y1 - y0, P.metal1); R(x + 8, y0, 2, y1 - y0, P.metal1);
    for (let y = this.Y(0) - 10; y > y0; y -= 20) if (y < y1) R(x - 9, y, 19, 1, P.metal0);
    R(x - 11, top - 3, 23, 4, P.crane1); R(x - 11, top - 3, 23, 1, P.crane2);
    // walkways from the hoist to the floors where someone is
    for (const l of new Set(sim.state.builders.filter((q) => !q.riding && q.level !== 0).map((q) => q.level))) {
      const e = t.extent(l);
      if (!e) continue;
      const a = this.X(e.x1 * CELL), y = this.Y(-l * FLOOR_H) - 3;
      R(a, y, x - 8 - a, 2, P.wood3); R(a, y + 2, x - 8 - a, 1, P.wood0);
      if (l > 0) { R(a, y - 9, x - 8 - a, 1, P.crane1); for (let i = a + 6; i < x - 9; i += 12) R(i, y - 9, 1, 9, P.crane0); }
    }
    const cy = this.Y(-h.level * FLOOR_H) - 3;
    R(x, Math.max(top, 0), 1, Math.max(0, cy - 24 - Math.max(top, 0)), P.ink);
    R(x - 7, cy - 24, 15, 26, P.crane0); R(x - 6, cy - 22, 13, 22, P.ui1); R(x - 7, cy - 24, 15, 2, P.crane2); R(x - 7, cy, 15, 2, P.crane1);
    // the site hut
    const hx = x + 34, y = this.Y(0);
    R(hx + 44, y - 24, 42, 24, P.crane1); R(hx + 44, y - 24, 42, 1, P.crane2); R(hx + 42, y - 27, 46, 3, P.wood1);
    R(hx + 49, y - 17, 9, 17, P.wood1); R(hx + 64, y - 18, 16, 9, P.white); R(hx + 65, y - 17, 14, 7, P.blue2); R(hx + 44, y - 2, 42, 2, P.crane0);
  }

  // The crane turns a job's progress into something to watch: each piece hangs from the hook
  // and comes down where the crew is.
  drawCrane(sim, fx, b) {
    const g = this.v, t = sim.tower, c = this.crane, dt = Math.min(0.05, fx.t - (this.lastT ?? fx.t));
    this.lastT = fx.t;
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
    const goal = (Math.max(1, t.top()) + 2.6) * FLOOR_H;
    c.top += (goal - c.top) * Math.min(1, dt * 1.5);
    const mast = (b.x0 - 3) * CELL, x = this.X(mast), y = this.Y(-c.top), foot = this.Y(0);
    for (let j = foot - 8; j > y; j -= 8) {
      if (j < -8 || j > this.h) continue;
      R(x - 4, j, 1, 8, P.crane1); R(x + 4, j, 1, 8, P.crane0);
      for (let i = 0; i < 8; i++) R(x - 4 + i, j + i, 1, 1, P.crane0);
    }
    R(x - 9, foot - 5, 19, 5, P.stone2); R(x - 9, foot - 5, 19, 1, P.stone3);
    const end = this.X((b.x1 + 0.5) * CELL);
    R(x - 34, y - 1, end - x + 34, 1, P.crane2); R(x - 34, y + 5, end - x + 34, 1, P.crane0);
    for (let i = x - 34; i < end - 6; i += 6) for (let k = 0; k < 6; k++) R(i + k, y + ((Math.floor((i - x + 6000) / 6) % 2) ? k : 5 - k), 1, 1, P.crane1);
    R(x - 36, y + 1, 13, 11, P.stone1); R(x - 36, y + 1, 13, 1, P.stone3);
    R(x - 1, y - 14, 2, 14, P.crane1);
    for (let i = 0; i < 40; i++) R(x + i, y - 14 + i * 0.33, 1, 1, P.metal0);
    R(x + 5, y + 6, 9, 10, P.crane1); R(x + 7, y + 8, 6, 5, P.blue2);
    // trolley and load
    let site = null;
    for (const j of sim.state.jobs) {
      const s = t.sections.find((q) => q.id === j.id);
      if (s && s.level >= 0 && sim.site.crewOf(j).some((q) => q.working)) { site = { s, ...sectionStage(s, sim.site.progress(j)) }; break; }
    }
    const tx = site ? site.front * CELL : (b.x0 + 2) * CELL;
    c.x = c.x === null ? tx : c.x + (tx - c.x) * Math.min(1, dt * 4);
    const px = this.X(c.x), swing = Math.sin(fx.t * 1.3) * 1.5;
    let hook = y + 22;
    if (site) {
      const k = site.dir > 0 ? site.front % 1 : 1 - (site.front % 1), low = this.Y(-(site.s.level + 1) * FLOOR_H) - 4;
      hook = low - (1 - Math.min(1, k * 1.3)) * Math.max(0, low - y - 20) * 0.55;
    }
    R(px - 4, y + 6, 9, 3, P.metal0);
    R(px, y + 9, 1, Math.max(0, hook - y - 9), P.ink);
    R(px + swing - 1, hook, 3, 3, P.gold);
    if (site && site.stage < 3) {
      const col = [[P.steel1, P.steel3], [P.stone2, P.stone3], [P.brick2, P.brick3]][site.stage];
      R(px + swing - 9, hook + 3, 19, 1, P.ink); R(px + swing - 10, hook + 5, 21, site.stage === 2 ? 6 : 3, col[0]); R(px + swing - 10, hook + 5, 21, 1, col[1]);
    }
  }

  // One person with their feet on the line y (screen px of the small canvas).
  person(p, pose, x, y) { const img = art.people[p.look % art.people.length][pose][p.face < 0 ? 1 : 0]; this.v.drawImage(img, x - 5, y - 13); }

  // Who is in the rooms. After dark a room without anyone awake has its lights off.
  drawInside(sim, n, visible) {
    const g = this.v, by = new Map(), h = sim.hour, asleep = h >= 23 || h < 6.5;
    for (const p of sim.state.people) if (p.state === 'inside') by.set(p.room, [...(by.get(p.room) || []), p]);
    for (const i of sim.tower.items) {
      const def = ITEMS[i.type];
      if (!i.built || !def.spots || !visible(i.level)) continue;
      const x = this.X(i.x * CELL), y = this.Y(-i.level * FLOOR_H), inside = by.get(i.id) || [], bed = def.path === 'hotel' && asleep;
      if (!bed) for (const p of inside) {
        const [px, , pose] = def.spots[p.spot];
        this.person(p, pose ? 'sit' : 'stand', x + px, y - 3 - (pose === 'stool' ? 4 : 0));
      }
      if (n > 0 && (bed || !inside.length)) {
        g.fillStyle = rgba(P.night0, n * 0.62); g.fillRect(x + 1, y - FLOOR_H + 3, i.w * CELL - 2, FLOOR_H - 6);
        if (inside.length) this.zzz(x + 10, y - 16, i.id);
      }
    }
  }
  zzz(x, y, id) {
    const g = this.v, t = (this.lastT + id * 0.7) % 3;
    g.fillStyle = rgba(P.white, Math.max(0, 0.9 - t * 0.3));
    const zx = x + Math.round(t * 3), zy = y - Math.round(t * 5);
    g.fillRect(zx, zy, 4, 1); g.fillRect(zx + 2, zy + 1, 1, 1); g.fillRect(zx + 1, zy + 2, 1, 1); g.fillRect(zx, zy + 3, 4, 1);
  }

  drawCars(sim) {
    const g = this.v;
    sim.routes.refresh();
    for (const s of sim.routes.shafts) {
      const cars = sim.elevators.carsOf(s), x = this.X(s.x * CELL), top = this.Y(-(s.hi + 1) * FLOOR_H) + 4;
      const wide = cars.length === 1;
      // two lanes side by side; a third and fourth car run behind them
      cars.map((c, i) => [c, i]).reverse().forEach(([c, i]) => {
        const w = wide ? 22 : 13, cx = x + (wide ? 5 : 3 + (i % 2) * 13), y = this.Y(-c.level * FLOOR_H) - 35;
        if (y > this.h || y < -40) return;
        g.fillStyle = P.metal2; g.fillRect(cx + (w >> 1), Math.max(0, top), 1, Math.max(0, y - Math.max(0, top)));
        drawCab(g, cx, y, w);
        sim.elevators.riders(c).forEach((p, k, all) => {
          const step = Math.min(5, (w - 9) / Math.max(1, all.length - 1));
          this.person(p, 'stand', Math.round(cx + 5 + (all.length > 1 ? k * step : (w - 9) / 2)), y + 30);
        });
      });
    }
  }

  drawPeople(sim, fx, visible) {
    const g = this.v;
    for (const p of sim.state.people) {
      if (p.state === 'inside' || p.state === 'ride' || !(visible(Math.floor(p.level)) || visible(Math.ceil(p.level)))) continue;
      const x = this.X(p.x * CELL), y = this.Y(-p.level * FLOOR_H) - (p.level === 0 && p.state === 'walk' ? 2 : 3);
      this.person(p, p.moving ? (Math.floor(p.x * 1.8 + p.id * 0.5) % 2 ? 'walk0' : 'walk1') : 'stand', x, y);
      // waiting too long shows above their head
      const cross = p.angry ? 1 : p.state === 'wait' ? p.wait / PEOPLE.patience : p.state === 'stuck' ? 1 : 0;
      if (cross > 0.4) {
        const c = cross > 0.75 ? P.red1 : P.gold, by = y - 21 - (cross > 0.75 && Math.floor(fx.t * 4) % 2 ? 1 : 0);
        g.fillStyle = P.ink; g.fillRect(x - 2, by - 1, 4, 8);
        g.fillStyle = c; g.fillRect(x - 1, by, 2, 4); g.fillRect(x - 1, by + 5, 2, 1);
      }
    }
  }

  // A sign on floors with rooms that nobody can get to.
  drawSigns(sim) {
    const c = this.ctx, k = this.dpr, levels = new Set(sim.tower.items.filter((i) => i.built && ITEMS[i.type].spots).map((i) => i.level));
    c.font = `bold ${Math.round(12 * k)}px "Trebuchet MS", "Segoe UI", sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const l of levels) {
      const text = sim.routes.problem(l);
      if (!text) continue;
      const e = sim.tower.extent(l, true), s = this.toScreen(((e.x0 + e.x1) / 2) * CELL, -(l + 0.5) * FLOOR_H);
      const w = c.measureText(text).width + 18 * k, h = 22 * k, x = s.x * k - w / 2, y = s.y * k - h / 2;
      c.fillStyle = P.ink; c.fillRect(x - 2 * k, y - 2 * k, w + 4 * k, h + 4 * k);
      c.fillStyle = P.red0; c.fillRect(x, y, w, h);
      c.fillStyle = P.cream; c.fillText(text, s.x * k, s.y * k);
    }
    c.textBaseline = 'alphabetic';
  }

  drawBuilders(sim, fx) {
    const g = this.v, seen = [];
    sim.state.builders.forEach((b, i) => {
      let pose = 'stand';
      if (b.working && !b.walking) pose = b.swing > 0.24 ? 'swing0' : 'swing1';
      else if (b.walking) pose = Math.floor(b.x * 1.6) % 2 ? 'walk0' : 'walk1';
      const img = art.builder[pose][b.face < 0 ? 1 : 0];
      let x = this.X(b.x * CELL);
      if (b.riding) { x += seen.length % 2 ? 3 : -3; seen.push(b); }
      if (b.waiting) x += (i % 3) * 5;
      g.drawImage(img, x - (b.face < 0 ? 8 : 6), this.Y(-b.level * FLOOR_H) - 3 - 13);
    });
  }

  drawParts(fx) {
    const g = this.v;
    for (const p of fx.parts) {
      g.globalAlpha = p.glow ? 1 : Math.min(1, (p.life / p.max) * 1.6);
      g.fillStyle = p.color; g.fillRect(this.X(p.x), this.Y(p.y), p.size, p.size);
    }
    g.globalAlpha = 1;
  }

  // What the chosen tool would build here (one or more plans), or what would be removed.
  drawGhost({ plans = [], remove, shaft }, fx) {
    const g = this.v, off = Math.floor(fx.t * 8) % 6;
    for (const { plan, problem } of plans) {
      const col = problem ? P.bad : P.good;
      const x0 = plan.kind === 'section' ? plan.x0 : plan.x, w = plan.kind === 'section' ? plan.x1 - plan.x0 : art.rooms[plan.type][0].width / CELL;
      const x = this.X(x0 * CELL), y = this.Y(-(plan.level + 1) * FLOOR_H);
      if (plan.kind === 'item') { g.globalAlpha = 0.65; g.drawImage(roomSprite(plan.type, plan.level), x, y); g.globalAlpha = 1; }
      g.fillStyle = rgba(col, plan.kind === 'item' ? 0.2 : 0.3); g.fillRect(x, y, w * CELL, FLOOR_H);
      this.dashes(x, y, w * CELL, FLOOR_H, col, off);
    }
    if (shaft) {
      const x = this.X(shaft.x * CELL), y = this.Y(-(shaft.hi + 1) * FLOOR_H), h = (shaft.hi - shaft.lo + 1) * FLOOR_H;
      this.dashes(x, y, ITEMS.elevator.w * CELL, h, shaft.problem ? P.bad : P.good, off);
    }
    if (remove) {
      const x = this.X(remove.x * CELL), y = this.Y(-(remove.level + 1) * FLOOR_H);
      g.fillStyle = rgba(P.bad, 0.4); g.fillRect(x, y, remove.w * CELL, FLOOR_H);
      this.dashes(x, y, remove.w * CELL, FLOOR_H, P.bad, off);
    }
  }

  drawTexts(fx) {
    const c = this.ctx, k = this.dpr;
    c.font = `bold ${Math.round(14 * k)}px "Trebuchet MS", "Segoe UI", sans-serif`;
    c.textAlign = 'center'; c.lineWidth = 4 * k; c.strokeStyle = P.ink; c.lineJoin = 'round';
    for (const t of fx.texts) {
      const s = this.toScreen(t.x, t.y);
      c.globalAlpha = Math.min(1, t.life * 2);
      c.strokeText(t.str, s.x * k, s.y * k); c.fillStyle = t.color; c.fillText(t.str, s.x * k, s.y * k);
    }
    c.globalAlpha = 1;
  }
}
