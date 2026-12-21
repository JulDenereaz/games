// Multiplayer relay: rooms with a short code, one host and a few guests per room.
// It knows nothing about the games: guests talk only to their host, the host talks to one guest
// (`to`) or to all of them. Messages are JSON objects with a type in `t`.
//
//   client → relay   {t:'create'}                    → {t:'created', code}
//                    {t:'join', code}                → {t:'joined', id, code} (host gets {t:'peer-join', id})
//   guest  → relay   {...anything}                   → host gets {...anything, from: id}
//   host   → relay   {...anything, to?: id}          → that guest, or every guest
//   relay  → guests  {t:'closed'} when the host leaves; host gets {t:'peer-leave', id} when a guest leaves
//
// Env: PORT (default 8081), HOST (default 127.0.0.1), STATIC_DIR (optional: also serve files, for local dev).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORT = +(process.env.PORT || 8081);
const HOST = process.env.HOST || '127.0.0.1';
const STATIC_DIR = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null;
const MAX_GUESTS = 7;                    // 8 players with the host
const MAX_MESSAGE = 4 * 1024 * 1024;     // the welcome message carries the world's edits
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const rooms = new Map();                 // code -> { host, guests: Map(id -> ws), next }

function newCode() {
  for (;;) {
    let s = '';
    for (let i = 0; i < 4; i++) s += ALPHABET[randomInt(ALPHABET.length)];
    const code = 'PURR-' + s;
    if (!rooms.has(code)) return code;
  }
}

// "purr 7k2q", "7K2Q", " PURR-7K2Q " all mean PURR-7K2Q
export function normalizeCode(c) {
  const s = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^PURR/, '');
  return 'PURR-' + s;
}

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };

function leave(ws) {
  const room = ws.room && rooms.get(ws.room);
  if (!room) return;
  if (room.host === ws) {
    for (const g of room.guests.values()) { send(g, { t: 'closed' }); g.room = null; }
    rooms.delete(ws.room);
  } else if (room.guests.get(ws.id) === ws) {
    room.guests.delete(ws.id);
    send(room.host, { t: 'peer-leave', id: ws.id });
  }
  ws.room = null;
}

function onMessage(ws, data) {
  let msg;
  try { msg = JSON.parse(data); } catch { return; }
  if (!msg || typeof msg !== 'object') return;

  if (msg.t === 'create') {
    leave(ws);
    const code = newCode();
    rooms.set(code, { host: ws, guests: new Map(), next: 1 });
    ws.room = code; ws.id = 0;
    return send(ws, { t: 'created', code });
  }
  if (msg.t === 'join') {
    leave(ws);
    const code = normalizeCode(msg.code);
    const room = rooms.get(code);
    if (!room) return send(ws, { t: 'error', error: 'no-room' });
    if (room.guests.size >= MAX_GUESTS) return send(ws, { t: 'error', error: 'full' });
    ws.id = room.next++;
    ws.room = code;
    room.guests.set(ws.id, ws);
    send(ws, { t: 'joined', id: ws.id, code });
    return send(room.host, { t: 'peer-join', id: ws.id });
  }
  if (msg.t === 'leave') return leave(ws);

  const room = ws.room && rooms.get(ws.room);
  if (!room) return;
  if (room.host === ws) {
    if (msg.to != null) { const g = room.guests.get(msg.to); if (g) send(g, data.toString()); }
    else { const s = data.toString(); for (const g of room.guests.values()) send(g, s); }
  } else {
    msg.from = ws.id;
    send(room.host, msg);
  }
}

// ------------------------------------------------------------------------------------------
// HTTP: health check, and (for local development) the static site

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.endsWith('/ws/healthz') || url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end(`ok ${rooms.size} rooms\n`);
  }
  if (!STATIC_DIR) { res.writeHead(404); return res.end(); }
  let file = path.join(STATIC_DIR, decodeURIComponent(url.pathname));
  if (!file.startsWith(STATIC_DIR)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(buf);
  });
});

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
server.on('upgrade', (req, socket, head) => {
  if (!new URL(req.url, 'http://x').pathname.endsWith('/ws')) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (data) => onMessage(ws, data));
  ws.on('close', () => leave(ws));
  ws.on('error', () => {});
});

// drop sockets that stopped answering (closed laptops, lost Wi-Fi)
const pinger = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 20000);
wss.on('close', () => clearInterval(pinger));

server.listen(PORT, HOST, () => {
  console.log(`relay listening on ${HOST}:${PORT}${STATIC_DIR ? ', serving ' + STATIC_DIR : ''}`);
  if (STATIC_DIR) console.log(`open http://localhost:${PORT}/ (the game finds the relay at /ws on the same address)`);
  else console.log('relay only (no STATIC_DIR): the site must be served from the same address, with /ws proxied here');
});

export { server, wss, rooms };
