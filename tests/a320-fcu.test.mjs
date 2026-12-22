import assert from 'node:assert/strict';
import { AIRBUS } from '../src/avionics/airbus.js';

// One page feeds the FCU window, both QNH windows and the lamps of AP1, AP2, A/THR, LOC and APPR.
let texts = [], lamps = [];
const pen = new Proxy({ fillStyle: '', fillText: (s) => texts.push(s), fillRect(x, y) { if (y > 70 && x > 500) lamps.push(this.fillStyle === '#46ff86'); } },
  { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const page = AIRBUS['a320.fcu'], draw = page.create({ layer: (paint) => { paint(pen); return { blit() {} }; } });
const show = (ap, S = {}) => { texts = []; lamps = []; draw(pen, { alt: 3000, vs: -780, ...S, ap: { on: false, athr: false, alt: 0, hdgMag: 0, spd: 0, lat: '', vert: '', ...ap } }); return texts; };

assert.deepEqual(show({ alt: 2100 }), ['---', '---', '02100', '-----', '1013'], 'autopilot off: dashes');
assert.deepEqual(lamps, [false, false, false, false, false]);
assert.deepEqual(show({ on: true, athr: true, spd: 249.6, hdgMag: 0.2, lat: 'HDG', vert: 'V/S', alt: 7000 }), ['250', '360', '07000', '-0800', '1013']);
assert.deepEqual(lamps, [true, false, true, false, false], 'AP1 and A/THR');
assert.ok(show({ on: true, alt: 35000, vert: 'CLB', lat: 'NAV' }, { alt: 17000 }).includes('Std'), 'standard setting for a cleared flight level');
show({ on: true, lat: 'LOC', vert: 'ALT' });
assert.deepEqual(lamps, [true, false, false, true, false]);
show({ on: true, lat: 'LOC', vert: 'G/S' });
assert.deepEqual(lamps, [true, false, false, false, true], 'APPR takes over from LOC');
assert.equal(page.vw / page.vh, 1000 / 140);
show({ on: true, lat: 'HDG', vert: 'ALT', appArmed: true });
assert.deepEqual(lamps, [true, false, false, false, true], 'armed approach');
show({ on: true, alt: 4000 });
assert.ok(show({ alt: 5300 }).includes('04000'), 'the selected altitude stays when the autopilot goes off');

// The thrust limit on the E/WD is that of the detent the levers stand in: at CL as long as the autothrust flies.
const ewd = AIRBUS['a320.ewd'], paper = ewd.create({ layer: (paint) => { paint(pen); return { blit() {} }; } });
const engine = { n1: 80, thrust: 0.8, running: true };
const limit = (S) => {
  texts = [];
  paper(pen, { t: 0, alt: 20000, agl: 20000, onGround: false, flaps: 0, slats: 0, fuel: 9000, warnings: {}, warn: {}, failures: {}, engines: [engine, engine], ...S, ap: { athr: false, ...S.ap } });
  return texts.find((s) => ['TOGA', 'MCT', 'CL'].includes(s));
};
assert.equal(limit({ throttle: 1, ap: { on: true, athr: true } }), 'CL');
assert.equal(limit({ throttle: 1 }), 'TOGA');
assert.equal(limit({ throttle: 0.92 }), 'MCT');
assert.equal(limit({ throttle: 0.5, onGround: true, agl: 0, alt: 0 }), 'TOGA');
console.log('PASS A320 FCU: windows and lamps follow the autopilot');
