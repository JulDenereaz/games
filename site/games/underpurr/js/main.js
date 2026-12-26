// Underpurr: boot, game loop, and the glue between the modules.
import { applyCssVars, COATS } from './palette.js';
import { buildArt, catPreviewURL } from './art.js';
import { TS, REACH, AUTOSAVE_EVERY, SURVIVAL, CAT, DAY_LENGTH, INTERACT, TOUCH } from './tuning.js';
import { isNight } from './daynight.js';
import { B, BLOCKS, isOpen } from './blocks.js';
import { item } from './items.js';
import { World } from './world.js';
import { findSpawn, biomeAt, surfaceY } from './worldgen.js';
import { Cat } from './cat.js';
import { Critters, inCover } from './critters.js';
import { Drops } from './drops.js';
import { Survival } from './survival.js';
import { Inventory } from './inventory.js';
import { Input } from './input.js';
import { TouchControls, pawDir } from './touch.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { boxFree } from './physics.js';
import { loadSave, writeSave, clearSave } from './save.js';
import { Multiplayer, NetCritters, NetDrops } from './multiplayer.js';
import { Particles } from './particles.js';

const STEP = 1 / 60;
const $ = (id) => document.getElementById(id);

applyCssVars();
buildArt();
const canvas = $('game');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const touch = new TouchControls(input, canvas, {
  placesAt,
  changed: (on) => { renderer.touch = on; renderer.resize(); },
});
const rand = Math.random;

// Blocks that need something solid under them (they break when it goes).
const NEEDS_FLOOR = new Set([B.TORCH, B.POST, B.KILN, B.BED]);

const game = {
  world: null, cat: null, inv: new Inventory(), survival: new Survival(),
  critters: new Critters(), drops: new Drops(), particles: new Particles(),
  dig: { target: null, progress: 0 }, aim: { x: 0, y: 0 },
  time: 0, clock: 0.08, seed: 0, coat: 'ginger', catName: 'Mochi', sharpT: 0, sleptAtNight: false, spawn: null, debug: false, paused: true, hints: {}, saveT: 0,
  guestSaves: {},     // multiplayer: friends' cats in this world, by player id
};
const ui = new UI(game);
window.underpurr = game; // handy in the browser console
window.underpurrRenderer = renderer;
game.inv.onChange = () => ui.renderPanel();
const mp = new Multiplayer(game, {
  toast: (text, ms) => ui.toast(text, ms),
  enterGuest, applySets, toggleDayNight, booped,
  caught: (kind, pounce) => {
    caught({ kind, x: game.cat.cx, y: game.cat.cy });
    if (pounce && kind !== 'fish' && !game.cat.water) game.cat.startRoll();
  },
  record: () => ({ cat: game.cat.serialize(), inv: invForSave(), surv: game.survival.serialize(), spawn: game.spawn, coat: game.coat, name: game.catName }),
  closed: onRoomClosed,
  changed: updateRoomUI,
});
game.mp = mp;

// ------------------------------------------------------------------------------------------
// World setup

function spawnPoint() {
  if (game.spawn) return game.spawn;
  const s = findSpawn(game.seed);
  return { tx: s.tx, ty: s.ty };
}

function placeCatAt(p) {
  game.cat.reset(p.tx * TS + TS / 2 - 7, (p.ty + 1) * TS - 10);
  renderer.follow(game.cat, 0, true);
}

function newWorld(coat = 'ginger', name = 'Mochi') {
  game.coat = COATS[coat] ? coat : 'ginger';
  game.catName = name || 'Mochi';
  buildArt(COATS[game.coat]);
  game.seed = (Math.random() * 2 ** 31) | 0;
  game.world = new World(game.seed);
  game.cat = new Cat(0, 0);
  game.inv = Object.assign(new Inventory(), { onChange: () => ui.renderPanel() });
  game.survival = new Survival();
  game.critters = new Critters();
  game.drops = new Drops();
  game.spawn = null;
  game.eating = null;
  game.hints = {};
  game.guestSaves = {};
  game.time = 0;
  game.clock = 0.08;
  placeCatAt(spawnPoint());
}

function loadWorld(s) {
  game.coat = COATS[s.coat] ? s.coat : 'ginger';
  game.catName = s.name || 'Mochi';
  buildArt(COATS[game.coat]);
  game.seed = s.seed;
  game.world = new World(s.seed, s.edits);
  game.cat = new Cat(s.cat.x, s.cat.y);
  game.cat.face = s.cat.face || 1;
  game.inv = Object.assign(new Inventory(), { onChange: () => ui.renderPanel() });
  game.inv.load(s.inv);
  game.survival = new Survival();
  game.survival.load(s.surv);
  game.critters = new Critters();
  game.drops = new Drops();
  game.spawn = s.spawn || null;
  game.eating = null;
  game.hints = s.hints || {};
  game.guestSaves = s.guests || {};
  game.time = s.time || 0;
  game.clock = s.clock ?? 0.08;
  renderer.follow(game.cat, 0, true);
}

// a meal in progress is saved as still in the satchel
function invForSave() {
  if (!game.eating) return game.inv.serialize();
  game.inv.add(game.eating.id, 1);
  const inv = game.inv.serialize();
  game.inv.remove(game.eating.id, 1);
  return inv;
}

// Bump when the world generator changes: older saves (seed + edits) would no longer fit the land.
const SAVE_VERSION = 2;

function save() {
  if (!game.world) return;
  // a guest's cat is kept in the host's save; the guest's own world stays as it was
  if (mp.isGuest) return mp.sendGuestSave();
  writeSave({
    v: SAVE_VERSION, seed: game.seed, edits: game.world.serializeEdits(), cat: game.cat.serialize(),
    surv: game.survival.serialize(), inv: invForSave(), spawn: game.spawn,
    hints: game.hints, time: game.time, clock: game.clock, coat: game.coat, name: game.catName, guests: game.guestSaves,
  });
}

// `touchText`: the same tip for a touch screen, where it would name keys
function hint(key, text, touchText = text) {
  if (game.hints[key]) return;
  game.hints[key] = true;
  ui.toast(touch.on ? touchText : text, 5000);
}

// ------------------------------------------------------------------------------------------
// Things the UI calls

