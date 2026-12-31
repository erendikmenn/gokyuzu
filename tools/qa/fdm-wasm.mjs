// ?fdm=wasm smoke test in a real browser (docs/arch/rust-core.md "Using ?fdm=wasm"): the Rust flight core in both hosts,
// the JS fallback and the failure reload, against a running server (the dev server, or tools/perf/serve-prod.mjs over a
// publish build). Exit code 1 on any failed check.
//   1. a320neo in-thread: WasmFixedWing, take-off on full throttle to 100 m, the gear command
//   2. uh60 in the worker host (&sim=worker): the worker runs the WASM core, collective lift-off to a hover
//   3. the .wasm answering 404 (Playwright route): JS models, fdmReason, the HUD line
//   4. a core trap (WebAssembly.RuntimeError) in-thread: halt, reload without fdm on the JS model;
//      an unrelated RangeError: no reload
// usage: node tools/qa/fdm-wasm.mjs [--base http://localhost:5173/] [--only 1,3]
// Needs the core built (cd rust && cargo build --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm
// --features host-math) for a dev server, or a publish build that carries it.
import { launch, shot, sleep, BASE } from './lib.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const base = new URL(arg('--base') || BASE);
const only = arg('--only') ? new Set(arg('--only').split(',').map(Number)) : null;
const WASM_RE = /gokyuzu_wasm[^/]*\.wasm(\?|$)/;

let failed = 0;
const check = (ok, name, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};

/** Open the game with `query`, wait for the flight and the end of the loading screen (state.readyAt). */
async function open(page, query) {
  const url = new URL(`index.html?lang=tr&${query}`, base).href;
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.readyAt && window.__game.flight, null, { timeout: 120000, polling: 250 });
  return (Date.now() - t0) / 1000;
}
const info = (page) => page.evaluate(() => {
  const g = window.__game, f = g.flight;
  return {
    fdm: g.fdm, reason: g.fdmReason || null, host: g.simHost.kind, hostFdm: g.simHost.fdm ?? null,
    // (by shape, not class name: the publish build minifies names; the WASM adapter has `poisoned`, a worker's view neither)
    model: g.simHost.kind === 'worker' ? 'view' : 'poisoned' in f ? 'wasm' : 'js', cat: g.def.spec.category, alt: +f.altitude.toFixed(1), ias: +(f.ias ?? f.airspeed ?? 0).toFixed(1),
    ground: f.onGround, crashed: !!f.crashed, halted: !!g.halted, href: location.href,
  };
});
/** Hold controls by writing the input state each frame (the keys' effect without key timing). */
const drive = (page, fn) => page.evaluate((src) => {
  const g = window.__game, f = new Function('s', 'f', src);
  clearInterval(window.__qaDrive);
  window.__qaDrive = setInterval(() => f(g.input.state, g.flight), 16);
}, fn);
const stopDrive = (page) => page.evaluate(() => clearInterval(window.__qaDrive));
/** Poll info() until pred or timeout; returns the last sample. */
async function until(page, pred, ms) {
  const t0 = Date.now(); let s = await info(page);
  while (!pred(s) && Date.now() - t0 < ms) { await sleep(500); s = await info(page); }
  return s;
}
/** Page errors other than the ones a check provokes on purpose. */
const realErrors = (log, allow = []) => log.errors.filter((e) => !/beforeunload/.test(e) && !allow.some((re) => re.test(e)));

