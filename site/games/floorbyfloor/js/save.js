// The saved towers: the whole state of the simulation as JSON, one per slot, and the settings.
// localStorage, because it writes at once, also while the page is being closed.
const KEY = 'floorbyfloor.save', SETTINGS = 'floorbyfloor.settings';
export const SLOTS = 5;
// Goes up when older saves can no longer be played on; they are then left out.
export const SAVE_VERSION = 1;

// at: when it was saved (ms)
export const pack = (state, at = 0) => JSON.stringify({ v: SAVE_VERSION, at, state });
export function unpack(text) {
  try {
    const s = JSON.parse(text);
    return s?.v === SAVE_VERSION && s.state ? { state: s.state, at: s.at || 0 } : null;
  } catch { return null; }
}

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, text) => { try { localStorage.setItem(key, text); return true; } catch (e) { console.warn('save failed', e); return false; } };
const remove = (key) => { try { localStorage.removeItem(key); } catch { /* nothing was saved */ } };

export function loadSlot(slot) { const s = unpack(read(`${KEY}.${slot}`)); return s && { slot, ...s }; }
export const writeSlot = (slot, state) => write(`${KEY}.${slot}`, pack(state, Date.now()));
export const clearSlot = (slot) => remove(`${KEY}.${slot}`);
// Every slot in order: { slot, state, at }, or null when it is free.
export const allSlots = () => Array.from({ length: SLOTS }, (_, i) => loadSlot(i + 1));
export const latest = (slots) => slots.filter(Boolean).sort((a, b) => b.at - a.at)[0] || null;

// The first saves had no slots.
export function moveOldSave() {
  const old = read(KEY);
  if (old && !read(`${KEY}.1`) && write(`${KEY}.1`, old)) remove(KEY);
}

export const DEFAULTS = { earnings: true, shake: true, pauseMoney: false };
export function loadSettings() { try { return { ...DEFAULTS, ...JSON.parse(read(SETTINGS)) }; } catch { return { ...DEFAULTS }; } }
export const writeSettings = (s) => write(SETTINGS, JSON.stringify(s));
