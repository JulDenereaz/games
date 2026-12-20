// Box-vs-tile movement shared by the cat and the critters. A body is { x, y, w, h } in pixels.
import { BLOCKS, B } from './blocks.js';
import { TS } from './tuning.js';

const EPS = 0.001;

export function solidAt(world, tx, ty) { return BLOCKS[world.get(tx, ty)].solid; }

export function boxFree(world, x, y, w, h) {
  const x0 = Math.floor(x / TS), x1 = Math.floor((x + w - EPS) / TS);
  const y0 = Math.floor(y / TS), y1 = Math.floor((y + h - EPS) / TS);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solidAt(world, tx, ty)) return false;
  return true;
}

// Move horizontally; returns true if a wall stopped the body.
export function moveX(world, b, dx) {
  if (!dx) return false;
  b.x += dx;
  const y0 = Math.floor(b.y / TS), y1 = Math.floor((b.y + b.h - EPS) / TS);
  const tx = dx > 0 ? Math.floor((b.x + b.w - EPS) / TS) : Math.floor(b.x / TS);
  for (let ty = y0; ty <= y1; ty++) {
    if (solidAt(world, tx, ty)) {
      b.x = dx > 0 ? tx * TS - b.w : (tx + 1) * TS;
      return true;
    }
  }
  return false;
}

// Move vertically; returns 'floor', 'ceil' or null. Leaves are platforms: they hold the body only
// when it comes down onto them from above and is not dropping through.
export function moveY(world, b, dy, dropThrough = false) {
  if (!dy) return null;
  const x0 = Math.floor(b.x / TS), x1 = Math.floor((b.x + b.w - EPS) / TS);
  if (dy > 0) {
    const prevBottom = b.y + b.h;
    const newBottom = prevBottom + dy;
    // only the tile rows whose top edge we cross on the way down
    const r0 = Math.ceil((prevBottom - 0.01) / TS), r1 = Math.floor((newBottom - EPS) / TS);
    for (let ty = Math.max(r0, 0); ty <= r1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const bl = BLOCKS[world.get(tx, ty)];
        if (bl.solid || (bl.platform && !dropThrough)) {
          b.y = ty * TS - b.h;
          return 'floor';
        }
      }
    }
    b.y += dy;
    return null;
  }
  b.y += dy;
  const ty = Math.floor(b.y / TS);
  for (let tx = x0; tx <= x1; tx++) {
    if (solidAt(world, tx, ty)) { b.y = (ty + 1) * TS; return 'ceil'; }
  }
  return null;
}

// Is the body standing on something (solid, or a platform it is not dropping through)?
export function grounded(world, b, dropThrough = false) {
  const bottom = b.y + b.h;
  const ty = Math.floor((bottom + 0.5) / TS);
  if (Math.abs(ty * TS - bottom) > 0.6) return false;
  const x0 = Math.floor(b.x / TS), x1 = Math.floor((b.x + b.w - EPS) / TS);
  for (let tx = x0; tx <= x1; tx++) {
    const bl = BLOCKS[world.get(tx, ty)];
    if (bl.solid || (bl.platform && !dropThrough)) return true;
  }
  return false;
}

export function inWater(world, px, py) {
  return world.get(Math.floor(px / TS), Math.floor(py / TS)) === B.WATER;
}