game.stations = () => {
  const out = new Set();
  const cx = Math.floor(game.cat.cx / TS), cy = Math.floor(game.cat.cy / TS);
  for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 4; x <= cx + 4; x++) {
    const st = BLOCKS[game.world.get(x, y)].station;
    if (st) out.add(st);
  }
  return out;
};

game.craft = (r) => {
  if ((r.at && !game.stations().has(r.at)) || !game.inv.has(r.in)) return;
  for (const [id, n] of r.in) game.inv.remove(id, n);
  const [id, n] = r.out;
  const left = game.inv.add(id, n);
  if (left) game.dropAtCat(id, left);
  ui.toast(`Crafted ${item(id).name}${n > 1 ? ' ×' + n : ''}`, 1500);
  if (id === B.POST) hint('post', 'Place the scratching post (select it, right-click on the ground) to craft claws next to it.',
    'Place the scratching post (select it, then tap the ground) to craft claws next to it.');
  if (item(id).claw) ui.toast(`You now wear ${item(id).name}. Digging is faster.`, 3000);
};

game.dropAtCat = (id, n) => game.drops.spawn(id, n, game.cat.cx + game.cat.face * 10, game.cat.y, rand);

// ------------------------------------------------------------------------------------------
// Digging and placing

function tileInReach(tx, ty) {
  const dx = tx * TS + TS / 2 - game.cat.cx, dy = ty * TS + TS / 2 - game.cat.cy;
  return Math.hypot(dx, dy) <= REACH + 6;
}

function breakBlock(tx, ty) {
  const { world, drops } = game;
  const id = world.get(tx, ty);
  const bl = BLOCKS[id];
  world.set(tx, ty, B.AIR);
  const px = tx * TS + TS / 2, py = ty * TS + TS / 2;
  if (bl.drop !== null) drops.spawn(bl.drop, 1, px, py, rand);
  if (id === B.LOG) fellTree(tx, ty - 1);
  if (id === B.BED && game.spawn && game.spawn.tx === tx && game.spawn.ty === ty) { game.spawn = null; ui.toast('Your bed is gone: you will wake up at the world spawn.'); }
  // things standing on it fall too
  const above = world.get(tx, ty - 1);
  if (NEEDS_FLOOR.has(above) || BLOCKS[above].plant) breakBlock(tx, ty - 1);
  if (id === B.LOG) hint('log', 'Press E (or Tab) to open your satchel and turn logs into planks.', 'Tap Satchel to turn logs into planks.');
}

// Scratching a trunk brings the whole tree down.
function fellTree(tx, ty) {
  const { world, drops } = game;
  let top = ty, logs = 0;
  while (world.get(tx, top) === B.LOG) { world.set(tx, top, B.AIR); logs++; top--; }
  if (!logs) return;
  // the crown around the trunk (a pine's reaches further down)
  for (let y = top - 2; y <= ty; y++) for (let x = tx - 2; x <= tx + 2; x++) {
    const id = world.get(x, y);
    if ((id === B.LEAVES && y <= top + 3) || id === B.PINE) {
      world.set(x, y, B.AIR);
      if (rand() < 0.3) drops.spawn(B.LEAVES, 1, x * TS + 8, y * TS + 8, rand);
    }
  }
  for (let i = 0; i < logs; i++) drops.spawn(B.LOG, 1, tx * TS + 8, (ty - i) * TS + 8, rand);
}

function canPlace(id, tx, ty) {
  const { world, cat } = game;
  if (!isOpen(world.get(tx, ty))) return false;              // (a plant just gets flattened)
  if (!tileInReach(tx, ty)) return false;
  const filled = (x, y) => !isOpen(world.get(x, y));
  if (NEEDS_FLOOR.has(id)) { if (!BLOCKS[world.get(tx, ty + 1)].solid) return false; }
  else if (!filled(tx - 1, ty) && !filled(tx + 1, ty) && !filled(tx, ty - 1) && !filled(tx, ty + 1) && !world.wall(tx, ty)) return false;
  if (BLOCKS[id].solid) {
    const x = tx * TS, y = ty * TS;
    for (const c of [cat, ...mp.remotes.values()]) if (x < c.x + c.w && x + TS > c.x && y < c.y + c.h && y + TS > c.y) return false;
  }
  return true;
}

function place(tx, ty) {
  const s = game.inv.selected();
  if (!s) return false;
  const id = item(s.id).place;
  if (id === null || !canPlace(id, tx, ty)) return false;
  game.inv.takeSelected(1);
  game.world.set(tx, ty, id);
  if (id === B.BED) { game.spawn = { tx, ty }; ui.toast('Cosy. You will wake up in this bed.'); }
  return true;
}

function eatSelected() {
  const s = game.inv.selected();
  if (!s || !item(s.id).food) return false;
  if (game.survival.full) { ui.toast('Not hungry right now.', 1200); return true; }
  const { cat } = game;
  if (cat.state !== 'move') return true;
  if (cat.water || !cat.onGround) { ui.toast('Find some solid ground to eat on.', 1200); return true; }
  // the cat puts the food down and eats it (see the 'ate' / 'eatStop' events)
  game.eating = { id: game.inv.takeSelected(1), t: 0 };
  cat.startBusy('eat', cat.cx, cat.face, INTERACT.eatTime);
  return true;
}

// Touch: does a finger at (x, y) on the canvas place the selected block? Only on an open spot
// it fits in, and not on top of a critter: that is a swipe.
function placesAt(x, y) {
  const s = game.inv.selected();
  if (!game.world || !s || item(s.id).place === null) return false;
  const p = renderer.toWorld(x, y);
  if (game.critters.list.some((m) => Math.hypot(m.x + m.w / 2 - p.x, m.y + m.h / 2 - p.y) < TOUCH.nearCritter)) return false;
  return canPlace(item(s.id).place, Math.floor(p.x / TS), Math.floor(p.y / TS));
}

