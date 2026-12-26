import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../../site/games/floorbyfloor/js/sim.js';
import { LIFT, PEOPLE, DAY_LENGTH } from '../../site/games/floorbyfloor/js/tuning.js';

// A finished tower with floors lo … hi and these items: [type, level, x].
function tower(lo, hi, items, seed = 1) {
  const s = new Sim({ seed, cash: 1e6 });
  for (let l = 1; l <= hi; l++) s.tower.add({ kind: 'section', level: l, x0: 12, x1: 28 }, true);
  for (let l = -1; l >= lo; l--) s.tower.add({ kind: 'section', level: l, x0: 12, x1: 28 }, true);
  for (const [type, level, x] of items) s.tower.add({ kind: 'item', type, level, x }, true);
  return s;
}
const stairs = (from, to) => Array.from({ length: to - from }, (_, i) => ['stairs', from + i, 12]);
const shaft = (lo, hi, x = 15) => Array.from({ length: hi - lo + 1 }, (_, i) => ['elevator', lo + i, x]);
const kinds = (legs) => legs.map((l) => l.kind).join();
const run = (s, seconds, each) => { for (let i = 0; i < seconds * 30; i++) { s.step(1 / 30); each?.(); } };
const room = (s, type) => s.tower.items.find((i) => i.type === type);

test('routes: stairs for short ways, the elevator for long ones', () => {
  const s = tower(0, 9, [...stairs(0, 9), ...shaft(0, 9)]);
  assert.equal(kinds(s.routes.find(0, 20, 1, 20)), 'walk,stairs,walk');
  assert.equal(kinds(s.routes.find(0, 20, 8, 20)), 'lift,walk');
  assert.equal(kinds(s.routes.find(0, 14, 0, 26)), 'walk');
});

test('routes: at most four floors on foot, and changing elevators works', () => {
  const s = tower(0, 9, stairs(0, 9));
  assert.ok(s.routes.find(0, 20, 4, 20));
  assert.equal(s.routes.find(0, 20, 5, 20), null);
  assert.equal(s.routes.problem(4), null);
  assert.equal(s.routes.problem(5), 'Too far to walk');
  const two = tower(0, 9, [...shaft(0, 5, 23), ...shaft(5, 9, 25)]);
  assert.equal(kinds(two.routes.find(0, 20, 9, 14)), 'lift,lift,walk');
});

test('the fire rule: a floor without stairs stays closed, even with an elevator', () => {
  const s = tower(-1, 2, [['stairs', 0, 12], ...shaft(-1, 2), ['cafe', 2, 20]]);
  assert.equal(s.routes.problem(1), null);
  assert.equal(s.routes.problem(2), 'No stairs');
  assert.equal(s.routes.problem(-1), 'No stairs');
  run(s, 60);
  assert.equal(s.state.people.length, 0);
  s.tower.add({ kind: 'item', type: 'stairs', level: 1, x: 12 }, true);
  assert.equal(s.routes.problem(2), null);
  run(s, 60);
  assert.ok(s.state.people.length > 0);
});

test('the elevator brings everyone where they want to go, up and down', () => {
  const s = tower(-2, 12, shaft(-2, 12));
  // 30 people on all floors, each to another one
  const trips = Array.from({ length: 30 }, (_, i) => ({ from: (i * 7) % 15 - 2, to: (i * 4 + 5) % 15 - 2 })).filter((t) => t.from !== t.to);
  const all = trips.map((t, i) => {
    const p = { id: 100 + i, look: 0, x: 20, level: t.from, face: 1, state: 'walk', legs: s.routes.find(t.from, 20, t.to, 22).slice(), room: null, wait: 0, car: null, t: 0, slot: 0, angry: true, revision: s.tower.revision };
    s.state.people.push(p);
    return p;
  });
  let most = 0;
  run(s, 200, () => { most = Math.max(most, ...s.state.cars.map((c) => s.elevators.riders(c).length)); });
  assert.equal(s.state.people.length, 0);
  all.forEach((p, i) => assert.equal(p.level, trips[i].to));
  assert.ok(most > 1 && most <= LIFT.capacity, `${most} riders`);
});

