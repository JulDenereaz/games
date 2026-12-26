// Every sprite, painted in code from the palette. Light comes from the top left.
// A floor is 40 px high: 3 px of ceiling, the room, and 3 px of slab people stand on (y = 37).
// Windows are real holes with a hint of glass, so the city and the time of day show through.
import { P, rgba } from './palette.js';
import { CELL, FLOOR_H, PEOPLE } from './tuning.js';
import { ITEMS } from './rooms.js';
import { rng } from './noise.js';

const FLOOR_Y = 37, TOP = 3;

class Pix {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.c = document.createElement('canvas');
    this.c.width = w; this.c.height = h;
    this.x = this.c.getContext('2d');
  }
  r(x, y, w, h, c) { this.x.fillStyle = c; this.x.fillRect(x, y, w, h); return this; }
  // a box with a light top/left edge and a dark bottom
  box(x, y, w, h, base, hi, lo) {
    this.r(x, y, w, h, base).r(x, y, w, 1, hi);
    if (lo) this.r(x, y + h - 1, w, 1, lo);
    return this;
  }
  hole(x, y, w, h) {
    this.x.clearRect(x, y, w, h);
    this.r(x, y, w, h, rgba(P.glass, 0.16));
    for (let i = 0; i < h; i++) { const d = Math.round((h - i) * 0.5); if (d + 1 < w) this.r(x + d, y + i, 1, 1, rgba(P.white, 0.35)); }
    return this;
  }
}

// ---- characters from small text pictures ----
const INK = { y: P.hat, Y: P.hatHi, s: P.skin, k: P.ink, o: P.vest, O: P.vestHi, b: P.jeans, B: P.boots, h: P.metal2, H: P.metal3, w: P.wood2 };
function figure(rows, colors = INK) {
  const w = Math.max(...rows.map((r) => r.length)) + 2, h = rows.length + 2, p = new Pix(w, h);
  const at = (x, y) => { const c = rows[y]?.[x]; return c && c !== '.' ? colors[c] : null; };
  for (let y = -1; y <= rows.length; y++) for (let x = -1; x < w - 1; x++) {
    const c = at(x, y);
    if (c) p.r(x + 1, y + 1, 1, 1, c);
    else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) p.r(x + 1, y + 1, 1, 1, P.ink);
  }
  return p.c;
}
function flip(c) {
  const p = new Pix(c.width, c.height);
  p.x.translate(c.width, 0); p.x.scale(-1, 1); p.x.drawImage(c, 0, 0);
  return p.c;
}
const HEAD = ['...yYyy.....', '..yyYyyyy...', '...ssks.....', '...ssss.....'];
const TORSO = ['..ooOoo.....', '..soOos.....', '..sOOOs.....', '...ooo......'];
const LEGS = ['...bbb......', '...b.b......', '...b.b......', '...BBBB.....'];
const BUILDER = {
  stand: [...HEAD, ...TORSO, ...LEGS],
  walk0: [...HEAD, ...TORSO, '...bbb......', '..bb.bb.....', '..b...b.....', '..BB..BB....'],
  walk1: [...HEAD, ...TORSO, '...bbb......', '...bbb......', '....bb......', '....BBB.....'],
  swing0: ['...yYyy.hhH.', '..yyYyyyyw..', '...ssks..w..', '...ssss.s...', '..ooOooss...', '..soOo......', '..sOOO......', '...ooo......', ...LEGS],
  swing1: [...HEAD, '..ooOoo.....', '..soOosswwh.', '..sOOO....H.', '...ooo....h.', ...LEGS],
};

