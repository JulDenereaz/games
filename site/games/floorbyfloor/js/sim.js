// The whole game state (plain data) and what the player can do to it. No page, no drawing:
// this also runs in Node for the tests.
import { START, STEP, DAY_LENGTH, START_HOUR, BUILD, FLOOR, LIFT } from './tuning.js';
import { ITEMS } from './rooms.js';
import { Tower, levelName } from './tower.js';
import { Site } from './build.js';
import { Routes } from './routes.js';
import { Elevators } from './elevators.js';
import { People } from './people.js';
import { Economy } from './economy.js';

export class Sim {
  // saved: the state of an earlier game, to go on with it.
  constructor({ seed = 1, cash = START.cash, saved = null } = {}) {
    this.state = saved || {
      seed, cash, time: (START_HOUR / 24) * DAY_LENGTH, best: 0,
      tower: { sections: [], items: [], nextId: 1 },
      jobs: [], builders: [], nextBuilder: 1,
      hoist: { x: 0, level: 0, dir: 1, dwell: 0 },
      cars: [], nextCar: 1, people: [], nextPerson: 1, arrivalsIn: 0, random: seed,
      money: Economy.start(),
    };
    this.tower = new Tower(this.state.tower);
    this.site = new Site(this);
    this.routes = new Routes(this.tower);
    this.elevators = new Elevators(this);
    this.people = new People(this);
    this.economy = new Economy(this);
    this.events = [];               // what just happened, for the effects and sounds
    this.acc = 0;
    if (saved) return;
    this.tower.add({ kind: 'section', level: 0, x0: START.ground[0], x1: START.ground[1] }, true);
    this.tower.add({ kind: 'item', type: 'entrance', level: 0, x: START.entrance }, true);
    this.state.hoist.x = this.site.hoistX();
    for (let i = 0; i < START.builders; i++) { this.site.addBuilder(); this.state.builders[i].x += i * 0.8; }
  }

  emit(type, data = {}) { if (this.events.length < 400) this.events.push({ type, ...data }); }

  // Random numbers that are part of the saved state, so the same start always plays out the same.
  random() {
    let t = (this.state.random = (this.state.random + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  get day() { return Math.floor(this.state.time / DAY_LENGTH) + 1; }
  get hour() { return ((this.state.time % DAY_LENGTH) / DAY_LENGTH) * 24; }

  get over() { return this.state.money.over; }

  // Advance by real seconds × speed, in fixed steps.
  advance(seconds) {
    this.acc += seconds;
    while (this.acc >= STEP) { this.acc -= STEP; if (!this.over) this.step(STEP); }
  }
  step(dt) {
    this.state.time += dt;
    this.site.step(dt);
    this.elevators.step(dt);
    this.people.step(dt);
    this.economy.step();
  }

  // ---- what the player does ----

  // Why a plan can't go ahead (also counting the money), or null.
  problem(plan) {
    return this.tower.problem(plan) || (this.tower.cost(plan) > this.state.cash ? 'Not enough money' : null);
  }
  // Queue something to build. Returns the blueprint, or null.
  place(plan) {
    if (this.problem(plan)) return null;
    const cost = this.tower.cost(plan), work = this.tower.work(plan);
    this.economy.book('build', -cost);
    const e = this.tower.add(plan);
    this.site.add(e, cost, work);
    this.emit('placed', { entity: e, cost });
    return e;
  }
  // Take a job off the queue, with everything planned on top of it. Returns the money back.
  cancel(id) {
    if (!this.site.job(id)) return 0;
    let back = 0;
    for (const x of [id, ...this.tower.dependents(id)]) {
      const job = this.site.job(x);
      back += this.site.refund(job);
      this.site.drop(x);
      this.tower.remove(x);
    }
    this.economy.book('build', back);
    return back;
  }
  // Clear away a finished room, stair or shaft (no money back).
  demolish(id) {
    const e = this.tower.items.find((i) => i.id === id);
    if (!e || !e.built || ITEMS[e.type].fixed) return false;
    this.tower.remove(id);
    this.emit('demolished', { entity: e });
    return true;
  }
  // One more car for the elevator shaft at this spot.
  carProblem(level, x) {
    const s = this.routes.shaftAt(level, x);
    if (!s) return 'Point at a finished elevator';
    if (this.elevators.carsOf(s).length >= LIFT.maxCars) return `No more than ${LIFT.maxCars} cars in a shaft`;
    return this.state.cash < LIFT.carCost ? 'Not enough money' : null;
  }
  addCar(level, x) {
    if (this.carProblem(level, x)) return false;
    this.economy.book('build', -LIFT.carCost);
    this.elevators.add(this.routes.shaftAt(level, x), level);
    this.emit('car', { level, x, cost: LIFT.carCost });
    return true;
  }
  hire() {
    if (this.state.builders.length >= BUILD.maxBuilders || this.state.cash < BUILD.hire) return false;
    this.economy.book('wages', -BUILD.hire);
    this.site.addBuilder();
    return true;
  }
  // Let a builder go, to save the wage. One always stays.
  dismiss() {
    if (this.state.builders.length <= 1) return false;
    this.site.removeBuilder();
    return true;
  }

  onBuilt(e) {
    if (e.type) { this.emit('itemDone', { entity: e }); return; }
    this.emit('floorDone', { entity: e });
    if (e.level > this.state.best) {
      this.state.best = e.level;
      if (e.level % BUILD.milestoneEvery === 0) {
        this.economy.book('bonus', BUILD.milestoneBonus);
        this.emit('milestone', { level: e.level, bonus: BUILD.milestoneBonus });
      }
    }
  }
}

// The floor section meant by pointing at a spot: the next floor up or down across the whole width
// below it, or a wider floor when pointing beside one. from: the cell where a drag began.
export function aimSection(tower, level, x, from = null) {
  const top = tower.top(), bottom = tower.bottom();
  const l = Math.max(bottom - 1, Math.min(top + 1, level));
  const own = tower.extent(l);
  if (own) {
    if (x < own.x0) return { kind: 'section', level: l, x0: x, x1: own.x0 };
    if (x >= own.x1) return { kind: 'section', level: l, x0: own.x1, x1: x + 1 };
    return { kind: 'section', level: l, x0: own.x0, x1: own.x1 };
  }
  const base = tower.extent(l > 0 ? l - 1 : l + 1);
  if (from === null || from === x) return { kind: 'section', level: l, ...base };
  // a dragged width is kept on the floor that carries it, and at least the smallest size
  const clamp = (v) => Math.max(base.x0, Math.min(base.x1 - 1, v));
  let x0 = clamp(Math.min(from, x)), x1 = clamp(Math.max(from, x)) + 1;
  if (x1 - x0 < FLOOR.minWidth) {
    if (x < from) x0 = Math.max(base.x0, x1 - FLOOR.minWidth); else x1 = Math.min(base.x1, x0 + FLOOR.minWidth);
    if (x1 - x0 < FLOOR.minWidth) { x0 = Math.max(base.x0, x1 - FLOOR.minWidth); x1 = Math.min(base.x1, x0 + FLOOR.minWidth); }
  }
  return { kind: 'section', level: l, x0, x1 };
}

// "Floor 3", "Café F2", "Stairs B1": the short name of a section or item in the lists.
export function entityName(e) {
  if (!e.type) return levelName(e.level).replace(/^./, (c) => c.toUpperCase());
  return `${ITEMS[e.type].name} ${e.level === 0 ? 'G' : e.level > 0 ? `F${e.level}` : `B${-e.level}`}`;
}
