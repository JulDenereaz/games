// Underpurr: boot, game loop, and the glue between the modules.
import { applyCssVars, COATS } from './palette.js';
import { buildArt, catPreviewURL } from './art.js';
import { TS, REACH, AUTOSAVE_EVERY, SURVIVAL, CAT, DAY_LENGTH, INTERACT } from './tuning.js';
import { isNight } from './daynight.js';
import { B, BLOCKS } from './blocks.js';
import { item } from './items.js';
import { World } from './world.js';
import { findSpawn } from './worldgen.js';
import { Cat } from './cat.js';
import { Critters } from './critters.js';
import { Drops } from './drops.js';
import { Survival } from './survival.js';
import { Inventory } from './inventory.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { boxFree } from './physics.js';
import { loadSave, writeSave, clearSave } from './save.js';

const STEP = 1 / 60;
const $ = (id) => document.getElementById(id);

applyCssVars();
buildArt();
const canvas = $('game');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const rand = Math.random;

// Blocks that need something solid under them (they break when it goes).
const NEEDS_FLOOR = new Set([B.TORCH, B.POST, B.KILN, B.BED]);

const game = {
  world: null, cat: null, inv: new Inventory(), survival: new Survival(),
  critters: new Critters(), drops: new Drops(),
  dig: { target: null, progress: 0 }, aim: { x: 0, y: 0 },
  time: 0, clock: 0.08, seed: 0, coat: 'ginger', catName: 'Mochi', sharpT: 0, sleptAtNight: false, spawn: null, debug: false, paused: true, hints: {}, saveT: 0,
};
const ui = new UI(game);
window.underpurr = game; // handy in the browser console
window.underpurrRenderer = renderer;
game.inv.onChange = () => ui.renderPanel();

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
  game.time = s.time || 0;
  game.clock = s.clock ?? 0.08;
  renderer.follow(game.cat, 0, true);
}

function save() {
  if (!game.world) return;
  // a meal in progress is saved as still in the satchel
  let inv = game.inv.serialize();
  if (game.eating) { game.inv.add(game.eating.id, 1); inv = game.inv.serialize(); game.inv.remove(game.eating.id, 1); }
  writeSave({
    v: 1, seed: game.seed, edits: game.world.serializeEdits(), cat: game.cat.serialize(),
    surv: game.survival.serialize(), inv, spawn: game.spawn,
    hints: game.hints, time: game.time, clock: game.clock, coat: game.coat, name: game.catName,
  });
}

function hint(key, text) {
  if (game.hints[key]) return;
  game.hints[key] = true;
  ui.toast(text, 5000);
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
  if (id === B.POST) hint('post', 'Place the scratching post (select it, right-click on the ground) to craft claws next to it.');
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
  if (NEEDS_FLOOR.has(above)) breakBlock(tx, ty - 1);
  if (id === B.LOG) hint('log', 'Press E (or Tab) to open your satchel and turn logs into planks.');
}

// Scratching a trunk brings the whole tree down.
function fellTree(tx, ty) {
  const { world, drops } = game;
  let top = ty, logs = 0;
  while (world.get(tx, top) === B.LOG) { world.set(tx, top, B.AIR); logs++; top--; }
  if (!logs) return;
  for (let y = top - 2; y <= top + 3; y++) for (let x = tx - 2; x <= tx + 2; x++) {
    if (world.get(x, y) === B.LEAVES) {
      world.set(x, y, B.AIR);
      if (rand() < 0.3) drops.spawn(B.LEAVES, 1, x * TS + 8, y * TS + 8, rand);
    }
  }
  for (let i = 0; i < logs; i++) drops.spawn(B.LOG, 1, tx * TS + 8, (ty - i) * TS + 8, rand);
}

