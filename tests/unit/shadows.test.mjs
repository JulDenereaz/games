import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadeMap, lightAt } from '../../site/games/underpurr/js/shadows.js';
import { TS } from '../../site/games/underpurr/js/tuning.js';
import { B } from '../../site/games/underpurr/js/blocks.js';

// Flat ground from row 20 down, with a stone block floating at (10, 14).
const world = { get: (tx, ty) => (ty >= 20 ? B.DIRT : tx === 10 && ty === 14 ? B.STONE : B.AIR) };
const CELL = 2, W = (30 * TS) / CELL, H = (30 * TS) / CELL;
const map = (angle) => shadeMap(world, 0, 0, W, H, CELL, angle, new Float32Array(W * H));
// the shade on the ground's surface (just under row 20) below world pixel x
const groundShade = (m, px) => m[((20 * TS + 1) / CELL | 0) * W + (px / CELL | 0)];

test('the sun at noon casts a shadow straight down, and the open ground is lit', () => {
  const m = map(Math.PI / 2);
  assert.ok(groundShade(m, 10.5 * TS) > 0.5, 'shade under the block');
  assert.ok(groundShade(m, 4 * TS) < 0.01, 'lit in the open');
  assert.ok(groundShade(m, 16 * TS) < 0.01, 'lit in the open');
});

test('a low morning sun casts the shadow away from it, to the right', () => {
  const m = map(Math.PI * 0.8);                          // the sun up on the left
  assert.ok(groundShade(m, 10.5 * TS) < 0.05, 'no longer under the block');
  // the shadow lands about (5.5 rows down, block middle to ground) × cot(36°) to the right
  const off = ((5.5 * TS) * Math.cos(Math.PI * 0.2)) / Math.sin(Math.PI * 0.2);
  assert.ok(groundShade(m, 10.5 * TS + off) > 0.3, 'shade to the right');
});

test('only the skin of the ground takes the shade, the earth below keeps its colour', () => {
  const m = map(Math.PI / 2);
  const deep = m[((24 * TS) / CELL | 0) * W + ((10.5 * TS) / CELL | 0)];
  assert.equal(deep, 0);
});

test('shadows come from the sun by day and the moon by night, and fade near the horizon', () => {
  const morning = lightAt(0.08), noon = lightAt(0.265), dawn = lightAt(0.001), night = lightAt(0.765);
  assert.ok(morning.angle > Math.PI / 2, 'morning light from the left');
  assert.ok(Math.abs(noon.angle - Math.PI / 2) < 0.05, 'noon light from above');
  assert.ok(dawn.strength < 0.05 && noon.strength > night.strength && night.strength > 0);
  assert.ok(lightAt(0.45).angle < Math.PI / 2, 'evening light from the right');
});
