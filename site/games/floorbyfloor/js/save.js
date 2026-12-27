// The saved tower: the whole state of the simulation as JSON. localStorage, because it writes at
// once, also while the page is being closed.
const KEY = 'floorbyfloor.save';
// Goes up when older saves can no longer be played on; they are then left out and a new tower starts.
export const SAVE_VERSION = 1;

export const pack = (state) => JSON.stringify({ v: SAVE_VERSION, state });
export function unpack(text) {
  try {
    const s = JSON.parse(text);
    return s?.v === SAVE_VERSION && s.state ? s.state : null;
  } catch { return null; }
}

export function loadSave() { try { return unpack(localStorage.getItem(KEY)); } catch { return null; } }
export function writeSave(state) {
  try { localStorage.setItem(KEY, pack(state)); return true; } catch (e) { console.warn('save failed', e); return false; }
}
export function clearSave() { try { localStorage.removeItem(KEY); } catch { /* nothing was saved */ } }
