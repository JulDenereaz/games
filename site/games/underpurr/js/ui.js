// HUD (drawn on the game canvas) and the HTML panels: inventory + crafting, menus, dialogs.
import { P } from './palette.js';
import { sprite, itemSpriteName, iconURL } from './art.js';
import { item, RECIPES, STATION_NAMES } from './items.js';
import { SURVIVAL } from './tuning.js';

const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
  '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

function drawNumber(v, n, rx, by) {   // right-aligned at rx, bottom at by
  const s = String(n);
  let x = rx - s.length * 4 + 1;
  for (const ch of s) {
    const bits = DIGITS[+ch];
    for (let i = 0; i < 15; i++) if (bits[i] === '1') {
      const px = x + (i % 3), py = by - 5 + Math.floor(i / 3);
      v.fillStyle = P.ink; v.fillRect(px + 1, py + 1, 1, 1);
      v.fillStyle = P.uiText; v.fillRect(px, py, 1, 1);
    }
    x += 4;
  }
}

const $ = (id) => document.getElementById(id);
const icon = (id) => iconURL(itemSpriteName(item(id).sprite), 2);

export class UI {
  constructor(game) {
    this.g = game;
    this.held = null;
    this.panelOpen = false;
    this.toastT = null;
    $('panel').addEventListener('contextmenu', (e) => e.preventDefault());
    const follow = (e) => { const h = $('held'); h.style.left = e.clientX + 'px'; h.style.top = e.clientY + 'px'; };
    addEventListener('pointermove', follow);
    addEventListener('pointerdown', follow, true);
    $('btn-close').addEventListener('click', () => this.closeInventory());
    $('btn-drop').addEventListener('click', () => this.dropOne());
    $('panel').addEventListener('mousedown', (e) => { if (e.target.id === 'panel') this.closeInventory(); });
  }

  // ---------------- HUD on the canvas
  hotbarRect(w, h) { const s = 20; return { x: Math.floor((w - 9 * s) / 2), y: h - s - 4, s }; }

  hotbarHit(vx, vy, w, h) {
    const r = this.hotbarRect(w, h);
    if (vy < r.y || vy > r.y + r.s || vx < r.x || vx >= r.x + 9 * r.s) return -1;
    return Math.floor((vx - r.x) / r.s);
  }

