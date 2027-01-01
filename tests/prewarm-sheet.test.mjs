// The small map's first sheet belongs behind the loading screen, but it may not hold the start up: prewarm() of main.js, cut out and run on
// made-up parts.
//   node tests/prewarm-sheet.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
const body = /^async function prewarm\(\) \{\n[\s\S]*?^\}$/m.exec(main)[0], limit = +/SHEET_WAIT = (\d+)/.exec(main)[1];
const smallMap = /^const smallMap = (.*);$/m.exec(main)[1];
assert.ok(limit <= 1000, `the start waits ${limit} ms at most`);

async function start({ sheet = null, handheld = false, slowLine = false }) {
  let now = 0, asked = 0;   // (made-up time: what sleeps moves it, and a frame takes 16 ms)
  const log = [], sleepers = [];
  const sleep = (ms) => new Promise((done) => sleepers.push([now + Math.max(0, ms), done]));
  const parts = { document: { hidden: false }, params: new Map(), performance: { now: () => now }, backend: { programCount: () => 1 }, handheld,
    state: { slowLine, view: { position: 'here' }, rig: {}, texQueue: [], def: {}, world: { terrain: { chartAt: (p) => (assert.equal(p, 'here'), sheet ? { image: 'sheet' } : null) } } },
    nextFrame: async () => { now += 16; if (parts.state.warming === 'render') { log.push('rendered'); parts.renderCount++; } else log.push('frame'); },
    sleep, compileAll: async () => {}, compileAircraftViews: async () => {}, avionics: async () => {}, renderer: null, scene: null, camera: null, STRIP_BYTES: 1, DECK_WAIT: 1,
    CARD_WAIT: 1, SHEET_WAIT: limit, loading: { thin() {} }, rehearse: () => () => {}, hudRoot: null, RECEIVERS: new Set(), panelSample: () => [], shared: {}, renderCount: 0,
    cardDone: async () => { log.push('card'); }, console: { warn: (...a) => assert.fail(a.join(' ')) },
    loadBayMap: (name) => { assert.equal(name, 'sheet'); log.push('asked'); asked = now; return sheet(sleep).finally(() => log.push('sheet')); } };
  const run = new Function('P', `with (P) { const smallMap = ${smallMap}; ${body}; return prewarm(); }`)(parts);
  let over = false; run.then(() => { over = true; });
  for (let k = 0; k < 200 && !over; k++) {
    await new Promise(setImmediate);
    if (over || !sleepers.length) continue;
    sleepers.sort((a, b) => a[0] - b[0]); const [at, done] = sleepers.shift(); now = Math.max(now, at); done();
  }
  assert.ok(over, 'the start never hangs'); await run; assert.equal(parts.state.warming, false);
  return { log, asked, ms: parts.state.prewarmInfo.mapMs };
}

const quick = await start({ sheet: async (sleep) => { await sleep(300); } });
assert.equal(quick.ms, 300); assert.ok(quick.log.indexOf('rendered') >= 0 && quick.log.indexOf('asked') > quick.log.indexOf('rendered'), 'the rendered frame overlaps with it');
assert.ok(quick.log.indexOf('sheet') < Math.max(quick.log.lastIndexOf('frame'), quick.log.lastIndexOf('rendered')), 'and it is painted behind the loading screen');
const never = await start({ sheet: () => new Promise(() => {}) });
assert.ok(never.asked > 0); assert.equal(never.asked + never.ms, limit, 'one that never comes: what the start took before it counts');
assert.equal((await start({ sheet: async () => { throw new Error('offline'); } })).ms, 0, 'one that fails');
for (const s of [{ handheld: true }, { slowLine: true }]) assert.ok(!(await start({ sheet: async () => {}, ...s })).log.includes('asked'), 'not on a phone or a slow line');
assert.ok(!(await start({})).log.includes('asked'), 'nothing to wait for on a map without sheets');
console.log('ok   the first sheet of the small map is waited for, and not for long');
