// 9 hotbar slots (0-8) + 27 more. A slot is null or { id, n }.
import { item } from './items.js';
import { DIG } from './tuning.js';

export const SLOTS = 36;

export class Inventory {
  constructor() { this.slots = new Array(SLOTS).fill(null); this.sel = 0; this.onChange = () => {}; }

  max(id) { return item(id).stack; }

  // Returns how many could not be added.
  add(id, n = 1) {
    const max = this.max(id);
    for (let i = 0; i < SLOTS && n > 0; i++) {
      const s = this.slots[i];
      if (s && s.id === id && s.n < max) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
    }
    for (let i = 0; i < SLOTS && n > 0; i++) {
      if (!this.slots[i]) { const k = Math.min(n, max); this.slots[i] = { id, n: k }; n -= k; }
    }
    this.onChange();
    return n;
  }

  count(id) { let c = 0; for (const s of this.slots) if (s && s.id === id) c += s.n; return c; }
  has(list) { return list.every(([id, n]) => this.count(id) >= n); }

  remove(id, n = 1) {
    if (this.count(id) < n) return false;
    for (let i = SLOTS - 1; i >= 0 && n > 0; i--) {
      const s = this.slots[i];
      if (s && s.id === id) { const k = Math.min(n, s.n); s.n -= k; n -= k; if (!s.n) this.slots[i] = null; }
    }
    this.onChange();
    return true;
  }

  selected() { return this.slots[this.sel]; }

  takeSelected(n = 1) {
    const s = this.slots[this.sel];
    if (!s) return null;
    s.n -= n;
    const id = s.id;
    if (s.n <= 0) this.slots[this.sel] = null;
    this.onChange();
    return id;
  }

  // The cat wears the best claws it carries.
  claws() {
    let best = { ...DIG.bare, id: null };
    for (const s of this.slots) {
      if (!s) continue;
      const c = item(s.id).claw;
      if (c && c.tier > best.tier) best = { ...c, id: s.id };
    }
    return best;
  }

  serialize() { return { slots: this.slots, sel: this.sel }; }
  load(d) { if (!d) return; this.slots = d.slots.slice(0, SLOTS); while (this.slots.length < SLOTS) this.slots.push(null); this.sel = d.sel || 0; }
}
