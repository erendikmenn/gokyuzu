// Real-time passenger flight on a running build. No time jumps, resets or sim control writes.
// node tools/qa/world-pair.mjs LTFM LTFJ [http://localhost:5173/]
// QA_REV verifies the loaded build. QA_STREAM=1 sends screenshots and results over stdout.
// QA_TTS=local measures on-device utterance timing at volume zero. Default:
// record requests only. The Web Audio graph always ends in memory.
// QA_MIX=1 samples the signal after ATC filtering, before the common mix.
// QA_NOSHOTS=1 repeats the same controls without screenshot capture.
// QA_AIRFRAMES=N also captures up to N stills spaced by distance along the route.
// QA_AIRCRAFT=a350 (default), a320neo or b737 selects the actual menu card.
// QA_GUARDS=1 requires both automatic descent and approach on the chosen route.
// QA_SERVICE=1 checks boarding and unloading by progress and dry weight.
// QA_SERVICE_KEYS=1 requires visible F7 job prompts and F9 request/readback controls.
// QA_HANDOVER=1 interrupts a rolling automatic taxi and requests a fresh clearance after braking.
// QA_STATIONS=1 checks named pilot recordings against the local banks for this build.
// QA_NOSHOTS=few keeps five stills of the whole flight (each costs a few frames; correlateFrames knows when).
// QA_PICK=1 picks the other end of the arrival runway on the big map 500 km out, then the first one again, and measures the frames around it.
// Windows: the installed Chrome with a window at 1920×1080 on the card of PERF_CARD, once nobody is at the computer.
// On short, low routes that cannot cruise at 16x use QA_RATE=1.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { observeBuffers } from './radio-probe.mjs';
import { inspectTransfer } from './pair-service.mjs';
import { tagPair, capturePose, airborneShots, installFrameContext, correlateFrames } from './pair-track.mjs';
import { exerciseTaxiHandover } from './taxi-handover.mjs';
import { trackPairRequests } from './pair-requests.mjs';
import { radioTiming } from './radio-timing.mjs';
import { newAudioProbePage } from './silent-page.mjs';
import { acknowledgeDeparture } from '../../tests/ground-atc-browser.mjs';
import { free } from '../perf/win/free.mjs';

const [from = 'LTFM', to = 'LTFJ', base = 'http://localhost:5173/'] = process.argv.slice(2);
const { QA_REV, QA_STREAM, QA_OUT, QA_TTS, QA_MIX, QA_NOSHOTS, QA_RATE = '16' } = process.env;
const aircraft = process.env.QA_AIRCRAFT || 'a350';
const model = { a350:'A350', a320neo:'A320neo', b737:'737-800' };
assert.ok(Object.hasOwn(model,aircraft), 'Unsupported passenger aircraft');
const guards = process.env.QA_GUARDS === '1';
const service = process.env.QA_SERVICE === '1';
const serviceKeys = process.env.QA_SERVICE_KEYS === '1';
const rate = Number(QA_RATE);
const routeShot = airborneShots(Number(process.env.QA_AIRFRAMES || 0));
assert.ok([1,2,4,8,16].includes(rate));
assert.ok(from !== to && [from, to].every(id => /^[A-Z0-9]{3,8}$/.test(id)));
const dir = join(QA_OUT || tmpdir(), ['world', from, to, Date.now()].join('-'));
if (!QA_STREAM) mkdirSync(dir, { recursive: true });
const report = { from, to, aircraft, rate, platform: process.platform, captures: [], screenshots: [], errors: [], responses: {}, steps: [] };
const emit = (key, data) => console.log(key, JSON.stringify(data));
const args = ['--mute-audio', '--disable-background-networking'];
const windows = process.platform === 'win32', card = process.env.PERF_CARD;
if (windows) {
  args.push('--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required');
  if (card) args.push(card === 'high' ? '--force_high_performance_gpu' : '--force_low_power_gpu');
  await free();
}
const browser = await chromium.launch({ headless: !windows, channel: 'chrome', args });
const page = await newAudioProbePage(browser, { viewport: windows ? { width: 1920, height: 1080 } : { width: 1440, height: 900 } });
page.setDefaultTimeout(36000);
const key = name => page.keyboard.press(name);
const pause = ms => page.waitForTimeout(ms);
const action = op => page.locator('.gk-apron [data-op="' + op + '"]:visible').first();
const press = async (op = 'next') => {
  const job = op === 'service';
  const button = action(job ? 'next' : op);
  if (serviceKeys && (job || op === 'rejoin')) {
    assert.equal(await button.getAttribute('aria-keyshortcuts'), 'F7');
    assert.equal(await button.evaluate(b => getComputedStyle(b,'::after').content), '"F7"');
    await key('F7');
    return;
  }
  await button.click({ timeout: 9000 });
};