// Touch: there is no cursor, so work out where the cat aims from what the fingers do.
// Returns what the paws do there (like input.mouse), or null for nothing.
let leapSide = 0;
function touchHands() {
  const { cat } = game, m = input.mouse;
  if (input.held('jump') || cat.state === 'charge') {
    // the leap goes ahead of the cat, or the way the stick is pushed; dragging moves the target
    const dir = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
    leapSide = dir || leapSide || cat.face;
    const inView = (v, size) => Math.max(-size / 2, Math.min(size / 2, v));
    game.aim = {
      x: cat.cx + inView(leapSide * TOUCH.leapAhead + touch.leap.x * TOUCH.leapDrag, renderer.w - TS),
      y: cat.cy + inView(touch.leap.y * TOUCH.leapDrag, renderer.h - TS),
    };
    return null;
  }
  leapSide = 0;
  if (input.held('paw') || input.pressed('paw')) {
    const d = pawDir(input.down, cat.face);
    game.aim = { x: cat.cx + d.x * TS, y: cat.cy + d.y * TS };
    return { left: input.held('paw'), leftPressed: input.pressed('paw') };
  }
  if (!m.left && !m.right && !m.leftPressed && !m.rightPressed) return null;
  game.aim = renderer.toWorld(m.x, m.y);
  return m;
}

function updateHands(dt, m) {
  const { inv, cat, world, dig } = game;
  const vx = (m.x * renderer.dpr) / renderer.scale, vy = (m.y * renderer.dpr) / renderer.scale;
  const hb = m.x === undefined ? -1 : ui.hotbarHit(vx, vy, renderer.w, renderer.h);
  if (hb >= 0) {
    if (m.leftPressed || m.rightPressed) { inv.sel = hb; showSel(); }
    dig.target = null; dig.progress = 0;
    return;
  }
  const tx = Math.floor(game.aim.x / TS), ty = Math.floor(game.aim.y / TS);
  const id = world.get(tx, ty), bl = BLOCKS[id];
  const sel = inv.selected();
  const it = sel ? item(sel.id) : null;
  const claws = inv.claws();
  const diggable = id !== B.AIR && id !== B.WATER && tileInReach(tx, ty);
  const ok = diggable && claws.tier >= bl.tier;

  // target box: shows what a click would do
  if (diggable) dig.target = { tx, ty, ok };
  else if (it && it.place !== null && canPlace(it.place, tx, ty)) dig.target = { tx, ty, ok: true };
  else dig.target = null;

  // left mouse: a paw swipe (catches critters right in front of the cat); held on a block it digs
  game.swipeCD = Math.max(0, (game.swipeCD || 0) - dt);
  if (m.leftPressed || (m.left && !diggable && game.swipeCD <= 0)) {
    game.swipeCD = CAT.swipeEvery;
    const p = cat.swipe(game.aim);
    game.swipeFx = { ...p, t: CAT.swipeShow };
    game.survival.hunger = Math.max(0, game.survival.hunger - SURVIVAL.swipeCost);
    for (const c of game.critters.hitAt(p.x, p.y, CAT.swipeRadius)) caught(c);
  }

  // right mouse: place the selected block or eat the selected food
  // (a finger that started by placing goes on placing as it moves)
  if (touch.on && m.right && it && it.place !== null) place(tx, ty);
  else if (m.rightPressed && it) { if (it.place !== null) place(tx, ty); else if (it.food) eatSelected(); }

  // left mouse: dig
  if (m.left && diggable) {
    if (!dig.key || dig.key !== tx + ',' + ty) { dig.key = tx + ',' + ty; dig.progress = 0; }
    if (ok) {
      dig.progress += (dt * claws.speed * (game.sharpT > 0 ? INTERACT.sharpBonus : 1)) / bl.hardness;
      cat.digging = true;
      const f = Math.sign(tx * TS + 8 - cat.cx); if (f && cat.state === 'move') cat.face = f;
      if (dig.progress >= 1) { breakBlock(tx, ty); dig.progress = 0; dig.key = null; }
    } else if (m.leftPressed) ui.toast(claws.tier === 0 ? 'Too hard for bare paws. Craft some claws first.' : 'Too hard for these claws. You need better ones.', 1800);
  } else { dig.progress = 0; dig.key = null; }
}

function showSel() {
  const s = game.inv.selected();
  ui.itemName(s ? item(s.id).name : '');
}

// ------------------------------------------------------------------------------------------
// Fixed-step update

