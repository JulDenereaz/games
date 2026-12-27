// The construction site: the job queue, the builders and their hoist.
//   job:     { id (of the section or item), cost, work, done }
//   builder: { id, x, level, job, riding, waiting, working, face, swing }
//   hoist:   { x, level, dir, dwell }
import { BUILD, FLOOR, HOIST } from './tuning.js';

// How far along a floor section is: which stage, how much of it, and the cell the crew is at.
// The crew sweeps left to right, then right to left, so nobody walks back empty-handed.
export function sectionStage(section, progress) {
  let p = Math.min(progress, 0.999999), stage = 0;
  while (stage < FLOOR.stages.length - 1 && p >= FLOOR.stages[stage]) p -= FLOOR.stages[stage++];
  const t = Math.min(1, p / FLOOR.stages[stage]), w = section.x1 - section.x0, dir = stage % 2 ? -1 : 1;
  return { stage, t, dir, front: dir > 0 ? section.x0 + t * w : section.x1 - t * w };
}

const approach = (v, to, step) => (Math.abs(to - v) <= step ? to : v + Math.sign(to - v) * step);

export class Site {
  constructor(sim) { this.sim = sim; this.dirty = true; }
  get jobs() { return this.sim.state.jobs; }
  get builders() { return this.sim.state.builders; }
  get hoist() { return this.sim.state.hoist; }
  get tower() { return this.sim.tower; }

  hoistX() { return this.tower.bounds().x1 + HOIST.gap; }
  job(id) { return this.jobs.find((j) => j.id === id) || null; }
  progress(job) { return job.work ? Math.min(1, job.done / job.work) : 1; }
  crewOf(job) { return this.builders.filter((b) => b.job === job.id); }

  addBuilder() {
    const s = this.sim.state;
    s.builders.push({ id: s.nextBuilder++, x: this.hoist.x + 3, level: 0, job: null, riding: false, waiting: false, working: false, face: -1, swing: 0 });
    this.dirty = true;
  }

  // One builder fewer, an idle one if there is any.
  removeBuilder() {
    const idle = this.builders.findLastIndex((b) => !b.job);
    this.builders.splice(idle < 0 ? this.builders.length - 1 : idle, 1);
    this.dirty = true;
  }

  add(entity, cost, work) { this.jobs.push({ id: entity.id, cost, work, done: 0 }); this.dirty = true; }
  drop(id) {
    const i = this.jobs.findIndex((j) => j.id === id);
    if (i >= 0) this.jobs.splice(i, 1);
    this.dirty = true;
  }
  // Move a job to another place in the queue.
  move(id, to) {
    const i = this.jobs.findIndex((j) => j.id === id);
    if (i < 0) return;
    const [j] = this.jobs.splice(i, 1);
    this.jobs.splice(Math.max(0, Math.min(this.jobs.length, to)), 0, j);
    this.dirty = true;
  }
  refund(job) {
    return job.done > 0 ? Math.round(job.cost * (1 - this.progress(job)) * BUILD.refund) : job.cost;
  }

  // Hand out the jobs from the top of the queue: one builder each, then whoever is left helps out,
  // again from the top. Builders already on a chosen job stay on it.
  assign() {
    this.dirty = false;
    const ready = this.jobs.map((j) => ({ id: j.id, e: this.tower.find(j.id) })).filter(({ e }) => !this.tower.waitsFor(e));
    const slots = new Map();
    let left = this.builders.length;
    for (let n = 1; n <= FLOOR.crew; n++) for (const { id, e } of ready) {
      if (left && n <= (e.type ? BUILD.itemCrew : FLOOR.crew)) { slots.set(id, n); left--; }
    }
    const free = [];
    for (const b of this.builders) {
      const n = slots.get(b.job);
      if (n) slots.set(b.job, n - 1);
      else { b.job = null; free.push(b); }
    }
    for (const [id, n] of slots) for (let i = 0; i < n; i++) free.shift().job = id;
  }