// ---- the people of the tower: a few hair cuts, clothes and colours, mixed by number ----
const HAIR = [['..hhhh..', '.hhhhh..', '..hsks..', '..ssss..'], ['..hhhh..', '.hhhhhh.', '.hhsks..', '.hhsss..'], ['...hh...', '..hhhh..', '..ssks..', '..ssss..']];
const TOP_ROWS = ['..tttt..', '.tTttts.', '.sTttts.', '..tttt..'];
const POSES = {
  stand: [...TOP_ROWS, '..pppp..', '..p..p..', '..p..p..', '..ff.ff.'],
  walk0: [...TOP_ROWS, '..pppp..', '.pp..pp.', '.p....p.', '.ff...ff'],
  walk1: [...TOP_ROWS, '..pppp..', '...pp...', '...pp...', '...fff..'],
  sit: [...TOP_ROWS, '..ppppp.', '..ppppp.', '.....pp.', '.....fff'],
};
const SKINS = ['skinA', 'skinB', 'skinC', 'skinD'], HAIRS = ['hairA', 'hairB', 'hairC', 'hairD', 'hairE'];
const TOPS = [['blue1', 'blue2'], ['red1', 'red2'], ['teal1', 'teal2'], ['cream', 'white'], ['plum1', 'plum2'], ['leaf2', 'leaf3'], ['gold', 'lamp']];
const PANTS = ['navy', 'metal0', 'wood1', 'jeans', 'plum0'];
function personSprites(i) {
  const [t, T] = TOPS[i % TOPS.length], out = {};
  const colors = { h: P[HAIRS[(i * 3) % HAIRS.length]], s: P[SKINS[(i * 5 + (i >> 2)) % SKINS.length]], k: P.ink, t: P[t], T: P[T], p: P[PANTS[(i * 2) % PANTS.length]], f: P.ink };
  for (const [pose, rows] of Object.entries(POSES)) { const c = figure([...HAIR[i % HAIR.length], ...rows], colors); out[pose] = [c, flip(c)]; }
  return out;
}

// ---- the bare floor, one cell at a time, stage by stage (0 frame, 1 slab, 2 walls, 3 windows) ----
function slab(p, w, under) {
  p.r(0, 0, w, TOP, under ? P.stone1 : P.plaster0).r(0, 0, w, 1, under ? P.stone0 : P.brick0);
  p.r(0, FLOOR_Y, w, 3, P.stone1).r(0, FLOOR_Y, w, 1, P.wood3).r(0, FLOOR_Y + 2, w, 1, P.stone0);
}
function steel(p, odd) {
  p.r(0, 0, CELL, 3, P.steel1).r(0, 0, CELL, 1, P.steel3).r(0, 2, CELL, 1, P.steel0);
  if (!odd) {
    p.r(0, 3, 4, 37, P.steel1).r(0, 3, 1, 37, P.steel3).r(3, 3, 1, 37, P.steel0);
    for (let y = 7; y < 38; y += 6) p.r(1, y, 1, 1, P.steel0);
  }
  for (let i = 0; i < 16; i++) p.r(i, odd ? 34 - i * 2 + 2 : 38 - i, 1, 2, P.steel0);      // brace
}
function cellSprite(stage, odd, under) {
  const p = new Pix(CELL, FLOOR_H);
  if (under) {
    p.r(0, 0, CELL, FLOOR_H, P.dirt0);
    const r = rng(odd ? 7 : 3);
    for (let i = 0; i < 16; i++) p.r(Math.floor(r() * 15), Math.floor(r() * 38), 2, 1, P.dirt1);
    if (stage >= 1) {
      p.r(0, 1, CELL, 3, P.wood2).r(0, 1, CELL, 1, P.wood3).r(0, 3, CELL, 1, P.wood0);
      if (!odd) p.r(2, 4, 3, 36, P.wood1).r(2, 4, 1, 36, P.wood3);
    }
    if (stage >= 2) {
      p.r(0, 0, CELL, FLOOR_H, P.stone2);
      for (let y = 12; y < 36; y += 11) p.r(0, y, CELL, 1, P.stone1);
      p.r(odd ? 4 : 12, 7, 1, 1, P.stone1).r(odd ? 4 : 12, 28, 1, 1, P.stone1);
      slab(p, CELL, true);
    }
    if (stage >= 3) {
      p.r(0, 27, CELL, 10, P.stone1).r(0, 27, CELL, 1, P.gold);
      if (!odd) p.r(11, 3, 5, 2, P.lamp); else p.r(0, 3, 5, 2, P.lamp);
    }
    return p.c;
  }
  if (stage <= 1) {
    steel(p, odd);
    if (stage === 1) p.r(0, 36, CELL, 4, P.stone2).r(0, 36, CELL, 1, P.stone3).r(0, 39, CELL, 1, P.stone0).r(0, 0, CELL, 3, P.metal1).r(0, 0, CELL, 1, P.metal2);
    return p.c;
  }
  p.r(0, 0, CELL, FLOOR_H, stage === 2 ? P.stone3 : P.plaster2);
  if (stage === 2) for (let y = 5; y < 37; y += 5) p.r(0, y, CELL, 1, P.stone2).r((y * 3) % 13, y - 4, 1, 4, P.stone2);
  else p.r(0, 29, CELL, 8, P.wood2).r(0, 29, CELL, 1, P.wood3).r(odd ? 5 : 10, 30, 1, 7, P.wood1);
  const x = odd ? 0 : 4, wx = 12;
  if (stage === 2) p.x.clearRect(x, 9, wx, 16);
  else {
    p.r(odd ? 0 : 3, 8, 13, 18, P.white);
    p.hole(x, 9, wx, 16);
    p.r(odd ? 0 : 15, 9, 1, 16, P.white).r(odd ? 0 : 2, 26, 14, 1, P.plaster0);
    p.r(odd ? 0 : 13, 3, 3, 2, P.lamp);
  }
  slab(p, CELL, false);
  return p.c;
}