function update(dt) {
  const { cat, world, survival } = game;
  game.time += dt;
  game.clock = (game.clock + dt / DAY_LENGTH) % 1;
  let hands = input.mouse;
  if (touch.on) hands = touchHands();
  else game.aim = renderer.toWorld(input.mouse.x, input.mouse.y);
  cat.digging = false;
  if (hands && !ui.panelOpen && !game.paused) updateHands(dt, hands);
  else { game.dig.target = null; game.dig.key = null; game.swipeCD = Math.max(0, (game.swipeCD || 0) - dt); }
  if (game.swipeFx) { game.swipeFx.t -= dt; if (game.swipeFx.t <= 0) game.swipeFx = null; }

  cat.step(dt, input, world, game.aim);
  for (const e of cat.events) {
    if (e.type === 'splash' || e.type === 'unsplash') {
      const power = Math.min(1, Math.hypot(e.vx, e.vy) / 450);
      if (e.type === 'splash' && power > 0.12) {
        game.particles.splash(cat.cx, waterTop(cat.cx, cat.cy), power, e.vx);
        if (power > 0.3) hint('wet', 'Splash! Wet fur makes a cat slower and hungrier until it dries. Stand still to shake it off, or dry by a torch.');
      } else if (e.type === 'unsplash' && power > 0.1) game.particles.ripple(cat.cx, waterTop(cat.cx, cat.cy + 8));
    } else if (e.type === 'land') {
      const dmg = survival.fallDamage(e.fall);
      if (dmg) { survival.damage(dmg, 'fall'); ui.toast(e.fall > 20 ? 'Oof! Even cats have limits.' : 'Ouch, that was a long way down.', 1600); }
    } else if (e.type === 'scratched') {
      game.sharpT = INTERACT.sharpTime;
      ui.toast('Ahh, that felt good. Claws sharpened: digging is faster for a minute.', 2600);
    } else if (e.type === 'ate' && game.eating) {
      const it = item(game.eating.id);
      survival.eat(it.food);
      ui.toast(`Munched a ${it.name.toLowerCase()}. Purrr…`, 1500);
      game.eating = null;
    } else if (e.type === 'eatStop' && game.eating) {
      game.inv.add(game.eating.id, 1);
      ui.toast('Saved it for later.', 1000);
      game.eating = null;
    } else if (e.type === 'nuzzled') {
      if (survival.hp < SURVIVAL.maxHp) { survival.hp++; ui.toast('A good nuzzle: +½ heart', 1300); }
    } else if (e.type === 'wake') {
      ui.toast('*stretch*', 900);
    } else if (e.type === 'pounce') survival.hunger = Math.max(0, survival.hunger - SURVIVAL.pounceCost * (0.5 + e.k));
  }

  // in multiplayer the host's critters and items react to every cat (a guest only draws them)
  const cats = [cat, ...mp.simCats()];
  for (const { m, cat: who } of game.critters.update(dt, world, cats, rand)) {
    if (who !== cat) { mp.remoteCaught(who, m); continue; }
    caught(m);
    if (m.kind !== 'fish' && !cat.water) cat.startRoll();   // a pounce catch: happy roll
  }
  game.drops.update(dt, world, cats, (who, id, n) => (who === cat ? game.inv.add(id, n) : mp.give(who, id, n)));
  if (inCover(world, cat)) hint('hide', 'Hidden in the tall grass: mice and birds only notice you up close. Creep or crouch to stay hidden.');
  const asleep = cat.state === 'sleep';
  game.cold = isCold(cat);
  if (game.cold) hint('cold', 'Brr, snow! Out in the cold you get hungry faster. Shelter underground or by a torch.');
  survival.update(dt, cat.activity, cat.digging, asleep, cat.wet, game.cold ? 1 : 0);
  if (cat.wet > 0 && !cat.water && torchNear(cat)) cat.wet = Math.max(0, cat.wet - dt / 6);   // a torch dries fur fast
  catFx(dt);
  game.sharpT = Math.max(0, game.sharpT - dt);
  // asleep at night: time flies until morning (in multiplayer once every cat sleeps; the host keeps
  // the clock), then the cat wakes up by itself
  if (asleep && game.sleptAtNight) {
    if (!mp.isGuest && (!mp.active || mp.allOthersAsleep())) game.clock = (game.clock + (dt * (INTERACT.sleepClock - 1)) / DAY_LENGTH) % 1;
    if (!isNight(game.clock) && game.clock < 0.3) { cat.state = 'move'; game.sleptAtNight = false; ui.toast(`Good morning, ${game.catName}! Well rested.`, 1800); }
  }
  updatePrompt();
  if (survival.hunger < 12) hint('hungry', 'Getting hungry… Mice live in caves. Hold Space to crouch and stalk, point at where to land, release to pounce! Or swipe with left click up close.',
    'Getting hungry… Mice live in caves. Hold Pounce to crouch and stalk, drag to aim, let go to leap! Or swipe with Paw up close.');

  if (survival.dead) die();

  game.saveT += dt;
  if (game.saveT >= AUTOSAVE_EVERY) { game.saveT = 0; save(); }
  mp.update(dt);
  input.endStep();
}

// ------------------------------------------------------------------------------------------
// Water effects for every cat on screen: splashes, drips from wet fur, the spray of a shake

// y of the water surface above (x, y)
function waterTop(x, y) {
  const tx = Math.floor(x / TS);
  let ty = Math.floor(y / TS);
  while (game.world.get(tx, ty - 1) === B.WATER) ty--;
  return ty * TS + 1;
}

// Out in the snow: on the snowy hills, near the surface (not down a cave), away from torches.
function isCold(cat) {
  const tx = Math.floor(cat.cx / TS);
  return biomeAt(tx, game.seed) === 'snow' && cat.cy / TS < surfaceY(tx, game.seed) + 6 && !torchNear(cat);
}

// Snowflakes drifting down over the snowy hills, across the view.
function snowfall(dt) {
  const r = renderer, tx = Math.floor((r.cam.x + r.w / 2) / TS);
  if (biomeAt(tx, game.seed) !== 'snow') return;
  // most start at the top; some anywhere in view, so walking into the snow it is already falling
  for (let n = Math.floor(dt * 30 + rand()); n > 0; n--) game.particles.flake(r.cam.x - 20 + rand() * (r.w + 40), r.cam.y - 4 + (rand() < 0.3 ? rand() * r.h : 0), rand);
}

function torchNear(cat) {
  const tx = Math.floor(cat.cx / TS), ty = Math.floor(cat.cy / TS);
  for (let y = ty - 3; y <= ty + 3; y++) for (let x = tx - 3; x <= tx + 3; x++) if (game.world.get(x, y) === B.TORCH) return true;
  return false;
}

function catFx(dt) {
  const fx = game.particles;
  const cats = [game.cat, ...mp.remotes.values()];
  for (const c of cats) {
    if (c !== game.cat && !c.seen) continue;
    // other players' cats: splash when they go in (our own cat does it from its events)
    if (c !== game.cat) {
      if (c.water && c.fxWater === false && Math.abs(c.vy) + Math.abs(c.vx) > 60) fx.splash(c.cx, waterTop(c.cx, c.cy), Math.min(1, Math.hypot(c.vx, c.vy) / 450), c.vx);
      c.fxWater = c.water;
    }
    if (c.state === 'shake') fx.spray(c.cx, c.cy);
    else if (!c.water && c.wet > 0.05 && rand() < c.wet * dt * 7) fx.drip(c.cx, c.y + c.h);
    if (c.water && rand() < dt * (Math.abs(c.vx) > 20 ? 5 : 1.2)) fx.ripple(c.cx, waterTop(c.cx, c.cy));   // treading water: slow rings
  }
  snowfall(dt);
  fx.update(dt, game.world);
}

// ------------------------------------------------------------------------------------------
// Q: interact with the nearest scratching post or bed

const INTERACTIVE = { [B.POST]: 'Scratch', [B.BED]: 'Sleep' };

function nearbyThing() {
  const { cat, world } = game;
  const ctx = Math.floor(cat.cx / TS), cty = Math.floor(cat.cy / TS);
  let best = null, bd = Infinity;
  for (let y = cty - 2; y <= cty + 2; y++) for (let x = ctx - 2; x <= ctx + 2; x++) {
    const id = world.get(x, y);
    if (!INTERACTIVE[id]) continue;
    const d = Math.hypot(x * TS + TS / 2 - cat.cx, y * TS + TS / 2 - cat.cy);
    if (d <= INTERACT.reach && d < bd) { bd = d; best = { id, tx: x, ty: y }; }
  }
  return best;
}