const run = (n) => !only || only.has(n);
const { browser, page, log } = await launch();
try {
  if (run(1)) {
    log.errors.length = 0;
    const t = await open(page, 'fdm=wasm&aircraft=a320neo');
    let s = await info(page);
    check(s.fdm === 'wasm' && s.host === 'thread' && s.model === 'wasm', '1 a320neo in-thread on the WASM core', `${JSON.stringify(s)} load ${t.toFixed(1)} s`);
    const alt0 = s.alt;
    await drive(page, 's.throttle = 1; s.brake = 0; s.pitch = f.airspeed > 72 ? (f.altitude < 150 ? 0.35 : 0.1) : 0;');
    s = await until(page, (x) => x.crashed || x.alt - alt0 > 100, 90000);
    check(!s.crashed && !s.ground && s.alt - alt0 > 100, '1 take-off to 100 m', JSON.stringify(s));
    await shot(page, 'fdm-wasm-1-a320neo');
    const gear = await page.evaluate(async () => {
      const f = window.__game.flight, g0 = f.gearDown ?? f.gear;
      window.__game.view.command('gear');
      await new Promise((r) => setTimeout(r, 1000));
      return [g0, f.gearDown ?? f.gear];
    });
    check(gear[0] === 1 && gear[1] < 1, '1 gear command retracts', JSON.stringify(gear));
    await stopDrive(page);
    const errs = realErrors(log);
    check(!errs.length, '1 no page errors', errs.slice(0, 3).join(' | '));
  }

  if (run(2)) {
    log.errors.length = 0;
    const t = await open(page, 'fdm=wasm&sim=worker&aircraft=uh60');
    let s = await info(page);
    check(s.fdm === 'wasm' && s.host === 'worker' && s.hostFdm === 'wasm', '2 uh60 in the worker host on the WASM core', `${JSON.stringify(s)} load ${t.toFixed(1)} s`);
    const alt0 = s.alt;
    await drive(page, `s.throttle = f.altitude - ${alt0} < 40 ? 1 : 0.6; s.brake = 0;`);
    s = await until(page, (x) => x.crashed || x.alt - alt0 > 5, 30000);
    await sleep(5000);
    s = await info(page);
    check(!s.crashed && !s.ground && s.alt - alt0 > 3, '2 lift-off to a hover', JSON.stringify(s));
    await shot(page, 'fdm-wasm-2-uh60-worker');
    await stopDrive(page);
    const errs = realErrors(log);
    check(!errs.length, '2 no page errors', errs.slice(0, 3).join(' | '));
  }

  if (run(3)) {
    log.errors.length = 0;
    await page.route(WASM_RE, (r) => r.fulfill({ status: 404, body: 'not found' }));
    try { await open(page, 'fdm=wasm&aircraft=uh60'); } finally { await page.unroute(WASM_RE); }
    await sleep(500);
    const s = await info(page);
    const hud = await page.evaluate(() => document.body.innerText.includes('WASM uçuş modeli yüklenemedi'));
    check(s.fdm === 'js' && s.model === 'js' && s.cat === 'helicopter' && /HTTP 404/.test(s.reason || ''), '3 a 404 .wasm leaves the JS model', JSON.stringify(s));
    check(hud, '3 the HUD says so');
    const errs = realErrors(log, [/404/]);
    check(!errs.length, '3 no other page errors', errs.slice(0, 3).join(' | '));
  }

  if (run(4)) {
    log.errors.length = 0;
    await open(page, 'fdm=wasm&aircraft=f16');
    let s = await info(page);
    check(s.fdm === 'wasm' && s.model === 'wasm', '4 f16 in-thread on the WASM core', JSON.stringify(s));
    await page.evaluate(() => setTimeout(() => { throw new RangeError('unrelated (qa)'); }, 0));
    await sleep(2500);
    s = await info(page);
    check(!s.halted && s.fdm === 'wasm' && /fdm=wasm/.test(s.href), '4 an unrelated RangeError does not reload', JSON.stringify(s));
    const nav = page.waitForURL((u) => !/fdm=/.test(String(u)), { timeout: 20000 });
    await page.evaluate(() => setTimeout(() => { throw new WebAssembly.RuntimeError('trap (qa)'); }, 0));
    await nav;
    await page.waitForFunction(() => window.__game && window.__game.readyAt && window.__game.flight, null, { timeout: 120000, polling: 250 });
    s = await info(page);
    check(s.fdm === 'js' && s.model === 'js' && !/fdm=/.test(s.href), '4 a core trap reloads on the JS model', JSON.stringify(s));
    const errs = realErrors(log, [/\(qa\)/, /the WASM core failed/]);
    check(!errs.length, '4 no other page errors', errs.slice(0, 3).join(' | '));
  }
} catch (e) {
  failed++;
  console.log(`FAIL  ${e.stack || e}`);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