// ---- rooms ----
// The empty room: wallpaper, skirting, side walls. In basements windows become pictures.
class RoomArt extends Pix {
  constructor(cells, wall, dado, floor, under) {
    super(cells * CELL, FLOOR_H);
    this.under = under;
    this.r(0, 0, this.w, FLOOR_H, wall);
    if (dado) this.r(0, 28, this.w, 9, dado);
    slab(this, this.w, under);
    if (floor) this.r(0, FLOOR_Y, this.w, 1, floor);
  }
  window(x, y, w, h, frame = P.white) {
    if (this.under) {
      this.r(x, y, w, h, P.wood1).r(x + 1, y + 1, w - 2, h - 2, P.blue2).r(x + 1, y + Math.floor(h / 2), w - 2, Math.ceil(h / 2) - 1, P.leaf2);
      return this;
    }
    this.r(x - 1, y - 1, w + 2, h + 2, frame);
    this.hole(x, y, w, h);
    if (w > 11) this.r(x + (w >> 1), y, 1, h, frame);
    return this.r(x - 2, y + h + 1, w + 4, 1, P.plaster0);
  }
  curtains(x, y, w, h, c, hi) {
    this.r(x - 3, y - 2, w + 6, 1, P.wood1);
    for (const cx of [x - 3, x + w]) this.r(cx, y - 1, 3, h + 3, c).r(cx, y - 1, 1, h + 3, hi);
    return this;
  }
  door(x, c = P.wood1, hi = P.wood2) { return this.r(x - 1, 14, 12, 23, P.wood0).box(x, 15, 10, 22, c, hi).r(x + 2, 18, 6, 6, hi).r(x + 7, 27, 1, 2, P.gold); }
  pendant(x, c, drop = 4) { return this.r(x, 3, 1, drop, P.ink).r(x - 2, 3 + drop, 5, 2, c).r(x - 1, 5 + drop, 3, 1, P.lamp); }
  plant(x, big) {
    const h = big ? 14 : 8;
    this.r(x + 1, 37 - 5, 5, 5, P.brick2).r(x + 1, 32, 5, 1, P.brick3);
    this.r(x + 3, 32 - h + 3, 1, h - 3, P.leaf1);
    this.r(x, 32 - h + 2, 3, 4, P.leaf2).r(x + 4, 32 - h, 3, 5, P.leaf2).r(x + 2, 32 - h - 1, 2, 4, P.leaf3).r(x + 1, 28, 2, 3, P.leaf1).r(x + 5, 28, 2, 3, P.leaf3);
    return this;
  }
  picture(x, y, w, h, c1, c2) { return this.r(x, y, w, h, P.wood1).r(x + 1, y + 1, w - 2, h - 2, c1).r(x + 2, y + (h >> 1), w - 4, (h >> 1) - 1, c2); }
  bed(x, w, c, hi) {
    this.r(x, 23, 2, 14, P.wood1).r(x, 23, 2, 1, P.wood3);
    this.r(x + 2, 31, w, 4, P.wood1).r(x + 2, 35, 2, 2, P.wood0).r(x + w - 1, 35, 2, 2, P.wood0);
    this.r(x + 2, 28, w, 4, P.white).r(x + 9, 27, w - 7, 6, c).r(x + 9, 27, w - 7, 1, hi).r(x + 9, 32, w - 7, 1, P.ink);
    return this.r(x + 3, 26, 6, 3, P.cream).r(x + 3, 26, 6, 1, P.white);
  }
  table(x, w, top = P.wood3, leg = P.wood1) { return this.r(x, 28, w, 2, top).r(x, 29, w, 1, P.wood2).r(x + (w >> 1) - 1, 30, 2, 6, leg).r(x + (w >> 1) - 3, 36, 6, 1, leg); }
  chair(x, left, c = P.red1) { return this.r(left ? x : x + 5, 24, 1, 8, P.wood1).r(x, 31, 6, 2, c).r(x, 33, 1, 4, P.wood1).r(x + 5, 33, 1, 4, P.wood1); }
  desk(x, c) {
    this.r(x, 28, 17, 2, P.wood3).r(x, 30, 1, 7, P.wood1).r(x + 12, 30, 5, 7, P.wood2).r(x + 13, 32, 3, 1, P.wood0).r(x + 13, 35, 3, 1, P.wood0);
    this.r(x + 7, 20, 9, 7, P.metal0).r(x + 8, 21, 7, 5, P.screen).r(x + 9, 22, 4, 1, P.white).r(x + 9, 24, 3, 1, c).r(x + 11, 27, 2, 1, P.metal0);
    this.r(x + 3, 27, 3, 1, P.white);
    return this.r(x - 5, 25, 2, 7, c).r(x - 5, 31, 7, 2, c).r(x - 2, 33, 1, 3, P.metal0).r(x - 4, 36, 5, 1, P.metal0);     // chair
  }
  ends() { return this.r(0, TOP, 1, FLOOR_Y - TOP, P.wood0).r(this.w - 1, TOP, 1, FLOOR_Y - TOP, P.wood0); }
}