// A friend's cat close enough to nuzzle (multiplayer).
function nearbyFriend() {
  const { cat } = game;
  if (!mp.active || cat.state !== 'move' || !cat.onGround || cat.water) return null;
  let best = null, bd = Infinity;
  for (const r of mp.remotes.values()) {
    if (!r.seen || r.water || Math.abs(r.cy - cat.cy) > 10) continue;
    const d = Math.abs(r.cx - cat.cx);
    if (d <= INTERACT.nuzzleReach && d < bd) { bd = d; best = r; }
  }
  return best;
}

// Nuzzle a friend: walk up to them, rub heads, hearts. They nuzzle back if they are free.
function startNuzzle(friend) {
  const { cat } = game;
  const side = friend.cx >= cat.cx ? 1 : -1;
  cat.startBusy('nuzzle', friend.cx - side * INTERACT.nuzzleGap, side, INTERACT.nuzzleTime);
  mp.boop(friend.id);
  ui.toast(`You nuzzle ${friend.name}. Purrr…`, 1600);
}

function booped(fromId) {
  const { cat } = game;
  const r = mp.remotes.get(fromId);
  if (!r) return;
  ui.toast(`${r.name} nuzzles you! Purrr…`, 1600);
  if (cat.state !== 'move' || !cat.onGround || cat.water || game.paused) return;
  cat.startBusy('nuzzle', cat.cx, r.cx >= cat.cx ? 1 : -1, INTERACT.nuzzleTime);
}

function interact() {
  const { cat } = game;
  if (cat.state === 'sleep' || cat.state === 'scratch' || cat.state === 'nuzzle') {          // Q again: stop
    if (cat.state === 'sleep') ui.toast('*stretch*', 900);
    cat.state = 'move'; game.sleptAtNight = false;
    return;
  }
  if (cat.state !== 'move' || !cat.onGround) return;
  const friend = nearbyFriend();
  if (friend) return startNuzzle(friend);
  const t = nearbyThing();
  if (!t) { ui.toast('Nothing to play with here. (Q works next to a scratching post or a bed.)', 1600); return; }
  const mid = t.tx * TS + TS / 2;
  if (t.id === B.POST) {
    const side = cat.cx < mid ? -1 : 1;                  // stand beside the post, facing it
    cat.startBusy('scratch', mid + side * 9, -side, INTERACT.scratchTime);
  } else {
    if (game.survival.hunger <= 2) { ui.toast('Too hungry to sleep. Find something to eat first.', 1800); return; }
    cat.startBusy('sleep', mid, cat.face);
    game.spawn = { tx: t.tx, ty: t.ty };
    game.sleptAtNight = isNight(game.clock);
    ui.toast(!game.sleptAtNight ? 'A little nap. Zzz…' : mp.active && !mp.allOthersAsleep() ? 'Zzz… The night flies by once every cat is asleep.' : 'Zzz… sleeping until morning.', 2200);
  }
}

// "Q · Scratch" floating above a post or bed you can use.
function updatePrompt() {
  const el = $('prompt');
  const friend = nearbyFriend();
  const t = !friend && game.cat.state === 'move' ? nearbyThing() : null;
  const what = friend ? 'Nuzzle' : t ? INTERACTIVE[t.id] : '';
  if (touch.on) {
    // buttons that are only there when they do something
    const food = game.inv.selected();
    $('touch-eat').hidden = !(food && item(food.id).food);
    $('touch-use').hidden = !what;
    if (what && $('touch-use').textContent !== what) $('touch-use').textContent = what;
  }
  if (!t && !friend) { el.classList.remove('show'); return; }
  const k = renderer.scale / renderer.dpr;
  el.textContent = touch.on ? what : `Q · ${what}`;
  const x = friend ? friend.cx : t.tx * TS + TS / 2, y = friend ? friend.y - 24 : t.ty * TS;
  el.style.left = (x - renderer.cam.x) * k + 'px';
  el.style.top = (y - renderer.cam.y) * k - 6 + 'px';
  el.classList.add('show');
}

function caught(m) {
  const id = m.kind;                                        // 'mouse', 'fish' or 'bird': also the item
  const left = game.inv.add(id, 1);
  if (left) game.drops.spawn(id, 1, m.x, m.y, rand);
  ui.toast(`Caught a ${m.kind}!`, 1500);
  hint('eat', 'Select the food in your hotbar and press F (or right-click) to eat it.', 'Tap the food in your hotbar, then Eat.');
}

function die() {
  if (!$('death').hidden) return;         // in multiplayer the world keeps going while you are down
  game.paused = true;
  const why = game.survival.lastCause === 'hunger' ? 'You were too hungry to go on.' : 'That fall was too much, even landing on your feet.';
  $('death-why').textContent = why;
  $('death').hidden = false;
}

$('btn-wake').addEventListener('click', () => {
  $('death').hidden = true;
  game.survival.respawn();
  placeCatAt(spawnPoint());
  game.paused = false;
  canvas.focus();
});

// ------------------------------------------------------------------------------------------
// Keys that work per frame (menus, hotbar)

function frameKeys() {
  if (input.consume('pause')) {
    if (!$('dialog').hidden) return;
    if (ui.panelOpen) ui.closeInventory();
    else if (!$('menu').hidden) resume();
    else if (!game.paused) openMenu();
  }
  if (game.paused) return;
  if (input.consume('inventory')) ui.toggleInventory();
  if (input.consume('debug')) game.debug = !game.debug;
  if (input.consume('daynight')) toggleDayNight();
  for (let i = 1; i <= 9; i++) if (input.consume('slot' + i)) { game.inv.sel = i - 1; showSel(); }
  if (input.wheel) { game.inv.sel = (game.inv.sel + Math.sign(input.wheel) + 9) % 9; input.wheel = 0; showSel(); ui.renderPanel(); }
  if (input.consume('eat')) { if (!eatSelected()) ui.toast('Select some food first (a mouse, fish or bird).', 1500); }
  if (input.consume('interact')) interact();
  if (input.consume('drop')) game.dropSelected();
}

game.throwItem = (id) => game.drops.spawn(id, 1, game.cat.cx + game.cat.face * 14, game.cat.y, rand, { vx: game.cat.face * 90, age: -0.6 });
game.dropSelected = () => { if (game.inv.selected()) game.throwItem(game.inv.takeSelected(1)); };

