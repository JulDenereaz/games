import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../site/games/underpurr/js/world.js';
import { findSpawn, surfaceY, biomeAt } from '../../site/games/underpurr/js/worldgen.js';
import { WATER_Y } from '../../site/games/underpurr/js/tuning.js';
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
    assert.ok(!BLOCKS[w.get(s.tx, s.ty)].solid && w.get(s.tx, s.ty) !== B.WATER, `seed ${seed}: spawn tile is open (air or grass)`);
    assert.ok(['forest', 'meadow'].includes(biomeAt(s.tx, seed)), `seed ${seed}: starts in a forest or meadow`);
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

// the surface block of column x (the first solid one from the top) and what grows on it
function column(w, x) {
  let y = 40;
  while (!BLOCKS[w.get(x, y)].solid) y++;
  return { y, top: w.get(x, y), above: w.get(x, y - 1) };
}

test('biomes: forest, meadow, snowy hills and marsh, each with its own ground and plants', () => {
  for (const seed of [1, 42, 777]) {
    const w = new World(seed), seen = {};
    for (let x = -4000; x < 4000; x += 3) {
      const b = biomeAt(x, seed);
      if (biomeAt(x - 40, seed) !== b || biomeAt(x + 40, seed) !== b) continue;    // well inside a biome
      const c = column(w, x), s = (seen[b] ||= { n: 0, snow: 0, plants: 0, water: 0, deep: 0 });
      s.n++;
      if (c.top === B.SNOW) s.snow++;
      if (BLOCKS[c.above].plant) s.plants++;
      if (c.above === B.WATER) { s.water++; if (c.y - WATER_Y > 3) s.deep++; }
    }
    for (const b of ['forest', 'meadow', 'snow', 'marsh']) assert.ok(seen[b]?.n > 20, `seed ${seed}: there is ${b}`);
    const share = (b, k) => seen[b][k] / seen[b].n;
    assert.ok(share('snow', 'snow') > 0.8, `seed ${seed}: snow lies on the snowy hills`);
    assert.ok(share('meadow', 'plants') > 0.5, `seed ${seed}: meadows are full of tall grass and flowers`);
    assert.ok(share('forest', 'plants') > 0.05 && share('forest', 'plants') < 0.5, `seed ${seed}: patches of tall grass in the forest`);
    assert.ok(share('marsh', 'water') > 0.2, `seed ${seed}: the marsh has ponds (${share('marsh', 'water').toFixed(2)})`);
    assert.ok(seen.marsh.deep / Math.max(1, seen.marsh.water) < 0.2, `seed ${seed}: marsh ponds are shallow`);
    assert.equal(seen.snow.plants, 0, 'nothing grows through the snow');
  }
});

test('plants always stand on solid ground', () => {
  const w = new World(3);
  let plants = 0;
  for (let x = -600; x < 600; x++) for (let y = 50; y < 130; y++) {
    if (!BLOCKS[w.get(x, y)].plant) continue;
    plants++;
    assert.ok(BLOCKS[w.get(x, y + 1)].solid, `plant at ${x},${y} has ground under it`);
  }
  assert.ok(plants > 100, `plenty of plants (${plants})`);
});