const ROOMS = {
  entrance(u) {
    const p = new RoomArt(6, P.plaster3, P.brick2, P.stone3, u);
    p.r(0, 28, p.w, 1, P.gold);
    p.r(24, 8, 48, 29, P.wood1).r(24, 8, 48, 1, P.gold);
    for (const x of [27, 49]) { p.r(x, 11, 20, 26, P.gold); p.hole(x + 1, 12, 18, 25); }
    p.r(44, 23, 2, 5, P.gold).r(50, 23, 2, 5, P.gold);
    p.r(20, 5, 56, 4, P.red1).r(20, 5, 56, 1, P.red2);
    for (let x = 22; x < 76; x += 8) p.r(x, 6, 4, 3, P.cream);
    return p.plant(6, true).plant(82, true);
  },
  stairs(u) {
    const p = new RoomArt(3, P.plaster1, null, null, u);
    p.r(0, 3, 48, 1, P.plaster0);
    for (let i = 0; i < 12; i++) {
      const x = i * 4, y = 34 - i * 3;
      p.r(x, y, 4, 3, P.wood2).r(x, y, 4, 1, P.wood3).r(x, y + 3, 4, 2, P.wood0);
      if (y - 9 > 0) p.r(x + 1, y - 9, 1, 9, P.metal1);
    }
    for (let i = 0; i < 34; i++) p.r(i, Math.max(0, 25 - Math.floor(i * 0.75)), 2, 1, P.red1);
    return p.r(34, 24, 9, 6, P.leaf1).r(35, 25, 7, 4, P.leaf3).r(38, 26, 2, 2, P.white).ends();
  },
  // an open shaft: the cars are drawn on top as they pass
  elevator(u) {
    const p = new Pix(32, FLOOR_H);
    p.r(0, 0, 32, 40, P.ui0).r(4, 0, 24, 40, P.ink);
    for (const x of [6, 25]) p.r(x, 0, 1, 40, P.metal0);
    for (let y = 6; y < 40; y += 10) p.r(5, y, 22, 1, P.stone0);
    p.r(0, 0, 3, 40, P.metal1).r(0, 0, 1, 40, P.metal2).r(29, 0, 3, 40, P.metal1).r(31, 0, 1, 40, P.metal0);
    p.r(0, 37, 4, 3, P.gold).r(28, 37, 4, 3, P.gold).r(0, 3, 4, 1, P.gold).r(28, 3, 4, 1, P.gold);
    return p.r(1, 24, 1, 2, P.lamp);
  },
  single(u) {
    const p = new RoomArt(3, P.teal2, P.teal1, P.wood3, u);
    p.window(23, 9, 14, 12).curtains(23, 9, 14, 12, P.cream, P.white);
    p.bed(3, 24, P.red1, P.red2).picture(6, 10, 9, 8, P.cream, P.leaf2);
    p.box(36, 30, 7, 7, P.wood2, P.wood3).r(39, 27, 1, 3, P.gold).r(37, 24, 5, 3, P.lamp);
    return p.ends();
  },
  double(u) {
    const p = new RoomArt(5, P.plum2, P.plum1, P.wood3, u);
    p.window(38, 8, 24, 14).curtains(38, 8, 24, 14, P.gold, P.lamp);
    p.box(3, 30, 6, 7, P.wood2, P.wood3).r(5, 27, 1, 3, P.gold).r(3, 24, 5, 3, P.lamp);
    p.bed(10, 32, P.blue1, P.blue2).picture(13, 9, 14, 9, P.dusk1, P.blue0);
    p.r(47, 27, 11, 3, P.leaf2).r(46, 30, 14, 5, P.leaf2).r(46, 30, 14, 1, P.leaf3).r(47, 35, 2, 2, P.wood0).r(57, 35, 2, 2, P.wood0);
    return p.plant(69, true).ends();
  },
  housekeeping(u) {
    const p = new RoomArt(3, P.plaster3, P.blue2, P.stone3, u);
    p.r(3, 9, 18, 28, P.wood1);
    for (let i = 0; i < 4; i++) p.r(4, 10 + i * 7, 16, 6, P.wood0).r(5, 12 + i * 7, 7, 4, i % 2 ? P.white : P.blue2).r(13, 13 + i * 7, 6, 3, i % 2 ? P.pink : P.white);
    p.r(26, 22, 15, 11, P.metal1).r(26, 22, 15, 1, P.metal3).r(27, 24, 8, 8, P.white).r(36, 25, 4, 7, P.teal1).r(41, 18, 1, 5, P.metal2);
    p.r(28, 34, 3, 3, P.ink).r(37, 34, 3, 3, P.ink).r(38, 9, 1, 13, P.wood3).r(36, 20, 5, 3, P.cream);
    return p.pendant(30, P.metal1, 2).ends();
  },
  officeS(u) {
    const p = new RoomArt(5, P.plaster3, P.plaster1, P.teal1, u);
    p.window(6, 8, 20, 11).window(52, 8, 20, 11).picture(33, 8, 13, 9, P.white, P.blue1);
    p.desk(9, P.teal1).desk(38, P.accent1);
    p.r(64, 24, 12, 13, P.metal1).r(64, 24, 12, 1, P.metal3).r(65, 26, 10, 4, P.metal2).r(65, 32, 10, 4, P.metal2).r(69, 27, 2, 1, P.ink).r(69, 33, 2, 1, P.ink);
    return p.r(66, 21, 5, 3, P.leaf2).ends();
  },
  officeL(u) {
    const p = new RoomArt(9, P.plaster3, P.blue2, P.blue0, u);
    for (const x of [7, 33, 59]) p.window(x, 8, 20, 11);
    p.desk(9, P.blue1).desk(35, P.accent1).desk(61, P.blue1);
    p.r(84, TOP, 1, 34, P.metal2).r(85, TOP, 58, 34, rgba(P.glass, 0.25));
    p.r(94, 8, 34, 13, P.metal1).r(95, 9, 32, 11, P.white);
    p.r(98, 16, 4, 3, P.teal1).r(104, 13, 4, 6, P.accent2).r(110, 11, 4, 8, P.red1).r(116, 11, 9, 1, P.metal2).r(116, 14, 7, 1, P.metal2);
    p.r(92, 27, 38, 2, P.wood3).r(92, 29, 38, 1, P.wood1).r(98, 30, 3, 7, P.wood1).r(121, 30, 3, 7, P.wood1);
    for (const x of [87, 131]) p.r(x + (x > 100 ? 4 : 0), 24, 2, 8, P.blue1).r(x, 31, 6, 2, P.blue1).r(x + 2, 33, 2, 4, P.metal0);
    for (const x of [100, 110, 118]) p.r(x, 26, 4, 1, P.white);
    return p.pendant(111, P.blue0, 2).plant(135, true).ends();
  },
  cafe(u) {
    const p = new RoomArt(5, P.brick3, P.brick1, P.wood3, u);
    p.window(44, 9, 28, 13, P.wood1);
    p.r(3, 9, 24, 12, P.ink).r(5, 11, 9, 1, P.cream).r(5, 14, 12, 1, P.uiDim).r(5, 17, 10, 1, P.uiDim).r(20, 12, 4, 4, P.gold);
    p.r(2, 26, 34, 11, P.wood1).r(1, 25, 36, 2, P.wood3).r(5, 29, 12, 6, P.cream).r(7, 32, 3, 2, P.pink).r(12, 31, 3, 3, P.coffee);
    p.r(20, 17, 11, 8, P.metal2).r(20, 17, 11, 1, P.metal3).r(22, 20, 3, 3, P.ink).r(27, 20, 2, 2, P.red1).r(33, 23, 2, 2, P.white);
    p.table(51, 14).chair(43, true).chair(67, false).r(54, 26, 3, 2, P.white).r(60, 26, 3, 2, P.white);
    return p.pendant(39, P.accent2, 3).ends();
  },
  shop(u) {
    const p = new RoomArt(6, P.cream, P.pink, P.wood3, u);
    p.window(6, 10, 26, 13, P.teal0);
    p.r(3, 5, 34, 4, P.teal1);
    for (let x = 3; x < 37; x += 8) p.r(x, 5, 4, 4, P.white);
    p.r(40, 14, 26, 1, P.metal1).r(40, 14, 1, 23, P.metal1).r(65, 14, 1, 23, P.metal1);
    [P.red1, P.blue1, P.gold, P.plum1, P.leaf2].forEach((c, i) => p.r(42 + i * 5, 15, 3, 2, P.metal2).r(42 + i * 5, 17, 4, 11 + (i % 2) * 3, c));
    for (let i = 0; i < 3; i++) p.r(71, 11 + i * 7, 21, 1, P.wood1).r(73 + i, 7 + i * 7, 4, 4, [P.red1, P.gold, P.teal1][i]).r(80 + i * 2, 6 + i * 7, 5, 5, [P.blue1, P.plum1, P.accent2][i]);
    p.r(71, 28, 21, 9, P.wood2).r(70, 27, 23, 2, P.wood3).r(83, 22, 7, 5, P.metal0).r(84, 23, 5, 2, P.screen);
    p.r(13, 25, 5, 9, P.red1).r(12, 28, 7, 6, P.red1).r(14, 21, 3, 4, P.skin).r(15, 34, 1, 3, P.metal0);
    return p.ends();
  },
  restaurant(u) {
    const p = new RoomArt(9, P.plum1, P.plum0, P.red0, u);
    p.r(0, 28, p.w, 1, P.gold).window(10, 8, 28, 14, P.gold).window(54, 8, 28, 14, P.gold);
    for (const x of [14, 58]) {
      p.r(x - 1, 27, 20, 7, P.white).r(x - 1, 27, 20, 1, P.cream).r(x + 7, 34, 3, 3, P.wood1);
      p.r(x + 8, 24, 1, 3, P.cream).r(x + 8, 22, 1, 2, P.gold).r(x + 1, 26, 4, 1, P.metal3).r(x + 13, 26, 4, 1, P.metal3);
      p.chair(x - 9, true).chair(x + 21, false);
      p.pendant(x + 8, P.gold, 2);
    }
    p.r(97, 7, 44, 14, P.wood0);
    for (let i = 0; i < 10; i++) p.r(99 + i * 4, 9 + (i % 3), 2, 5 - (i % 3), [P.leaf2, P.red1, P.gold][i % 3]).r(99 + i * 4, 17, 2, 3, P.metal3);
    p.r(97, 14, 44, 1, P.wood2).r(97, 26, 44, 11, P.wood1).r(96, 25, 46, 2, P.wood3);
    for (let x = 101; x < 138; x += 9) p.r(x, 29, 6, 6, P.wood2);
    for (const x of [103, 115, 127]) p.r(x, 31, 7, 2, P.red1).r(x + 3, 33, 1, 4, P.metal2);
    return p.ends();
  },
};

