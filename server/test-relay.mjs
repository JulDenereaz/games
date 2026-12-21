// Checks the relay end to end: node test-relay.mjs
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';

process.env.PORT = '18431';
const { server, wss } = await import('./relay.js');
await new Promise((r) => server.listening ? r() : server.once('listening', r));
const URL_ = 'ws://127.0.0.1:18431/ws';

function client() {
  const ws = new WebSocket(URL_);
  const inbox = [], waiters = [];
  ws.on('message', (d) => { const m = JSON.parse(d); const w = waiters.shift(); w ? w(m) : inbox.push(m); });
  const c = {
    ws,
    send: (m) => ws.send(JSON.stringify(m)),
    next: (ms = 1000) => inbox.length ? Promise.resolve(inbox.shift())
      : new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); waiters.push((m) => { clearTimeout(t); res(m); }); }),
    none: async (ms = 150) => { await new Promise((r) => setTimeout(r, ms)); assert.equal(inbox.length, 0, 'unexpected ' + JSON.stringify(inbox)); },
  };
  return new Promise((r) => ws.on('open', () => r(c)));
}

const host = await client();
host.send({ t: 'create' });
const created = await host.next();
assert.equal(created.t, 'created');
assert.match(created.code, /^PURR-[A-Z2-9]{4}$/);
console.log('create ok', created.code);

const bad = await client();
bad.send({ t: 'join', code: 'PURR-0000' });
assert.deepEqual(await bad.next(), { t: 'error', error: 'no-room' });
console.log('wrong code ok');

const a = await client();
a.send({ t: 'join', code: ' ' + created.code.slice(5).toLowerCase() });   // "7k2q" works too
assert.equal((await a.next()).t, 'joined');
assert.deepEqual(await host.next(), { t: 'peer-join', id: 1 });
const b = await client();
b.send({ t: 'join', code: created.code });
assert.equal((await b.next()).id, 2);
await host.next();
console.log('join ok');

a.send({ t: 'cat', x: 5 });
assert.deepEqual(await host.next(), { t: 'cat', x: 5, from: 1 });
await b.none();
host.send({ t: 'hi', to: 2 });
assert.equal((await b.next()).t, 'hi');
await a.none();
host.send({ t: 'all' });
assert.equal((await a.next()).t, 'all');
assert.equal((await b.next()).t, 'all');
console.log('forward ok');

const extra = [];
for (let i = 0; i < 5; i++) { const c = await client(); c.send({ t: 'join', code: created.code }); assert.equal((await c.next()).t, 'joined'); await host.next(); extra.push(c); }
const full = await client();
full.send({ t: 'join', code: created.code });
assert.deepEqual(await full.next(), { t: 'error', error: 'full' });
console.log('full room ok');

b.ws.close();
assert.deepEqual(await host.next(), { t: 'peer-leave', id: 2 });
host.ws.close();
assert.deepEqual(await a.next(), { t: 'closed' });
console.log('leave / host close ok');

for (const c of [a, bad, full, ...extra]) c.ws.close();
wss.close(); server.close();
console.log('all relay tests passed');
