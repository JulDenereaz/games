// The building as plain data: floor sections and the items on them, planned or built, and the
// rules for placing more. Level 0 is the ground floor, 1 the first floor up, -1 the first basement.
//   section: { id, level, x0, x1, built }     (x1 is exclusive; a floor is one or more sections side by side)
//   item:    { id, type, level, x, w, built }
// A plan is what the player wants to add: { kind: 'section', level, x0, x1 } or { kind: 'item', type, level, x }.
import { LOT_W, MAX_LEVEL, MIN_LEVEL, FLOOR } from './tuning.js';
import { ITEMS } from './rooms.js';

export const levelName = (l) => (l === 0 ? 'ground floor' : l > 0 ? `floor ${l}` : `basement ${-l}`);

export class Tower {
  constructor(data = { sections: [], items: [], nextId: 1 }) {
    this.data = data;
    data.revision ??= 0;
  }
  get sections() { return this.data.sections; }
  get items() { return this.data.items; }
  // Goes up with every change. People remember the one they planned their way with, so it is saved too.
  get revision() { return this.data.revision; }
  set revision(n) { this.data.revision = n; }

  // The cells a floor spans ({ x0, x1 }), or null. builtOnly: leave blueprints out.
  extent(level, builtOnly = false) {
    let e = null;
    for (const s of this.sections) {
      if (s.level !== level || (builtOnly && !s.built)) continue;
      if (!e) e = { x0: s.x0, x1: s.x1 };
      else { e.x0 = Math.min(e.x0, s.x0); e.x1 = Math.max(e.x1, s.x1); }
    }
    return e;
  }
  covers(level, x0, x1, builtOnly = false) {
    for (let x = x0; x < x1; x++) {
      if (!this.sections.some((s) => s.level === level && x >= s.x0 && x < s.x1 && (s.built || !builtOnly))) return false;
    }
    return true;
  }
  top(builtOnly = false) { return this.sections.reduce((m, s) => (s.built || !builtOnly ? Math.max(m, s.level) : m), 0); }
  bottom(builtOnly = false) { return this.sections.reduce((m, s) => (s.built || !builtOnly ? Math.min(m, s.level) : m), 0); }
  // The widest span of all floors.
  bounds() {
    let x0 = LOT_W, x1 = 0;
    for (const s of this.sections) { x0 = Math.min(x0, s.x0); x1 = Math.max(x1, s.x1); }
    return { x0, x1 };
  }
  itemAt(level, x) { return this.items.find((i) => i.level === level && x >= i.x && x < i.x + i.w) || null; }
  find(id) { return this.sections.find((s) => s.id === id) || this.items.find((i) => i.id === id) || null; }

  cost(plan) {
    if (plan.kind === 'item') return ITEMS[plan.type].cost;
    const n = plan.x1 - plan.x0, l = plan.level;
    const cell = l >= 0 ? FLOOR.cost * (1 + FLOOR.costPerLevel * l) : FLOOR.digCost * (1 + FLOOR.digCostPerLevel * (-l - 1));
    return Math.round((cell * n) / 10) * 10;
  }
  work(plan) {
    if (plan.kind === 'item') return ITEMS[plan.type].work;
    return (plan.x1 - plan.x0) * (plan.level >= 0 ? FLOOR.work * (1 + FLOOR.workPerLevel * plan.level) : FLOOR.digWork);
  }

  // Why a plan can't be placed (a sentence for the player), or null when it can.
  problem(plan) { return plan.kind === 'section' ? this.sectionProblem(plan) : this.itemProblem(plan); }

  sectionProblem({ level, x0, x1 }) {
    if (level > MAX_LEVEL) return 'That is as high as it goes';
    if (level < MIN_LEVEL) return 'Solid rock: no deeper than this';
    if (x0 < 0 || x1 > LOT_W) return 'Outside your lot';
    if (x1 <= x0) return 'Too narrow';
    const own = this.extent(level);
    if (!own && x1 - x0 < FLOOR.minWidth) return `At least ${FLOOR.minWidth} cells wide`;
    if (own && x0 < own.x1 && x1 > own.x0) return 'There is already a floor here';
    if (own && x1 !== own.x0 && x0 !== own.x1) return 'Must touch the rest of the floor';
    if (level !== 0) {
      const next = level > 0 ? level - 1 : level + 1;
      if (!this.covers(next, x0, x1)) return level > 0 ? `Needs ${levelName(next)} underneath` : `Must stay under ${levelName(next)}`;
    }
    return null;
  }

  itemProblem({ type, level, x }) {
    const def = ITEMS[type], x1 = x + def.w;
    if (!this.covers(level, x, x1)) return this.extent(level) ? 'Does not fit on this floor' : 'Build a floor here first';
    if (def.where === 'up' && level < 1) return 'Only on the upper floors';
    if (this.items.some((i) => i.level === level && x < i.x + i.w && x1 > i.x)) return 'Something is in the way';
    if (type === 'stairs' && !this.covers(level + 1, x, x1)) return `Needs ${levelName(level + 1)} above`;
    return null;
  }

  // Adds a plan as a blueprint (built: true for what is there from the start).
  add(plan, built = false) {
    const id = this.data.nextId++;
    const e = plan.kind === 'section'
      ? { id, level: plan.level, x0: plan.x0, x1: plan.x1, built }
      : { id, type: plan.type, level: plan.level, x: plan.x, w: ITEMS[plan.type].w, built };
    (plan.kind === 'section' ? this.sections : this.items).push(e);
    this.revision++;
    return e;
  }
  remove(id) {
    for (const list of [this.sections, this.items]) {
      const i = list.findIndex((e) => e.id === id);
      if (i >= 0) { list.splice(i, 1); this.revision++; return true; }
    }
    return false;
  }

  // What must be built before builders can start on this section or item (text), or null.
  waitsFor(e) {
    if (e.type) {
      if (!this.covers(e.level, e.x, e.x + e.w, true)) return levelName(e.level);
      if (e.type === 'stairs' && !this.covers(e.level + 1, e.x, e.x + e.w, true)) return levelName(e.level + 1);
      return null;
    }
    if (e.level !== 0) {
      const next = e.level > 0 ? e.level - 1 : e.level + 1;
      if (!this.covers(next, e.x0, e.x1, true)) return levelName(next);
    }
    if (this.sections.some((s) => s.level === e.level && s.id < e.id)) {
      const own = this.extent(e.level, true);
      if (!own || (own.x0 !== e.x1 && own.x1 !== e.x0)) return `the rest of ${levelName(e.level)}`;
    }
    return null;
  }

  // Blueprints that would no longer be allowed without the blueprint `id` (floors above it, rooms on it…).
  dependents(id) {
    const t = new Tower({ sections: this.sections.filter((s) => s.built), items: this.items.filter((i) => i.built), nextId: 1 });
    const out = [];
    const planned = [...this.sections, ...this.items].filter((e) => !e.built && e.id !== id).sort((a, b) => a.id - b.id);
    for (const e of planned) {
      if (t.problem({ kind: e.type ? 'item' : 'section', ...e })) out.push(e.id);
      else (e.type ? t.items : t.sections).push(e);
    }
    return out;
  }
}
