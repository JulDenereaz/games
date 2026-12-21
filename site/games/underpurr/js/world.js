// The world: chunks generated on demand, plus the player's changes (kept for saving).
import { B, W, BLOCKS } from './blocks.js';
import { CHUNK_W, WORLD_H } from './tuning.js';
import { generateChunk } from './worldgen.js';

export class World {
  constructor(seed, edits = []) {
    this.seed = seed;
    this.chunks = new Map();
    this.edits = new Map();             // cx -> Map(index -> id)
    for (const [cx, list] of edits) this.edits.set(cx, new Map(list));
    this.outbox = null;                 // multiplayer: a list collecting this player's own changes
  }

  chunk(cx) {
    let c = this.chunks.get(cx);
    if (!c) {
      c = generateChunk(cx, this.seed);
      const e = this.edits.get(cx);
      if (e) for (const [i, id] of e) c.tiles[i] = id;
      this.chunks.set(cx, c);
    }
    return c;
  }

  get(tx, ty) {
    if (ty < 0) return B.AIR;
    if (ty >= WORLD_H) return B.BEDROCK;
    const cx = Math.floor(tx / CHUNK_W);
    return this.chunk(cx).tiles[ty * CHUNK_W + (tx - cx * CHUNK_W)];
  }

  wall(tx, ty) {
    if (ty < 0 || ty >= WORLD_H) return W.NONE;
    const cx = Math.floor(tx / CHUNK_W);
    return this.chunk(cx).walls[ty * CHUNK_W + (tx - cx * CHUNK_W)];
  }

  // `remote`: the change came from another player (so it is not sent back out).
  set(tx, ty, id, remote = false) {
    if (ty < 0 || ty >= WORLD_H) return;
    const cx = Math.floor(tx / CHUNK_W);
    const i = ty * CHUNK_W + (tx - cx * CHUNK_W);
    this.chunk(cx).tiles[i] = id;
    let e = this.edits.get(cx);
    if (!e) this.edits.set(cx, (e = new Map()));
    e.set(i, id);
    if (!remote && this.outbox) this.outbox.push([tx, ty, id]);
  }

  block(tx, ty) { return BLOCKS[this.get(tx, ty)]; }
  solid(tx, ty) { return BLOCKS[this.get(tx, ty)].solid; }

  serializeEdits() {
    return [...this.edits].map(([cx, m]) => [cx, [...m]]);
  }
}