async function shot(label) {
  if (QA_NOSHOTS === '1' || (QA_NOSHOTS === 'few' && !/^(gate|airborne|speed1|approach|touchdown|parked|failure|pick)/.test(label))) return;
  const { wall: start, pose: before } = await page.evaluate(capturePose);
  const data = await page.screenshot({ type: 'jpeg', quality: 92, timeout: 12000 });
  const { wall: end, pose: after } = await page.evaluate(capturePose);
  report.screenshots.push({ label, start, end, before, after });
  if (QA_STREAM) emit('shot', { label, data: data.toString('base64') });
  else writeFileSync(join(dir, label + '.jpg'), data);
  report.captures.push(label);
}

async function gpu() {
  const session = await browser.newBrowserCDPSession();
  try {
    const { gpu } = await session.send('SystemInfo.getInfo');
    const { gpu_compositing, webgl, webgl2, rasterization } = gpu.featureStatus;
    return { gpu_compositing, webgl, webgl2, rasterization, renderer: gpu.auxAttributes.glRenderer };
  } finally { await session.detach(); }
}

async function openFlight() {
  const url = new URL(base);
  for (const [k,v] of Object.entries({ telemetry: '0', probe: '1', quality: process.env.QA_QUALITY || 'high' })) url.searchParams.set(k, v);
  await page.addInitScript(measure => {
    localStorage.setItem('gokyuzu.settings', JSON.stringify({ tutorial: false, assist: true, assistChosen: true }));
    const speak = window.SpeechSynthesis?.prototype?.speak;
    window.__calls = [];
    if (window.speechSynthesis) window.speechSynthesis.speak = u => {
      const row = { text: u.text, lang: u.lang, local: u.voice?.localService, volume: u.volume, request: performance.now() };
      window.__calls.push(row);
      u.volume = 0;
      if (!measure || u.volume !== 0 || !row.local || !speak) {
        row.skipped = true;
        queueMicrotask(() => u.onend?.());
        return;
      }
      for (const type of ['start','end','error']) u.addEventListener(type, e => {
        row[type] = performance.now();
        if (e.error) row.errorMessage = e.error;
      });
      speak.call(window.speechSynthesis, u);
    };
  }, QA_TTS === 'local');
  await page.addInitScript(observeBuffers, QA_MIX === '1');
  await page.addInitScript(() => {   // from the first script on: the route is planned while the game still loads
    window.__tasks = [];
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (window.__tasks.length < 3000) window.__tasks.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch { /* none here */ }
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const cards = page.locator('.gkm-card');
  await cards.first().waitFor();
  report.commit = await page.evaluate(() => {
    const el = document.querySelector('#gk-build');
    return el && JSON.parse(el.textContent).commit;
  });
  emit('build', report.commit);
  if (QA_REV) assert.equal(report.commit, QA_REV);
  await pause(850);
  const dismiss = page.getByRole('button', { name: 'Tamam', exact: true });
  for (let i = 0; i < 2 && await dismiss.count(); i++) {
    await dismiss.first().click({ timeout: 1200 }).catch(() => {});
    await pause(360);
  }
  await cards.filter({ hasText: model[aircraft] }).click();
  await page.locator('.gkm-maps button').filter({ hasText: 'Dünya' }).click();
  for (const [selector, results, id] of [
    ['.gkm-world-input input','.gkm-world-results',from],
    ['.gkm-world-dest input','.gkm-world-dest .gkm-world-results',to],
  ]) {
    const field = page.locator(selector);
    await field.waitFor({ state: 'visible' });
    if (!(await field.inputValue()).startsWith(id + ' · ')) {
      await field.fill(id);
      await page.locator(results + ' button').filter({ hasText: id }).first().click();
      await page.waitForFunction(([sel, code]) => document.querySelector(sel).value.startsWith(code + ' · '), [selector, id]);
    }
  }
  await pause(750);
  await shot('menu');
  const start = Date.now();
  await page.locator('.gkm-fly').first().click();
  await page.waitForFunction(() => window.__game?.readyAt > 0, null, { timeout: 120000 });
  report.startMs = Date.now() - start;
  // The loader can still cover the aircraft when the controls first work.
  // Keep the readiness measurement separate from the first clear frame.
  await page.locator('.gkl').waitFor({state:'detached',timeout:5000});
  report.gateVisibleMs = Date.now() - start;
  report.gpu = await gpu();
}

function monitor() {
  const s = window.__game, f = s.view, terrain = s.world.terrain;
  const rec = window.__pair = { events: [], radio: [], stalls: [], frames: {}, samples: [], audio: [], resets: f.resets,
    peakTaxiKt: 0, peakBank: 0, peakErrorM: 0, rateSeen: 1, maxEffectiveRate: 1, regions: [], errors: [] };
  const add = (list, row, limit = 200) => { if (list.length < limit) list.push(row); };
  const round = n => Number.isFinite(n) ? +n.toFixed(2) : null;
  for (const ev of ['crash','touchdown','takeoff','gear','flaps','warning','stall','autopilot','reset']) {
    f.on(ev, e => {
      const r = s.navRoute.approach?.rw, p = f.position, x = p.x - r?.x, z = p.z - r?.z;
      const step = { ev, t: round(f.simTime), type: e?.type, reason: e?.reason, mode: e?.mode };
      if (ev === 'touchdown') Object.assign(step, {
        runway: r?.name, along: round(x * r?.dx + z * r?.dz), lateral: round(x * r?.dz - z * r?.dx),
        speedKt: round(f.ias * 1.94384), sink: round(-f.verticalSpeed), strip: s.world.runwayAt?.(p.x, p.z)?.id,
      });
      add(rec.events, step);
    });
  }
  let last = performance.now(), next = 0, radio = null, previous, oldRegion, lastRate = 1;
  const seenAudio = new WeakSet();
  let airborne, previousLine;
  const clock = () => ({ wall: performance.now(), context: s.audio?.context?.currentTime });
  let whole = 0; rec.parts = {};
  rec.transitions = [];
  rec.longFrames = [];
  rec.longFrameSupported = !!window.PerformanceObserver?.supportedEntryTypes?.includes('long-animation-frame');
  if (rec.longFrameSupported) {
    new PerformanceObserver(list => {
      for (const f of list.getEntries()) {
        add(rec.longFrames, { start: round(f.startTime), duration: round(f.duration),
          blocking: round(f.blockingDuration), scripts: f.scripts.map(a => ({
            call: a.invoker, duration: round(a.duration), fn: a.sourceFunctionName,
            file: a.sourceURL?.split('/').pop().split('?')[0], position: a.sourceCharPosition,
          })) });
      }
    }).observe({ type: 'long-animation-frame' });
  }
  const frame = now => {
    const dt = now - last;
    last = now;
    const context = window.__pairFrame(dt >= 100 && rec.stalls.length < 200);
    const a = s.groundOps.active, c = s.longHaul.cruise, t = round(f.simTime), ap = f.autopilot;
    const phase = a?.phase || (f.onGround ? 'runway' : c.clock.rate > 1 ? 'fast' : ap.on ? 'navigation' : 'manual');
    if (dt > 0 && !s.paused && !s.navMap?.isOpen) {
      (rec.frames[phase] ??= []).push(dt);
      // the managed flight at 1×: before or after the middle of the way
      whole ||= !f.onGround && s.navRoute.remaining();
      const part = phase === 'navigation' ? (s.navRoute.remaining() > whole / 2 ? 'climb' : 'descent') : phase === 'manual' || phase === 'runway' ? (s.navRoute.remaining() > whole / 2 || !whole ? 'takeoff' : 'landing') : null;
      if (part) (rec.parts[part] ??= []).push(dt);
      if (dt >= 100) add(rec.stalls, { ...context, phase, t, start: round(now - dt), end: round(now), dt: round(dt), region: terrain.stats.region, rate: c.clock.rate });
    }
    if (phase === 'taxiOut' || phase === 'taxiIn') rec.peakTaxiKt = Math.max(rec.peakTaxiKt, f.groundSpeed * 1.94384);
    if (!f.onGround && ap.on) {
      rec.peakBank = Math.max(rec.peakBank, Math.abs(f.roll));
      rec.peakErrorM = Math.max(rec.peakErrorM, Math.abs(f.nav?.xtk ?? 0));
    }
    if (lastRate !== c.clock.rate) {
      add(rec.transitions, { t, wall: round(now / 1000), from: lastRate, to: c.clock.rate,
        reason: c.clock.reason, roll: round(f.roll), agl: round(f.agl), verticalSpeed: round(f.verticalSpeed) });
      lastRate = c.clock.rate;
    }
    rec.rateSeen = Math.max(rec.rateSeen, c.clock.rate);
    rec.maxEffectiveRate = Math.max(rec.maxEffectiveRate, c.clock.effectiveRate);
    const status = a?.atc?.stage;
    if (status && status !== radio) {
      const { role, request, instruction, readback, cleared } = a.atc;
      const line = { calling: request, receiving: instruction, reading: readback }[status];
      const speaker = line && (status === 'receiving' ? role : 'Pilot');
      add(rec.radio, { phase, t, ...clock(), status, role, cleared, line, speaker });
    }
    if (!airborne?.isConnected) airborne = document.querySelector('.gk-flight-atc');
    const line = !airborne?.hidden && airborne?.querySelector('span')?.textContent;
    if (line && line !== previousLine) {
      const role = airborne.querySelector('b').textContent;
      add(rec.radio, { phase, t, ...clock(), status: 'flight', line, rate: c.clock.rate, agl: round(f.agl), mode: ap.mode, speaker: role[0] + role.slice(1).toLowerCase() });
    }
    previousLine = line;
    radio = status;
    const region = terrain.stats.region || '';
    if (region !== oldRegion) { add(rec.regions, { t, region }); oldRegion = region; }
    const err = terrain.stats.regionError;
    if (err && rec.errors.at(-1) !== String(err)) add(rec.errors, String(err));
    if (now >= next || phase !== previous) {
      previous = phase;
      next = now + 1000;
      for (const row of s.audio?.trace || []) {
        if (!/^(?:apron-|atc)/.test(row.kind) || seenAudio.has(row)) continue;
        seenAudio.add(row);
        add(rec.audio, { ...row, phase, sim: t });
      }
      rec.samples.push({ t, wall: round(now / 1000), phase, ap: ap.mode, region, ground: f.onGround, rate: c.clock.rate,
        effective: round(c.clock.effectiveRate), why: c.clock.reason, x: round(f.position.x), z: round(f.position.z),
        agl: round(f.agl), altitude: round(f.altitude), iasKt: round(f.ias * 1.94384), remaining: round(s.navRoute.remaining()),
        trueHeading: round((f.heading + (s.world.runways.headingOffset?.(f.position.x,f.position.z) || 0) + 360) % 360) % 360,
        heading: round(f.heading), pitch: round(f.pitch), roll: round(f.roll), xtk: round(f.nav?.xtk), speed: round(f.groundSpeed) });
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

async function record(label) {
  const step = await page.evaluate(() => {
    const s = window.__game, f = s.view, a = s.groundOps.active;
    return { phase: a?.phase, progress:a?.progress, guide:a?.guide?.distance, dock:a?.dock, tanker:a?.tanker,
      t: f.simTime, spawn: s.spawn.id, fuel: f.fuel, mass: f.mass, bags: a?.bags,
      towSpeedKt: a?.towSpeed * 1.94384, moved: a?.moved, flaps: f.flaps, flapsIndex: f.flapsIndex,
      autobrake: f.autobrake, x: f.position.x, z: f.position.z, planned: a?.count, goal: a?.fuelTarget, parking: f.parkingBrake, speedKt: f.groundSpeed * 1.94384,
      runway: s.world.departureRunway?.ident, remaining: a?.remaining, heading: f.heading,
      destination: s.navRoute.approach?.rw?.airport, approach: s.navRoute.approach?.name, legs: s.navRoute.length,
      crash: f.crashed, atc: a?.atc, panel: document.querySelector('.gk-apron article')?.innerText?.slice(-700) };
  });
  emit(label, step);
  report.steps.push({ label, ...step });
  assert.ok(!step.crash);
  await shot(label);
  return step;
}

async function phase(name, timeout = 180000) {
  await page.waitForFunction(expected => {
    const s = window.__game, now = s.groundOps.active?.phase;
    return s.view.crashed || expected.includes(now) || now === 'taxiStop';
  }, name.split('|'), { polling: 250, timeout });
  const active = await page.evaluate(() => window.__game.groundOps.active?.phase);
  assert.ok(name.split('|').includes(active), 'Expected ' + name + ', received ' + active);
  return active;
}

async function authorize(label, op, role) {
  await acknowledgeDeparture(page, op, serviceKeys);
  const at = await record(label);
  assert.equal(at.atc.role, role);
  assert.ok(at.atc.cleared && at.speedKt < .3 && at.parking);
  await press(op);
}

// The clock and belt keep running while JPEGs are captured. Wait on
// simulator progress and fail on a missed phase or an interrupted task.
async function serviceFrame(name, fraction, label) {
  await phase(name);
  await page.waitForFunction(([state,goal]) => {
    const a = window.__game.groundOps.active;
    return !a || a.phase !== state || a.progress >= goal;
  }, [name,fraction], { timeout:120000, polling:60 });
  const item = await record(label);
  assert.equal(item.phase, name);
  assert.ok(item.progress >= fraction && item.parking && item.speedKt < .3);
  return item;
}

async function transfer(loading) {
  const state = loading ? 'loading' : 'unloading';
  const prefix = loading ? 'belt' : 'returnBelt';
  if (!service) {
    if (loading) await serviceFrame(state, .5, 'belt');
    return;
  }
  if (loading) {
    const first = await serviceFrame(state, .017, 'beltFirst');
    if (!first.panel.includes('Bagaj yükleniyor')) issues.add('Bag loading cue missing');
  }
  for (const n of [25,50,75]) await serviceFrame(state, n/100, prefix + n);
  await serviceFrame(state, .966, prefix + 'Last');
  for (const problem of inspectTransfer(report.steps, loading)) issues.add(problem);
}

async function depart() {
  await phase('connect');
  const start = await record('gate');
  assert.equal(start.spawn, 'WORLD-GATE-' + from);
  assert.equal(start.destination, to);
  assert.ok(start.parking && start.speedKt < .3 && start.bags === 0);
  await press('watch');
  await pause(1800);
  await shot('groundview');
  await press('service');
  if (service) {
    await serviceFrame('docking', .36, 'sleeve');
    await serviceFrame('docking', .85, 'contact');
  }
  await phase('empty');
  await record('equipment');
  await press('service');
  await phase('refuel|load');
  if (start.fuel < start.goal) {
    await serviceFrame('refuel', .5, 'tanker');
    if (service) {
      const off = await serviceFrame('refuel', .78, 'hoseOff');
      if (Math.abs(off.fuel-start.goal) > 2 || off.bags || off.tanker <= 0) issues.add('Tanker withdrawal sequence');
    }
  }
  await phase('load');
  if (service) {
    const ready = await record('loadReady');
    if (ready.tanker > 0 || ready.bags || !ready.panel.includes('Bagajı yükle')) issues.add('Load command before tanker leaves or missing');
    if (start.fuel < start.goal && !ready.panel.includes('Yakıt ikmali tamam')) issues.add('Missing refuel confirmation');
    await action('next').focus();
    await shot('loadCommand');
  }
  await press('service');
  await transfer(true);
  await phase('loaded');
  const loaded = await record('bags');
  assert.ok(loaded.bags > 0 && loaded.bags === start.planned);
  assert.ok(Math.abs(loaded.fuel - start.goal) < 2);
  await press('service');
  await phase('push');
  await authorize('pushback', 'next', 'Ground');
  await phase('towing');
  await pause(17000);
  await record('tug');
  await press('watch');
  await pause(1400);
  await key('t'); await pause(3700); await record('tow'); await key('t');
  await phase('start', 260000);
  await press();
  await phase('route');
  const path = await record('route');
  assert.ok(path.remaining > 0, 'Missing taxi route');
  await authorize('taxi', 'autoTaxi', 'Ground');
  await phase('taxiOut');
  if (process.env.QA_HANDOVER === '1') {
    report.handover = await exerciseTaxiHandover(page,{press,record,action,phase,authorize});
    emit('handover',report.handover);
    await pause(9000);
    await record('driving');
  } else {
    await pause(20000);
    await record('driving');
    await press('stop');
    await phase('taxiStop');
    const stopped = await record('stopped');
    assert.ok(stopped.parking && stopped.speedKt < .3 && stopped.remaining < path.remaining);
    await press('resume');
    await phase('taxiOut');
  }
  let clearance = await phase('holdShort|cross|route', 1800000);
  for (let i = 0; clearance !== 'holdShort' && i < 16; i++) {
    const crossing = clearance === 'cross';
    await authorize('departure' + clearance + i, crossing ? 'autoIn' : 'autoTaxi', crossing ? 'Tower' : 'Ground');
    await phase('taxiOut');
    clearance = await phase('holdShort|cross|route', 1800000);
  }
  assert.equal(clearance, 'holdShort');
  const hold = await record('hold');
  assert.ok(hold.parking && hold.speedKt < .3 && hold.runway === path.runway);
  await authorize('lineup', 'lineUp', 'Tower');
  await phase('ready', 300000);
  await authorize('takeoff', 'depart', 'Tower');
  await pause(700);
  const released = await record('released');
  assert.ok(!released.phase && released.destination === to);
  assert.ok(await page.evaluate(id => {
    const scene = window.__game.world.terrain.object;
    const origin = scene.getObjectByName('world-gate-' + id);
    return !origin?.getObjectByName('gate-locator')?.visible;
  }, from), 'Departure gate locator still visible at takeoff');
  report.headingError = await page.evaluate(() => {
    const s = window.__game, r = s.world.departureRunway, p = s.navRoute.waypoints[0];
    const error = Math.atan2(p.x - r.x, r.z - p.z) - r.heading;
    return Math.abs(Math.atan2(Math.sin(error), Math.cos(error))) * 180 / Math.PI;
  });
  assert.ok(report.headingError < 1, 'Departure leg misses assigned heading');
  await key('j'); await pause(1500); await shot('chart'); await key('j'); await pause(450);
  await key('t'); await pause(1400); await shot('cockpit'); await key('t'); await pause(500);
}

async function takeOff() {
  assert.ok(await page.evaluate(() => window.__game.view.assist.on), 'Assist did not recover after taxi');
  await page.keyboard.down('x'); await pause(2800); await page.keyboard.up('x');
  await page.waitForFunction(() => {
    const f = window.__game.view;
    return f.ias >= f.vSpeeds.vr - 1 || !f.onGround || f.crashed;
  }, null, { timeout: 80000 });
  await page.keyboard.down('s');
  await page.waitForFunction(() => {
    const f = window.__game.view;
    return f.pitch >= 10 || f.agl >= 15 || f.crashed;
  });
  await page.keyboard.up('s');
  await page.waitForFunction(() => window.__game.view.agl > 15 || window.__game.view.crashed);
  await key('g'); await shot('airborne');
  await page.waitForFunction(() => window.__game.view.agl > 110 || window.__game.view.crashed);
  await key('o'); await pause(1600);
  const ap = await page.evaluate(() => window.__game.view.autopilot);
  assert.ok(ap.on && ap.lnav && ap.athr, 'Expected managed flight');
  await shot('pilot');
}

async function verifySpeedLock(f) {
  // Stay clear of the flare. The pause interface is also where the
  // player chooses a higher rate, so inspect all four controls there.
  if (!['descent','approach'].includes(f.level) || f.remaining < 18000 ||
      f.agl < 600 || report.speedGuards[f.level]) return;
  await key('p');
  try {
    await pause(320);
    const buttons = await Promise.all([2,4,8,16].map(v =>
      page.getByRole('button', { name:v+'×', exact:true }).isDisabled({ timeout:1800 })));
    const actual = await page.evaluate(() => window.__game.longHaul.cruise.limit());
    const row = report.speedGuards[f.level] = { t:f.t, actual, buttons, rate:f.rate };
    emit('guard', row);
    if (!buttons.every(Boolean) || actual !== f.level || f.rate !== 1) {
      issues.add('Unprotected speed control in ' + f.level);
    }
    await shot(f.level + 'Guard');
  } finally {
    await key('p'); await pause(330);
  }
}

// The big map is open and the clock runs at 1×. Every frame counts here, also the ones of the map.
async function pickRunway() {
  const rows = report.picks = [];
  await key('p'); await pause(340);
  const normal = page.getByRole('button', { name: '1×', exact: true });
  if (await normal.count() && await normal.isEnabled()) await normal.click();
  await key('p'); await pause(4000);
  await page.evaluate(() => { let last = performance.now(); const g = window.__gaps = []; const tick = t => { if (window.__gaps !== g) return; g.push([Math.round(t), +(t - last).toFixed(1)]); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await pause(5000); await key('j'); await pause(6000);
  const first = await page.evaluate(() => { const r = window.__game.navRoute.approach?.rw; return r && { ident: r.ident, x: r.x, z: r.z, dx: r.dx, dz: r.dz, length: r.length }; });
  assert.ok(first, 'No arrival runway before the choice');
  for (const other of [true, false]) {
    const at = await page.evaluate(([r, far]) => { const m = window.__game.navMap, x = r.x + (far ? r.dx * r.length : 0), z = r.z + (far ? r.dz * r.length : 0); m.lookAt(x, z, .12); return [x, z]; }, [first, other]);
    await pause(3500);
    const p = await page.evaluate(([x, z]) => window.__game.navMap.project(x, z), at);
    const click = await page.evaluate(() => performance.now()); await page.mouse.click(p.x, p.y); await pause(900);
    const land = page.getByRole('button', { name: /Bu piste yaklaş/ });
    if (!await land.count()) { rows.push({ other, refused: true }); continue; }
    const start = await page.evaluate(() => performance.now()); await land.first().click(); await pause(4000); await shot('pick' + rows.length);
    rows.push(await page.evaluate(([other, click, start]) => { const s = window.__game, g = window.__gaps, worst = (a, b) => Math.max(0, ...g.filter(([t]) => t >= a && t < b).map(([, d]) => d));
      return { other, now: s.navRoute.approach?.rw?.ident, openWorst: worst(click, start), pickWorst: worst(start, start + 4000), tasks: window.__tasks.filter(([t]) => t >= start - 50 && t < start + 4000), ap: s.view.autopilot.on, remaining: Math.round(s.navRoute.remaining()) }; }, [other, click, start]));
  }
  await key('j'); await pause(3000);
  report.pickFrames = await page.evaluate(() => { const g = window.__gaps; window.__gaps = null; const a = g.map(([, d]) => d).sort((x, y) => x - y); return { frames: a.length, p50: a[a.length >> 1], p99: a[Math.floor(a.length * .99)], max: a.at(-1), over50: a.filter(d => d > 50).length, first: first5(g) }; function first5(l) { const b = l.slice(0, 280).map(([, d]) => d).sort((x, y) => x - y); return { p50: b[b.length >> 1], max: b.at(-1) }; } });
  emit('picks', { rows, frames: report.pickFrames, first: first.ident });
}

async function navigate() {
  let picked = process.env.QA_PICK !== '1';
  if (guards) report.speedGuards = {};
  const deadline = Date.now() + 2 * 3600 * 1000;
  let attempts = 0, retry = 0, lastMode, next = 0, final = false;
  while (Date.now() < deadline) {
    const f = await page.evaluate(() => {
      const s = window.__game, c = s.longHaul.cruise, v = s.view;
      return { t: v.simTime, ap: v.autopilot.on, mode: v.autopilot.mode, crashed: v.crashed,
        ground: v.onGround, agl: v.agl, speed: v.ias, level: c.limit(), rate: c.clock.rate,
        remaining: s.navRoute.remaining(), region: s.world.terrain.stats.region };
    });
    assert.ok(!f.crashed, 'Flight ended early');
    if (f.t >= next || f.mode !== lastMode) {
      emit('position', f);
      next = f.t + 45;
      lastMode = f.mode;
    }
    if (f.ground) { await shot('touchdown'); return; }
    assert.ok(f.ap, 'Autopilot disconnected in flight');
    if (guards) await verifySpeedLock(f);
    if (!picked && f.remaining < 500000) { picked = true; await pickRunway(); attempts = Math.min(attempts, 3); retry = 0; continue; }
    const label = routeShot(f.remaining);
    if (label) await shot(label);
    if (attempts < 5 && Date.now() > retry && rate > 1 && f.rate === 1 && !f.level) {
      await key('p'); await pause(340);
      const button = page.getByRole('button', { name: rate + '×', exact: true });
      if (await button.isEnabled()) {
        await button.click();
        await shot('speed' + ++attempts);
      }
      await key('p');
      retry = Date.now() + 15000;
    }
    if (!final && f.remaining < 13000) { await shot('approach'); final = true; }
    await pause(final ? 450 : 1300);
  }
  throw Error('Timed out en route');
}

async function arrive() {
  const dialog = page.getByRole('dialog', { name: 'İniş tamamlandı' });
  await dialog.waitFor({ state: 'visible', timeout: 120000 });
  await shot('complete');
  report.result = await dialog.innerText();
  const button = dialog.getByRole('button', { name: /Kapıya ilerle/ });
  assert.match(await button.innerText(), /Kapıya ilerle · /);
  await button.click();
  await phase('taxi');
  const arriving = await record('arrival');
  assert.ok(arriving.panel.includes(to), 'Missing destination gate');
  const meters = Math.round(arriving.guide).toLocaleString('tr-TR') + ' m';
  if (!report.result.includes(' · ' + meters) || !arriving.panel.includes(meters)) issues.add('Landing card and parking guide disagree');
  await action('planIn').waitFor({ state: 'visible', timeout: 10000 });
  await press('planIn');
  let entry = await phase('vacate|inbound|cross', 30000);
  for (let i = 0; entry !== 'parked' && i < 16; i++) {
    await authorize(entry + i, 'autoIn', entry === 'inbound' ? 'Ground' : 'Tower');
    await phase('taxiIn');
    entry = await phase('parked|vacate|inbound|cross', 1800000);
  }
  assert.equal(entry, 'parked');
  const parked = await record('parked');
  assert.ok(parked.parking && parked.speedKt < .3 && parked.panel.includes(to));
  assert.ok(!parked.flapsIndex && !parked.flaps && !parked.autobrake, 'Approach configuration still active');
  await press(); await phase('connect');
  if (service) {
    if (await action('watch').getAttribute('aria-pressed') !== 'true') await press('watch');
    await shot('returnCrew');
  }
  await press('service');
  if (service) {
    await serviceFrame('docking', .36, 'returnSleeve');
    await serviceFrame('docking', .85, 'returnContact');
  }
  await phase('unload');
  await record('unload');
  await press('service');
  await transfer(false);
  await phase('empty');
  assert.equal((await record('empty')).bags, 0);
}

function collect() {
  const m = window.__pair;
  if (!m) return null;
  const performance = {}, parts = {};
  for (const [name, times, out] of [...Object.entries(m.frames).map(e => [...e, performance]), ...Object.entries(m.parts).map(e => [...e, parts])]) {
    const a = [...times].sort((a,b) => a - b);
    const percentile = p => +a[Math.floor((a.length - 1) * p)].toFixed(2);
    out[name] = { mean: +(a.reduce((x,y) => x + y, 0) / a.length).toFixed(2), frames: a.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99),
      max: percentile(1), over50: a.filter(t => t >= 50).length, over100: a.filter(t => t >= 100).length };
  }
  const voices = window.speechSynthesis?.getVoices().filter(v => v.localService && /^en\b/i.test(v.lang)).length;
  const clips = window.__clips;
  const audio = m.audio.map(a => {
    const atc = a.kind === 'atc';
    const clip = a.kind === 'atc-' ? -1 : clips.findIndex(c => {
      const match = atc ? !c.sprite && Math.abs(c.duration - a.duration) < .001 : c.sprite;
      return match && Math.abs(c.t - a.t) < .08 && c.state === 'running' && c.rms > .001;
    });
    return { ...a, clip };
  });
  return { ...m, parts, tasks: window.__tasks, endResets: window.__game.view.resets, frames: performance, calls: window.__calls, voices, clips, audio, hud: document.body.innerText.slice(-800) };
}

const issues = new Set();
const failed = trackPairRequests(page, report);
page.on('pageerror', e => issues.add(e.message.slice(0, 240)));
page.on('console', m => {
  if (/Shader Error|INVALID_OPERATION|context lost|WebGL.*error|GL_INVALID|failed to load native/i.test(m.text())) {
    issues.add(m.text().slice(0, 240));
  }
});
try {
  await openFlight();
  report.anchors = await page.evaluate(() => window.__game.world.runways.airports.slice(0,2)
    .map(({ icao, lon, lat }) => ({ icao, lon, lat })));
  await page.evaluate(installFrameContext);
  await page.evaluate(monitor);
  await depart();
  await takeOff();
  await navigate();
  await arrive();
} catch (e) {
  issues.add(e.stack?.slice(0, 600) ?? String(e));
  await shot('failure').catch(() => {});
} finally {
  report.metrics = await page.evaluate(collect).catch(() => null);
  const m = report.metrics;
  if (!m) issues.add('Missing journey metrics');
  else {
    try { tagPair(report); } catch (e) { issues.add(e.message); }
    const td = m.events.find(e => e.ev === 'touchdown');
    if (m.events.filter(e => e.ev === 'takeoff').length !== 1 ||
        m.events.filter(e => e.ev === 'touchdown').length !== 1) issues.add('Expected one takeoff and one touchdown');
    correlateFrames(report);
    report.transmissions = radioTiming(m, { verifyMix: QA_MIX === '1',
      arrival: {to, aircraft, runway: td?.runway?.split(' ')[1]} });
    for (const problem of report.transmissions.issues) issues.add(problem);
    if (process.env.QA_STATIONS === '1') {
      const {verifyStations} = await import('./pair-stations.mjs');
      report.stations = verifyStations(report.transmissions.rows,m.clips,[from,to]);
      for (const problem of report.stations.issues) issues.add(problem);
    }
    const starts = m.audio.filter(a => a.kind === 'atc');
    for (const role of ['Pilot','Ground','Tower']) {
      if (!starts.some(a => a.id === role && a.clip >= 0)) issues.add('No recorded radio playback for ' + role);
    }
    for (const keyword of ['airborne','contact Departure','ready to vacate','Wilco']) {
      if (!m.radio.some(a => a.status === 'flight' && a.line.includes(keyword))) issues.add('Missing flight caption ' + keyword);
    }
    if (QA_TTS === 'local' && m.voices && m.calls.some(c => c.skipped || !c.start || !c.end || c.error)) {
      issues.add('A local utterance was skipped, blocked or cut off');
    }
    if (!m.audio.some(a => a.kind === 'apron-voice' && a.clip >= 0) ||
        !m.audio.some(a => a.kind === 'apron-fx' && a.clip >= 0)) issues.add('Missing apron voice or service effects');
    if (!m.frames.navigation?.frames || !m.frames.taxiOut?.frames) issues.add('Missing measured navigation or taxi frames');
    if (!td || !td.runway?.startsWith(to + ' ') || !td.strip || !Number.isFinite(td.lateral) || Math.abs(td.lateral) > 6) {
      issues.add('No accurate touchdown at selected destination');
    }
    if (m.resets !== m.endResets || m.events.some(e => ['reset','crash'].includes(e.ev))) issues.add('Reset or crash during the flight');
    if (guards) for (const phase of ['descent','approach']) {
      if (!report.speedGuards?.[phase]) issues.add('Missing speed check during ' + phase);
    }
    if (m.rateSeen < rate || m.maxEffectiveRate < rate * .9) issues.add('Requested speed-up never reached');
    if (m.peakBank > 30 || m.peakErrorM > 1000) issues.add('Unstable route tracking');
    if (m.errors.length) issues.add('Terrain errors recorded');
  }
  // Late survey responses may have headers while their bodies are in flight.
  // Let them settle before taking the final network snapshot.
  const settleBy = Date.now() + 1800;
  while (failed.size && Date.now() < settleBy && !page.isClosed()) await pause(60).catch(() => {});
  report.unresolved = [...failed];
  report.errors = [...issues];
  if (report.errors.length || failed.size) process.exitCode = 1;
  if (QA_STREAM) emit('result', report);
  else {
    writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2));
    console.log(dir, report.errors, report.unresolved);
  }
  await browser.close();
}