function canPlace(id, tx, ty) {
  const { world, cat } = game;
  const here = world.get(tx, ty);
  if (here !== B.AIR && here !== B.WATER) return false;
  if (!tileInReach(tx, ty)) return false;
  const filled = (x, y) => { const t = world.get(x, y); return t !== B.AIR && t !== B.WATER; };
  if (NEEDS_FLOOR.has(id)) { if (!BLOCKS[world.get(tx, ty + 1)].solid) return false; }
  else if (!filled(tx - 1, ty) && !filled(tx + 1, ty) && !filled(tx, ty - 1) && !filled(tx, ty + 1) && !world.wall(tx, ty)) return false;
  if (BLOCKS[id].solid) {
    const x = tx * TS, y = ty * TS;
    if (x < cat.x + cat.w && x + TS > cat.x && y < cat.y + cat.h && y + TS > cat.y) return false;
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

function updateHands(dt) {
  const { inv, cat, world, dig } = game;
  const m = input.mouse;
  const vx = (m.x * renderer.dpr) / renderer.scale, vy = (m.y * renderer.dpr) / renderer.scale;
  const hb = ui.hotbarHit(vx, vy, renderer.w, renderer.h);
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
  if (m.rightPressed && it) { if (it.place !== null) place(tx, ty); else if (it.food) eatSelected(); }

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
  game.aim = renderer.toWorld(input.mouse.x, input.mouse.y);
  cat.digging = false;
  if (!ui.panelOpen) updateHands(dt);
  else game.dig.target = null;
  if (game.swipeFx) { game.swipeFx.t -= dt; if (game.swipeFx.t <= 0) game.swipeFx = null; }

  cat.step(dt, input, world, game.aim);
  for (const e of cat.events) {
    if (e.type === 'land') {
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
    } else if (e.type === 'wake') {
      ui.toast('*stretch*', 900);
    } else if (e.type === 'pounce') survival.hunger = Math.max(0, survival.hunger - SURVIVAL.pounceCost * (0.5 + e.k));
  }

  for (const m of game.critters.update(dt, world, cat, rand)) {
    caught(m);
    if (m.kind === 'mouse' && !cat.water) cat.startRoll();   // a pounce catch: happy roll
  }
  game.drops.update(dt, world, cat, (id, n) => game.inv.add(id, n));
  const asleep = cat.state === 'sleep';
  survival.update(dt, cat.activity, cat.digging, asleep);
  game.sharpT = Math.max(0, game.sharpT - dt);
  // asleep at night: time flies until morning, then the cat wakes up by itself
  if (asleep && game.sleptAtNight) {
    game.clock = (game.clock + (dt * (INTERACT.sleepClock - 1)) / DAY_LENGTH) % 1;
    if (!isNight(game.clock) && game.clock < 0.3) { cat.state = 'move'; game.sleptAtNight = false; ui.toast(`Good morning, ${game.catName}! Well rested.`, 1800); }
  }
  updatePrompt();
  if (survival.hunger < 12) hint('hungry', 'Getting hungry… Mice live in caves. Hold Space to crouch and stalk, point at where to land, release to pounce! Or swipe with left click up close.');

  if (survival.dead) die();

  game.saveT += dt;
  if (game.saveT >= AUTOSAVE_EVERY) { game.saveT = 0; save(); }
  input.endStep();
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

function interact() {
  const { cat } = game;
  if (cat.state === 'sleep' || cat.state === 'scratch') {          // Q again: stop
    if (cat.state === 'sleep') ui.toast('*stretch*', 900);
    cat.state = 'move'; game.sleptAtNight = false;
    return;
  }
  if (cat.state !== 'move' || !cat.onGround) return;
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
    ui.toast(game.sleptAtNight ? 'Zzz… sleeping until morning.' : 'A little nap. Zzz…', 1600);
  }
}

// "Q · Scratch" floating above a post or bed you can use.
function updatePrompt() {
  const el = $('prompt');
  const t = game.cat.state === 'move' ? nearbyThing() : null;
  if (!t) { el.classList.remove('show'); return; }
  el.textContent = `Q · ${INTERACTIVE[t.id]}`;
  const k = renderer.scale / renderer.dpr;
  el.style.left = (t.tx * TS + TS / 2 - renderer.cam.x) * k + 'px';
  el.style.top = (t.ty * TS - renderer.cam.y) * k - 6 + 'px';
  el.classList.add('show');
}

function caught(m) {
  const id = m.kind === 'mouse' ? 'mouse' : 'fish';
  const left = game.inv.add(id, 1);
  if (left) game.drops.spawn(id, 1, m.x, m.y, rand);
  ui.toast(m.kind === 'mouse' ? 'Caught a mouse!' : 'Caught a fish!', 1500);
  hint('eat', 'Select the food in your hotbar and press F (or right-click) to eat it.');
}

function die() {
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
  if (input.consume('eat')) { if (!eatSelected()) ui.toast('Select some food first (a mouse or a fish).', 1500); }
  if (input.consume('interact')) interact();
  if (input.consume('drop')) {
    const s = game.inv.selected();
    if (s) { const id = game.inv.takeSelected(1); game.drops.spawn(id, 1, game.cat.cx + game.cat.face * 14, game.cat.y, rand); game.drops.list.at(-1).vx = game.cat.face * 90; game.drops.list.at(-1).age = -0.6; }
  }
}

// ------------------------------------------------------------------------------------------
// Menus

const CONTROLS = `<table>
<tr><td>A / D, ← / →</td><td>Walk. Keep holding to break into a trot.</td></tr>
<tr><td>Shift</td><td>Run (makes you hungry faster).</td></tr>
<tr><td>Space (hold)</td><td>Crouch and wind up a pounce, then release to leap onto the block under the cursor. A tap is a small hop. The dotted path shows the leap; it turns red while you need more wind-up to reach. Crouching also keeps mice from noticing you.</td></tr>
<tr><td>W / ↑</td><td>Climb: next to a dirt, grass or plank wall (or pounce into one), and up tree trunks. On a wall S slides down and Space leaps off. Leaves hold you up; S drops through.</td></tr>
<tr><td>Water</td><td>Cats paddle, they don't jump: swim to the shore to climb out. S dives.</td></tr>
<tr><td>Left mouse</td><td>Paw swipe: catches a mouse or fish right in front of you. Hold it on a block to dig.</td></tr>
<tr><td>Right mouse</td><td>Place the selected block, or eat the selected food.</td></tr>
<tr><td>1-9, wheel</td><td>Choose a hotbar slot.</td></tr>
<tr><td>E / Tab</td><td>Satchel and crafting.</td></tr>
<tr><td>Q</td><td>Interact: scratch a scratching post (sharper claws dig faster for a minute), sleep in your bed (heals, and nights pass quickly). Any movement key stops.</td></tr>
<tr><td>F · G</td><td>Eat (the cat sits down to a short meal; moving stops it and keeps the food) · drop one of the selected item.</td></tr>
<tr><td>N</td><td>Skip to night / back to day (for testing).</td></tr>
<tr><td>Esc · F3</td><td>Pause · debug view.</td></tr>
</table>
<p>Hunt mice in caves and fish in ponds (pounce in from the shore, or swipe up close) to stay fed. Falls under 10 blocks don't hurt: cats land on their feet.</p>`;

const showControls = () => ui.dialog('Controls', CONTROLS, [['Got it', true]]);

// For now: jump straight to night (or back to morning).
function toggleDayNight() {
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
  hint('start', `Welcome, ${game.catName}! Hold the left mouse button on a tree trunk to scratch it down.`);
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

function openCreator() {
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
  await clearSave();
  newWorld(pickedCoat, $('cat-name').value.trim().slice(0, 16));
  save();
  resume();
}

$('btn-start').addEventListener('click', startNewWorld);
$('cat-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') startNewWorld(); });
$('btn-dice').addEventListener('click', () => { $('cat-name').value = NAMES[Math.floor(Math.random() * NAMES.length)]; });
$('btn-back').addEventListener('click', () => {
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

$('menu').addEventListener('click', async (e) => {
  const act = e.target.dataset?.act;
  if (act === 'resume') resume();
  if (act === 'daynight') { toggleDayNight(); resume(); }
  if (act === 'controls') showControls();
  if (act === 'new') confirmNewWorld();
  if (act === 'exit') {
    save();
    if (window.parent !== window) window.parent.postMessage({ type: 'games:exit' }, location.origin);
    else ui.toast('Saved. You can close this tab.');
  }
});

$('btn-controls').addEventListener('click', showControls);
$('btn-new').addEventListener('click', async () => {
  if (!$('btn-continue').hidden) return confirmNewWorld();
  openCreator();
});
$('btn-continue').addEventListener('click', resume);

addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

// ------------------------------------------------------------------------------------------
// Loop

let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  input.enabled = !game.paused && $('dialog').hidden;
  frameKeys();
  if (!game.paused && game.world) {
    acc += dt;
    while (acc >= STEP) { update(STEP); acc -= STEP; }
  } else { acc = 0; input.endStep(); }
  if (game.world) {
    if (!game.paused) renderer.follow(game.cat, dt);
    renderer.draw({ ...game, hurtT: game.survival.hurtT });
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
  if (s && s.v === 1) { loadWorld(s); $('btn-continue').hidden = false; showTitleCat(); }
  else newWorld();
  requestAnimationFrame(frame);
});