// ------------------------------------------------------------------------------------------
// Menus

const CONTROLS = `<table>
<tr><td>A / D, ← / →</td><td>Walk. Keep holding to break into a trot.</td></tr>
<tr><td>Shift</td><td>Run (makes you hungry faster).</td></tr>
<tr><td>Space (hold)</td><td>Crouch and wind up a pounce, then release to leap onto the block under the cursor. A tap is a small hop. The dotted path shows the leap; it turns red while you need more wind-up to reach. Crouching also keeps mice from noticing you.</td></tr>
<tr><td>W / ↑</td><td>Climb: next to a dirt, grass or plank wall (or pounce into one), and up tree trunks. On a wall S slides down and Space leaps off. Leaves hold you up; S drops through.</td></tr>
<tr><td>Water</td><td>Cats paddle, they don't jump: swim to the shore to climb out. S dives. Wet fur makes you slower and hungrier until it dries: stand still to shake it off, or sit by a torch.</td></tr>
<tr><td>Left mouse</td><td>Paw swipe: catches a mouse, fish or bird right in front of you. Hold it on a block to dig.</td></tr>
<tr><td>Right mouse</td><td>Place the selected block, or eat the selected food.</td></tr>
<tr><td>1-9, wheel</td><td>Choose a hotbar slot.</td></tr>
<tr><td>E / Tab</td><td>Satchel and crafting.</td></tr>
<tr><td>Q</td><td>Interact: scratch a scratching post (sharper claws dig faster for a minute), sleep in your bed (heals, and nights pass quickly), nuzzle a friend's cat (multiplayer). Any movement key stops.</td></tr>
<tr><td>F · G</td><td>Eat (the cat sits down to a short meal; moving stops it and keeps the food) · drop one of the selected item.</td></tr>
<tr><td>N</td><td>Skip to night / back to day (for testing).</td></tr>
<tr><td>Esc · F3</td><td>Pause · debug view.</td></tr>
</table>
<p>Hunt mice, birds and fish (pounce in from the shore, or swipe up close) to stay fed. Tall grass and reeds hide you: creep through them to get close. Falls under 10 blocks don't hurt: cats land on their feet.</p>`;

const TOUCH_CONTROLS = `<table>
<tr><td>Stick</td><td>Walk; keep holding to break into a trot. Push past the ring to run (makes you hungry faster).</td></tr>
<tr><td>Stick up</td><td>Climb: next to a dirt, grass or plank wall (or pounce into one), and up tree trunks. Down slides down a wall, drops through leaves, and dives in water.</td></tr>
<tr><td>Pounce (hold)</td><td>Crouch and wind up a pounce, drag to aim, then let go to leap. A tap is a small hop ahead. The dotted path shows the leap; it turns red while you need more wind-up to reach. Crouching also keeps mice from noticing you. On a wall it leaps off.</td></tr>
<tr><td>Paw</td><td>Swipe: catches a mouse, fish or bird right in front of you. Hold it to dig the next block, ahead or where the stick points.</td></tr>
<tr><td>Touch the world</td><td>Hold a block to dig it. With a block selected, tap an open spot to place it, or drag to place a row.</td></tr>
<tr><td>Hotbar</td><td>Tap a slot to choose it. With food selected, an Eat button appears.</td></tr>
<tr><td>Satchel</td><td>Items and crafting. Tap to move a stack, long-press to split it.</td></tr>
<tr><td>Scratch, Sleep, Nuzzle</td><td>These buttons appear next to a scratching post, your bed or a friend's cat. Moving stops it.</td></tr>
</table>
<p>Cats paddle, they don't jump out of water: swim to the shore. Wet fur makes you slower and hungrier: stand still to shake it off, or sit by a torch. Tall grass and reeds hide you from prey. Falls under 10 blocks don't hurt.</p>`;

const showControls = () => ui.dialog('Controls', touch.on ? TOUCH_CONTROLS : CONTROLS, [['Got it', true]]);

// For now: jump straight to night (or back to morning).
function toggleDayNight() {
  if (mp.isGuest) { mp.requestDayNight(); ui.toast('Asked the host to change the time of day.', 1400); return; }
  game.clock = isNight(game.clock) ? 0.02 : 0.58;
  ui.toast(isNight(game.clock) ? 'Night falls…' : 'Good morning!', 1200);
  updateDayNightButton();
}
function updateDayNightButton() {
  $('btn-daynight').textContent = isNight(game.clock) ? 'Skip to day' : 'Skip to night';
}

function openMenu() {
  game.paused = true;
  $('menu').hidden = false;
  updateDayNightButton();
  $('prompt').classList.remove('show');
  save();
}
function resume() {
  $('menu').hidden = true;
  $('title').hidden = true;
  game.paused = false;
  canvas.focus();
  hint('start', `Welcome, ${game.catName}! Hold the left mouse button on a tree trunk to scratch it down.`,
    `Welcome, ${game.catName}! Touch and hold a tree trunk to scratch it down.`);
}

async function confirmNewWorld() {
  const yes = await ui.dialog('New world?', '<p>Your current world and everything in your satchel will be lost.</p>', [['Cancel', false], ['New world', true]]);
  if (!yes) return;
  openCreator();
}

// ------------------------------------------------------------------------------------------
// Choose your cat (before a new world)

const NAMES = ['Mochi', 'Biscuit', 'Pumpkin', 'Luna', 'Miso', 'Pixel', 'Tofu', 'Clementine', 'Pepper', 'Nori', 'Waffles', 'Juniper'];
let pickedCoat = 'ginger';

// `then`: what to do once the cat is chosen ({ then: 'host' } or { then: 'join', code })
let creatorThen = null;
function openCreator(then = null) {
  creatorThen = then;
  $('menu').hidden = true;
  $('title').hidden = true;
  game.paused = true;
  const list = $('coats');
  list.replaceChildren();
  for (const [id, coat] of Object.entries(COATS)) {
    const b = document.createElement('button');
    b.className = 'coat' + (id === pickedCoat ? ' sel' : '');
    b.innerHTML = `<img src="${catPreviewURL(coat, 'sit', 4)}" alt=""><span>${coat.name}</span>`;
    b.addEventListener('click', () => { pickedCoat = id; list.querySelectorAll('.coat').forEach((x) => x.classList.toggle('sel', x === b)); });
    list.appendChild(b);
  }
  $('cat-name').value = NAMES[Math.floor(Math.random() * NAMES.length)];
  $('creator').hidden = false;
}

