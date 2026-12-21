// Multiplayer: one player hosts their world, friends join it with the room code.
//
// The host's browser runs the world: it decides the order of block changes, keeps the clock, and
// simulates the critters and the items on the ground for every cat. Each player moves their own cat
// (so controls stay instant) and sends where it is ~20 times a second; the others draw it a little
// in the past, smoothly. Guests talk only to the host; the relay passes the messages along.
//
//   guest → host   hello · cat · sets · drop · swipe · daynight · guest-save · boop
//   host → guests  welcome · players · cats · sets · world · give · caught · boop
import { NET, CAT as T } from './tuning.js';
import { Net, playerId } from './net.js';

const r1 = (v) => Math.round(v * 10) / 10;

// Own cat → a compact array: x, y, vx, vy, face, anim, state, draw offset, flags, wetness.
export function packCat(c) {
  const flags = (c.pouncingNow ? 1 : 0) | (c.onGround ? 2 : 0) | (c.water ? 4 : 0);
  return [r1(c.x), r1(c.y), Math.round(c.vx), Math.round(c.vy), c.face, c.anim, c.state, r1(c.offY || 0), flags, Math.round((c.wet || 0) * 20) / 20];
}

// Another player's cat: its latest state (the host's critters and items react to it) and a short
// history to draw it from.
export class RemoteCat {
  constructor(id, name, coat) {
    Object.assign(this, { id, name, coat, w: T.w, h: T.h, x: 0, y: 0, vx: 0, vy: 0, face: 1, anim: 'stand', state: 'move', oy: 0,
      pouncingNow: false, onGround: true, water: false, wet: 0, fxWater: false, seen: false, buf: [], last: null });
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }

  push(c, now) {
    const [x, y, vx, vy, face, anim, state, oy, flags, wet = 0] = c;
    Object.assign(this, { x, y, vx, vy, face, anim, state, oy, wet, pouncingNow: !!(flags & 1), onGround: !!(flags & 2), water: !!(flags & 4) });
    this.last = c;
    this.seen = true;
    this.buf.push({ t: now, x, y, face, anim, state, oy });
    if (this.buf.length > 40) this.buf.shift();
  }

  // Where to draw it: interpolated between the two updates around (now − delay).
  view(now) {
    const b = this.buf, t = now - NET.interpDelay * 1000;
    let a = b[0], c = b[b.length - 1];
    for (let i = b.length - 1; i > 0; i--) if (b[i - 1].t <= t) { a = b[i - 1]; c = b[i]; break; }
    const k = c.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (c.t - a.t))) : 1;
    const far = Math.abs(c.x - a.x) > 64 || Math.abs(c.y - a.y) > 64;      // respawned: don't slide there
    const s = k >= 1 || far ? c : a;
    return { id: this.id, name: this.name, coat: this.coat, x: far ? c.x : a.x + (c.x - a.x) * k, y: far ? c.y : a.y + (c.y - a.y) * k,
      w: this.w, h: this.h, face: s.face, anim: s.anim, state: s.state, oy: s.oy, wet: this.wet, water: this.water };
  }
}

// On a guest: the host's critters, drawn from its snapshots (catching goes through the host).
export class NetCritters {
  constructor(net) { this.net = net; this.list = []; }
  sync(arr) {
    const old = new Map(this.list.map((m) => [m.id, m]));
    this.list = arr.map(([id, kind, x, y, w, h, spr]) => {
      const m = old.get(id) || { id, x, y };
      Object.assign(m, { kind, w, h, spr, tx: x, ty: y });
      if (Math.abs(m.x - x) > 48 || Math.abs(m.y - y) > 48) { m.x = x; m.y = y; }
      return m;
    });
  }
  update(dt) {
    const k = Math.min(1, dt * 14);
    for (const m of this.list) { m.x += (m.tx - m.x) * k; m.y += (m.ty - m.y) * k; }
    return [];
  }
  hitAt(x, y, r) { this.net.send({ t: 'swipe', x: r1(x), y: r1(y), r }); return []; }
  sprite(m) { return m.spr; }
}

// On a guest: the items on the ground, kept by the host.
export class NetDrops {
  constructor(net) { this.net = net; this.list = []; }
  spawn(id, n, px, py, rand, opts = {}) { this.net.send({ t: 'drop', id, n, x: r1(px), y: r1(py), o: opts }); }
  sync(arr) {
    const old = new Map(this.list.map((d) => [d.key, d]));
    this.list = arr.map(([key, id, x, y]) => {
      const d = old.get(key) || { key, x, y, age: 0 };
      Object.assign(d, { id, tx: x, ty: y });
      if (Math.abs(d.x - x) > 48 || Math.abs(d.y - y) > 48) { d.x = x; d.y = y; }
      return d;
    });
  }
  update(dt) {
    const k = Math.min(1, dt * 14);
    for (const d of this.list) { d.age += dt; d.x += (d.tx - d.x) * k; d.y += (d.ty - d.y) * k; }
  }
}

