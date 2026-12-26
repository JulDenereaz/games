// The elevator cars. Each goes on in its direction while someone needs it there, picks up the
// people who go the same way, then turns round.
//   car: { id, x (of its shaft), level, dir (-1, 0, 1), dwell }
import { LIFT } from './tuning.js';
import { ITEMS } from './rooms.js';

const same = (a, b) => Math.abs(a - b) < 1e-6;

export class Elevators {
  constructor(sim) { this.sim = sim; this.revision = -1; }
  get cars() { return this.sim.state.cars; }

  carsOf(shaft) { return this.cars.filter((c) => c.x === shaft.x && c.level >= shaft.lo && c.level <= shaft.hi); }
  riders(car) { return this.sim.state.people.filter((p) => p.car === car.id); }
  add(shaft, level = shaft.lo) {
    this.cars.push({ id: this.sim.state.nextCar++, x: shaft.x, level: Math.max(shaft.lo, Math.min(shaft.hi, level)), dir: 0, dwell: 0 });
  }

  // After a change to the tower: every shaft has a car, and no car is without a shaft.
  refresh() {
    const { routes, tower } = this.sim;
    if (this.revision === tower.revision) return;
    this.revision = tower.revision;
    routes.refresh();
    for (const c of [...this.cars]) {
      if (routes.shafts.some((s) => s.x === c.x && c.level >= s.lo && c.level <= s.hi)) continue;
      for (const p of this.riders(c)) this.sim.people.drop(p);
      this.cars.splice(this.cars.indexOf(c), 1);
    }
    for (const s of routes.shafts) if (!this.carsOf(s).length) this.add(s, Math.max(s.lo, Math.min(s.hi, 0)));
  }

  step(dt) {
    this.refresh();
    if (!this.cars.length) return;
    const waiting = new Map(), inside = new Map();
    for (const p of this.sim.state.people) {
      if (p.car) inside.set(p.car, [...(inside.get(p.car) || []), p]);
      else if (p.state === 'wait') { const k = p.legs[0].x; waiting.set(k, [...(waiting.get(k) || []), p]); }
    }
    for (const shaft of this.sim.routes.shafts) {
      const cars = this.carsOf(shaft);
      const queue = (waiting.get(shaft.x) || []).filter((p) => p.level >= shaft.lo && p.level <= shaft.hi).sort((a, b) => b.wait - a.wait || a.id - b.id);
      const calls = this.share(cars, queue, inside);
      for (const c of cars) this.stepCar(c, shaft, queue, inside.get(c.id) || [], calls.get(c.id), dt);
    }
  }

  // Which cars answer which call ({ level, dir }): the nearest that are free or coming that way,
  // and as many as it takes to carry everyone there.
  share(cars, queue, inside) {
    const out = new Map(cars.map((c) => [c.id, []])), calls = new Map();
    for (const p of queue) {
      const dir = Math.sign(p.legs[0].to - p.level), key = p.level * 2 + (dir > 0 ? 1 : 0);
      if (!calls.has(key)) calls.set(key, { level: p.level, dir, people: 0 });
      calls.get(key).people++;
    }
    for (const { level, dir, people } of calls.values()) {
      const cost = (c) => {
        const away = c.dir && (level - c.level) * c.dir < 0;
        return Math.abs(level - c.level) + (away ? 12 : 0) + (c.dir && c.dir !== dir ? 4 : 0) + (inside.get(c.id) || []).length * 0.5 + out.get(c.id).length;
      };
      const free = cars.filter((c) => (inside.get(c.id) || []).length < LIFT.capacity || same(c.level, level));
      free.map((c) => [cost(c), c]).sort((x, y) => x[0] - y[0] || x[1].id - y[1].id)
        .slice(0, Math.ceil(people / LIFT.capacity)).forEach(([, c]) => out.get(c.id).push({ level, dir }));
    }
    return out;
  }

  stepCar(c, shaft, queue, riders, calls, dt) {
    if (c.dwell > 0) { c.dwell -= dt; return; }
    if (same(c.level, Math.round(c.level))) {
      c.level = Math.round(c.level);
      let moved = 0;
      for (const p of riders) if (p.legs[0].to === c.level) { this.sim.people.leaveCar(p, c); moved++; }
      riders = riders.filter((p) => p.car === c.id);
      // which way next: go on while anyone needs it, otherwise the way of who has waited longest here
      const here = queue.filter((p) => !p.car && p.level === c.level);
      const needs = (d) => riders.some((p) => (p.legs[0].to - c.level) * d > 0) || calls.some((q) => (q.level - c.level) * d > 0);
      if (!(c.dir && needs(c.dir))) {
        if (here.length) {
          const ways = here.map((p) => Math.sign(p.legs[0].to - p.level));
          c.dir = c.dir && ways.includes(c.dir) ? c.dir : ways[0];
        } else c.dir = needs(-c.dir || 1) ? -c.dir || 1 : needs(-1) ? -1 : 0;
      }
      for (const p of here) {
        if (riders.length >= LIFT.capacity) break;
        if (Math.sign(p.legs[0].to - p.level) !== c.dir) continue;
        this.sim.people.enterCar(p, c); riders.push(p); moved++;
      }
      if (moved) { c.dwell = LIFT.dwell + moved * LIFT.board; return; }
    }
    if (!c.dir) return;
    // the next stop ahead: riders and people going the same way; else the farthest call the other way
    const ahead = (l) => (l - c.level) * c.dir > 1e-6;
    const stops = riders.map((p) => p.legs[0].to).filter(ahead);
    if (riders.length < LIFT.capacity) stops.push(...calls.filter((q) => q.dir === c.dir && ahead(q.level)).map((q) => q.level));
    let to = null;
    if (stops.length) to = c.dir > 0 ? Math.min(...stops) : Math.max(...stops);
    else {
      const far = calls.map((q) => q.level).filter(ahead);
      if (far.length) to = c.dir > 0 ? Math.max(...far) : Math.min(...far);
    }
    if (to === null) {                      // the call was answered by another car: stop at the next floor
      to = c.dir > 0 ? Math.ceil(c.level - 1e-6) : Math.floor(c.level + 1e-6);
      if (same(to, c.level)) { c.dir = 0; return; }
    }
    to = Math.max(shaft.lo, Math.min(shaft.hi, to));
    const step = LIFT.speed * dt;
    c.level = Math.abs(to - c.level) <= step ? to : c.level + c.dir * step;
    for (const p of riders) p.level = c.level;
  }
}
export const carMiddle = (car) => car.x + ITEMS.elevator.w / 2;
