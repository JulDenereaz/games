// Little pixel effects: water splashes, ripples on the surface, drips from wet fur, the spray of a
// cat shaking itself dry. Only for the eyes: they never touch the game state, and each player
// makes their own (from their own cat and from what the other cats are doing).
import { P } from './palette.js';
import { TS } from './tuning.js';
import { B, BLOCKS } from './blocks.js';

const GRAV = 620;
const DROP = [P.water3, P.water2, P.water3, P.cream, P.water1];

export class Particles {
  constructor() { this.list = []; this.flakes = 0; }

  add(x, y, vx, vy, life, color, size = 1, kind = 'drop') {
    if (this.list.length > 700) return;
    this.list.push({ x, y, vx, vy, life, max: life, color, size, kind });
  }

  // A body hitting the water at (x, surfaceY); power 0..1 from how fast it came in.
  splash(x, y, power, dirX = 0, rand = Math.random) {
    const n = Math.round(10 + power * 28);
    for (let i = 0; i < n; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      const sp = 40 + rand() * 110 * (0.5 + power);
      const vx = side * sp * (0.25 + rand() * 0.6) + dirX * 0.25;
      const vy = -(90 + rand() * 200 * (0.4 + power));
      this.add(x + side * rand() * 5, y - 1, vx, vy, 0.5 + rand() * 0.5, DROP[Math.floor(rand() * DROP.length)], rand() < 0.4 ? 2 : 1);
    }
    // a ring spreading out on the surface (two pixels moving apart)
    for (const s of [-1, 1]) this.add(x + s * 3, y, s * (35 + power * 30), 0, 0.55 + power * 0.3, P.water3, 2, 'ripple');
  }

  ripple(x, y, rand = Math.random) {
    for (const s of [-1, 1]) this.add(x + s * 2, y, s * (18 + rand() * 8), 0, 0.45, P.water3, 1, 'ripple');
  }

  // a snowflake drifting down, swaying (only so many at once: splashes come first)
  flake(x, y, rand = Math.random) {
    if (this.flakes > 350) return;
    this.add(x, y, (rand() - 0.5) * 8, 14 + rand() * 12, 25, rand() < 0.7 ? P.snow3 : P.snow1, 1, 'flake');
    this.list[this.list.length - 1].phase = rand() * 6;
  }

  // a drop falling from wet fur
  drip(x, y, rand = Math.random) { this.add(x + (rand() - 0.5) * 8, y, (rand() - 0.5) * 10, 10, 0.7, P.water2, 1); }

  // a cat shaking: drops flung out to both sides
  spray(x, y, rand = Math.random) {
    for (let i = 0; i < 2; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      this.add(x + side * 5, y - 2 + rand() * 6, side * (60 + rand() * 80), -(20 + rand() * 90), 0.45 + rand() * 0.3, DROP[Math.floor(rand() * 3)], 1);
    }
  }

  update(dt, world) {
    for (const p of this.list) {
      p.life -= dt;
      if (p.kind === 'ripple') { p.x += p.vx * dt; p.vx *= 1 - Math.min(1, 2.5 * dt); continue; }
      if (p.kind === 'flake') {
        p.phase += dt * 1.7;
        p.x += (p.vx + Math.sin(p.phase) * 10) * dt; p.y += p.vy * dt;
        const id = world.get(Math.floor(p.x / TS), Math.floor(p.y / TS));
        if (id === B.WATER || BLOCKS[id].solid || BLOCKS[id].platform) p.life = Math.min(p.life, 0.5);   // settles and melts
        if (p.life < 0.5) p.vy = p.vx = 0;
        continue;
      }
      p.vy += GRAV * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const id = world.get(Math.floor(p.x / TS), Math.floor(p.y / TS));
      // drops vanish into the water on the way down, or when they hit the ground
      if ((p.vy > 0 && id === B.WATER) || BLOCKS[id].solid) p.life = 0;
    }
    this.list = this.list.filter((p) => p.life > 0);
    this.flakes = this.list.reduce((n, p) => n + (p.kind === 'flake'), 0);
  }

  draw(v, cx, cy) {
    for (const p of this.list) {
      const a = Math.min(1, p.life / (p.max * 0.4));
      v.globalAlpha = p.kind === 'ripple' ? a * 0.8 : a;
      v.fillStyle = p.color;
      v.fillRect(Math.round(p.x - cx), Math.round(p.y - cy), p.size, p.kind === 'ripple' ? 1 : p.size);
    }
    v.globalAlpha = 1;
  }
}
