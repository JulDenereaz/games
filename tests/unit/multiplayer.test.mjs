import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packCat, RemoteCat, NetCritters, NetDrops } from '../../site/games/underpurr/js/multiplayer.js';
import { NET } from '../../site/games/underpurr/js/tuning.js';

const cat = { x: 10.04, y: 20, vx: 33.3, vy: -4.6, face: -1, anim: 'walk2', state: 'move', offY: 0, pouncingNow: true, onGround: true, water: false, wet: 0.5 };

test('a cat is packed small and read back the same', () => {
  const c = packCat(cat);
  assert.deepEqual(c, [10, 20, 33, -5, -1, 'walk2', 'move', 0, 3, 0.5]);
  const r = new RemoteCat(1, 'Luna', 'black');
  r.push(c, 1000);
  assert.equal(r.x, 10); assert.equal(r.face, -1); assert.equal(r.anim, 'walk2'); assert.equal(r.wet, 0.5);
  assert.ok(r.pouncingNow && r.onGround && !r.water);
  assert.equal(r.cx, 10 + r.w / 2);
});

test('other cats are drawn smoothly, a little in the past', () => {
  const r = new RemoteCat(1, 'Luna', 'black');
  r.push(packCat({ ...cat, x: 0 }), 1000);
  r.push(packCat({ ...cat, x: 10 }), 1050);
  const d = NET.interpDelay * 1000;
  assert.equal(r.view(1000 + d).x, 0);
  assert.equal(r.view(1025 + d).x, 5, 'halfway between two updates');
  assert.equal(r.view(5000).x, 10, 'holds the last position');
});

test('a respawn far away is not slid across the world', () => {
  const r = new RemoteCat(1, 'Luna', 'black');
  r.push(packCat({ ...cat, x: 0 }), 1000);
  r.push(packCat({ ...cat, x: 900 }), 1050);
  assert.equal(r.view(1025 + NET.interpDelay * 1000).x, 900);
});

test('a guest swipe and a dropped item are sent to the host', () => {
  const sent = [];
  const net = { send: (m) => sent.push(m) };
  new NetCritters(net).hitAt(1.234, 5, 9);
  new NetDrops(net).spawn('fish', 1, 10, 20, Math.random, { vx: 90 });
  assert.deepEqual(sent, [{ t: 'swipe', x: 1.2, y: 5, r: 9 }, { t: 'drop', id: 'fish', n: 1, x: 10, y: 20, o: { vx: 90 } }]);
});

test('guest critters follow the host\'s snapshots', () => {
  const c = new NetCritters({ send() {} });
  c.sync([[1, 'mouse', 0, 0, 10, 6, 'mouse0R']]);
  c.sync([[1, 'mouse', 8, 0, 10, 6, 'mouse1R']]);
  for (let i = 0; i < 30; i++) c.update(1 / 60);
  assert.ok(Math.abs(c.list[0].x - 8) < 0.1);
  assert.equal(c.sprite(c.list[0]), 'mouse1R');
  c.sync([]);
  assert.equal(c.list.length, 0);
});