export class Multiplayer {
  // hooks (from main.js): toast, enterGuest(welcome), applySets(list), caught(kind, pounce), booped(fromId),
  // toggleDayNight(), record() → this player's cat for saving, closed(reason, wasGuest), changed()
  constructor(game, hooks) {
    this.g = game;
    this.h = hooks;
    this.net = new Net();
    this.role = null;              // 'host' | 'guest' | null
    this.remotes = new Map();      // relay id → RemoteCat (everyone but me)
    this.players = new Map();      // relay id → { name, coat, pid } (everyone, me included)
    this.catT = 0; this.worldT = 0; this.saveT = 0;
  }

  get active() { return this.role !== null; }
  get isHost() { return this.role === 'host'; }
  get isGuest() { return this.role === 'guest'; }
  get code() { return this.net.code; }

  // ---------------------------------------------------------------------------------------
  // Starting and stopping

  async host() {
    await this.net.host();
    this.role = 'host';
    this.players.set(0, { name: this.g.catName, coat: this.g.coat, pid: playerId() });
    this.g.world.outbox = [];
    this.listen();
    this.h.changed();
    return this.net.code;
  }

  async join(code) {
    await this.net.join(code);
    this.listen();
    const welcome = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The host did not answer.')), 10000);
      this.welcomeWait = (w) => { clearTimeout(timer); resolve(w); };
    });
    this.net.send({ t: 'hello', pid: playerId(), name: this.g.catName, coat: this.g.coat });
    try {
      const w = await welcome;
      this.role = 'guest';
      this.h.enterGuest(w);
      this.g.world.outbox = [];
      this.setPlayers(w.players, true);
      this.h.changed();
    } catch (e) { this.net.close(); throw e; }
  }

  leave() {
    if (this.isGuest) this.sendGuestSave();
    this.net.close();
    this.reset();
  }

  reset() {
    this.role = null;
    this.remotes.clear();
    this.players.clear();
    if (this.g.world) this.g.world.outbox = null;
    this.h.changed();
  }

  dropped(reason) {
    if (!this.role) return;
    const wasGuest = this.isGuest;
    this.net.close();
    this.reset();
    this.h.closed(reason, wasGuest);
  }

  // ---------------------------------------------------------------------------------------
  // Messages

  listen() {
    const n = this.net, g = this.g, now = () => performance.now();
    n.onClose = () => this.dropped('lost');
    n.on('closed', () => this.dropped('host-left'));

    // ---- on the host
    n.on('hello', (m) => {
      let pid = String(m.pid || m.from);
      if ([...this.players.values()].some((p) => p.pid === pid)) pid += '#' + m.from;   // same browser twice
      const name = String(m.name || 'Cat').slice(0, 16), coat = String(m.coat || 'ginger');
      this.players.set(m.from, { name, coat, pid });
      this.remotes.set(m.from, new RemoteCat(m.from, name, coat));
      n.send({
        t: 'welcome', seed: g.seed, edits: g.world.serializeEdits(), clock: g.clock, time: g.time,
        you: g.guestSaves[pid] || null, at: { x: g.cat.x, y: g.cat.y }, players: this.playerList(),
      }, m.from);
      n.send({ t: 'players', l: this.playerList() });
      this.h.toast(`${name} joined the game!`, 2200);
      this.h.changed();
    });
    n.on('peer-leave', (m) => {
      const p = this.players.get(m.id);
      this.players.delete(m.id);
      this.remotes.delete(m.id);
      if (!p) return;
      n.send({ t: 'players', l: this.playerList() });
      this.h.toast(`${p.name} left.`, 2000);
      this.h.changed();
    });
    n.on('guest-save', (m) => { const p = this.players.get(m.from); if (p && m.d) g.guestSaves[p.pid] = m.d; });
    n.on('cat', (m) => this.remotes.get(m.from)?.push(m.c, now()));
    n.on('drop', (m) => g.drops.spawn(m.id, m.n, m.x, m.y, Math.random, m.o || {}));
    n.on('swipe', (m) => {
      for (const c of g.critters.hitAt(m.x, m.y, m.r)) n.send({ t: 'caught', kind: c.kind }, m.from);
    });
    n.on('daynight', () => this.h.toggleDayNight());

    // ---- on a guest
    n.on('welcome', (m) => this.welcomeWait?.(m));
    n.on('players', (m) => this.setPlayers(m.l));
    n.on('cats', (m) => { const t = now(); for (const [id, ...c] of m.l) if (id !== n.id) this.remotes.get(id)?.push(c, t); });
    n.on('world', (m) => {
      if (!this.isGuest) return;
      g.clock = m.clock;
      g.critters.sync(m.cr);
      g.drops.sync(m.dr);
    });
    n.on('give', (m) => {
      const left = g.inv.add(m.id, m.n);
      if (left) n.send({ t: 'drop', id: m.id, n: left, x: r1(g.cat.cx), y: r1(g.cat.y), o: { full: 3 } });
    });
    n.on('caught', (m) => this.h.caught(m.kind, !!m.pounce));

    // ---- both: a friend's cat nuzzles mine (the host passes guest-to-guest nuzzles along)
    n.on('boop', (m) => {
      if (!this.isHost) return this.h.booped(m.by);
      if (m.target === 0) this.h.booped(m.from);
      else if (this.players.has(m.target)) n.send({ t: 'boop', by: m.from }, m.target);
    });

    // ---- both: block changes made by someone else
    n.on('sets', (m) => {
      this.h.applySets(m.l);
      if (this.isHost) for (const id of this.players.keys()) if (id !== 0 && id !== m.from) n.send({ t: 'sets', l: m.l }, id);
    });
  }

  playerList() { return [...this.players].map(([id, p]) => [id, p.name, p.coat]); }

  // a guest learns who is in the game
  setPlayers(list, quiet = false) {
    const before = new Map(this.players);
    this.players = new Map(list.map(([id, name, coat]) => [id, { name, coat }]));
    for (const [id, p] of this.players) {
      if (id === this.net.id) continue;
      if (!this.remotes.has(id)) this.remotes.set(id, new RemoteCat(id, p.name, p.coat));
      if (!quiet && !before.has(id)) this.h.toast(`${p.name} joined the game!`, 2200);
    }
    for (const [id, p] of before) if (!this.players.has(id)) { this.remotes.delete(id); if (!quiet) this.h.toast(`${p.name} left.`, 2000); }
    this.h.changed();
  }

  // ---------------------------------------------------------------------------------------
  // Each fixed step

  update(dt) {
    if (!this.role) return;
    const { g, net } = this;
    // blocks this player changed
    const out = g.world.outbox;
    if (out && out.length) { net.send({ t: 'sets', l: out.splice(0) }); }
    // own cat (the host sends everyone's in one message)
    this.catT += dt;
    if (this.catT >= 1 / NET.catRate) {
      this.catT = 0;
      const c = packCat(g.cat);
      if (this.isGuest) net.send({ t: 'cat', c });
      else if (this.remotes.size) {
        const l = [[0, ...c]];
        for (const r of this.remotes.values()) if (r.last) l.push([r.id, ...r.last]);
        net.send({ t: 'cats', l });
      }
    }
    if (this.isHost && this.remotes.size) {
      this.worldT += dt;
      if (this.worldT >= 1 / NET.worldRate) {
        this.worldT = 0;
        net.send({
          t: 'world', clock: Math.round(g.clock * 1e5) / 1e5,
          cr: g.critters.list.map((m) => [m.id, m.kind, r1(m.x), r1(m.y), m.w, m.h, g.critters.sprite(m)]),
          dr: g.drops.list.map((d) => [d.key, d.id, Math.round(d.x), Math.round(d.y)]),
        });
      }
    }
    if (this.isGuest) {
      this.saveT += dt;
      if (this.saveT >= NET.guestSaveEvery) { this.saveT = 0; this.sendGuestSave(); }
    }
  }

  sendGuestSave() { if (this.isGuest) this.net.send({ t: 'guest-save', d: this.h.record() }); }

  // ---------------------------------------------------------------------------------------
  // Asked by main.js

  // the other cats the host's critters and items react to
  simCats() { return this.isHost ? [...this.remotes.values()].filter((r) => r.seen) : []; }
  // the host hands an item to a guest's cat (returns what is left over: nothing, the guest drops extras)
  give(cat, id, n) { this.net.send({ t: 'give', id, n }, cat.id); return 0; }
  remoteCaught(cat, m) { this.net.send({ t: 'caught', kind: m.kind, pounce: true }, cat.id); }
  allOthersAsleep() { return [...this.remotes.values()].every((r) => r.state === 'sleep'); }
  boop(target) {
    if (this.isHost) this.net.send({ t: 'boop', by: 0 }, target);
    else this.net.send({ t: 'boop', target });
  }
  requestDayNight() { this.net.send({ t: 'daynight' }); }
  views(now) { return [...this.remotes.values()].filter((r) => r.seen).map((r) => r.view(now)); }
}
