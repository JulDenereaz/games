import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Critters, noticeDistance } from '../../site/games/underpurr/js/critters.js';
import { Drops } from '../../site/games/underpurr/js/drops.js';
import { Survival } from '../../site/games/underpurr/js/survival.js';
import { Inventory } from '../../site/games/underpurr/js/inventory.js';
import { CAT, SURVIVAL, CRITTERS as C, BIRDS } from '../../site/games/underpurr/js/tuning.js';
import { arena, TS, B } from './helpers.mjs';
import { biomeAt } from '../../site/games/underpurr/js/worldgen.js';

// a cat-like box, as the host sees other players' cats
const fakeCat = (x, y, extra = {}) => ({ x, y, w: CAT.w, h: CAT.h, vx: 0, vy: 0, state: 'move', onGround: true, water: false, pouncingNow: false,
  get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; }, ...extra });

test('a mouse is caught by whichever cat pounces on it', () => {
  const w = arena();
  const cr = new Critters();
  cr.timer = 999;                                              // no spawning
  const m = cr.make('mouse', 20 * TS, 30 * TS - 6, 10, 6, Math.random);
  cr.list.push(m);
  const me = fakeCat(0, 30 * TS - CAT.h), friend = fakeCat(20 * TS - 2, 30 * TS - CAT.h, { pouncingNow: true });
  const caught = cr.update(1 / 60, w, [me, friend], Math.random);
  assert.equal(caught.length, 1);
  assert.equal(caught[0].cat, friend);
  assert.equal(caught[0].m.kind, 'mouse');
  assert.equal(cr.list.length, 0);
});

test('critters far from every cat go away; near any cat they stay', () => {
  const w = arena();
  const cr = new Critters(); cr.timer = 999;
  cr.list.push(cr.make('mouse', 0, 30 * TS - 6, 10, 6, Math.random));
  cr.update(1 / 60, w, [fakeCat(2000 * TS, 0), fakeCat(10, 30 * TS - CAT.h)], Math.random);
  assert.equal(cr.list.length, 1, 'kept: one cat is near');
  cr.update(1 / 60, w, [fakeCat(2000 * TS, 0)], Math.random);
  assert.equal(cr.list.length, 0, 'gone: no cat near');
});

test('an item on the ground goes to the nearest cat', () => {
  const w = arena();
  const d = new Drops();
  d.spawn('fish', 1, 10 * TS, 30 * TS - 4, () => 0.5, { vx: 0, vy: 0, age: 1 });
  const near = fakeCat(10 * TS - 7, 30 * TS - CAT.h), far = fakeCat(10 * TS - 30, 30 * TS - CAT.h);
  const got = [];
  for (let i = 0; i < 60; i++) d.update(1 / 60, w, [far, near], (cat, id, n) => { got.push([cat, id, n]); return 0; });
  assert.equal(got.length, 1);
  assert.equal(got[0][0], near);
  assert.equal(got[0][1], 'fish');
  assert.equal(d.list.length, 0);
});

test('an item that does not fit stays out for a while', () => {
  const w = arena();
  const d = new Drops();
  d.spawn(B.DIRT, 5, 10 * TS, 30 * TS - 4, () => 0.5, { vx: 0, vy: 0, age: 1 });
  const cat = fakeCat(10 * TS - 7, 30 * TS - CAT.h);
  let calls = 0;
  for (let i = 0; i < 60; i++) d.update(1 / 60, w, [cat], () => { calls++; return 2; });
  assert.equal(calls, 1, 'one try, then it waits');
  assert.equal(d.list[0].n, 2);
});

test('wet fur makes the cat hungrier', () => {
  const dry = new Survival(), wet = new Survival();
  for (let i = 0; i < 600; i++) { dry.update(1 / 60, null, false, false, 0); wet.update(1 / 60, null, false, false, 1); }
  const lostDry = SURVIVAL.maxHunger - dry.hunger, lostWet = SURVIVAL.maxHunger - wet.hunger;
  assert.ok(Math.abs(lostWet / lostDry - SURVIVAL.wetMul) < 0.01, `×${(lostWet / lostDry).toFixed(2)}`);
});

test('falls: free up to safeFall, then damage per tile', () => {
  const s = new Survival();
  assert.equal(s.fallDamage(CAT.safeFall), 0);
  assert.ok(s.fallDamage(CAT.safeFall + 5) > 0);
});

test('the satchel stacks items and reports what does not fit', () => {
  const inv = new Inventory();
  assert.equal(inv.add(B.DIRT, 10), 0);
  assert.equal(inv.count(B.DIRT), 10);
  assert.equal(inv.slots.filter(Boolean).length, 1, 'one stack');
  assert.ok(inv.remove(B.DIRT, 4));
  assert.equal(inv.count(B.DIRT), 6);
  assert.equal(inv.remove(B.DIRT, 100), false, 'cannot take more than there is');
  const max = inv.max(B.DIRT);
  assert.equal(inv.add(B.DIRT, max * 40), max * 40 - (max * 36 - 6), 'the rest is returned when full');
});

// tall grass on the floor of an arena, columns a..b
const grassy = (a, b) => (w) => { for (let x = a; x <= b; x++) w.set(x, 29, B.TALL_GRASS); };