async function startNewWorld() {
  $('creator').hidden = true;
  const then = creatorThen;
  creatorThen = null;
  if (then?.then === 'join') {
    // joining a friend: this cat goes to their world (this browser's own save is left alone)
    game.coat = COATS[pickedCoat] ? pickedCoat : 'ginger';
    game.catName = $('cat-name').value.trim().slice(0, 16) || 'Mochi';
    buildArt(COATS[game.coat]);
    return joinGame(then.code, true);
  }
  await clearSave();
  newWorld(pickedCoat, $('cat-name').value.trim().slice(0, 16));
  game.hasSave = true;
  save();
  resume();
  if (then?.then === 'host') hostGame();
}

$('btn-start').addEventListener('click', startNewWorld);
$('cat-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') startNewWorld(); });
$('btn-dice').addEventListener('click', () => { $('cat-name').value = NAMES[Math.floor(Math.random() * NAMES.length)]; });
$('btn-back').addEventListener('click', () => {
  creatorThen = null;
  $('creator').hidden = true;
  $('title').hidden = false;
});

// the saved cat waits on the title screen
function showTitleCat() {
  const el = $('title-cat');
  if (!el) return;
  el.innerHTML = `<img src="${catPreviewURL(COATS[game.coat], 'sit', 5)}" alt=""><span>${game.catName}</span>`;
  el.hidden = false;
}

function exitGame() {
  save();
  if (mp.active) mp.leave();
  if (window.parent !== window) window.parent.postMessage({ type: 'games:exit' }, location.origin);
  else ui.toast('Saved. You can close this tab.');
}
// on a phone the game covers the whole game list, so the title screen needs a way back too
$('btn-exit').hidden = window.parent === window;
$('btn-exit').addEventListener('click', exitGame);

// (iPhones have no full screen for pages: no button there)
$('btn-fullscreen').hidden = !document.fullscreenEnabled;
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch { ui.toast('Full screen is not available here.', 1500); }
}
document.addEventListener('fullscreenchange', () => { $('btn-fullscreen').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });

$('menu').addEventListener('click', async (e) => {
  const act = e.target.dataset?.act;
  if (act === 'resume') resume();
  if (act === 'daynight') { toggleDayNight(); resume(); }
  if (act === 'controls') showControls();
  if (act === 'friends') openFriends();
  if (act === 'new') confirmNewWorld();
  if (act === 'fullscreen') { toggleFullscreen(); resume(); }
  if (act === 'exit') exitGame();
});

$('btn-controls').addEventListener('click', showControls);
$('btn-friends').addEventListener('click', openFriends);
$('room').addEventListener('click', async () => { if (await copyText(mp.code)) ui.toast(`Copied ${mp.code}`, 1200); });
$('btn-new').addEventListener('click', async () => {
  if (!$('btn-continue').hidden) return confirmNewWorld();
  openCreator();
});
$('btn-continue').addEventListener('click', resume);

addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

// ------------------------------------------------------------------------------------------
// Multiplayer: host this world or join a friend's with a room code

const escHTML = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const t = document.createElement('textarea');           // older browsers, plain http
  t.value = text; document.body.appendChild(t); t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  t.remove();
  return ok;
}

function openFriends() {
  if (mp.active) return showRoom();
  ui.dialog('Play with friends', `<div class="mp">
    <section><h3>Host this world</h3>
      <p class="dim">Get a room code to send to your friends. They join your world with their own cat; the game stays open while you play.</p>
      <button id="mp-host">Host my world</button></section>
    <section><h3>Join a friend</h3>
      <p class="dim">Paste the code your friend sent you.</p>
      <div class="row"><input id="mp-code" placeholder="PURR-XXXX" maxlength="12" spellcheck="false" autocomplete="off"><button id="mp-join">Join</button></div>
      <p id="mp-err" class="err"></p></section>
  </div>`, [['Close', false]]);
  const join = () => {
    const code = $('mp-code').value.trim();
    if (code.replace(/[^a-z0-9]/gi, '').replace(/^purr/i, '').length < 4) { $('mp-err').textContent = 'Enter the code your friend sent you (like PURR-7K2Q).'; return; }
    $('dialog').hidden = true;
    joinGame(code);
  };
  $('mp-host').onclick = () => { $('dialog').hidden = true; hostGame(); };
  $('mp-join').onclick = join;
  $('mp-code').onkeydown = (e) => { if (e.key === 'Enter') join(); };
  setTimeout(() => $('mp-code').focus());
}

async function hostGame() {
  if (!game.hasSave) return openCreator({ then: 'host' });
  try { await mp.host(); } catch (e) { return ui.dialog('Could not start the game', `<p>${escHTML(e.message)}</p>`, [['OK', true]]); }
  save();
  if (!$('title').hidden) resume();
  showRoom(true);
}

async function joinGame(code, chosen = false) {
  if (!game.hasSave && !chosen) return openCreator({ then: 'join', code });
  if (game.hasSave && !mp.active) save();      // leave your own world as it was
  ui.toast('Joining…', 4000);
  try { await mp.join(code); } catch (e) {
    if ($('menu').hidden && game.paused) $('title').hidden = false;
    return ui.dialog('Could not join', `<p>${escHTML(e.message)}</p>`, [['OK', true]]);
  }
  $('menu').hidden = true; $('death').hidden = true; $('title').hidden = true;
  ui.closeInventory();
  resume();
  ui.toast(`Joined ${mp.code}! Say hi to your friends.`, 2600);
}

