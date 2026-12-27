// The show: sparks, dust, floating numbers, windows lighting up, the small bump of the camera.
// All of it is decoration and runs in real time; nothing here changes the game.
import { P } from './palette.js';
import { CELL, FLOOR_H, FX } from './tuning.js';

const rand = (a, b) => a + Math.random() * (b - a);
const floorY = (level) => -level * FLOOR_H - 3;

export class Effects {
  constructor() { this.t = 0; this.parts = []; this.texts = []; this.lit = new Map(); this.bumpT = 0; this.shown = 1; }

  part(x, y, vx, vy, life, color, { g = 260, size = 1, glow = false } = {}) {
    if (this.parts.length < FX.maxParticles) this.parts.push({ x, y, vx, vy, life, max: life, color, g, size, glow });
  }
  text(x, y, str, color) { this.texts.push({ x, y, str, color, life: 1.6 }); }

  dust(x, y, n, colors = [P.plaster1, P.stone3, P.plaster0]) {
    for (let i = 0; i < n; i++) this.part(x + rand(-4, 4), y + rand(-2, 0), rand(-26, 26), rand(-22, -4), rand(0.4, 0.9), colors[i % colors.length], { g: 12, size: Math.random() < 0.5 ? 2 : 1 });
  }

  // React to what the simulation did.
  on(e) {
    const s = e.entity;
    if (e.type === 'hammer') {
      const x = e.x * CELL, y = floorY(e.level) - 9;
      if (e.stage === 0 && e.level > 0) for (let i = 0; i < 6; i++) this.part(x, y, rand(-60, 60), rand(-90, -10), rand(0.2, 0.5), Math.random() < 0.5 ? P.lamp : P.gold, { glow: true });
      else if (e.stage === 0) this.dust(x, y + 7, 5, [P.dirt1, P.dirt2, P.dirt3]);
      else if (e.stage === 'item') for (let i = 0; i < 3; i++) this.part(x, y, rand(-35, 35), rand(-60, -10), rand(0.3, 0.6), i % 2 ? P.wood3 : P.wood2);
      else this.dust(x, y + 5, 2);
    } else if (e.type === 'floorDone') {
      this.lit.set(s.id, this.t);
      this.bumpT = FX.bumpTime;
      for (let x = s.x0; x <= s.x1; x++) this.dust(x * CELL, floorY(s.level), 3);
    } else if (e.type === 'itemDone') {
      this.dust((s.x + 0.5) * CELL, floorY(s.level), 5);
      this.dust((s.x + s.w - 0.5) * CELL, floorY(s.level), 5);
      for (let i = 0; i < 10; i++) this.part((s.x + Math.random() * s.w) * CELL, floorY(s.level) - rand(4, 30), rand(-8, 8), rand(-24, -8), rand(0.5, 1), P.lamp, { g: 0, glow: true });
    } else if (e.type === 'demolished') {
      for (let i = 0; i < s.w * 5; i++) this.dust((s.x + Math.random() * s.w) * CELL, floorY(s.level) - rand(0, 26), 2);
    } else if (e.type === 'income') {
      this.text(e.x * CELL, floorY(e.level) - 24, `+$${e.amount.toLocaleString('en-US')}`, P.good);
    } else if (e.type === 'car') {
      this.text((e.x + 0.5) * CELL, floorY(e.level) - 26, `-$${e.cost.toLocaleString('en-US')}`, P.red2);
    } else if (e.type === 'placed') {
      const mid = s.type ? s.x + s.w / 2 : (s.x0 + s.x1) / 2;
      if (e.cost) this.text(mid * CELL, floorY(s.level) - 26, `-$${e.cost.toLocaleString('en-US')}`, P.red2);
    }
  }
  confetti(x, y) {
    const cols = [P.red1, P.gold, P.teal2, P.blue2, P.pink, P.white];
    for (let i = 0; i < 90; i++) this.part(x + rand(-50, 50), y, rand(-90, 90), rand(-210, -60), rand(1, 2.2), cols[i % cols.length], { g: 130, size: 2 });
  }

  // 0 = still dark, 1 = on, above 1 = the flash of just being switched on
  light(id, i) {
    const at = this.lit.get(id);
    if (at === undefined) return 1;
    const dt = this.t - at - i * FX.lightEvery;
    return dt < 0 ? 0 : 1 + Math.max(0, 1 - dt / FX.flash);
  }

  step(dt, height) {
    this.t += dt;
    this.bumpT = Math.max(0, this.bumpT - dt);
    // the height counter ticks up to the real height
    const d = height - this.shown;
    this.shown = Math.abs(d) < 0.05 ? height : this.shown + Math.sign(d) * Math.min(Math.abs(d), dt * 6);
    for (const p of this.parts) {
      p.life -= dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.g < 50) p.vx *= 1 - 2 * dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const t of this.texts) { t.life -= dt; t.y -= 16 * dt; }
    this.texts = this.texts.filter((t) => t.life > 0);
  }
  get bump() { return this.bumpT > 0 ? Math.round(Math.sin((this.bumpT / FX.bumpTime) * Math.PI * 3) * FX.bump * (this.bumpT / FX.bumpTime)) : 0; }
}