test('hidden in tall grass: critters notice a cat only from close by', () => {
  const w = arena({ build: grassy(0, 10) });
  const walking = (x) => fakeCat(x * TS, 30 * TS - CAT.h, { vx: 72 });
  const open = noticeDistance(w, walking(20), C.noticeDist, C.noticeStalk);
  const hidden = noticeDistance(w, walking(5), C.noticeDist, C.noticeStalk);
  const creeping = noticeDistance(w, fakeCat(5 * TS, 30 * TS - CAT.h, { state: 'charge' }), C.noticeDist, C.noticeStalk);
  const running = noticeDistance(w, fakeCat(5 * TS, 30 * TS - CAT.h, { vx: 200 }), C.noticeDist, C.noticeStalk);
  assert.equal(open, C.noticeDist, 'walking in the open: seen from afar');
  assert.ok(hidden < open / 2, `walking in the grass: seen much later (${hidden} < ${open})`);
  assert.ok(creeping < hidden, `crouching in the grass: later still (${creeping})`);
  assert.ok(running > hidden && running < open, `running through it rustles (${running})`);
});

test('a mouse keeps feeding while a cat walks up through the grass, and flees one in the open', () => {
  for (const [grass, flees] of [[true, false], [false, true]]) {
    const w = arena({ build: grass ? grassy(0, 30) : undefined });
    const cr = new Critters(); cr.timer = 999;
    const m = cr.make('mouse', 20 * TS, 30 * TS - 6, 10, 6, () => 0.5);
    m.think = 999; m.dir = 0;
    cr.list.push(m);
    const cat = fakeCat(15 * TS, 30 * TS - CAT.h, { vx: 72 });      // 4 tiles away, walking
    for (let i = 0; i < 30; i++) cr.update(1 / 60, w, [cat], () => 0.5);
    assert.equal(m.flee > 0, flees, grass ? 'did not notice the hidden cat' : 'ran from the cat in the open');
  }
});

// a sparrow pecking on the arena floor at column tx
function groundBird(cr, w, tx) {
  const b = cr.makeBird(w, tx * TS + 4, 30 * TS - 6, 'ground', () => 0.5);
  b.think = 999;
  cr.list.push(b);
  return b;
}

test('a bird pecking on the ground flies off from a cat walking up in the open, not from one in the grass', () => {
  for (const grass of [false, true]) {
    const w = arena({ build: grass ? grassy(0, 30) : undefined });
    const cr = new Critters(); cr.timer = 999;
    const b = groundBird(cr, w, 20);
    const cat = fakeCat(16 * TS, 30 * TS - CAT.h, { vx: 72 });          // 4 tiles away, walking
    let y0 = b.y;
    for (let i = 0; i < 60; i++) cr.update(1 / 60, w, [cat], () => 0.5);
    if (grass) { assert.equal(b.mode, 'ground', 'kept pecking'); assert.equal(b.y, y0); }
    else { assert.equal(b.mode, 'fly', 'took off'); assert.ok(b.y < y0 - TS, 'and flew up'); assert.ok(b.x > 20 * TS, 'away from the cat'); }
  }
});

test('a pounce catches a bird before it can take off', () => {
  const w = arena();
  const cr = new Critters(); cr.timer = 999;
  const b = groundBird(cr, w, 20);
  const cat = fakeCat(20 * TS - 6, 30 * TS - CAT.h - 4, { pouncingNow: true, onGround: false });
  const caught = cr.update(1 / 60, w, [cat], () => 0.5);
  assert.equal(caught.length, 1);
  assert.equal(caught[0].m.kind, 'bird');
});

test('a flying bird keeps above the land and comes down to land somewhere', () => {
  const w = arena({ x0: -10, x1: 200 });
  const cr = new Critters(); cr.timer = 999;
  const b = cr.makeBird(w, 0, 22 * TS, 'fly', Math.random);
  b.dir = 1;
  cr.list.push(b);
  const cat = fakeCat(60 * TS, 200 * TS);                              // deep underground: near enough to keep the bird, out of its sight
  let landed = false;
  for (let i = 0; i < 60 * 30 && !landed; i++) {
    cr.update(1 / 60, w, [cat], Math.random);
    assert.ok(b.y < 30 * TS, 'never in the ground');
    landed = b.mode === 'ground';
  }
  assert.ok(landed, 'landed on the ground');
  assert.equal(b.y, 30 * TS - b.h, 'standing on the floor');
});

test('birds come along with mice and fish', () => {
  const w = arena({ x0: -60, x1: 60 });
  const cr = new Critters();
  const cat = fakeCat(0, 30 * TS - CAT.h);
  for (let i = 0; i < 200; i++) cr.trySpawn(w, [cat], Math.random);
  const birds = cr.list.filter((m) => m.kind === 'bird');
  assert.ok(birds.length > 0 && birds.length <= BIRDS.max, `some birds (${birds.length})`);
  for (const b of birds) assert.equal(b.species, biomeAt(Math.floor(b.x / TS), w.seed) === 'snow' ? 'robin' : 'sparrow', 'robins in the snow, sparrows elsewhere');
});

test('out in the cold the cat gets hungry faster', () => {
  const warm = new Survival(), cold = new Survival();
  for (let i = 0; i < 600; i++) { warm.update(1 / 60, null, false, false, 0, 0); cold.update(1 / 60, null, false, false, 0, 1); }
  const used = (s) => SURVIVAL.maxHunger - s.hunger;
  assert.ok(Math.abs(used(cold) / used(warm) - SURVIVAL.coldMul) < 0.01, `${used(cold).toFixed(3)} vs ${used(warm).toFixed(3)}`);
});
