import assert from 'node:assert/strict';
import { AIRBUS } from '../src/avionics/airbus.js';

// One page feeds the FCU window, both QNH windows and the lamps of AP1, AP2, A/THR, LOC and APPR.
let texts = [], lamps = [], colours = [];
const pen = new Proxy({ fillStyle: '', fillText(s) { texts.push(s); colours.push(this.fillStyle); }, fillRect(x, y) { if (y > 70 && x > 500) lamps.push(this.fillStyle === '#46ff86'); } },
  { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const page = AIRBUS['a320.fcu'], draw = page.create({ layer: (paint) => { paint(pen); return { blit() {} }; } });
const show = (ap, S = {}) => { texts = []; lamps = []; colours = []; draw(pen, { alt: 3000, vs: -780, ...S, ap: { on: false, athr: false, alt: 0, hdgMag: 0, spd: 0, lat: '', vert: '', ...ap } }); return texts.slice(0, 5); };      // (then the master lights)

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

// Failures: the procedure on the E/WD, MASTER WARN (red) or MASTER CAUT (amber) for 15 s, blinking red
const off = { ...engine, n1: 14, ff: 0, out: true }, HYD = { G: true, Y: true, B: true };
const memo = (S) => { texts = []; colours = []; paper(pen, { t: 0, dt: 0.1, alt: 20000, agl: 20000, onGround: false, throttle: 0.9, flaps: 0, slats: 0, fuel: 9000, warn: {}, engines: [engine, engine], ap: {}, ...S }); return (s) => colours[texts.indexOf(s)]; };
const flying = (warn, engines, hyd = HYD) => ({ warn, engines, hyd });
let c = memo(flying({ engineFail: true }, [engine, off]));
assert.equal(c('ENG 2 FAIL'), '#ff9a00'); assert.equal(c('LAND ASAP'), '#ff9a00'); assert.ok(texts.some((s) => /THR LEVER 2\.+IDLE/.test(s)));
assert.ok(texts.filter((s) => s === '0').length >= 1, 'no fuel flow into the dead engine');
c = memo(flying({ engineFail: true }, [off, off])); assert.equal(c('ENG ALL ENGINES FAILURE'), '#ff2020'); assert.equal(c('LAND ASAP'), '#ff2020');
c = memo(flying({ engineFail: true, engineFire: true }, [{ ...off, fire: true }, engine])); assert.equal(c('ENG 1 FIRE'), '#ff2020');
c = memo(flying({ engineFail: true }, [{ ...off, cause: 'shutdown' }, engine])); assert.equal(c('ENG 1 SHUT DOWN'), '#ff9a00');
c = memo(flying({ hydraulic: true }, [engine, engine], { ...HYD, G: false })); assert.equal(c('HYD G SYS LO PR'), '#ff9a00');
c = memo(flying({ hydraulic: true }, [engine, engine], { ...HYD, G: false, Y: false })); assert.equal(c('HYD G+Y SYS LO PR'), '#ff2020');
memo(flying({}, [engine, engine])); assert.ok(!texts.includes('LAND ASAP'));
const lights = (t, warn, engines) => { show({}, { t, warn, engines, hyd: HYD }); return [colours[texts.indexOf('WARN')], colours[texts.indexOf('CAUT')]]; };
const dark = lights(0, {}, [engine, engine]);
assert.deepEqual(lights(1, { engineFail: true }, [engine, off]), [dark[0], '#ffb01e'], 'one engine: MASTER CAUT');
assert.deepEqual(lights(15.5, { engineFail: true }, [engine, off]), [dark[0], '#ffb01e']);
assert.deepEqual(lights(16.5, { engineFail: true }, [engine, off]), dark, 'cancelled');
const red = [20, 20.4, 20.7, 21.1].map((t) => lights(t, { engineFail: true }, [off, off])[0]);
assert.ok(red.includes('#ff3b24') && red.includes(dark[0]), 'both engines: MASTER WARN blinks');
console.log('PASS A320 FCU: windows and lamps follow the autopilot; E/WD and master lights show failures');
