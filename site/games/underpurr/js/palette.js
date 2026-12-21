// The shared theme. Every sprite and every UI colour comes from here:
// change these values and the whole game follows. Cozy and warm, 4 shades per family
// (0 = darkest, 3 = lightest) so all materials shade the same way.
export const P = {
  ink: '#2a1e24',       // outlines, deepest shadow
  night: '#3a2c3f',

  grass0: '#2f5338', grass1: '#4a7a3d', grass2: '#76a646', grass3: '#b3d25e',
  dirt0: '#4a2d26', dirt1: '#6d4333', dirt2: '#926141', dirt3: '#b98853',
  stone0: '#3c3846', stone1: '#585264', stone2: '#7b7485', stone3: '#a39aa6',
  wood0: '#4a2d22', wood1: '#77482d', wood2: '#a66c3b', wood3: '#d19b5c',
  leaf0: '#244334', leaf1: '#355f42', leaf2: '#4e8648', leaf3: '#80b55a',
  sand0: '#a3784b', sand1: '#cfa564', sand2: '#e7ca89', sand3: '#f5e2af',
  water0: '#2c4d78', water1: '#3e72a1', water2: '#5ea1c2', water3: '#9fd1da',
  snow0: '#8fa3bf', snow1: '#c3d1e0', snow2: '#e6edf3', snow3: '#ffffff',
  pine0: '#1b3631', pine1: '#284d42', pine2: '#3a6852', pine3: '#5b8c63',
  petalY: '#f3cf55', petalW: '#fbf3dc', petalP: '#d98ab8', petalB: '#8fb3e6',
  reed0: '#5e3a24', reed1: '#86532f',
  coal: '#1e1a22', coal1: '#3a3440',
  copper1: '#b95a2c', copper2: '#e68a48', copper3: '#f7c08a',
  iron1: '#b8a293', iron2: '#e3d3c1', iron3: '#fff4e4',

  fur0: '#7a3a1e', fur1: '#bf672a', fur2: '#e6934a', fur3: '#f6bf78',
  cream: '#fbe7c6', pink: '#e79a8f', eye: '#9bcf55',
  mouse1: '#8c7f7a', mouse2: '#b5a9a0', fish1: '#4f8fb0', fish2: '#9fd1da', fishFin: '#e68a48',
  bird0: '#5a3b2a', bird1: '#8d6243', bird2: '#c69c6d', birdBelly: '#ead7b5', beak: '#e8a23a', robin: '#d0583a', robinBack: '#77675d',
  red0: '#8e2f2f', red1: '#d24f43', red2: '#f08a6e',
  flame1: '#e8742f', flame2: '#f6b94a', flame3: '#fff0b0',

  sky0: '#79b1d2', sky1: '#b8d6dc', sky2: '#f4d6a6',
  dusk0: '#5d5a92', dusk1: '#d9846e', dusk2: '#f5b866',
  night0: '#121029', night1: '#221f45', night2: '#3b2f55',
  nightShade: '#0f0c20',  // colour of the darkness at night and deep underground
  shadow: '#1c1838',      // colour of the shade from the sun and the moon
  sun: '#fff0b0', sunEdge: '#f6b94a', moon: '#efe6d2', moonShade: '#c9bfae', star: '#fbf3dc',
  // background layers, far → near (further = paler and bluer)
  mountain: '#a9b6cc', mountainSnow: '#e9eef2', hillFar: '#93b9b4', hillNear: '#6f9c86', forest: '#4f7a5c', forestDark: '#41654d',

  ui0: '#2b1f22', ui1: '#3e2c2b', ui2: '#5c4238', ui3: '#8a6650', uiText: '#fbe7c6', uiDim: '#b49a83',
};

// Cat coats, chosen when starting a new world.
//   dark/base/light/high: fur shades · belly: chest, paws and muzzle · stripes: tabby marks
//   points: ears, legs and tail (Siamese) · mask: muzzle colour if not the belly colour
export const COATS = {
  ginger: { name: 'Ginger tabby', dark: P.fur0, base: P.fur1, light: P.fur2, high: P.fur3, belly: P.cream, eye: P.eye },
  grey: { name: 'Grey tabby', dark: '#45414e', base: '#757080', light: '#9c96a4', high: '#c5bfc8', belly: '#e9e3df', eye: '#d6b84a' },
  black: { name: 'Black', dark: '#16121a', base: '#262029', light: '#373039', high: '#4d4450', belly: '#373039', eye: '#f2c14e', stripes: false },
  white: { name: 'White', dark: '#c8bdb3', base: '#e6dfd6', light: '#f6f1ea', high: '#ffffff', belly: '#ffffff', eye: '#7fb6e0', stripes: false },
  tuxedo: { name: 'Tuxedo', dark: '#16121a', base: '#262029', light: '#373039', high: '#4d4450', belly: '#f3eee6', eye: '#9bcf55', stripes: false, paws: '#f3eee6' },
  siamese: { name: 'Siamese', dark: '#cbb495', base: '#e6d5bb', light: '#f3e7d3', high: '#fffaf0', belly: '#fbf3e6', eye: '#6fb7e8', stripes: false, points: '#4d3a31', mask: '#4d3a31' },
};

// "#rrggbb" -> [r, g, b]
export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Darken (f < 1) or lighten (f > 1) a palette colour, keeping its hue.
export function shade(hex, f) {
  const [r, g, b] = rgb(hex);
  const c = (v) => Math.max(0, Math.min(255, Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1))));
  return '#' + ((1 << 24) | (c(r) << 16) | (c(g) << 8) | c(b)).toString(16).slice(1);
}

// Mix two colours, t = 0 → a, t = 1 → b.
export function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  const c = (i) => Math.round(A[i] + (B[i] - A[i]) * t);
  return '#' + ((1 << 24) | (c(0) << 16) | (c(1) << 8) | c(2)).toString(16).slice(1);
}

// Expose the palette to CSS as variables (--ui0, --uiText, ...).
export function applyCssVars(el = document.documentElement) {
  for (const [k, v] of Object.entries(P)) el.style.setProperty('--' + k, v);
}
