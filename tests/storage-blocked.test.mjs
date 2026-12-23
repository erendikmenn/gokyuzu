// Storage full or blocked, or a file that did not come once (src/retention/streak.js, install.js; src/ui/baymap.js, shared.js):
// what this page knows holds, and what failed is asked for again.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: {}, coarse: true });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform: 'iPhone', maxTouchPoints: 5,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' } });
const { noteActivity, noteLanding } = await import('../src/retention/activity.js');
const { suggestInstall } = await import('../src/retention/install.js');
const { readStreak, writeStreak, STORE } = await import('../src/retention/streak.js');
const land = (n) => Array.from({ length: n }, () => { const r = noteActivity('landing'), l = noteLanding(true); return [!!(r && r.newDay), !!suggestInstall({ via: 'land' }), l && l.cur]; });
const good = land(4);
assert.deepEqual(good.map((r) => r[0]), [true, false, false, false], 'the day is celebrated once'); assert.deepEqual(good.map((r) => r[2]), [1, 2, 3, 4]);
page.store.clear();
const set = localStorage.setItem; localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
assert.deepEqual(land(4), good, 'the same with storage blocked: one celebration, one suggestion, the landings counted');
assert.equal(readStreak({ getItem: () => null }).land.cur, 0, 'a store given by the caller is read as it is');
localStorage.setItem = set;
const s = readStreak(); writeStreak(s); assert.equal(JSON.parse(page.store.get(STORE)).land.cur, 4, 'written once it can be');
page.store.set(STORE, JSON.stringify({ ...s, land: { cur: 9, best: 9 } })); assert.equal(readStreak().land.cur, 9, 'then what another tab wrote counts again');

let asked = 0, net = false;
globalThis.fetch = async () => { asked++; if (!net) throw new TypeError('Failed to fetch'); return { ok: true, json: async () => ({ minX: 0, maxX: 1, minZ: 0, maxZ: 1, width: 1, height: 1, airports: [] }) }; };
globalThis.Image = class { set src(v) { setTimeout(() => this.onload(), 0); } };
const { loadBayMap } = await import('../src/ui/baymap.js'), { loadRunways } = await import('../src/ui/shared.js');
assert.deepEqual([await loadBayMap('bay-map'), await loadRunways()], [null, null]); assert.equal(asked, 2);
net = true;
assert.ok(await loadBayMap('bay-map')); assert.ok(await loadRunways()); assert.equal(asked, 4, 'asked again');
await loadBayMap('bay-map'); await loadRunways(); assert.equal(asked, 4, 'and kept');
console.log('PASS blocked storage, files that failed once');
process.exit(0);