  // Where a builder should be now.
  goal(b, index) {
    const job = b.job && this.job(b.job);
    if (!job) return { level: 0, x: this.hoist.x + 2.6 + (index % 6) * 0.8 };
    const e = this.tower.find(job.id), p = this.progress(job);
    const x0 = e.type ? e.x : e.x0, x1 = e.type ? e.x + e.w : e.x1;
    const front = e.type ? x0 + p * e.w : sectionStage(e, p).front;
    const crew = this.crewOf(job), k = crew.indexOf(b);
    const off = (k - (crew.length - 1) / 2) * BUILD.spacing;
    return { level: e.level, x: Math.max(x0 + 0.4, Math.min(x1 - 0.4, front + off)) };
  }

  step(dt) {
    if (this.dirty) this.assign();
    this.hoist.x = approach(this.hoist.x, this.hoistX(), HOIST.slide * dt);
    const goals = this.builders.map((b, i) => this.goal(b, i));
    this.builders.forEach((b, i) => this.stepBuilder(b, goals[i], dt));
    this.stepHoist(goals, dt);

    for (const job of [...this.jobs]) {
      const n = this.builders.filter((b) => b.job === job.id && b.working).length;
      if (!n) continue;
      job.done += dt * BUILD.crewRate[Math.min(n, BUILD.crewRate.length - 1)];
      if (job.done >= job.work) this.finish(job);
    }
  }

  stepBuilder(b, goal, dt) {
    b.working = false;
    if (b.riding) { b.x = this.hoist.x; return; }
    const away = b.level !== goal.level;
    const tx = away ? this.hoist.x : goal.x;
    if (b.waiting && away) b.x = tx;
    const d = tx - b.x;
    b.walking = Math.abs(d) > 0.05;
    if (b.walking) { b.face = Math.sign(d); b.x = approach(b.x, tx, BUILD.walk * dt); }
    b.waiting = away && Math.abs(b.x - tx) < 0.05;
    if (!away && b.job && Math.abs(goal.x - b.x) < BUILD.reach) {
      b.working = true;
      b.swing += dt;
      if (b.swing >= BUILD.swing) {
        b.swing -= BUILD.swing;
        const e = this.tower.find(b.job);
        const stage = e.type ? 'item' : sectionStage(e, this.progress(this.job(b.job))).stage;
        this.sim.emit('hammer', { x: b.x + b.face * 0.3, level: b.level, stage });
      }
    }
  }

  stepHoist(goals, dt) {
    const h = this.hoist;
    if (h.dwell > 0) { h.dwell -= dt; return; }
    const riders = this.builders.filter((b) => b.riding);
    // let people off and on here
    let moved = false;
    this.builders.forEach((b, i) => {
      if (b.riding && goals[i].level === h.level) { b.riding = false; b.level = h.level; moved = true; }
    });
    let inside = this.builders.filter((b) => b.riding).length;
    for (const b of this.builders) {
      if (b.waiting && b.level === h.level && inside < HOIST.capacity) { b.riding = true; b.waiting = false; inside++; moved = true; }
    }
    if (moved) { h.dwell = HOIST.dwell; return; }
    // on to the next stop, first in the direction it was already going
    const stops = [];
    this.builders.forEach((b, i) => {
      if (b.riding) stops.push(goals[i].level);
      else if (b.waiting && riders.length < HOIST.capacity) stops.push(b.level);
    });
    if (!stops.length) return;
    if (!stops.some((s) => (s - h.level) * h.dir > 0)) h.dir = -h.dir;
    const ahead = stops.filter((s) => (s - h.level) * h.dir > 0);
    if (!ahead.length) return;
    const next = h.dir > 0 ? Math.min(...ahead) : Math.max(...ahead);
    h.level = approach(h.level, next, HOIST.speed * dt);
    for (const b of this.builders) if (b.riding) b.level = h.level;
  }

  finish(job) {
    const e = this.tower.find(job.id);
    e.built = true;
    this.tower.revision++;
    this.drop(job.id);
    this.sim.onBuilt(e);
  }

  // One line on what is happening with a job, for the queue panel.
  status(job) {
    const wait = this.tower.waitsFor(this.tower.find(job.id));
    if (wait) return `Waits for ${wait}`;
    const crew = this.crewOf(job);
    if (!crew.length) return 'Waits for a builder';
    if (!crew.some((b) => b.working) && !job.done) return 'Crew on the way';
    return `${crew.length} builder${crew.length > 1 ? 's' : ''}`;
  }
}

