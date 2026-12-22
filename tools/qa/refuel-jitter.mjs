#!/usr/bin/env node
// node tools/qa/refuel-jitter.mjs http://127.0.0.1:5176/ [--sim thread|worker] [--fdm js|wasm] [--node kc135] [--secs 12] [--aircraft f16]
//   [--hz 75] [--noise 1.5] [--stick]
// How smoothly the tanker moves against the player's aircraft, as drawn. On every drawn frame the poses the renderer
// is about to use are recorded with the simulation time they show; a frame's error is the distance between its
// relative position and the straight line through its neighbours at its own simulation time (so uneven frame times do
// not count). Also reported: how far the tanker moved per frame against the simulation time that passed.
import { launch, openGame, sleep } from '../perf/lib.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : 'http://127.0.0.1:5176/';
const sim = arg('sim', 'thread'), fdm = arg('fdm', 'js'), node = arg('node', 'kc135'), secs = Number(arg('secs', 12));
const hz = Number(arg('hz', 0)), noise = Number(arg('noise', 0)), stick = process.argv.includes('--stick');
const { browser, page, log } = await launch({ width: 1280, height: 720 });
if (hz || noise) await page.addInitScript(({ hz, noise }) => {
  const raf = window.requestAnimationFrame.bind(window), step = 1000 / (hz || 60);
  let t = 0, last = -1, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1;
  let shown = 0;
  window.requestAnimationFrame = (cb) => raf((ts) => {
    if (ts !== last) { last = ts; t += step; shown = Math.max(shown + .5, t + noise * rnd()); }
    cb(shown);
  });
}, { hz, noise });
try {
  await openGame(page, { base, aircraft: arg('aircraft', 'f16'), spawn: arg('spawn', 'TR-AIR-ANK'), quality: 'medium',
    extra: `&map=${arg('map', 'tr')}&sim=${sim}&fdm=${fdm}` });
  await page.waitForFunction(() => window.__game.refuel && !window.__game.simHost.resetting, null, { timeout: 60000 });
  await sleep(4000);
  await page.keyboard.press('F2');
  await page.waitForFunction((n) => window.__game.scene.getObjectByName(n), node, { timeout: 60000 });
  await sleep(Number(arg('settle', 6)) * 1000);
  if (stick) (async () => {
    for (let i = 0; i < 40; i++) for (const k of ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft']) {
      try { await page.keyboard.down(k); await sleep(350); await page.keyboard.up(k); await sleep(250); } catch { return; }
    }
  })();
  const out = await page.evaluate(async ({ node, secs }) => {
    const g = window.__game, rows = [], tank = g.scene.getObjectByName(node), jet = g.rig.object;
    const own = g.scene.onBeforeRender;
    let last = -1;
    const V = tank.position.constructor, a = new V(), b = new V();
    const simTime = () => { const v = g.view; return Number.isFinite(v.simTime) ? v.simTime : v._f64[v._L.slotBase[v._slot] + 2]; };
    g.scene.onBeforeRender = function (...x) {
      own.apply(this, x);
      const now = performance.now();
      if (now - last < 2) return;   // (reflection and shadow passes of the same frame)
      last = now;
      tank.updateWorldMatrix(true, false); jet.updateWorldMatrix(true, false);
      a.setFromMatrixPosition(tank.matrixWorld); b.setFromMatrixPosition(jet.matrixWorld);
      rows.push([now, simTime(), g.view.visual.time, a.x, a.y, a.z, b.x, b.y, b.z]);
    };
    await new Promise((r) => setTimeout(r, secs * 1000));
    g.scene.onBeforeRender = own;
    return { rows, kind: g.simHost.kind, fdm: g.fdm || 'js' };
  }, { node, secs });
  const R = out.rows, q = (l, p) => l[Math.min(l.length - 1, Math.floor(l.length * p))];
  const stat = (l) => { const s = [...l].sort((x, y) => x - y); return { p50: +q(s, .5).toFixed(4), p95: +q(s, .95).toFixed(4), p99: +q(s, .99).toFixed(4), max: +s[s.length - 1].toFixed(4) }; };
  // the simulation clock the frames show: the exact one where the view carries it, else the frame time
  const T = R.map((r) => Number.isFinite(r[1]) ? r[1] : r[0] / 1000);
  const err = (o) => { const e = []; for (let i = 1; i + 1 < R.length; i++) {
    const u = (T[i] - T[i - 1]) / (T[i + 1] - T[i - 1]);
    if (!(T[i + 1] > T[i - 1])) continue;
    e.push(Math.hypot(...[0, 1, 2].map((k) => o(R[i], k) - (o(R[i - 1], k) * (1 - u) + o(R[i + 1], k) * u))));
  } return e; };
  const steps = {}, frames = [];
  let speed = 0;
  { const n = R.length - 1; speed = Math.hypot(R[n][3] - R[0][3], R[n][4] - R[0][4], R[n][5] - R[0][5]) / (T[n] - T[0]); }
  for (let i = 1; i < R.length; i++) {
    const k = ((R[i][2] - R[i - 1][2]) * 240).toFixed(0); steps[k] = (steps[k] || 0) + 1;
    frames.push((R[i][0] - R[i - 1][0]));
  }
  console.log(JSON.stringify({
    host: out.kind, fdm: out.fdm, hz: hz || 60, noise, stick, frames: R.length, fps: +(1000 * (R.length - 1) / (R[R.length - 1][0] - R[0][0])).toFixed(1), clock: Number.isFinite(R[0][1]) ? 'sim' : 'frame',
    tankerSpeed: +speed.toFixed(2), frameMs: stat(frames), substepsPerFrame: steps,
    relativeM: stat(err((r, k) => r[3 + k] - r[6 + k])), tankerM: stat(err((r, k) => r[3 + k])), playerM: stat(err((r, k) => r[6 + k])),
  }, null, 1));
  if (log.errors.length) console.log('errors', log.errors.slice(0, 5));
} finally { await browser.close(); }
