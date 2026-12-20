// Mice (in caves and on grass) and fish (in ponds). Mice notice a cat that moves normally from
// far away, but a crouching, stalking cat only when it is very close. Pounce on them to catch them.
import { CRITTERS as C, TS, CAT } from './tuning.js';
import { B, BLOCKS } from './blocks.js';
import { moveX, moveY, grounded, boxFree } from './physics.js';

export class Critters {
  constructor() { this.list = []; this.timer = 0; }

  update(dt, world, cat, rand) {
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = C.spawnEvery; this.trySpawn(world, cat, rand); }
    const caught = [];
    const stalking = cat.state === 'charge';
    for (const m of this.list) {
      const dx = m.x + m.w / 2 - cat.cx, dy = m.y + m.h / 2 - cat.cy;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > C.despawnDist) { m.dead = true; continue; }
      if (m.kind === 'mouse') this.mouse(m, dt, world, cat, dist, dx, stalking, rand);
      else this.fish(m, dt, world, rand);
      m.animT += dt;
      // caught by a pouncing cat (fish also by a cat splashing into the water from above)
      const hit = Math.abs(dx) < (cat.w + m.w) / 2 + 3 && Math.abs(dy) < (cat.h + m.h) / 2 + 3;
      if (hit && (cat.pouncingNow || (m.kind === 'fish' && cat.water && cat.vy > 150))) {
        m.dead = true;
        caught.push(m);
      }
    }
    this.list = this.list.filter((m) => !m.dead);
    return caught;
  }

  // A paw swipe: everything inside the circle is caught.
  hitAt(x, y, r) {
    const out = [];
    for (const m of this.list) {
      const dx = m.x + m.w / 2 - x, dy = m.y + m.h / 2 - y;
      if (Math.hypot(dx, dy) < r + Math.max(m.w, m.h) / 2) { m.dead = true; out.push(m); }
    }
    this.list = this.list.filter((m) => !m.dead);
    return out;
  }

  mouse(m, dt, world, cat, dist, dx, stalking, rand) {
    const notice = stalking ? C.noticeStalk : (Math.abs(cat.vx) < 10 && cat.onGround ? C.noticeStalk * 1.6 : C.noticeDist);
    // a mouse needs a moment to react, so a quick pounce can still land
    if (dist < notice) m.alert += dt; else m.alert = Math.max(0, m.alert - dt);
    if (m.alert > C.reaction && m.flee <= 0) { m.flee = 1.6 + rand(); m.dir = Math.sign(dx) || 1; }
    m.flee -= dt;
    m.think -= dt;
    if (m.flee <= 0 && m.think <= 0) {
      m.think = 0.8 + rand() * 2.2;
      m.dir = rand() < 0.35 ? 0 : rand() < 0.5 ? -1 : 1;
    }
    const speed = m.flee > 0 ? C.mouseFlee : C.mouseWalk;
    m.vx = m.dir * speed;
    const onG = grounded(world, m);
    m.vy = onG ? 0 : Math.min(m.vy + CAT.gravity * dt, CAT.maxFall);
    if (moveX(world, m, m.vx * dt)) {
      if (onG && boxFree(world, m.x, m.y - TS, m.w, m.h)) m.vy = -230;   // hop up a step
      else { m.dir = -m.dir; if (m.flee > 0) m.flee = 0.3; }
    }
    if (moveY(world, m, m.vy * dt) === 'ceil') m.vy = 0;
    if (m.dir) m.face = m.dir;
    if (world.get(Math.floor((m.x + m.w / 2) / TS), Math.floor((m.y + m.h / 2) / TS)) === B.WATER) m.dead = true;
  }

  fish(m, dt, world, rand) {
    m.think -= dt;
    if (m.think <= 0) { m.think = 1 + rand() * 3; m.dir = rand() < 0.5 ? -1 : 1; }
    const nx = m.x + m.w / 2 + m.dir * (m.w / 2 + 2);
    const ty = Math.floor((m.y + m.h / 2) / TS);
    if (world.get(Math.floor(nx / TS), ty) !== B.WATER) m.dir = -m.dir;
    m.x += m.dir * C.fishSpeed * dt;
    m.bob += dt;
    m.y = m.baseY + Math.sin(m.bob * 2) * 2;
    m.face = m.dir;
  }

  trySpawn(world, cat, rand) {
    const mice = this.list.filter((m) => m.kind === 'mouse').length;
    const fish = this.list.length - mice;
    const side = rand() < 0.5 ? -1 : 1;
    const tx = Math.floor(cat.cx / TS) + side * (16 + Math.floor(rand() * 22));
    const ty0 = Math.floor(cat.cy / TS);
    // look up and down the column for a place to live
    for (let k = 0; k < 40; k++) {
      const ty = ty0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2);
      const here = world.get(tx, ty), below = world.get(tx, ty + 1);
      if (mice < C.maxMice && here === B.AIR && BLOCKS[below].solid && (world.wall(tx, ty) || below === B.GRASS)) {
        this.list.push(this.make('mouse', tx * TS + 2, (ty + 1) * TS - 6, 10, 6, rand));
        return;
      }
      if (fish < C.maxFish && here === B.WATER && world.get(tx, ty - 1) === B.WATER &&
          world.get(tx - 1, ty) === B.WATER && world.get(tx + 1, ty) === B.WATER) {
        const f = this.make('fish', tx * TS + 2, ty * TS + 4, 10, 6, rand);
        f.baseY = f.y;
        this.list.push(f);
        return;
      }
    }
  }

  make(kind, x, y, w, h, rand) {
    return { kind, x, y, w, h, vx: 0, vy: 0, dir: rand() < 0.5 ? -1 : 1, face: 1, think: rand() * 2, flee: 0, alert: 0, bob: rand() * 6, baseY: y, animT: 0 };
  }

  sprite(m) {
    const f = m.kind === 'mouse' ? (m.dir ? Math.floor(m.animT * (m.flee > 0 ? 16 : 8)) % 2 : 0) : Math.floor(m.animT * 4) % 2;
    return `${m.kind}${f}${m.face >= 0 ? 'R' : 'L'}`;
  }
}