async function showRoom(fresh = false) {
  const who = [...mp.players.values()].map((p) =>
    `<span><img src="${catPreviewURL(COATS[p.coat] || COATS.ginger, 'sit', 2)}" alt="">${escHTML(p.name)}</span>`).join('');
  const intro = mp.isHost
    ? (fresh ? 'Your world is open! Send this code to your friends: they choose <b>Play with friends</b> and paste it.' : 'Send this code to your friends: they choose <b>Play with friends</b> and paste it.')
    : 'You are playing in a friend\'s world.';
  const act = await new Promise((resolve) => {
    ui.dialog(mp.isHost ? 'Invite friends' : 'Players', `<div class="mp">
      <p>${intro}</p>
      <div class="row"><span class="code">${escHTML(mp.code)}</span><button id="mp-copy">Copy</button></div>
      <div class="who">${who}</div>
      ${mp.isHost ? '<p class="dim">The game ends for everyone when you close it. Your friends\' cats are kept in your world for next time.</p>' : ''}
    </div>`, [[mp.isHost ? 'Stop hosting' : 'Leave game', 'leave'], ['Close', 'close']]).then(resolve);
    $('mp-copy').onclick = async () => { if (await copyText(mp.code)) { $('mp-copy').textContent = 'Copied!'; } };
  });
  if (act !== 'leave') return;
  if (mp.isGuest) { mp.leave(); location.reload(); return; }
  mp.leave();
  save();
  ui.toast('Stopped hosting: your world is yours alone again.', 2200);
}

// The host closed the game, or the connection dropped.
async function onRoomClosed(reason, wasGuest) {
  if (!wasGuest) { ui.toast('Lost the connection to the game server: your friends were disconnected.', 4000); return; }
  const why = reason === 'host-left' ? 'The host closed the game.' : 'The connection to the game was lost.';
  await ui.dialog(reason === 'host-left' ? 'The game is over' : 'Disconnected', `<p>${why} Your cat is kept in their world for next time, and your own world is waiting for you.</p>`, [['Back to my world', true]]);
  location.reload();
}

// The guest's view of the host's world.
function enterGuest(w) {
  const rec = w.you;
  game.seed = w.seed;
  game.world = new World(w.seed, w.edits);
  game.cat = new Cat(0, 0);
  const at = rec?.cat || w.at;
  game.cat.reset(at.x, at.y);
  game.cat.face = rec?.cat?.face || 1;
  game.inv = Object.assign(new Inventory(), { onChange: () => ui.renderPanel() });
  if (rec?.inv) game.inv.load(rec.inv);
  game.survival = new Survival();
  if (rec?.surv) game.survival.load(rec.surv);
  if (game.survival.dead) game.survival.respawn();
  game.critters = new NetCritters(mp.net);
  game.drops = new NetDrops(mp.net);
  game.spawn = rec?.spawn || null;
  game.eating = null;
  game.sleptAtNight = false;
  game.guestSaves = {};
  game.time = w.time || 0;
  game.clock = w.clock;
  renderer.follow(game.cat, 0, true);
}

// Blocks someone else dug or placed.
function applySets(list) {
  for (const [tx, ty, id] of list) {
    if (game.spawn && game.spawn.tx === tx && game.spawn.ty === ty && id !== B.BED) {
      game.spawn = null;
      ui.toast('Someone took your bed: you will wake up at the world spawn.', 2600);
    }
    game.world.set(tx, ty, id, true);
  }
}

function updateRoomUI() {
  const el = $('room');
  el.hidden = !mp.active;
  if (mp.active) el.textContent = `${mp.code} · ${mp.players.size} cat${mp.players.size === 1 ? '' : 's'}`;
  $('btn-menu-new').hidden = mp.active;
  $('btn-menu-friends').textContent = !mp.active ? 'Play with friends' : mp.isHost ? 'Invite friends' : 'Players';
}

// Name tags above friends' cats.
const tagEls = new Map();
function updateTags(others) {
  const k = renderer.scale / renderer.dpr, seen = new Set();
  for (const o of others) {
    let el = tagEls.get(o.id);
    if (!el) { el = document.createElement('span'); $('tags').appendChild(el); tagEls.set(o.id, el); }
    if (el.textContent !== o.name) el.textContent = o.name;
    el.style.left = (o.x + o.w / 2 - Math.round(renderer.cam.x)) * k + 'px';
    el.style.top = (o.y + o.h - 20 + o.oy - (renderer.camY ?? Math.round(renderer.cam.y))) * k + 'px';
    seen.add(o.id);
  }
  for (const [id, el] of tagEls) if (!seen.has(id)) { el.remove(); tagEls.delete(id); }
}

// ------------------------------------------------------------------------------------------
// Loop

let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  input.enabled = !game.paused && $('dialog').hidden;
  frameKeys();
  touch.show(!game.paused && $('dialog').hidden && !ui.panelOpen);
  // in multiplayer the world keeps going behind menus (input is off, the friends are still playing)
  const running = game.world && (!game.paused || mp.active);
  if (running) {
    acc += dt;
    while (acc >= STEP) { update(STEP); acc -= STEP; }
  } else { acc = 0; input.endStep(); }
  if (game.world) {
    if (running) renderer.follow(game.cat, dt);
    const others = mp.active ? mp.views(now) : [];
    renderer.draw({ ...game, others, hurtT: game.survival.hurtT });
    updateTags(others);
    ui.drawHud(renderer.v, renderer.w, renderer.h);
    if (game.debug) debugText();
  }
  renderer.present();
  requestAnimationFrame(frame);
}

function debugText() {
  const c = game.cat, v = renderer.v;
  const lines = [
    `state ${c.state}  anim ${c.anim}`,
    `pos ${(c.x / TS).toFixed(1)}, ${(c.y / TS).toFixed(1)}  v ${c.vx.toFixed(0)}, ${c.vy.toFixed(0)}`,
    `ground ${c.onGround ? 'y' : 'n'}  stamina ${c.stamina.toFixed(2)}  charge ${c.charge.toFixed(2)}`,
    `hp ${game.survival.hp}  hunger ${game.survival.hunger.toFixed(1)}  seed ${game.seed}`,
  ];
  v.font = '8px monospace';
  v.fillStyle = 'rgba(0,0,0,0.5)'; v.fillRect(2, 16, 170, lines.length * 9 + 4);
  v.fillStyle = '#fff';
  lines.forEach((l, i) => v.fillText(l, 4, 25 + i * 9));
}

// ------------------------------------------------------------------------------------------
// Start: show the title over a world (the saved one, or a fresh one behind the title)

loadSave().then((s) => {
  if (s && s.v === SAVE_VERSION) { loadWorld(s); game.hasSave = true; $('btn-continue').hidden = false; showTitleCat(); }
  else { if (s) clearSave(); newWorld(); }          // a save from an older world generator: start afresh
  requestAnimationFrame(frame);
});