export const art = { cells: [], under: [], rooms: {}, builder: {}, people: [] };

export function buildArt() {
  for (let s = 0; s < 4; s++) {
    art.cells.push([cellSprite(s, false, false), cellSprite(s, true, false)]);
    art.under.push([cellSprite(s, false, true), cellSprite(s, true, true)]);
  }
  for (const type of Object.keys(ITEMS)) art.rooms[type] = [ROOMS[type](false).c, ROOMS[type](true).c];
  for (let i = 0; i < PEOPLE.looks; i++) art.people.push(personSprites(i));
  for (const [k, rows] of Object.entries(BUILDER)) { const c = figure(rows); art.builder[k] = [c, flip(c)]; }
}
export const roomSprite = (type, level) => art.rooms[type][level < 0 ? 1 : 0];

// A picture for the build menu.
export function iconURL(type) {
  const w = type === 'floor' ? 64 : ITEMS[type] ? ITEMS[type].w * CELL : 32, p = new Pix(w, FLOOR_H);
  p.r(0, 0, w, FLOOR_H, P.sky1).r(0, 20, w, 20, P.sky2);
  if (type === 'floor') for (let i = 0; i < 4; i++) p.x.drawImage(art.cells[i < 2 ? 0 : 3][i % 2], i * CELL, 0);
  else if (type === 'remove') {
    p.r(0, 0, w, FLOOR_H, P.ui0);
    for (let i = 0; i < 20; i++) p.r(6 + i, 10 + i, 3, 2, P.red1).r(25 - i, 10 + i, 3, 2, P.red1);
  } else if (type === 'elevator' || type === 'car') {
    p.x.drawImage(roomSprite('elevator', 1), 0, 0);
    drawCab(p.x, 5, 7, 22);
    if (type === 'car') p.r(20, 4, 9, 3, P.good).r(23, 1, 3, 9, P.good);
  } else p.x.drawImage(roomSprite(type, 1), 0, 0);
  return p.c.toDataURL();
}

// An elevator car, 30 px high, with room for the riders to be seen.
export function drawCab(g, x, y, w) {
  const R = (a, b, c, d, col) => { g.fillStyle = col; g.fillRect(a, b, c, d); };
  R(x, y, w, 32, P.metal1); R(x + 1, y + 3, w - 2, 27, P.plaster2); R(x + 1, y + 3, w - 2, 1, P.lamp);
  R(x + 1, y + 20, w - 2, 1, P.wood2); R(x, y, w, 1, P.metal3); R(x, y + 30, w, 2, P.gold);
}
