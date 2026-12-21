import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Cat } from '../../site/games/underpurr/js/cat.js';
import { CAT as T, INTERACT } from '../../site/games/underpurr/js/tuning.js';
import { arena, keys, run, standAt, B, TS } from './helpers.mjs';

const FLOOR = 30;

test('walking right: the cat speeds up from a walk to a trot', () => {
  const w = arena();
  const cat = new Cat(0, 0); standAt(cat, 0);
  const speeds = [];
  run(cat, w, keys('right'), 1.2, (c) => { speeds.push(c.vx); });
  assert.ok(Math.abs(speeds[20] - T.walk) < 10, `walks first (${speeds[20]})`);
  assert.ok(speeds.at(-1) > T.walk + 30, `then trots (${speeds.at(-1)})`);
  assert.ok(cat.onGround);
});

test('a one-block step: front paws first, close to the edge, no bump above the ledge', () => {
  const w = arena({ build: (w) => { for (let x = 6; x <= 40; x++) w.set(x, FLOOR - 1, B.DIRT); } });
  const cat = new Cat(0, 0); standAt(cat, 1);
  const ledgeTop = (FLOOR - 1) * TS - cat.h;           // the cat's y once standing on the step
  const wallX = 6 * TS - cat.w;                         // its x when touching the step
  let start = null, minY = Infinity, anims = new Set();
  run(cat, w, keys('right'), 2, (c) => {
    if (c.state === 'hop') { if (start === null) start = c.hop.x0; minY = Math.min(minY, c.y); anims.add(c.anim); }
  });
  assert.notEqual(start, null, 'the cat stepped up');
  assert.ok(wallX - start <= T.hopAheadMax + 1, `starts close to the edge (${(wallX - start).toFixed(1)} px away)`);
  assert.ok(minY >= ledgeTop - T.hopApex - 0.01, `never rises above the ledge (${(ledgeTop - minY).toFixed(2)} px over)`);
  assert.ok(anims.has('stepup0') && anims.has('stepup1'), `rears, then pulls the back legs up (${[...anims]})`);
  assert.equal(cat.y, ledgeTop, 'ends standing on the step');
  assert.ok(cat.x > 6 * TS, 'and walks on');
});

test('a two-block wall is not stepped up', () => {
  const w = arena({ build: (w) => { for (let x = 6; x <= 40; x++) { w.set(x, FLOOR - 1, B.STONE); w.set(x, FLOOR - 2, B.STONE); } } });
  const cat = new Cat(0, 0); standAt(cat, 1);
  run(cat, w, keys('right'), 1.5, (c) => assert.notEqual(c.state, 'hop'));
  assert.equal(cat.y, FLOOR * TS - cat.h);
});

// a pond: water in columns 8..30, three blocks deep
const pond = (w) => { for (let x = 8; x <= 30; x++) for (let y = FLOOR; y < FLOOR + 3; y++) w.set(x, y, B.WATER); for (let x = 8; x <= 30; x++) w.set(x, FLOOR + 3, B.DIRT); };

test('leaping into water glides on: no sudden stop, a splash, wet fur', () => {
  const w = arena({ build: pond });
  for (let x = -10; x <= 40; x++) w.set(x, FLOOR + 3, B.DIRT);
  const cat = new Cat(6 * TS, (FLOOR - 3) * TS);
  cat.vx = 260; cat.vy = -100; cat.pouncing = true;
  const inp = keys();
  let entered = null, splash = null;
  run(cat, w, inp, 3, (c, i) => {
    if (c.events.some((e) => e.type === 'splash')) splash = c.events.find((e) => e.type === 'splash');
    if (c.water && entered === null) entered = { i, vx: c.vx };
    if (entered && i === entered.i + 6) entered.after = c.vx;     // 0.1 s later
  });
  assert.ok(entered, 'fell into the pond');
  assert.ok(splash && splash.vy > 100, 'a splash event with the fall speed');
  assert.ok(entered.vx > 260 * T.waterEntryKeep - 20, `the splash takes only part of the speed (${entered.vx.toFixed(0)})`);
  assert.ok(entered.after > 0.4 * entered.vx, `still gliding 0.1 s later (${entered.vx.toFixed(0)} → ${entered.after.toFixed(0)})`);
  assert.equal(cat.wet, 1);
  assert.ok(Math.abs(cat.vx) < 1, `floats still in the end, with no key held (${cat.vx.toFixed(0)})`);
});