test('more cars bring more people to work, and fewer give up', () => {
  const morning = (cars) => {
    const s = tower(0, 12, [...stairs(0, 12), ...shaft(0, 12), ...Array.from({ length: 11 }, (_, i) => ['officeL', i + 2, 18])]);
    s.step(1 / 30);
    for (let i = 1; i < cars; i++) assert.ok(s.addCar(3, 15));
    run(s, 40);
    return { desks: s.state.people.filter((p) => p.state === 'inside').length, gaveUp: s.events.filter((e) => e.type === 'gaveUp').length };
  };
  const one = morning(1), three = morning(3);
  assert.ok(three.desks > one.desks * 1.5 && three.gaveUp < one.gaveUp, JSON.stringify({ one, three }));
});

test('a shaft takes four cars, and costs money for each extra one', () => {
  const s = tower(0, 3, shaft(0, 3));
  s.step(1 / 30);
  assert.equal(s.state.cars.length, 1);
  const cash = s.state.cash;
  while (s.addCar(1, 16));
  assert.equal(s.state.cars.length, LIFT.maxCars);
  assert.equal(s.state.cash, cash - 3 * LIFT.carCost);
  assert.match(s.carProblem(1, 20), /elevator/);
});

test('a whole day: offices fill and empty, hotel guests stay the night, never too many', () => {
  const s = tower(-1, 6, [...stairs(-1, 6), ...shaft(-1, 6), ['officeL', 5, 18], ['double', 6, 18], ['restaurant', -1, 18], ['cafe', 1, 18]]);
  const inside = (type) => s.state.people.filter((p) => p.room === room(s, type).id && p.state === 'inside').length;
  const at = (h) => { while (Math.abs(s.hour - h) > 0.01) s.step(1 / 30); };
  at(12); assert.equal(inside('officeL'), 6);
  at(20); assert.equal(inside('officeL'), 0);
  at(23.5); assert.equal(inside('double'), 2);
  at(3); assert.equal(inside('double'), 2);
  assert.equal(s.state.people.length, 2);
  at(12); assert.equal(inside('double'), 0);
  let most = 0;
  run(s, DAY_LENGTH, () => { most = Math.max(most, inside('cafe')); });
  assert.ok(most > 0 && most <= 3);
});

test('people give up when the elevator takes too long, and walk home', () => {
  const s = tower(0, 12, [...stairs(0, 12), ...shaft(0, 12), ...Array.from({ length: 8 }, (_, i) => ['officeL', i + 5, 18])]);
  run(s, 1);
  s.state.cars[0].dwell = 1e9;                       // out of order
  run(s, 60);
  assert.ok(s.events.some((e) => e.type === 'gaveUp'));
  assert.ok(s.state.people.every((p) => p.wait <= PEOPLE.patience + 0.1));
});

test('tearing down stairs, shafts and rooms never leaves anyone stuck', () => {
  const s = tower(0, 8, [...stairs(0, 8), ...shaft(0, 8), ...[2, 4, 6, 8].map((l) => ['officeL', l, 18])]);
  run(s, 25);
  assert.ok(s.state.people.length > 5);
  for (const i of [...s.tower.items]) { s.demolish(i.id); run(s, 0.7); }
  run(s, PEOPLE.lost + PEOPLE.patience + 40);
  assert.equal(s.state.people.length, 0);
  assert.equal(s.state.cars.length, 0);
});

test('the same seed plays out the same', () => {
  const play = () => { const s = tower(0, 5, [...stairs(0, 5), ...shaft(0, 5), ['officeL', 4, 18], ['cafe', 1, 18]], 7); run(s, 60); return JSON.stringify(s.state); };
  assert.equal(play(), play());
});
