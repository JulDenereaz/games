// The people: they come from the street, find their way to a room, stay a while and go home.
//   person: { id, look, x, level, face, state, legs, room, spot, wait, leave, car, t, slot, … }
//   state:  'walk' (along legs[0]) · 'stairs' · 'wait' (for an elevator) · 'ride' · 'inside' · 'stuck'
//   room:   the id of the room they go to or are in, null on the way home
import { PEOPLE, DAY_LENGTH } from './tuning.js';
import { ITEMS } from './rooms.js';
import { carMiddle } from './elevators.js';

const HOUR = DAY_LENGTH / 24;

export class People {
  constructor(sim) { this.sim = sim; }
  get list() { return this.sim.state.people; }

  // How many people each room has, on their way or inside.
  loads() {
    const n = new Map();
    for (const p of this.list) if (p.room) n.set(p.room, (n.get(p.room) || 0) + 1);
    return n;
  }

  step(dt) {
    this.arrivals(dt);
    const queues = new Map();
    for (const p of this.list) {
      if (p.state !== 'wait') continue;
      const k = `${p.legs[0].x},${p.level}`;
      p.slot = queues.get(k) || 0;
      queues.set(k, p.slot + 1);
    }
    for (const p of this.list) this.stepPerson(p, dt);
    if (this.list.some((p) => p.gone)) this.sim.state.people = this.list.filter((p) => !p.gone);
  }

  arrivals(dt) {
    const s = this.sim.state;
    s.arrivalsIn -= dt;
    if (s.arrivalsIn > 0) return;
    s.arrivalsIn += PEOPLE.arriveEvery;
    const { tower, routes, hour } = this.sim, loads = this.loads();
    for (const room of tower.items) {
      const def = ITEMS[room.type];
      if (!room.built || !def.spots || hour < def.arrive[0] || hour >= def.arrive[1]) continue;
      if (this.list.length >= PEOPLE.max) return;
      if ((loads.get(room.id) || 0) >= def.spots.length || this.sim.random() >= def.rate) continue;
      if (!routes.problem(room.level)) this.spawn(room);
    }
  }

  spawn(room) {
    const s = this.sim, b = s.tower.bounds(), left = s.random() < 0.5;
    const p = {
      id: s.state.nextPerson++, look: Math.floor(s.random() * PEOPLE.looks), face: left ? 1 : -1,
      x: left ? b.x0 - PEOPLE.street : b.x1 + PEOPLE.street, level: 0,
      state: 'walk', legs: [], room: room.id, spot: 0, wait: 0, leave: 0, car: null, t: 0, slot: 0,
    };
    const taken = new Set(this.list.filter((q) => q.room === room.id).map((q) => q.spot));
    while (taken.has(p.spot)) p.spot++;
    if (this.plan(p)) this.list.push(p);
    return p;
  }

  spotX(p) { const r = this.sim.tower.find(p.room); return r.x + ITEMS[r.type].spots[p.spot][0] / 16; }

  // Find the way to where they are going, from a whole floor. False when there is none.
  plan(p, options) {
    const r = p.room && this.sim.tower.find(p.room);
    if (p.room && !r) { p.room = null; }
    const b = this.sim.tower.bounds();
    const exit = p.id % 2 ? b.x0 - PEOPLE.street : b.x1 + PEOPLE.street;
    const legs = r ? this.sim.routes.find(p.level, p.x, r.level, this.spotX(p), options) : this.sim.routes.find(p.level, p.x, 0, exit, options);
    if (!legs) { p.legs = []; return false; }
    p.legs = legs.slice(); p.state = 'walk'; p.t = 0; p.wait = 0;
    p.revision = this.sim.tower.revision;
    return true;
  }
  // Something changed or went wrong: a new way, else home, else wait for one.
  replan(p) {
    p.level = Math.round(p.level); p.car = null;
    if (this.plan(p)) return;
    p.room = null;
    // to get out they put up with more stairs than usual
    if (!this.plan(p) && !this.plan(p, { maxStairs: 99 }) && p.state !== 'stuck') { p.state = 'stuck'; p.t = 0; p.wait = 0; }
  }
  goHome(p) { p.room = null; this.replan(p); }
  drop(p) { p.car = null; this.replan(p); }

  enterCar(p, car) { p.car = car.id; p.state = 'ride'; p.wait = 0; p.angry = false; }
  leaveCar(p, car) {
    p.car = null; p.level = car.level; p.x = carMiddle(car); p.state = 'walk'; p.legs.shift();
    if (p.revision !== this.sim.tower.revision) this.replan(p);
  }

