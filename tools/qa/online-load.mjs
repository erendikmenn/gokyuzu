#!/usr/bin/env node
// Local load check with one real cockpit and seven synthetic network peers.
// Compare the same private flight before, during and after they join. These
// are browser measurements, never measurements on a physical phone.
//   node tools/qa/online-load.mjs http://127.0.0.1:8000/ [--phone] [--plane b737] [--out <dir>]
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import path from 'node:path';
import { chromium } from 'playwright';
import { encode, parseCode, subprotocol, FRAME_BYTES, ENDPOINT, HZ } from '../../src/online/protocol.js';

const WebSocket = createRequire(new URL('../../infra/multiplayer/package.json', import.meta.url))('ws');
const args = process.argv.slice(2);
const get = (key) => args.includes(key) ? args[args.indexOf(key) + 1] : null;
const url = new URL(args[0] || 'http://127.0.0.1:8000/');
if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) || url.username || url.password) {
  throw new Error('Load check requires the local --online development server.');
}
const phone = args.includes('--phone'), plane = get('--plane') || 'a320neo';
assert.ok(plane === 'a320neo' || plane === 'b737');
const out = get('--out');
if (out) fs.mkdirSync(out, { recursive: true });
const name = plane + (phone ? '-phone' : '-desktop');
const relay = new URL(ENDPOINT, url);
relay.protocol = 'ws:';
const signals = { payloads: 0, errors: [] };
const seats = [];
const browser = await chromium.launch({ args: ['--mute-audio', ...(process.platform === 'darwin'
  ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] : [])] });

async function add(code, model, origin) {
  const ws = new WebSocket(relay, subprotocol(code), { origin: url.origin });
  const id = seats.length, packet = new DataView(new ArrayBuffer(FRAME_BYTES));
  const h = origin.heading, sin = Math.sin(h), cos = Math.cos(h);
  const metres = 94 + id * 66, offset = [0, -38, 58, -112, 130, -36, 89][id];
  const view = { position: {}, velocity: {}, quaternion: origin.q, agl: 30, visual: { gear: 1 } };
  let interval = null;
  seats.push(() => {
    clearInterval(interval);
    if (ws.readyState === 1) { ws.send('{"t":"leave"}'); ws.close(1000); }
  });
  await once(ws, 'open', { signal: AbortSignal.timeout(6000) });
  const hello = once(ws, 'message', { signal: AbortSignal.timeout(6000) });
  ws.send(JSON.stringify({ t: 'hello', kind: 'join', plane: model }));
  const reply = JSON.parse((await hello)[0]);
  assert.equal(reply.t, 'welcome');
  ws.on('message', (data, binary) => {
    if (binary) signals.payloads++;
    else { const packet = JSON.parse(data); if (packet.t === 'error') signals.errors.push(packet.reason); }
  });
  ws.on('error', (e) => signals.errors.push(e.message));
  ws.send('{"t":"flight"}');
  interval = setInterval(() => {
    if (ws.readyState !== 1) return;
    const t = performance.now() / 1500 + id, side = offset + Math.sin(t) * 5, speed = Math.cos(t) * 5 / 1.5;
    view.position.x = origin.x + metres * sin + side * cos;
    view.position.y = origin.y + 3 + id * 4;
    view.position.z = origin.z - metres * cos + side * sin;
    view.velocity.x = speed * cos; view.velocity.y = 0; view.velocity.z = speed * sin;
    encode(packet, view, 0, true);
    ws.send(packet.buffer);
  }, Math.round(1000 / HZ));
}