test('the water brakes a leap: a short glide, not a long drift', () => {
  const w = arena({ build: (w) => { for (let x = 8; x <= 60; x++) { for (let y = FLOOR; y < FLOOR + 3; y++) w.set(x, y, B.WATER); w.set(x, FLOOR + 3, B.DIRT); } } });
  for (const [held, maxTiles] of [[[], 2.5], [['right'], 4]]) {
    const cat = new Cat(6 * TS, (FLOOR - 3) * TS);
    cat.vx = 260; cat.vy = -100; cat.pouncing = true;
    let x0 = null, at = null;
    run(cat, w, keys(...held), 2, (c, i) => {
      if (c.water && x0 === null) x0 = { x: c.x, i };
      if (x0 && i === x0.i + 36) at = { x: c.x, vx: c.vx };   // 0.6 s in the water
    });
    const drift = (at.x - x0.x) / TS;
    assert.ok(drift < maxTiles, `${held.join() || 'no key'}: drifted ${drift.toFixed(1)} tiles in 0.6 s`);
    if (held.length) assert.ok(Math.abs(at.vx - T.trot * 0.55) < 10, `then paddles on (${at.vx.toFixed(0)})`);
  }
});

test('floating still in water: the cat settles, no bobbing up and down', () => {
  const w = arena({ build: pond });
  for (let x = -10; x <= 40; x++) w.set(x, FLOOR + 3, B.DIRT);
  const cat = new Cat(20 * TS, (FLOOR + 1) * TS);           // let go under the surface
  const ys = [];
  run(cat, w, keys(), 4, (c, i) => { if (i >= 180) ys.push(c.y); });
  assert.ok(cat.water, 'still in the water');
  const spread = Math.max(...ys) - Math.min(...ys);
  assert.ok(spread < 0.05, `floats steadily (moves ${spread.toFixed(2)} px)`);
  assert.ok(!cat.water || cat.cy - FLOOR * TS < 8, `with the head above the surface (${(cat.cy - FLOOR * TS).toFixed(1)})`);
});

test('in water the cat paddles or treads water, never walks or sits', () => {
  const w = arena({ build: pond });
  for (let x = -10; x <= 40; x++) w.set(x, FLOOR + 3, B.DIRT);
  const cat = new Cat(12 * TS, (FLOOR + 1) * TS);
  const still = new Set(), moving = new Set();
  run(cat, w, keys(), 8, (c, i) => { if (i > 60) still.add(c.anim.replace(/\d+$/, '')); });
  run(cat, w, keys('right'), 1, (c, i) => { if (i > 10) moving.add(c.anim.replace(/\d+$/, '')); });
  assert.deepEqual([...still], ['tread'], `still: ${[...still]}`);
  assert.deepEqual([...moving], ['swim'], `moving: ${[...moving]}`);
});

test('a soaked cat standing still shakes the water off', () => {
  const w = arena();
  const cat = new Cat(0, 0); standAt(cat, 3);
  cat.wet = 1;
  const states = [];
  run(cat, w, keys(), 2, (c) => { states.push(c.state); });
  assert.ok(states.includes('shake'), 'shook itself');
  assert.equal(cat.state, 'move');
  assert.ok(cat.wet <= T.shakeKeep + 0.05 && cat.wet > 0, `mostly dry (${cat.wet.toFixed(2)})`);
});

test('wet fur dries on its own over dryTime', () => {
  const w = arena();
  const cat = new Cat(0, 0); standAt(cat, 3);
  cat.wet = 0.4;                                            // below the shake threshold
  run(cat, w, keys(), 4);
  assert.ok(Math.abs(cat.wet - (0.4 - 4 / T.dryTime)) < 0.01);
});

test('a nuzzle lasts nuzzleTime and ends with a "nuzzled" event; moving stops it', () => {
  const w = arena();
  const cat = new Cat(0, 0); standAt(cat, 3);
  run(cat, w, keys(), 0.1);
  cat.startBusy('nuzzle', cat.cx, 1, INTERACT.nuzzleTime);
  let done = false;
  run(cat, w, keys(), INTERACT.nuzzleTime + 0.1, (c) => { if (c.events.some((e) => e.type === 'nuzzled')) done = true; });
  assert.ok(done);
  cat.startBusy('nuzzle', cat.cx, 1, INTERACT.nuzzleTime);
  run(cat, w, keys('left'), 0.05);
  assert.equal(cat.state, 'move', 'a movement key stops it');
});

test('falls under 10 blocks are free, longer ones are reported', () => {
  const w = arena({ floor: 60 });
  const cat = new Cat(3 * TS, 40 * TS);
  let land = null;
  run(cat, w, keys(), 3, (c) => { const e = c.events.find((e) => e.type === 'land'); if (e) land = e; });
  assert.ok(land && land.fall > 18 && land.fall < 21, `fell about 20 tiles (${land?.fall})`);
});
