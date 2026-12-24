// What a flight frame takes on the card (src/core/card-time.js), on a made-up timer. Run: node tests/card-time.test.mjs
import assert from 'node:assert/strict';
import { createCardTime, createGlTimer, SAMPLE_EVERY, KEEP, SILENT } from '../src/core/card-time.js';

const fake = () => { const t = { kind: 'gl', busy: false, next: 10, begun: 0, late: 0, begin() { t.begun++; return t.busy = true; }, end() {}, poll() { if (t.late-- > 0) return -1; t.busy = false; return t.next; }, reset() { t.busy = false; } }; return t; };
const frames = (c, n) => { for (let i = 0; i < n; i++) { c.begin(); c.end(); c.read(); } };
{
  const t = fake(), c = createCardTime(t);
  frames(c, SAMPLE_EVERY * 2); assert.equal(t.begun, 2, `one frame in ${SAMPLE_EVERY}`); assert.equal(c.ms, 0, 'two samples say nothing yet');
  frames(c, SAMPLE_EVERY); assert.equal(c.ms, 10);
  t.next = 90; frames(c, SAMPLE_EVERY); t.next = 10; frames(c, SAMPLE_EVERY); assert.equal(c.ms, 10, 'one long frame is left out'); assert.equal(c.count, KEEP); assert.equal(c.last, 10);
  t.next = 20; frames(c, SAMPLE_EVERY * KEEP); assert.equal(c.ms, 20, 'only the last samples count');
  // the far shadow cascade is drawn every second frame: both kinds of frame are seen
  let k = 0; const seen = new Set(), t2 = fake(), c2 = createCardTime(t2); for (; k < 60; k++) { const b = t2.begun; c2.begin(); if (t2.begun > b) seen.add(k & 1); c2.end(); c2.read(); } assert.equal(seen.size, 2);
}
{ // another resolution: the old samples are dropped, also the one that is under way
  const t = fake(), c = createCardTime(t); frames(c, SAMPLE_EVERY * 5); t.late = 3; t.next = 50; for (let i = 0; i < SAMPLE_EVERY; i++) { c.begin(); c.end(); }
  assert.equal(t.busy, true); c.forget(); assert.equal(c.ms, 0); for (let i = 0; i < 4; i++) c.read(); t.next = 5; frames(c, SAMPLE_EVERY * 3); assert.equal(c.ms, 5);
}
{ // a timer that is there and never tells (times that are always disjoint): after SILENT frames as good as none, until it speaks
  const t = fake(), c = createCardTime(t); frames(c, 100); t.next = -1; assert.ok(c.known); frames(c, SILENT - 10); assert.ok(c.known); frames(c, 20); assert.equal(c.known, false);
  t.next = 12; frames(c, SAMPLE_EVERY * KEEP); assert.ok(c.known && c.ms === 12);
  const d = fake(), e = createCardTime(d); e.hold = true; frames(e, SILENT * 2); assert.equal(e.known, true, 'the measuring tools hold it: not silent');
}
{ // no timer: unknown, not zero cost
  const c = createCardTime(null); frames(c, 100); assert.equal(c.known, false); assert.equal(c.ms, 0); assert.equal(c.kind, 'none'); assert.equal(createGlTimer({ getExtension: () => null }), null); assert.equal(createGlTimer(null), null); c.lost();
}
console.log('PASS card time');