function measure(page, ms = 5200) {
  return page.evaluate((duration) => new Promise((resolve) => {
    const g = window.__game, r = g.renderer, start = performance.now();
    const times = [], calls = [], tris = [];
    let last = null;
    function tick(t) {
      if (last != null) times.push(t - last);
      last = t;
      calls.push(r.info.render.calls);
      tris.push(r.info.render.triangles);
      if (t - start < duration) { requestAnimationFrame(tick); return; }
      function percentile(values, q) {
        values.sort((a, b) => a - b);
        return +values[Math.floor((values.length - 1) * q)].toFixed(2);
      }
      const peers = g.scene.children.filter((o) => o.name.startsWith('online-seat-'));
      const visible = peers.filter((o) => o.visible);
      const detailed = visible.filter((o) => o.children.some((c) => c.visible && c.name && !c.name.endsWith('-far')));
      const labels = [...document.querySelectorAll('.gko-mark:not([hidden]) div')];
      const panels = [...document.querySelectorAll('.gka-chip,.gkh-strip')];
      const overlaps = labels.filter((c) => {
        const a = c.getBoundingClientRect();
        return panels.some((p) => {
          const b = p.getBoundingClientRect();
          return b.width && b.height && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
        });
      }).length;
      let draws = 0, triangles = 0;
      for (const o of visible) o.traverseVisible((mesh) => {
        if (mesh.isMesh) { draws++; triangles += (mesh.geometry.index?.count || mesh.geometry.attributes.position.count) / 3; }
      });
      resolve({ samples: times.length, fps: +(1000 * times.length / times.reduce((a, b) => a + b)).toFixed(1),
        p50: percentile(times, .5), p95: percentile(times, .95), p99: percentile(times, .99),
        over33ms: times.filter((n) => n > 33.5).length, dpr: r.getPixelRatio(), view: g.cameraRig.view,
        device: g.quality.deviceClass, calls: percentile(calls, .5), triangles: percentile(tris, .5),
        peers: peers.length, visible: visible.length, detailed: detailed.length, overlaps, draws, replicaTriangles: triangles,
        resident: r.info.memory.geometries, rtt: g.online.latency });
    }
    requestAnimationFrame(tick);
  }), ms);
}

try {
  const page = await newSilentPage(browser, { viewport: phone ? { width: 844, height: 390 } : { width: 1440, height: 900 },
    hasTouch: phone, isMobile: phone, userAgent: phone ?
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' : undefined });
  page.on('pageerror', (e) => signals.errors.push(e.message));
  url.search = '?map=ist&quality=low&pace=0&telemetry=0&gate=off';
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.locator('.gkm-online').click();
  await page.locator('[name=plane]').selectOption(plane);
  await page.locator('[name=spawn]').selectOption('LTBA-05');
  await page.locator('.gko-primary').click();
  const code = parseCode(await page.locator('.gko-invite input').inputValue());
  await page.locator('.gko-primary').click();
  await page.waitForFunction(() => window.__game?.readyAt, null, { timeout: 90000 });
  await page.keyboard.press('t');
  await page.waitForFunction(() => window.__game.cameraRig.view === 'cockpit');
  await page.waitForTimeout(6000);
  const origin = await page.evaluate(() => {
    const g = window.__game, p = g.view.position, q = g.view.quaternion;
    return { x: p.x, y: p.y, z: p.z, heading: g.spawn.heading, q: { x: q.x, y: q.y, z: q.z, w: q.w } };
  });
  const solo = await measure(page);
  for (const model of ['kaan', 'f35', 'f16', 'nf5', 'uh60', 'b737', 'a320neo']) await add(code, model, origin);
  await page.waitForFunction(() => window.__game.online.pilots.length === 8 &&
    document.querySelectorAll('.gko-mark:not([hidden])').length >= 4);
  await page.waitForTimeout(2200);
  const full = await measure(page);
  if (out) await page.screenshot({ path: path.join(out, name + '-load.png') });
  for (const close of seats.splice(0)) close();
  await page.waitForFunction(() => window.__game.online.pilots.length === 1);
  const released = await measure(page, 2500);
  const report = { name, solo, full, released, ...signals };
  console.log(JSON.stringify(report));
  if (out) fs.writeFileSync(path.join(out, name + '-load.json'), JSON.stringify(report, null, 2));
  assert.equal(solo.peers, 0);
  assert.equal(full.peers, 7);
  assert.equal(full.visible, 7);
  assert.equal(full.detailed, phone ? 3 : 7);
  assert.equal(full.overlaps, 0, 'markers must clear the assist control and cockpit flight strip');
  assert.equal(released.peers, 0);
  assert.ok(full.draws <= (phone ? 17 : 30) && full.replicaTriangles <= (phone ? 86000 : 189000));
  assert.equal(solo.dpr, full.dpr);
  assert.deepEqual(signals.errors, []);
  assert.ok(signals.payloads > 2000);
  await page.locator('.gko-chip').click();
  await page.locator('.gko-leave').click();
} finally {
  for (const close of seats) close();
  await browser.close();
}
