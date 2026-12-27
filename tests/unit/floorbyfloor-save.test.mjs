import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../../site/games/floorbyfloor/js/sim.js';
import { pack, unpack, latest } from '../../site/games/floorbyfloor/js/save.js';

const run = (s, seconds) => { for (let i = 0; i < seconds * 30; i++) { s.step(1 / 30); s.events.length = 0; } };
// A tower in full swing: people everywhere, builders at work, a loan running.
function busy() {
  const s = new Sim({ seed: 5, cash: 1e6 });
  const add = (type, level, x) => s.tower.add({ kind: 'item', type, level, x }, true);
  for (let l = 1; l <= 8; l++) s.tower.add({ kind: 'section', level: l, x0: 12, x1: 28 }, true);
  for (let l = 0; l <= 8; l++) { if (l < 8) add('stairs', l, 12); add('elevator', l, 15); if (l) add(['officeL', 'double', 'restaurant'][l % 3], l, 18); }
  s.economy.borrow('small');
  s.hire();
  s.place({ kind: 'section', level: 9, x0: 12, x1: 28 });
  s.place({ kind: 'item', type: 'cafe', level: 9, x: 20 });
  return s;
}

test('a loaded tower goes on exactly like the one that was saved', () => {
  const a = busy();
  for (const seconds of [3, 9, 20, 160]) {          // stopped at different moments of the day
    run(a, seconds);
    const b = new Sim({ saved: unpack(pack(a.state)).state });
    assert.deepEqual(b.state, a.state);
    const c = new Sim({ saved: unpack(pack(a.state)).state });
    // the same change to the tower right after loading, with people on their way through it
    for (const s of [b, c]) { s.demolish(s.tower.items.find((i) => i.type === 'elevator' && i.level === 5)?.id); run(s, 60); }
    assert.equal(pack(b.state), pack(c.state));
    const d = new Sim({ saved: unpack(pack(a.state)).state });
    run(a, 60); run(d, 60);
    assert.equal(pack(d.state), pack(a.state), `after ${seconds} s`);
  }
});

test('broken saves and saves of another version are left out', () => {
  assert.equal(unpack(null), null);
  assert.equal(unpack('{"v":1,'), null);
  assert.equal(unpack('{"v":0,"state":{}}'), null);
  assert.equal(latest([null, { slot: 2, at: 5 }, { slot: 3, at: 9 }, null]).slot, 3);
  assert.equal(latest([null, null]), null);
});
