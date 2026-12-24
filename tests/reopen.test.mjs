// The page opens again by itself once the site answers after a start that failed with the connection (src/core/reopen.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reopenWhenBack, siteAnswers } from '../src/core/reopen.js';

/** A tab with its own clock: at(s) runs the timers up to that second. `up(s)`: does the site answer then? */
function tab({ up, store = new Map(), broken = false, start = 1e12 }) {
  let t = 0, timers = [], asked = [], opened = 0;
  const events = { win: {}, doc: {} };
  const target = (o) => ({ addEventListener: (n, f) => { o[n] = f; }, removeEventListener: (n, f) => { if (o[n] === f) delete o[n]; } });
  const doc = { hidden: false, ...target(events.doc) };
  const flush = async () => { for (let i = 0; i < 6; i++) await null; };
  const T = {
    store, doc, asked, events, get opened() { return opened; }, get timers() { return timers.length; },
    async at(s) { for (let next; (next = timers.filter((x) => x.at <= s).sort((a, b) => a.at - b.at)[0]);) { timers = timers.filter((x) => x !== next); t = next.at; next.f(); await flush(); } t = s; },
    async fire(where, name) { events[where][name]?.(); await flush(); },
  };
  T.stop = reopenWhenBack({
    ask: async () => { asked.push(t); if (up(t) === 'throws') throw new TypeError('Failed to fetch'); return up(t); }, reopen: () => { opened++; }, now: () => start + t * 1000, win: target(events.win), doc,
    store: broken ? { getItem() { throw new Error('SecurityError'); } } : { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    later: (f, ms) => { const x = { f, at: t + ms / 1000 }; timers.push(x); return x; }, cancel: (x) => { timers = timers.filter((y) => y !== x); },
  });
  return T;
}

// away for 30 s: asked with growing pauses, opened once, nothing left running
let a = tab({ up: (t) => (t < 30 ? (t < 5 ? 'throws' : false) : true) });
await a.at(29); assert.equal(a.opened, 0); assert.deepEqual(a.asked, [3, 9, 21]);
await a.at(300); assert.equal(a.opened, 1); assert.deepEqual(a.asked, [3, 9, 21, 45]);
assert.equal(a.timers, 0); assert.deepEqual([Object.keys(a.events.win), Object.keys(a.events.doc)], [[], []]);

// the same tab fails again at once: the player's own button only, for ten minutes
let b = tab({ up: () => true, store: a.store, start: 1e12 + 60e3 }); await b.at(400); assert.equal(b.opened, 0); assert.equal(b.asked.length, 0);
b = tab({ up: () => true, store: a.store, start: 1e12 + 45e3 + 601e3 }); await b.at(5); assert.equal(b.opened, 1);

// the browser says the connection is back: asked at once; a hidden tab does not ask until it is looked at
let c = tab({ up: (t) => t >= 10 }); await c.at(10); await c.fire('win', 'online'); assert.equal(c.opened, 1);
c = tab({ up: () => true }); c.doc.hidden = true; await c.at(500); assert.equal(c.asked.length, 0);
c.doc.hidden = false; await c.fire('doc', 'visibilitychange'); assert.equal(c.opened, 1);

// the player was faster; no storage: never by itself; a site that stays away: 40 questions, then quiet
let d = tab({ up: () => true }); d.stop(); await d.at(100); await d.fire('win', 'online'); assert.equal(d.opened, 0); assert.equal(d.timers, 0);
d = tab({ up: () => true, broken: true }); await d.at(100); assert.equal(d.opened, 0);
d = tab({ up: () => false }); await d.at(1e5); assert.equal(d.asked.length, 40); assert.equal(d.opened, 0); assert.ok(d.asked.at(-1) < 1300);

// the question itself: never from the browser's own copy, any failure is "no"
let how = null;
globalThis.fetch = async (url, o) => { how = [url, o.cache]; return { ok: true }; }; assert.equal(await siteAnswers(), true); assert.deepEqual(how, ['build.json', 'no-store']);
globalThis.fetch = async () => ({ ok: false }); assert.equal(await siteAnswers(), false);
globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); }; assert.equal(await siteAnswers(), false);

// only after a connection error, and the player's button ends it
const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
assert.match(main, /if \(net\) stop = reopenWhenBack\(/); assert.match(main, /const again = \(\) => \{ stop\?\.\(\);/);
console.log('PASS the page opens again by itself once the site answers, once in ten minutes, only after a connection error');
