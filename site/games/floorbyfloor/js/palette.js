// The shared theme: every colour of the game, in sprites and in the interface, comes from here.
// Warm and cozy like Underpurr, dark (0) to light (3) in each family.
export const P = {
  ink: '#2a1e24', glass: '#cfe6e8',
  dirt0: '#4a2d26', dirt1: '#6d4333', dirt2: '#7d5239', dirt3: '#b98853',
  stone0: '#3c3846', stone1: '#585264', stone2: '#7b7485', stone3: '#a39aa6',
  wood0: '#4a2d22', wood1: '#77482d', wood2: '#a66c3b', wood3: '#d19b5c',
  leaf0: '#244334', leaf1: '#355f42', leaf2: '#4e8648', leaf3: '#80b55a',
  brick0: '#6e352f', brick1: '#94493c', brick2: '#b8634c', brick3: '#d58a68',
  plaster0: '#b39a82', plaster1: '#d6bf9f', plaster2: '#ead9ba', plaster3: '#f8eed6',
  steel0: '#7a2f25', steel1: '#b34a32', steel2: '#d9704a', steel3: '#f0a070',
  metal0: '#3e4350', metal1: '#646c7c', metal2: '#949dab', metal3: '#ccd3d8',
  crane0: '#a5671f', crane1: '#e0a02f', crane2: '#f8cf5e',
  cream: '#fbe7c6', white: '#fffaf0',
  red0: '#8e2f2f', red1: '#d24f43', red2: '#f08a6e',
  teal0: '#28545a', teal1: '#3d7f80', teal2: '#6fb3a6',
  blue0: '#2f4a72', blue1: '#4a78a6', blue2: '#86b4d2',
  plum0: '#4e3050', plum1: '#7d4c74', plum2: '#b57a9d',
  gold: '#f6b94a', lamp: '#fff0b0', screen: '#9fe0d8', coffee: '#5a3524', pink: '#e79a8f',
  skin: '#f0bd92', hat: '#f2b53a', hatHi: '#ffe08a', vest: '#e8742f', vestHi: '#fff0b0', jeans: '#3f5f8a', boots: '#4a2d22',

  skinA: '#f0bd92', skinB: '#d49a6c', skinC: '#a86e48', skinD: '#7a4a32',
  hairA: '#3a2620', hairB: '#7a4526', hairC: '#d9a24e', hairD: '#8d8790', hairE: '#a8432c', navy: '#34405e',

  sky0: '#79b1d2', sky1: '#b8d6dc', sky2: '#f4d6a6',
  dusk0: '#5d5a92', dusk1: '#d9846e', dusk2: '#f5b866',
  night0: '#121029', night1: '#221f45', night2: '#3b2f55',
  sun: '#fff0b0', sunEdge: '#f6b94a', moon: '#efe6d2', moonShade: '#c9bfae', star: '#fbf3dc',
  cloud0: '#dfe7e4', cloud1: '#fdf8ea',
  cityFar: '#a9c0cb', cityMid: '#8ba6b3', cityNear: '#6f8796',
  cityFarN: '#2c2850', cityMidN: '#252146', cityNearN: '#1c1938',
  path0: '#8a7f86', path1: '#b3a8a6', path2: '#cfc5bb', road: '#4b4654',

  plan: '#7fd0e8', planFill: '#2f6f96', bad: '#e4574a', good: '#8fd46a',
  ui0: '#2b1f22', ui1: '#3e2c2b', ui2: '#5c4238', ui3: '#8a6650', uiText: '#fbe7c6', uiDim: '#b49a83',
  chartIn: '#4bb39a', chartOut: '#d9704a',      // told apart by colour-blind eyes too
  accent0: '#7a3a1e', accent1: '#bf672a', accent2: '#e6934a', accent3: '#f6bf78',
};

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgba = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;
export function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
export function applyCssVars(el = document.documentElement) {
  for (const [k, v] of Object.entries(P)) el.style.setProperty('--' + k, v);
}
