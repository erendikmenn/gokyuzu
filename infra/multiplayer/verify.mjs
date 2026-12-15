// Browser-equivalent handshake and round trip for the two relay adapters.
//   node verify.mjs http://127.0.0.1:8787 http://127.0.0.1:8787
//   node verify.mjs https://<staging-worker> https://staging.fs.erenailab.com
// Uses an ephemeral room, no user data and no persistent storage.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { roomCode, subprotocol, encode, decode, FRAME_BYTES, ENDPOINT, frame } from '../../src/online/protocol.js';

const gateway = new URL(process.argv[2] || 'http://127.0.0.1:8787');
const origin = new URL(process.argv[3] || gateway).origin;
if (!['https:', 'http:'].includes(gateway.protocol) || gateway.username || gateway.password) throw new Error('Expected relay origin');
const target = new URL(ENDPOINT, gateway);
target.protocol = gateway.protocol === 'https:' ? 'wss:' : 'ws:';
const clients = [];
const key = roomCode();
const abort = AbortSignal.timeout(15000);
const until = (ws, type) => new Promise((resolve, reject) => {
  function finish(data, binary) {
    const msg = binary ? data : JSON.parse(data.toString());
    if (msg.t !== 'error' && !(binary ? type === 'pose' : msg.t === type)) return;
    ws.off('message', finish);
    abort.removeEventListener('abort', cancel);
    if (msg.t === 'error') reject(new Error('Relay refused ' + msg.reason));
    else resolve(msg);
  }
  function cancel() { reject(new Error('Missing response ' + type)); }
  if (abort.aborted) return cancel();
  abort.addEventListener('abort', cancel, { once: true });
  ws.on('message', finish);
});
async function connect(kind, ticket) {
  const ws = new WebSocket(target, subprotocol(key), { origin, handshakeTimeout: 8000 });
  clients.push(ws);
  ws.binaryType = 'arraybuffer';
  await once(ws, 'open', { signal: abort });
  assert.equal(ws.protocol, subprotocol(key));
  const ready = until(ws, 'welcome');
  ws.send(JSON.stringify({ t: 'hello', kind, plane: 'f16', ticket,
    setup: { map: 'ist', spawn: 'IST-AIR-BOGAZ', mode: 'free', night: false } }));
  const welcome = await ready;
  ws.send('{"t":"flight"}');
  return { ws, ...welcome };
}

try {
  const a = await connect('create');
  const b = await connect('join');
  assert.equal(a.id, 0);
  assert.equal(b.id, 1);
  const onSignal = until(a.ws, 'signal');
  b.ws.send(JSON.stringify({ t: 'signal', id: 1 }));
  assert.equal((await onSignal).from, b.id);

  const view = new DataView(new ArrayBuffer(FRAME_BYTES));
  encode(view, { position: { x: 500, y: 1900, z: 2000 }, quaternion: { x: 0, y: 0, z: 0, w: 1 },
    velocity: { x: 0, y: 0, z: -120 } }, 0);
  const onPose = until(b.ws, 'pose');
  a.ws.send(view.buffer);
  const p = frame();
  assert.ok(decode(new DataView(await onPose), p));
  assert.equal(p.x, 500);
  assert.equal(p.id, a.id);
  const back = await connect('resume', b.ticket);
  assert.equal(back.id, b.id);
  assert.equal(back.pilots.length, 2);
  console.log('PASS two clients can join, exchange 36-byte poses and preset signals, and resume a seat');
} finally {
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send('{"t":"leave"}');
      ws.close(1000);
    }
  }
}
