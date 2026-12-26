import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, aimSection } from '../../site/games/floorbyfloor/js/sim.js';

const floor = (level, x0 = 12, x1 = 28) => ({ kind: 'section', level, x0, x1 });
const item = (type, level, x) => ({ kind: 'item', type, level, x });

test('a floor needs a floor of at least its width underneath', () => {
  const { tower: t } = new Sim();
  assert.equal(t.problem(floor(1)), null);
  assert.match(t.problem(floor(1, 11, 28)), /underneath/);
  assert.match(t.problem(floor(2)), /underneath/);
  assert.match(t.problem(floor(1, 12, 14)), /At least/);
  assert.equal(t.problem(floor(-1, 14, 20)), null);
  assert.match(t.problem(floor(-1, 8, 20)), /stay under/);
});

test('floors can be planned on blueprints, and widened only side by side', () => {
  const { tower: t } = new Sim();
  t.add(floor(1, 12, 20));
  assert.equal(t.problem(floor(2, 12, 20)), null);
  assert.match(t.problem(floor(1, 18, 24)), /already/);
  assert.match(t.problem(floor(1, 22, 24)), /touch/);
  assert.equal(t.problem(floor(1, 20, 21)), null);
  assert.match(t.problem(floor(0, 28, 41)), /lot/);
});

test('rooms need a floor, free cells and the right kind of level', () => {
  const { tower: t } = new Sim();
  assert.match(t.problem(item('cafe', 0, 16)), /in the way/);
  assert.equal(t.problem(item('cafe', 0, 23)), null);
  assert.match(t.problem(item('cafe', 0, 24)), /fit/);
  assert.match(t.problem(item('single', 0, 12)), /upper/);
  assert.match(t.problem(item('single', 1, 12)), /floor here first/);
  assert.match(t.problem(item('stairs', 0, 12)), /above/);
  t.add(floor(1));
  assert.equal(t.problem(item('stairs', 0, 12)), null);
});

test('aiming: a click takes the full width, a drag its own, beside a floor widens it', () => {
  const { tower: t } = new Sim();
  assert.deepEqual(aimSection(t, 9, 20), floor(1));
  assert.deepEqual(aimSection(t, -4, 20), floor(-1));
  assert.deepEqual(aimSection(t, 1, 19, 14), floor(1, 14, 20));
  assert.deepEqual(aimSection(t, 1, 27, 26), floor(1, 24, 28));
  assert.deepEqual(aimSection(t, 0, 30), floor(0, 28, 31));
  assert.deepEqual(aimSection(t, 0, 9), floor(0, 9, 12));
  for (let a = 5; a < 35; a++) for (let b = 5; b < 35; b++) assert.equal(t.problem(aimSection(t, 1, b, a)), null, `${a} to ${b}`);
});
