// Shared helpers for the unit tests: a small test arena in a real World, and a fake keyboard.
import { World } from '../../site/games/underpurr/js/world.js';
import { B } from '../../site/games/underpurr/js/blocks.js';
import { TS } from '../../site/games/underpurr/js/tuning.js';

export { B, TS };

// An empty box high in the sky: air from row 0 to `floor - 1`, dirt from `floor` down.
// `build(world)` can then add steps, pools, …
export function arena({ x0 = -10, x1 = 40, floor = 30, build } = {}) {
  const w = new World(1234);
  for (let x = x0; x <= x1; x++) {
    for (let y = 0; y < floor; y++) w.set(x, y, B.AIR);
    for (let y = floor; y < floor + 3; y++) w.set(x, y, B.DIRT);
  }
  if (build) build(w);
  w.outbox = null;
  return w;
}

// Keys held (by action name: 'left', 'right', 'jump', …) and one-step presses.
export function keys(...held) {
  const down = new Set(held), edges = new Set();
  return {
    down, edges,
    held: (a) => down.has(a),
    pressed: (a) => edges.has(a),
    endStep() { edges.clear(); },
  };
}

// Run a cat for `seconds` at 60 steps a second; `each(cat, i)` is called after every step.
export function run(cat, world, inp, seconds, each) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    cat.step(1 / 60, inp, world, { x: cat.cx, y: cat.cy });
    inp.endStep?.();
    if (each && each(cat, i) === false) break;
  }
}

// Stand a cat on the floor of an arena at tile column tx.
export function standAt(cat, tx, floor = 30) {
  cat.x = tx * TS + 1; cat.y = floor * TS - cat.h; cat.vx = 0; cat.vy = 0; cat.onGround = true;
}