  // Has a change to the tower taken away something on the way?
  broken(p) {
    const { tower, routes } = this.sim;
    if (p.revision === tower.revision) return false;
    routes.refresh();
    if (p.room && !tower.find(p.room)) return true;
    for (const l of p.legs) {
      if (l.kind === 'stairs' && !tower.find(l.id)) return true;
      if (l.kind === 'lift' && !routes.shaftAt(l.to, l.x)) return true;
    }
    if (p.state === 'wait' && routes.shaftAt(p.level, p.legs[0].x) !== routes.shaftAt(p.legs[0].to, p.legs[0].x)) return true;
    p.revision = tower.revision;
    return false;
  }

  walkTo(p, x, dt) {
    const d = x - p.x, step = PEOPLE.walk * dt;
    p.moving = Math.abs(d) > 0.02;
    if (p.moving) p.face = Math.sign(d);
    p.x = Math.abs(d) <= step ? x : p.x + Math.sign(d) * step;
    return p.x === x;
  }

  stepPerson(p, dt) {
    p.moving = false;
    if (p.state === 'inside') return this.stepInside(p);
    if (p.state === 'stuck') {
      p.t += dt; p.wait += dt;
      if (p.t >= PEOPLE.retry) { p.t = 0; this.replan(p); }
      if (p.state === 'stuck' && p.wait >= PEOPLE.lost) p.gone = true;
      return;
    }
    if (p.state === 'ride') { if (this.broken(p) && !p.room) p.revision = this.sim.tower.revision; return; }
    if (this.broken(p)) { this.replan(p); return; }

    const leg = p.legs[0];
    if (!leg) { this.arrived(p); return; }
    if (leg.kind === 'walk') { if (this.walkTo(p, leg.x, dt)) p.legs.shift(); return; }
    if (leg.kind === 'stairs') {
      p.state = 'stairs'; p.moving = true;
      p.t = Math.min(1, p.t + dt / PEOPLE.stairs);
      p.level = leg.from + (leg.to - leg.from) * p.t;
      p.x = leg.x0 + (leg.x1 - leg.x0) * p.t;
      p.face = Math.sign(leg.x1 - leg.x0);
      if (p.t >= 1) { p.level = leg.to; p.t = 0; p.state = 'walk'; p.legs.shift(); }
      return;
    }
    // an elevator: queue up on its left, or on the right at the edge of the floor
    const e = this.sim.tower.extent(p.level, true), side = leg.x - e.x0 >= 2 ? -1 : 1;
    const spot = side < 0 ? leg.x - 0.3 - p.slot * PEOPLE.queueGap : leg.x + ITEMS.elevator.w + 0.3 + p.slot * PEOPLE.queueGap;
    const there = this.walkTo(p, Math.max(e.x0 + 0.4, Math.min(e.x1 - 0.4, spot)), dt);
    if (p.state !== 'wait') { if (!there) return; p.state = 'wait'; p.wait = 0; }
    if (!p.moving) p.face = -side;
    p.wait += dt;
    if (p.wait >= PEOPLE.patience && !p.angry) {
      p.angry = true;
      this.sim.emit('gaveUp', { person: p, x: p.x, level: p.level });
      // had enough: home on foot if there is any way, else they stay in the queue
      const { room } = p;
      p.room = null;
      const legs = p.legs, wait = p.wait;
      if (!this.plan(p, { maxStairs: 99, lifts: false })) { p.room = room; p.legs = legs; p.state = 'wait'; p.wait = wait; }
    }
  }

  arrived(p) {
    if (!p.room) { p.gone = true; return; }
    const r = this.sim.tower.find(p.room), def = ITEMS[r.type], { time } = this.sim.state, rnd = this.sim.random();
    p.state = 'inside'; p.angry = false;
    p.face = def.spots[p.spot][1];
    this.sim.economy.visit(r, 'in', p);
    if (def.stay) p.leave = time + def.stay[0] + rnd * (def.stay[1] - def.stay[0]);
    else {
      const at = def.leave[0] + rnd * (def.leave[1] - def.leave[0]);
      p.leave = time + ((at - this.sim.hour + 24) % 24) * HOUR;
    }
  }
  stepInside(p) {
    const r = this.sim.tower.find(p.room);
    if (r && this.sim.state.time < p.leave) return;
    if (r) this.sim.economy.visit(r, 'out', p);
    this.goHome(p);
  }
}
