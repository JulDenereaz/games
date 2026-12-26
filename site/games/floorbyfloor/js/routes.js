// Ways through the building over stairs and elevators, worked out again when the tower changes.
//   shaft: { x, lo, hi }   elevator items on top of each other
//   leg:   { kind: 'walk', x } · { kind: 'stairs', id, from, to, x0, x1 } · { kind: 'lift', x, to }
import { PEOPLE, ROUTE } from './tuning.js';
import { ITEMS } from './rooms.js';

export class Routes {
  constructor(tower) { this.tower = tower; this.revision = -1; }

  refresh() {
    if (this.revision === this.tower.revision) return;
    this.revision = this.tower.revision;
    this.cache = new Map();
    this.links = new Map();                 // level → stairs that start or end there
    this.shafts = [];
    const built = this.tower.items.filter((i) => i.built);
    for (const i of built) {
      if (i.type !== 'stairs') continue;
      const lo = { kind: 'stairs', id: i.id, from: i.level, to: i.level + 1, x0: i.x + 0.3, x1: i.x + i.w - 0.3 };
      const hi = { kind: 'stairs', id: i.id, from: i.level + 1, to: i.level, x0: lo.x1, x1: lo.x0 };
      for (const l of [lo, hi]) this.links.set(l.from, [...(this.links.get(l.from) || []), l]);
    }
    for (const i of built.filter((q) => q.type === 'elevator').sort((a, b) => a.x - b.x || a.level - b.level)) {
      const last = this.shafts[this.shafts.length - 1];
      if (last && last.x === i.x && last.hi === i.level - 1) last.hi = i.level;
      else this.shafts.push({ x: i.x, lo: i.level, hi: i.level });
    }
    // the fire rule: floors joined to the street by stairs alone
    this.open = new Set([0]);
    const todo = [0];
    while (todo.length) for (const l of this.links.get(todo.pop()) || []) if (!this.open.has(l.to)) { this.open.add(l.to); todo.push(l.to); }
  }

  shaftAt(level, x) { this.refresh(); return this.shafts.find((s) => x >= s.x && x < s.x + ITEMS.elevator.w && level >= s.lo && level <= s.hi) || null; }

  // Why people can't come to this floor, or null.
  problem(level) {
    this.refresh();
    if (!this.open.has(level)) return 'No stairs';
    const e = this.tower.extent(level, true), door = this.tower.items[0];
    return this.find(0, door.x + door.w / 2, level, (e.x0 + e.x1) / 2) ? null : 'Too far to walk';
  }

  // The quickest way from one spot to another as a list of legs, or null.
  find(level, x, toLevel, toX, { maxStairs = PEOPLE.maxStairs, lifts = true } = {}) {
    this.refresh();
    const key = [level, Math.round(x), toLevel, toX.toFixed(1), maxStairs, lifts].join();
    if (!this.cache.has(key)) this.cache.set(key, this.search(level, x, toLevel, toX, maxStairs, lifts));
    return this.cache.get(key);
  }

  search(level, x, toLevel, toX, maxStairs, lifts) {
    const best = new Map(), open = [];
    const push = (n) => {
      const k = `${n.level},${n.x},${n.used}`;
      if (n.cost >= (best.get(k) ?? Infinity)) return;
      best.set(k, n.cost);
      let i = open.push(n) - 1;                                   // a heap, cheapest first
      while (i && open[(i - 1) >> 1].cost > n.cost) { open[i] = open[(i - 1) >> 1]; i = (i - 1) >> 1; }
      open[i] = n;
    };
    const pop = () => {
      const top = open[0], n = open.pop();
      if (open.length) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= open.length) break;
          if (c + 1 < open.length && open[c + 1].cost < open[c].cost) c++;
          if (open[c].cost >= n.cost) break;
          open[i] = open[c]; i = c;
        }
        open[i] = n;
      }
      return top;
    };
    push({ level, x, used: 0, cost: 0, from: null, legs: [] });
    while (open.length) {
      const n = pop();
      if (n.done) {
        const out = [];
        for (let q = n; q; q = q.from) out.unshift(...q.legs);
        return out;
      }
      if (n.cost > best.get(`${n.level},${n.x},${n.used}`)) continue;
      const walk = (to) => Math.abs(to - n.x) / PEOPLE.walk;
      if (n.level === toLevel) {
        // (marked by an impossible count of stairs, so it is a state of its own)
        push({ level: n.level, x: toX, used: -1, cost: n.cost + walk(toX), from: n, legs: [{ kind: 'walk', x: toX }], done: true });
      }
      if (n.used < maxStairs) for (const l of this.links.get(n.level) || []) {
        push({ level: l.to, x: l.x1, used: n.used + 1, cost: n.cost + walk(l.x0) + ROUTE.stairs + ROUTE.tired * n.used, from: n, legs: [{ kind: 'walk', x: l.x0 }, l] });
      }
      if (lifts) for (const s of this.shafts) {
        if (n.level < s.lo || n.level > s.hi) continue;
        const mid = s.x + ITEMS.elevator.w / 2, direct = toLevel >= s.lo && toLevel <= s.hi;
        for (let l = direct ? toLevel : s.lo; l <= (direct ? toLevel : s.hi); l++) {
          if (l === n.level) continue;
          push({ level: l, x: mid, used: n.used, cost: n.cost + walk(mid) + ROUTE.lift + ROUTE.liftFloor * Math.abs(l - n.level), from: n, legs: [{ kind: 'lift', x: s.x, to: l }] });
        }
      }
    }
    return null;
  }
}
