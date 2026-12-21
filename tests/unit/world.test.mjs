import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../site/games/underpurr/js/world.js';
import { findSpawn, surfaceY } from '../../site/games/underpurr/js/worldgen.js';
import { B, BLOCKS } from '../../site/games/underpurr/js/blocks.js';

test('the same seed always makes the same world', () => {
  const a = new World(42), b = new World(42), c = new World(43);
  let same = true, differs = false;
  for (let x = -40; x < 40; x++) for (let y = 60; y < 140; y++) {
    if (a.get(x, y) !== b.get(x, y)) same = false;
    if (a.get(x, y) !== c.get(x, y)) differs = true;
  }
  assert.ok(same, 'same seed, same tiles');
  assert.ok(differs, 'another seed gives another world');
});

test('the spawn point is open air standing on solid ground', () => {
  for (const seed of [1, 7, 99, 123456]) {
    const w = new World(seed), s = findSpawn(seed);
    assert.equal(w.get(s.tx, s.ty), B.AIR, `seed ${seed}: spawn tile is air`);
    assert.ok(BLOCKS[w.get(s.tx, s.ty + 1)].solid, `seed ${seed}: ground under the spawn`);
    assert.ok(Math.abs(s.ty - surfaceY(s.tx, seed)) < 4, `seed ${seed}: spawn is near the surface`);
  }
});

test('edits are kept, and a world rebuilt from them matches', () => {
  const w = new World(5);
  w.set(3, 80, B.PLANKS);
  w.set(-70, 90, B.AIR);
  const again = new World(5, w.serializeEdits());
  assert.equal(again.get(3, 80), B.PLANKS);
  assert.equal(again.get(-70, 90), B.AIR);
});

test('only this player\'s own changes go into the multiplayer outbox', () => {
  const w = new World(5);
  w.outbox = [];
  w.set(1, 80, B.DIRT);
  w.set(2, 80, B.STONE, true);       // a change from another player
  assert.deepEqual(w.outbox, [[1, 80, B.DIRT]]);
  assert.equal(w.get(2, 80), B.STONE);
});

test('outside the world: air above, bedrock below', () => {
  const w = new World(1);
  assert.equal(w.get(0, -5), B.AIR);
  assert.equal(w.get(0, 100000), B.BEDROCK);
});
