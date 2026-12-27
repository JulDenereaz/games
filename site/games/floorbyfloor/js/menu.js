// The title screen, which is also the menu during a game: continue, new game, load, settings.
import { Sim, entityName } from './sim.js';
import { allSlots, latest, clearSlot, writeSettings, SLOTS } from './save.js';
import { $, money, el } from './ui.js';

const SETTINGS = [
  ['earnings', 'Show earnings', 'Every payment floats up from its room'],
  ['shake', 'Shake when a floor is finished', 'The picture gives a small bump'],
  ['pauseMoney', 'Pause in the money window', 'Time stands still while you read it'],
];

// Something to look at behind the title when there is no tower yet.
export function demoTower() {
  const s = new Sim({ seed: 7, cash: 1e6 });
  const add = (type, level, x) => s.tower.add({ kind: 'item', type, level, x }, true);
  for (let l = 1; l <= 6; l++) s.tower.add({ kind: 'section', level: l, x0: 12, x1: l > 4 ? 24 : 28 }, true);
  for (let l = 0; l <= 6; l++) { if (l < 6) add('stairs', l, 12); add('elevator', l, 15); }
  add('cafe', 0, 23); add('restaurant', 1, 18); add('officeL', 2, 18); add('officeS', 3, 17); add('officeS', 3, 22); add('officeL', 4, 18);
  add('double', 5, 17); add('double', 6, 17);
  s.place({ kind: 'section', level: 7, x0: 12, x1: 24 });
  return s;
}

export class Menu {
  constructor(game) {
    this.game = game;
    this.view = 'main';
    $('menu-continue').onclick = () => this.resume();
    $('menu-new').onclick = () => this.newGame();
    $('menu-load').onclick = () => this.show('load');
    $('menu-settings').onclick = () => this.show('settings');
    for (const b of document.querySelectorAll('.menu-back')) b.onclick = () => this.show('main');
    $('btn-menu').onclick = () => game.openMenu();
    $('confirm-no').onclick = () => { $('confirm').hidden = true; };
    for (const [key, name, text] of SETTINGS) {
      const row = el('label', 'setting'), box = el('input'), words = el('span', 'text');
      box.type = 'checkbox'; box.checked = game.settings[key]; box.dataset.setting = key;
      box.onchange = () => { game.settings[key] = box.checked; writeSettings(game.settings); };
      words.append(el('b', '', name), el('span', 'dim', text));
      row.append(box, words);
      $('settings').append(row);
    }
  }
  get open() { return !$('title').hidden; }

  // main, load, replace (load, but to pick the tower a new one takes the place of) or settings
  show(view = 'main') {
    this.view = view;
    $('title').hidden = false;
    document.body.classList.add('in-menu');
    const slots = allSlots(), any = slots.some(Boolean);
    for (const v of ['main', 'load', 'settings']) $(`view-${v}`).hidden = v !== (view === 'replace' ? 'load' : view);
    if (view === 'main') {
      $('menu-continue').hidden = !any && !this.game.live;
      $('menu-load').disabled = !any;
    }
    if (view === 'load' || view === 'replace') this.list(slots, view === 'replace');
  }
  hide() { $('title').hidden = $('confirm').hidden = true; document.body.classList.remove('in-menu'); }
  // Esc: one step back, and from the first page into the game.
  back() {
    if (!$('confirm').hidden) $('confirm').hidden = true;
    else if (this.view !== 'main') this.show('main');
    else if (this.game.live) this.resume();
  }

  resume() {
    if (this.game.live) { this.hide(); return; }
    const last = latest(allSlots());
    if (last) this.game.load(last); else this.show('main');
  }
  newGame() {
    const free = allSlots().findIndex((s) => !s);
    if (free < 0) this.show('replace'); else this.game.newGame(free + 1);
  }
  ask(title, text, yes, fn) {
    $('confirm-title').textContent = title; $('confirm-text').textContent = text; $('confirm-yes').textContent = yes;
    $('confirm-yes').onclick = () => { $('confirm').hidden = true; fn(); };
    $('confirm').hidden = false;
  }

  list(slots, replace) {
    $('load-title').textContent = replace ? 'Which tower makes room?' : 'Load a tower';
    $('load-text').textContent = replace ? `All ${SLOTS} places are taken. The new tower takes the place of the one you pick.` : '';
    $('slots').replaceChildren(...slots.filter(Boolean).sort((a, b) => b.at - a.at).map((s) => {
      const e = el('li'), text = el('div', 'text'), sim = new Sim({ saved: s.state }), name = `Tower ${s.slot}`;
      const when = s.at ? `, ${new Date(s.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : '';
      const top = entityName({ level: sim.tower.top(true) });
      text.append(el('b', '', `${name}: day ${sim.day}, ${money(s.state.cash)}`), el('span', 'dim', `Up to ${top.toLowerCase()}${when}`));
      e.append(text);
      const button = (label, fn) => { const b = el('button', '', label); b.onclick = fn; e.append(b); };
      if (replace) button('Replace', () => this.ask(`Replace ${name}?`, 'It will be gone for good.', 'Replace it', () => this.game.newGame(s.slot)));
      else {
        button('Play', () => (this.game.live && this.game.slot === s.slot ? this.resume() : this.game.load(s)));
        button('Delete', () => this.ask(`Delete ${name}?`, 'It will be gone for good.', 'Delete it', () => {
          clearSlot(s.slot);
          if (this.game.slot === s.slot) this.game.leave();
          this.show(allSlots().some(Boolean) ? 'load' : 'main');
        }));
      }
      return e;
    }));
  }
}
