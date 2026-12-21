// Items lying in the world. They pop out of dug blocks and are pulled toward a nearby cat.
import { TS, CAT } from './tuning.js';
import { moveX, moveY } from './physics.js';

export class Drops {
  constructor() { this.list = []; this.nextKey = 1; }

  // `opts` can set vx, vy, age (a negative age delays the pick-up) or full (seconds nobody can take it).
  spawn(id, n, px, py, rand, opts = {}) {
    const d = { key: this.nextKey++, id, n, x: px - 4, y: py - 4, w: 8, h: 8, vx: (rand() - 0.5) * 80, vy: -90 - rand() * 60, age: 0, ...opts };
    this.list.push(d);
    return d;
  }

  // `cats`: every cat that can pick things up. `give(cat, id, n)` returns how many did not fit.
  update(dt, world, cats, give) {
    for (const d of this.list) {
      d.age += dt;
      let cat = null, dx = 0, dy = 0, dist = Infinity;
      for (const c of cats) {
        const ddx = c.cx - (d.x + 4), ddy = c.cy - (d.y + 4), dd = Math.hypot(ddx, ddy);
        if (dd < dist) { cat = c; dx = ddx; dy = ddy; dist = dd; }
      }
      if (d.age > 0.35 && dist < 2.2 * TS && !d.full) {
        d.x += (dx / dist) * Math.min(dist, 240 * dt);
        d.y += (dy / dist) * Math.min(dist, 240 * dt);
        if (dist < 7) {
          const left = give(cat, d.id, d.n);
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