  drawHud(v, w, h) {
    const { inv, survival: s } = this.g;
    // dark plates so the icons read on bright sky too
    v.fillStyle = 'rgba(42,30,36,0.45)';
    v.fillRect(2, 2, 96, 14); v.fillRect(3, 1, 94, 16);
    v.fillRect(w - 117, 2, 114, 13); v.fillRect(w - 116, 1, 112, 15);
    // hearts (top-left)
    const hurt = s.hurtT > 0 ? 1 : 0;
    for (let i = 0; i < SURVIVAL.maxHp / 2; i++) {
      const f = Math.max(0, Math.min(2, s.hp - i * 2));
      sprite(v, 'heart' + f, 5 + i * 10, 5 + (hurt && i % 2 ? 1 : 0));
    }
    // (on a narrow screen the drop and the snowflake go below the hearts instead of beside them)
    const narrow = w < 244;
    v.save();
    if (narrow) v.translate(-98, 17);
    // wet fur: a water drop beside the hearts, emptying as the cat dries
    const wet = this.g.cat?.wet || 0;
    if (wet > 0.02) {
      const DROP = ['..#..', '.#a#.', '#aab#', '#abb#', '.###.'];
      const fill = Math.ceil(wet * 4);              // rows still full, from the bottom
      v.fillStyle = 'rgba(42,30,36,0.45)'; v.fillRect(100, 2, 11, 14);
      for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
        const ch = DROP[j][i];
        if (ch === '.') continue;
        v.fillStyle = ch === '#' ? P.ink : 4 - j < fill || j === 4 ? (ch === 'a' ? P.water3 : P.water1) : P.ui1;
        v.fillRect(103 + i, 5 + j * 2, 1, 2);
      }
    }
    // out in the cold: a snowflake beside them
    if (this.g.cold) {
      const x = wet > 0.02 ? 113 : 100;
      v.fillStyle = 'rgba(42,30,36,0.45)'; v.fillRect(x, 2, 11, 14);
      const FLAKE = ['#.#.#', '.###.', '##o##', '.###.', '#.#.#'];
      for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
        const ch = FLAKE[j][i];
        if (ch !== '.') { v.fillStyle = ch === 'o' ? P.snow1 : P.snow3; v.fillRect(x + 3 + i, 4 + j * 2, 1, 2); }
      }
    }
    v.restore();
    // hunger (top-right)
    const low = s.hunger < 4 && Math.floor(performance.now() / 300) % 2;
    for (let i = 0; i < SURVIVAL.maxHunger / 2; i++) {
      const f = Math.max(0, Math.min(2, Math.round(s.hunger) - i * 2));
      sprite(v, 'bone' + f, w - 15 - i * 11, 5 + (low && i === Math.floor(s.hunger / 2) ? -1 : 0));
    }
    // hotbar
    const r = this.hotbarRect(w, h);
    for (let i = 0; i < 9; i++) {
      const x = r.x + i * r.s, y = r.y;
      v.fillStyle = P.ink; v.fillRect(x, y, r.s, r.s);
      v.fillStyle = i === inv.sel ? P.ui2 : P.ui1; v.fillRect(x + 1, y + 1, r.s - 2, r.s - 2);
      if (i === inv.sel) { v.fillStyle = P.cream; v.fillRect(x, y, r.s, 1); v.fillRect(x, y + r.s - 1, r.s, 1); v.fillRect(x, y, 1, r.s); v.fillRect(x + r.s - 1, y, 1, r.s); }
      const sl = inv.slots[i];
      if (sl) {
        sprite(v, itemSpriteName(item(sl.id).sprite), x + 2, y + 2);
        if (sl.n > 1) drawNumber(v, sl.n, x + r.s - 2, y + r.s - 1);
      }
      if (i < 9) { v.fillStyle = 'rgba(251,231,198,0.35)'; v.fillRect(x + 2, y + 2, 1, 1); }
    }
    // claws being worn, left of the hotbar
    const c = inv.claws();
    if (c.id) {
      v.fillStyle = P.ink; v.fillRect(r.x - 24, r.y, 20, 20);
      v.fillStyle = P.ui0; v.fillRect(r.x - 23, r.y + 1, 18, 18);
      sprite(v, itemSpriteName(item(c.id).sprite), r.x - 22, r.y + 2);
    }
  }

  // ---------------- messages
  toast(text, ms = 2600) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  itemName(text) {
    const el = $('itemname');
    el.textContent = text || '';
    el.classList.toggle('show', !!text);
    clearTimeout(this.nameT);
    this.nameT = setTimeout(() => el.classList.remove('show'), 1400);
  }

  // ---------------- inventory and crafting panel
  toggleInventory() { this.panelOpen ? this.closeInventory() : this.openInventory(); }

  openInventory() {
    this.panelOpen = true;
    $('panel').hidden = false;
    this.renderPanel();
  }

  closeInventory() {
    if (this.held) { const left = this.g.inv.add(this.held.id, this.held.n); if (left) this.g.dropAtCat(this.held.id, left); this.held = null; }
    this.panelOpen = false;
    $('panel').hidden = true;
    this.renderHeld();
  }

  renderHeld() {
    const h = $('held');
    if (!this.held) { h.hidden = true; return; }
    h.hidden = false;
    h.innerHTML = `<img src="${icon(this.held.id)}">${this.held.n > 1 ? `<span>${this.held.n}</span>` : ''}`;
  }

  slotEl(i) {
    const s = this.g.inv.slots[i];
    const el = document.createElement('div');
    el.className = 'slot' + (i === this.g.inv.sel ? ' sel' : '');
    if (s) {
      el.innerHTML = `<img src="${icon(s.id)}" alt="">${s.n > 1 ? `<span>${s.n}</span>` : ''}`;
      el.title = item(s.id).name;
    }
    // mouse: left takes or puts, right splits. Touch: a tap, or a long press to split (the panel can
    // still be scrolled by dragging on the slots).
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') { e.preventDefault(); this.clickSlot(i, e.button === 2); return; }
      clearTimeout(this.pressT);
      this.pressT = setTimeout(() => { this.pressT = null; this.clickSlot(i, true); }, 400);
    });
    el.addEventListener('pointercancel', () => { clearTimeout(this.pressT); this.pressT = null; });
    el.addEventListener('click', () => {
      if (!this.pressT) return;                    // the mouse, or a long press that already split
      clearTimeout(this.pressT); this.pressT = null;
      this.clickSlot(i, false);
    });
    return el;
  }

  // The Drop button (touch): one of what is in hand, or of the selected item.
  dropOne() {
    const h = this.held;
    if (!h) { this.g.dropSelected(); return; }
    this.g.throwItem(h.id);
    if (!--h.n) this.held = null;
    this.renderPanel();
  }

  clickSlot(i, right) {
    const inv = this.g.inv, slots = inv.slots;
    const s = slots[i];
    const h = this.held;
    if (!right) {
      if (!h) { this.held = s; slots[i] = null; }
      else if (!s) { slots[i] = h; this.held = null; }
      else if (s.id === h.id) {
        const k = Math.min(h.n, inv.max(s.id) - s.n); s.n += k; h.n -= k;
        if (!h.n) this.held = null;
      } else { slots[i] = h; this.held = s; }
    } else {
      if (!h && s) { const k = Math.ceil(s.n / 2); this.held = { id: s.id, n: k }; s.n -= k; if (!s.n) slots[i] = null; }
      else if (h && (!s || (s.id === h.id && s.n < inv.max(s.id)))) {
        if (!s) slots[i] = { id: h.id, n: 1 }; else s.n++;
        h.n--; if (!h.n) this.held = null;
      }
    }
    inv.onChange();
    this.renderPanel();
  }

  renderPanel() {
    if (!this.panelOpen) return;
    const main = $('inv-main'), hot = $('inv-hot');
    main.replaceChildren(); hot.replaceChildren();
    for (let i = 9; i < 36; i++) main.appendChild(this.slotEl(i));
    for (let i = 0; i < 9; i++) hot.appendChild(this.slotEl(i));
    const c = this.g.inv.claws();
    $('wearing').innerHTML = c.id ? `Wearing <img src="${icon(c.id)}"> <b>${item(c.id).name}</b>` : 'Bare paws: dirt, sand and wood only. Craft claws to dig stone.';

    const near = this.g.stations();
    $('stations').textContent = [...near].map((s) => STATION_NAMES[s]).join(' · ') || 'paws only';
    const list = $('recipes');
    list.replaceChildren();
    const inv = this.g.inv;
    for (const r of RECIPES) {
      const atOk = !r.at || near.has(r.at);
      const can = atOk && inv.has(r.in);
      const el = document.createElement('button');
      el.className = 'recipe' + (can ? '' : ' off') + (atOk ? '' : ' far');
      const [oid, on] = r.out;
      el.innerHTML = `<img class="out" src="${icon(oid)}"><span class="name">${item(oid).name}${on > 1 ? ' ×' + on : ''}</span>` +
        `<span class="ins">${r.in.map(([id, n]) => `<span class="${inv.count(id) >= n ? '' : 'miss'}"><img src="${icon(id)}">${n}</span>`).join('')}</span>` +
        (atOk ? '' : `<span class="needs">needs ${STATION_NAMES[r.at]}</span>`);
      el.title = `${item(oid).name}: ${r.in.map(([id, n]) => `${n} ${item(id).name}`).join(', ')}`;
      el.addEventListener('click', () => this.g.craft(r));
      list.appendChild(el);
    }
    this.renderHeld();
  }

  // ---------------- menus
  dialog(title, html, buttons) {
    return new Promise((resolve) => {
      $('dialog-title').textContent = title;
      $('dialog-body').innerHTML = html;
      const bar = $('dialog-buttons');
      bar.replaceChildren();
      for (const [label, value] of buttons) {
        const b = document.createElement('button');
        b.textContent = label;
        b.addEventListener('click', () => { $('dialog').hidden = true; resolve(value); });
        bar.appendChild(b);
      }
      $('dialog').hidden = false;
      bar.lastChild?.focus({ preventScroll: true });
      $('dialog').scrollTop = 0;
    });
  }
}
