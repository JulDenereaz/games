// Items lying in the world. They pop out of dug blocks and are pulled toward a nearby cat.
import { TS, CAT } from './tuning.js';
import { moveX, moveY } from './physics.js';

export class Drops {
  constructor() { this.list = []; }

  spawn(id, n, px, py, rand) {
    this.list.push({ id, n, x: px - 4, y: py - 4, w: 8, h: 8, vx: (rand() - 0.5) * 80, vy: -90 - rand() * 60, age: 0 });
  }

  // `give(id, n)` returns how many did not fit in the inventory.
  update(dt, world, cat, give) {
    for (const d of this.list) {
      d.age += dt;
      const dx = cat.cx - (d.x + 4), dy = cat.cy - (d.y + 4);
      const dist = Math.hypot(dx, dy);
      if (d.age > 0.35 && dist < 2.2 * TS && !d.full) {
        d.x += (dx / dist) * Math.min(dist, 240 * dt);
        d.y += (dy / dist) * Math.min(dist, 240 * dt);
        if (dist < 7) {
          const left = give(d.id, d.n);
          if (left === 0) d.dead = true; else { d.n = left; d.full = 3; }
        }
        continue;
      }
      if (d.full) { d.full -= dt; if (d.full <= 0) d.full = 0; }
      d.vy = Math.min(d.vy + CAT.gravity * 0.8 * dt, 400);
      d.vx *= 0.92;
      if (moveX(world, d, d.vx * dt)) d.vx = 0;
      if (moveY(world, d, d.vy * dt)) d.vy = 0;
      if (d.age > 300) d.dead = true;
    }
    this.list = this.list.filter((d) => !d.dead);
  }
}
