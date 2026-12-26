// The touch stick and the Paw button's direction (the rest needs a browser: tests/e2e/touch.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stickActions, pawDir } from '../../site/games/underpurr/js/touch.js';

const R = 50;
const held = (dx, dy) => [...stickActions(dx, dy, R)].sort();

test('the stick: nothing near the centre, a direction further out, running past the ring', () => {
  assert.deepEqual(held(5, -5), []);
  assert.deepEqual(held(30, 0), ['right']);
  assert.deepEqual(held(-30, 0), ['left']);
  assert.deepEqual(held(-80, 0), ['left', 'run']);
});

test('the stick: up and down need a clear push, diagonals hold both', () => {
  assert.deepEqual(held(40, -12), ['right'], 'a sloppy sideways push does not climb');
  assert.deepEqual(held(3, -40), ['up']);
  assert.deepEqual(held(0, 90), ['down'], 'straight down never runs');
  assert.deepEqual(held(30, -30), ['right', 'up']);
});

test('the paw reaches where the stick points, or ahead of the cat', () => {
  assert.deepEqual(pawDir(new Set(), -1), { x: -1, y: 0 });
  assert.deepEqual(pawDir(new Set(['down']), 1), { x: 0, y: 1 });
  assert.deepEqual(pawDir(new Set(['left', 'up']), 1), { x: -1, y: -1 });
});
