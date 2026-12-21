// The connection to the multiplayer relay (server/relay.js): a WebSocket carrying JSON messages.
// The relay lives at /ws next to the games, so the address is found relative to this page.

export function relayURL() {
  const u = new URL('../../ws', location.href);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.search = ''; u.hash = '';
  return u.href;
}

// A random id that stays the same in this browser: the host remembers guests' cats by it.
export function playerId() {
  let id = localStorage.getItem('underpurr-pid');
  if (!id) { id = Math.random().toString(36).slice(2, 12); localStorage.setItem('underpurr-pid', id); }
  return id;
}

const ERRORS = {
  'no-room': 'No game with that code. Check it with your friend (the host must keep the game open).',
  full: 'That game is full.',
  connect: 'Could not reach the game server.',
};

export class Net {
  constructor() {
    this.ws = null;
    this.handlers = new Map();
    this.code = null;
    this.id = null;          // 0 = host, guests get 1, 2, …
    this.onClose = null;     // the connection dropped (not after close())
  }

  on(type, fn) { this.handlers.set(type, fn); }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(relayURL());
      const fail = () => reject(new Error(ERRORS.connect));
      ws.onerror = fail;
      ws.onopen = () => {
        ws.onerror = null;
        this.ws = ws;
        ws.onmessage = (e) => this.receive(e.data);
        ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.onClose?.(); } };
        resolve();
      };
    });
  }

  receive(data) {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (this.waiting) { const w = this.waiting; if (msg.t === w.ok || msg.t === 'error') { this.waiting = null; return w.done(msg); } }
    this.handlers.get(msg.t)?.(msg);
  }

  request(msg, ok) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting = null; reject(new Error(ERRORS.connect)); }, 8000);
      this.waiting = { ok, done: (m) => { clearTimeout(timer); m.t === 'error' ? reject(new Error(ERRORS[m.error] || m.error)) : resolve(m); } };
      this.send(msg);
    });
  }

  async host() {
    await this.connect();
    const m = await this.request({ t: 'create' }, 'created');
    this.code = m.code; this.id = 0;
    return m.code;
  }

  async join(code) {
    await this.connect();
    const m = await this.request({ t: 'join', code }, 'joined');
    this.code = m.code; this.id = m.id;
    return m;
  }

  // to: a guest's id (host only); left out, a host's message goes to every guest
  send(msg, to) {
    if (!this.ws || this.ws.readyState !== 1) return;
    this.ws.send(JSON.stringify(to == null ? msg : { ...msg, to }));
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    if (ws) { try { ws.send(JSON.stringify({ t: 'leave' })); } catch {} ws.close(); }
  }
}
