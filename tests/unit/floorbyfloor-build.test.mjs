import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../../site/games/floorbyfloor/js/sim.js';
import { BUILD } from '../../site/games/floorbyfloor/js/tuning.js';

const floor = (level, x0 = 12, x1 = 28) => ({ kind: 'section', level, x0, x1 });
const item = (type, level, x) => ({ kind: 'item', type, level, x });
// Run until fn() is true; returns the seconds it took.
function until(sim, fn, max = 600) {
  let t = 0;
  while (!fn()) { sim.step(1 / 30); t += 1 / 30; assert.ok(t < max, 'took too long'); }
  return t;
}

test('builders ride up and finish a floor, also below ground', () => {
  for (const level of [1, -1]) {
    const s = new Sim();
    const e = s.place(floor(level));
    until(s, () => e.built, 60);
    assert.equal(s.state.jobs.length, 0);
    assert.ok(s.events.some((x) => x.type === 'floorDone'));
    until(s, () => s.state.builders.every((b) => b.level === 0 && !b.riding && !b.walking), 30);
  }
});

test('things queued ahead wait for the floor they stand on, whatever the order', () => {
  const s = new Sim();
  const f1 = s.place(floor(1)), f2 = s.place(floor(2)), stairs = s.place(item('stairs', 1, 12)), cafe = s.place(item('cafe', 1, 20));
  s.site.move(cafe.id, 0); s.site.move(f2.id, 0);
  assert.match(s.site.status(s.site.job(stairs.id)), /Waits for floor 1/);
  until(s, () => f1.built);
  assert.ok(!f2.built && !cafe.built && !stairs.built);
  until(s, () => f2.built);
  until(s, () => stairs.built && cafe.built);
});

test('builders follow the order of the queue', () => {
  const s = new Sim({ cash: 1e6 });
  until(s, () => !s.place(floor(1)) , 1);
  until(s, () => !s.state.jobs.length);
  const a = s.place(item('officeL', 1, 12)), b = s.place(item('single', 1, 22));
  s.site.move(b.id, 0);
  until(s, () => a.built || b.built);
  assert.ok(b.built && !a.built);
});

test('each builder takes the next job that is ready, and spare builders help from the top', () => {
  const s = new Sim({ cash: 1e6 });
  s.hire();
  const crew = (e) => s.state.builders.filter((b) => b.job === e.id).length;
  const f = s.place(floor(1)), waiting = s.place(item('officeS', 1, 12));
  s.step(1 / 30);
  assert.deepEqual([crew(f), crew(waiting)], [3, 0]);          // nothing else to do: all on the floor
  const dig = s.place(floor(-1));
  s.step(1 / 30);
  assert.deepEqual([crew(f), crew(dig)], [2, 1]);
  const cafe = s.place(item('cafe', 0, 23));
  s.step(1 / 30);
  assert.deepEqual([crew(f), crew(dig), crew(cafe)], [1, 1, 1]);
  s.site.move(cafe.id, 0); s.site.move(dig.id, 0);
  until(s, () => cafe.built);
  s.step(1 / 30);
  assert.deepEqual([crew(dig), crew(f)], [2, 1]);              // the free one helps with the first job
});

test('more builders are faster, but share the work less well', () => {
  const time = (hires) => {
    const s = new Sim({ cash: 1e6 });
    for (let i = 0; i < hires; i++) assert.ok(s.hire());
    const e = s.place(floor(1));
    return until(s, () => e.built);
  };
  const two = time(0), four = time(2);
  assert.ok(four < two && four > two / 2, `${two} then ${four}`);
});

test('cancelling gives everything back before work starts, and takes what stood on it', () => {
  const s = new Sim(), cash = s.state.cash;
  const f1 = s.place(floor(1));
  s.place(floor(2)); s.place(item('stairs', 1, 12)); s.place(item('cafe', 0, 23));
  s.cancel(f1.id);
  assert.equal(s.state.jobs.length, 1);
  assert.equal(s.state.cash, cash - 6500);
  assert.equal(s.tower.items.length, 2);
});

test('cancelling later gives part of it back, and the crew goes on to the next job', () => {
  const s = new Sim(), cash = s.state.cash;
  const f = s.place(floor(1)), cafe = s.place(item('cafe', 0, 23));
  until(s, () => s.site.job(f.id).done > 5);
  const spent = s.tower.cost(floor(1)), back = s.cancel(f.id);
  assert.ok(back > 0 && back < spent * BUILD.refund);
  until(s, () => cafe.built);
  assert.equal(s.state.cash, cash - spent + back - 6500);
});

test('you cannot spend money you do not have', () => {
  const s = new Sim({ cash: 100 });
  assert.equal(s.problem(floor(1)), 'Not enough money');
  assert.equal(s.place(floor(1)), null);
  assert.equal(s.hire(), false);
  assert.equal(s.state.cash, 100);
});

test('every fifth floor pays a bonus once', () => {
  const s = new Sim({ cash: 1e6 });
  for (let l = 1; l <= 5; l++) s.place(floor(l, 12, 20));
  const before = s.state.cash;
  until(s, () => !s.state.jobs.length);
  assert.equal(s.state.cash, before + BUILD.milestoneBonus);
  s.place(floor(1, 20, 22));
  until(s, () => !s.state.jobs.length);
  assert.equal(s.events.filter((e) => e.type === 'milestone').length, 1);
});

test('a tall busy site with a full crew never gets stuck', () => {
  const s = new Sim({ cash: 1e7 });
  for (let i = 0; i < 10; i++) s.hire();
  for (let l = 1; l <= 25; l++) { s.place(floor(l)); s.place(item('officeS', l, 14)); s.place(item('elevator', l, 20)); }
  for (let l = -1; l >= -3; l--) { s.place(floor(l)); s.place(item('housekeeping', l, 14)); }
  s.place(floor(0, 28, 34));
  until(s, () => !s.state.jobs.length, 3000);
});

test('demolishing clears a room but never the entrance', () => {
  const s = new Sim();
  const cafe = s.place(item('cafe', 0, 23));
  assert.equal(s.demolish(cafe.id), false);
  until(s, () => cafe.built);
  assert.equal(s.demolish(cafe.id), true);
  assert.equal(s.demolish(s.tower.items[0].id), false);
});
