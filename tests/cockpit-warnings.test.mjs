// What the cockpit says and when (src/audio/alertlogic.js through src/audio/index.js): heights called on every approach and nothing else, each
// warning in the flight that calls for it, silence in the ones that do not.
import assert from 'node:assert/strict';
import { ctx, flight, listen, net, tick } from './small-audio.mjs';

const KT = 0.514444, FT = 0.3048, FPM = 1 / 196.85, HZ = 20;
let seed = 23122026;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, span = (a, b) => a + (b - a) * rnd();
// one runway, 3000 m, landing north from (0, 0): glide path from 300 m past the threshold
net.runways = { airports: [{ icao: 'TEST', runways: [{ width: 45, ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0, elevation: 0 }, { ident: '18', x: 0, z: -3000, headingTrue: 180, elevation: 0 }] }] }] };
const problems = []; console.warn = (...a) => { if (!/unavailable/.test(a.join(' '))) problems.push(a.join(' ')); };

const specs = {};
/** A flight told by `story(t, f)`: it sets the speeds, the rest follows. Returns what was said, with the height and the time. */
async function hear(id, start, story, sec, { ground = () => 0, prefs = null } = {}) {
  const spec = specs[id] ??= (await import(`../src/aircraft/${id}/spec.js`)).default;
  const f = flight(spec, { gear: 0, gearHandleDown: false, flapsIndex: 0, ...start }), a = await listen(id), said = [], loops = {};
  f.position = { x: 0, y: 0, z: 0, ...start.position }; f.heading = 0; let from = a.trace.length;
  if (prefs) a.setAlertPrefs(prefs);
  for (let i = 0; i <= sec * HZ; i++) {
    const t = i / HZ; story(t, f);
    if (i) { f.altitude += f.verticalSpeed / HZ; f.position.z -= (f.groundSpeed ?? f.ias) / HZ; }
    const g = ground(f.position.z); f.agl = Math.max(0, f.altitude - g); f.position.y = f.altitude; f.onGround = f.agl <= 0.05 || !!f.rolling;
    f.airspeed = f.ias; f.mach = f.ias / 340; f.velocity = { x: 0, y: f.verticalSpeed, z: -(f.groundSpeed ?? f.ias) };
    tick(a, f);
    for (let k = 0; k < 4; k++) await null;
    for (const e of a.trace.slice(from)) {
      if (e.kind === 'voice' || e.kind === 'tone') said.push({ id: e.id, ft: f.agl / FT, t, file: e.rel });
      if (e.kind === 'loop+') (loops[e.id] ??= []).push({ t, ft: f.agl / FT, why: e.why });
      if (e.kind === 'loop-') loops[e.id].at(-1).end = t;
    }
    from = a.trace.length;
  }
  assert.deepEqual(problems, []);
  return { said, loops, ids: said.map((e) => e.id), has: (id) => said.find((e) => e.id === id), count: (id) => said.filter((e) => e.id === id).length };
}
const bad = (r) => r.ids.filter((x) => /^gpws:(?!co#)|stall|speed$|failure|warning|caution/.test(x));
const land = { a320neo: 5, b737: 7 }, SLOPE = Math.tan(3 * Math.PI / 180);
/** Down the glide path: `off` dots beside it, wheels and flaps out at the heights given (ft). */
const approach = ({ v, off = 0, gearAt = 2000, flapsAt = 1500, id, from = 3000, wobble = 0 }) => {
  const slope = Math.tan((3 + 0.35 * off) * Math.PI / 180), n = land[id], phase = rnd() * 6;
  return { start: { altitude: from * FT, ias: v, throttle: 0.35, vSpeeds: { vls: v - 5 * KT, vapp: v }, position: { z: from * FT / slope - 300 } },
    story(t, f) {
      const ft = f.altitude / FT;
      f.ias = v; f.verticalSpeed = ft > 40 ? -v * slope * (1 + wobble * Math.sin(t * 0.9 + phase)) : ft > 0.3 ? -Math.max(0.5, v * slope * ft / 40) : 0;
      if (ft < gearAt) { f.gearHandleDown = true; f.gear = Math.min(1, f.gear + 1 / HZ / 8); }
      f.flapsIndex = ft < flapsAt ? n : ft < flapsAt + 600 ? n - 2 : 2;
      f.throttle = ft < 25 ? 0 : 0.35; if (ft <= 0.3) { f.altitude = 0; f.rolling = true; }
    }, sec: from * FT / (v * slope) + 12 };
};

const tests = {
  async 'thirty approaches in each airliner: every height once, on the way down, at that height, and no warning'() {
    const want = { a320neo: [['fwc:co#2500', 2500, 40], ['fwc:co#1000', 1000, 30], ['fwc:co#500', 500, 20], ['fwc:co#400', 400, 15], ['fwc:co#ha', 300, 20], ['fwc:co#min', 200, 20], ['fwc:co#100', 100, 12], ['fwc:co#50', 50, 5], ['fwc:retard', 20, 4]],
      b737: [['gpws:co#2500', 2500, 25], ['gpws:co#1000', 1000, 25], ['gpws:co#500', 500, 25], ['gpws:co#280', 280, 25], ['gpws:co#200', 200, 25], ['gpws:co#100', 100, 12], ['gpws:co#50', 50, 12], ['gpws:co#40', 40, 12], ['gpws:co#30', 30, 12], ['gpws:co#20', 20, 12], ['gpws:co#10', 10, 12]] };
    for (const id of ['a320neo', 'b737']) for (let n = 0; n < 30; n++) {
      const flapsAt = span(1050, 1700), p = approach({ id, v: span(125, 150) * KT, off: span(-0.9, 0.9), gearAt: flapsAt + span(200, 900), flapsAt, from: 3200, wobble: span(0, 0.25) });
      const r = await hear(id, p.start, p.story, p.sec), told = r.said.map((e) => `${e.id}@${Math.round(e.ft)}`).join(' ');
      assert.deepEqual(bad(r), [], told); assert.deepEqual(Object.keys(r.loops), [], told);
      let last = -1;
      for (const [tag, ft, tol] of want[id]) {
        assert.equal(r.count(tag), 1, `${id}: ${tag} once: ${told}`);
        const e = r.has(tag); assert.ok(e.ft <= ft + (ft > 2000 ? 31 : 20) && e.ft >= ft - tol, `${id}: ${tag} at ${e.ft}`); assert.ok(e.t > last); last = e.t;
      }
    }
  },
  async 'up again from 300 ft and down once more: the 737 does not repeat the heights below 1000 ft; after a climb above it does'() {
    for (const [top, times] of [[700, 1], [1300, 2]]) {
      const p = approach({ id: 'b737', v: 135 * KT, from: 1500, gearAt: 3000, flapsAt: 2500 }); p.start.gear = 1; p.start.position = { x: 9e4, z: 0 };
      const r = await hear('b737', p.start, (t, f) => { const ft = f.altitude / FT; f.gearHandleDown = true; f.flapsIndex = 7; f.leg ??= 0; if ((f.leg === 0 && ft < 300) || (f.leg === 1 && ft > top)) f.leg++; f.verticalSpeed = (f.leg === 1 ? 250 : ft > 150 ? -700 : 0) * FPM; }, 480);
      assert.equal(r.count('gpws:co#500'), times, `${top} ft: ${r.ids.join(' ')}`);
    }
  },
  async 'too fast down: "sink rate", and closer to the ground "pull up"; again when it goes on, silent when it stops'() {
    for (const id of ['a320neo', 'b737']) {
      const r = await hear(id, { altitude: 2600 * FT, ias: 160 * KT, gear: 1, gearHandleDown: true, flapsIndex: land[id], vSpeeds: { vls: 60 } }, (t, f) => { f.verticalSpeed = f.altitude / FT > 500 && !f.saved ? -4200 * FPM : (f.saved = 8); }, 60);
      const sink = r.has('gpws:sink'), pull = r.has('gpws:pullup');
      assert.ok(sink && pull && sink.t < pull.t, r.ids.join(' '));
      assert.ok(sink.ft < -572 + 0.6035 * 4200 && pull.ft < 1700, `${sink.ft} ${pull.ft}`);
      assert.ok(r.said.filter((e) => /sink|pullup/.test(e.id)).every((e) => e.ft > 450), 'silent once it climbs');
    }
  },
  async 'low without wheels, without flaps, and fast: each says which'() {
    for (const id of ['a320neo', 'b737']) {
      const down = (to) => (t, f) => { f.verticalSpeed = f.altitude / FT > to ? -700 * FPM : 0; };
      const at = (over) => ({ altitude: 1100 * FT, throttle: 0.5, position: { x: 9e4 }, vSpeeds: { vls: 50 }, ...over });
      let r = await hear(id, at({ ias: 150 * KT, flapsIndex: land[id] }), down(400), 80);
      assert.ok(r.has('gpws:toolowgear')?.ft < 501, r.ids.join(' ')); assert.ok(!r.has('gpws:toolowflaps') && !r.has('gpws:toolowterrain'));
      r = await hear(id, at({ ias: 145 * KT, flapsIndex: 2, gear: 1, gearHandleDown: true }), down(150), 90);
      assert.ok(r.has('gpws:toolowflaps')?.ft < 246, r.ids.join(' ')); assert.ok(!r.has('gpws:toolowgear') && !r.has('gpws:toolowterrain'));
      r = await hear(id, at({ ias: 240 * KT }), down(600), 60);
      assert.ok(r.has('gpws:toolowterrain')?.ft < 1000, r.ids.join(' ')); assert.ok(!r.has('gpws:toolowgear') && !r.has('gpws:toolowflaps'));
    }
  },
  async 'thirty departures without a word; one that sinks back: "don\'t sink"'() {
    for (const id of ['a320neo', 'b737']) for (let n = 0; n < 15; n++) {
      const v = span(140, 175) * KT, rate = span(1200, 3800) * FPM, up = span(3, 9), clean = span(1000, 3000), roll = span(-29, 29);
      const story = (t, f) => { f.rolling = t < 5; f.ias = t < 5 ? v * (0.6 + 0.08 * t) : Math.min(240 * KT, v + Math.max(0, t - 60) * 0.5); f.verticalSpeed = t < 5 ? 0 : rate * Math.min(1, (t - 5) / 3); if (t > 5 + up) { f.gearHandleDown = false; f.gear = Math.max(0, f.gear - 1 / HZ / 8); } if (f.altitude / FT > clean) f.flapsIndex = 0; f.roll = t > 20 && t < 60 ? roll : 0; };
      const start = { altitude: 0, ias: v, gear: 1, gearHandleDown: true, flapsIndex: 2, throttle: 0.9, vSpeeds: { vls: 60 }, position: { z: -100 } };
      let r = await hear(id, start, story, 110);
      assert.deepEqual([...r.ids, ...Object.keys(r.loops)], [], `${id}: ${v / KT} kt, ${rate / FPM} fpm`);
      if (n) continue;
      r = await hear(id, start, (t, f) => { story(t, f); if (f.altitude / FT > 600) f.sunk = true; if (f.sunk) f.verticalSpeed = -500 * FPM; }, 45);
      assert.ok(r.has('gpws:dontsink'), `${id}: ${r.ids.join(' ')}`);
    }
  },
  async 'below the glide path: "glideslope", softly at first; on it, above it or beside the runway: nothing'() {
    for (const id of ['a320neo', 'b737']) {
      const gs = async (off, x = 0) => { const p = approach({ id, v: 135 * KT, off, from: 1400, gearAt: 3000, flapsAt: 2500 }); p.start.gear = 1; p.start.position.x = x; return hear(id, p.start, p.story, p.sec); };
      const low = await gs(-1.6), lower = await gs(-2.6);
      assert.ok(low.has('gpws:gs') && /glideslope$/.test(low.has('gpws:gs').file) && low.has('gpws:gs').ft < 1000, `${id}: ${low.ids.join(' ')}`);
      assert.ok(low.said.every((e) => !/glideslope2/.test(e.file)));
      const hard = lower.said.filter((e) => /glideslope2/.test(e.file)); assert.ok(hard.length > 1 && hard.every((e) => e.ft < 300 && e.ft > 30), `${id}: ${lower.ids.join(' ')}`);
      for (const [off, x] of [[0, 0], [1.8, 0], [-1, 0], [-2.6, 4000]]) assert.equal((await gs(off, x)).count('gpws:gs'), 0, `${id}: ${off} dots, ${x} m beside`);
    }
  },
  async 'ground that comes up: "terrain, terrain", then "pull up"; gently rising ground: nothing'() {
    for (const id of ['a320neo', 'b737']) {
      const over = (rise) => hear(id, { altitude: 2300 * FT, ias: 220 * KT, throttle: 0.6, position: { x: 9e4, z: 0 }, vSpeeds: { vls: 60 } }, () => {}, 40, { ground: (z) => Math.min(1500 * FT, Math.max(0, (-z - 1000) * rise)) });
      const r = await over(0.35), m2 = r.has('gpws:m2'), pull = r.has('gpws:pullup');
      assert.ok(m2 && pull && m2.t < pull.t, `${id}: ${r.ids.join(' ')}`);
      const calm = await hear(id, { altitude: 5000 * FT, ias: 220 * KT, throttle: 0.6, position: { x: 9e4, z: 0 }, vSpeeds: { vls: 60 } }, () => {}, 60, { ground: (z) => Math.min(2000 * FT, Math.max(0, -z * 0.06)) });
      assert.deepEqual(bad(calm), [], id);
    }
  },
  async 'a steep bank: the 737 says so once, again after it was level; the A320 has no such call'() {
    const turn = (id) => hear(id, { altitude: 3000 * FT, ias: 220 * KT, position: { x: 9e4 }, vSpeeds: { vls: 60 } }, (t, f) => { f.roll = t < 3 ? 20 : t < 12 ? -38 : t < 15 ? 0 : 47; }, 25);
    assert.equal((await turn('b737')).count('gpws:bank'), 2); assert.equal((await turn('a320neo')).count('gpws:bank'), 0);
  },
  async 'the altitude that was set: a tone before it, one when it is left again, none with wheels and flaps out'() {
    for (const id of ['a320neo', 'b737']) {
      const on = (t) => t < 3;                                                               // the autopilot sets it, then it is flown by hand
      const leave = (over) => hear(id, { altitude: 3000 * FT, ias: 230 * KT, position: { x: 9e4 }, vSpeeds: { vls: 60 }, ...over }, (t, f) => { f.autopilot = { on: on(t), altitude: 6000 * FT, mode: 'ALT' }; const ft = f.altitude / FT; f.verticalSpeed = t > 130 ? -1500 * FPM : ft < 6000 ? 1800 * FPM : 0; }, 170);
      const r = await leave({}), tone = r.said.filter((e) => /cchord|alt_/.test(e.id));
      const near = tone[0]; assert.ok(near && Math.abs(near.ft - (6000 - (id === 'b737' ? 900 : 750))) < 40, `${id}: ${JSON.stringify(tone)}`);
      if (id === 'b737') { assert.equal(tone.length, 2); assert.ok(Math.abs(tone[1].ft - 5700) < 40); }
      else { const l = r.loops['fwc:cchord']; assert.equal(l?.length, 1); assert.ok(Math.abs(l[0].ft - 5750) < 40 && l[0].end, JSON.stringify(l)); }
      const quiet = await leave({ gear: 1, gearHandleDown: true, flapsIndex: land[id] });
      assert.equal(quiet.said.filter((e) => /cchord|alt_/.test(e.id)).length, 0, id); assert.ok(!quiet.loops['fwc:cchord']);
    }
  },
  async 'levers forward in the flare: "retard" until they come back'() {
    const p = approach({ id: 'a320neo', v: 135 * KT, from: 600, gearAt: 3000, flapsAt: 2500 }); p.start.gear = 1;
    const r = await hear('a320neo', p.start, (t, f) => { p.story(t, f); f.throttle = f.rolling && (f.since ??= t) + 3 < t ? 0 : 0.35; }, p.sec);
    const all = r.said.filter((e) => e.id === 'fwc:retard'); assert.ok(all.length >= 3, r.ids.join(' ')); assert.ok(/20_retard/.test(all[0].file) && all.slice(1).every((e) => /v_retard/.test(e.file)));
    const touch = p.sec; assert.ok(all.at(-1).t < touch - 1, 'not after the levers came back');
  },
  async 'fighters: wheels forgotten, low with the wheels in, fuel; the F-22 has its own words'() {
    const descend = (over) => (t, f) => { f.verticalSpeed = f.altitude / FT > 300 ? -900 * FPM : 0; Object.assign(f, over?.(t) || {}); };
    let r = await hear('f16', { engines: [{ n1: 0.75 }], altitude: 1500 * FT, ias: 170 * KT, fuel: 2500, position: { x: 9e4 } }, descend(), 95);
    assert.equal(r.count('vms:warning'), 1); assert.equal(r.count('vms:altitude'), 1); assert.ok(Math.abs(r.has('vms:altitude').ft - 500) < 10); assert.ok(r.loops['vms:lgHorn']?.length, 'the horn');
    r = await hear('f16', { engines: [{ n1: 0.75 }], altitude: 1500 * FT, ias: 150 * KT, aoa: 11, gear: 1, gearHandleDown: true, flapsIndex: 1, fuel: 2500, position: { x: 9e4 } }, descend(), 95);
    assert.deepEqual([...r.ids, ...Object.keys(r.loops)], [], 'wheels out: silence');
    r = await hear('f16', { engines: [{ n1: 0.75 }], altitude: 9000 * FT, ias: 300 * KT, fuel: 960 }, (t, f) => { f.fuel = 960 - t * 11; }, 78);
    assert.equal(r.count('vms:bingo'), 1); assert.equal(r.count('vms:caution'), 1); assert.ok(r.has('vms:bingo').t < r.has('vms:caution').t);
    // refuelled in the air (960 → 2300 kg) and down there again: BINGO a second time, none while the tank fills
    r = await hear('f16', { engines: [{ n1: 0.75 }], altitude: 9000 * FT, ias: 300 * KT, fuel: 960 }, (t, f) => { f.fuel = t < 20 ? 960 - t * 8 : t < 60 ? 800 + (t - 20) * 37.5 : 2300 - (t - 60) * 50; }, 100);
    assert.equal(r.count('vms:bingo'), 2, r.ids.join(' ')); assert.ok(r.said.filter((e) => e.id === 'vms:bingo')[1].t > 85);
    // BINGO: what one arrives with and the way home (60 nm at least), whatever the aircraft; CAUTION at about a tenth of the tanks, a tone in the F-35
    for (const [id, bingo, low] of [['nf5', 609, 180], ['f4', 1585, 580], ['f35', 1315, 828], ['f22', 1812, 984], ['kaan', 1812, 984]]) {
      const left = (t) => bingo * 1.1 - t * bingo / 60, tag = /f22|kaan/.test(id) ? 'icaw' : 'vms', second = { f35: 'vms:fuelLow', f22: 'icaw:fuel_low', kaan: 'icaw:fuel_low' }[id] || 'vms:caution';
      r = await hear(id, { engines: [{ n1: 0.75 }, { n1: 0.75 }], altitude: 9000 * FT, ias: 300 * KT, fuel: left(0) }, (t, f) => { f.fuel = Math.max(1, left(t)); }, 62);
      assert.ok(Math.abs(left(r.has(tag + ':bingo').t) - bingo) < 0.04 * bingo, `${id}: BINGO at ${left(r.has(tag + ':bingo').t)} kg`); assert.equal(r.count(tag + ':bingo'), 1);
      assert.ok(Math.abs(left(r.has(second).t - (tag === 'vms' ? 7 : 0)) - low) < 0.03 * bingo, `${id}: ${second} at ${left(r.has(second).t)} kg`);
    }
    r = await hear('f22', { altitude: 1500 * FT, ias: 170 * KT, fuel: 7000, engines: [{ n1: 0.75 }, { n1: 0.75 }], position: { x: 9e4 } }, descend((t) => (t > 45 ? { engines: [{ n1: 0.75 }, { n1: 0 }] } : {})), 60);
    assert.ok(r.count('icaw:gear') >= 2, r.ids.join(' ')); assert.equal(r.count('icaw:eng1'), 1); assert.equal(r.count('icaw:eng0'), 0); assert.ok(!r.ids.some((x) => /vms/.test(x)));
  },
  async 'the helicopter: an engine out and a slow rotor take turns, each stops with its cause; low while sinking once'() {
    const r = await hear('uh60', { altitude: 600 * FT, ias: 40, rotorRPM: 1, engines: [{ n1: 0.95 }, { n1: 0.95 }], position: { x: 9e4 } }, (t, f) => {
      f.engines = [{ n1: t > 5 && t < 25 ? 0 : 0.95 }, { n1: 0.95 }]; f.rotorRPM = t > 9 && t < 18 ? 0.9 : 1; f.verticalSpeed = t > 30 && f.altitude / FT > 20 ? -600 * FPM : 0; }, 100);
    const eng = r.said.filter((e) => e.id === 'vws:eng1'), rotor = r.said.filter((e) => e.id === 'vws:lowrotor');
    assert.ok(eng.length > 3 && rotor.length > 1 && !r.has('vws:eng2'), r.ids.join(' '));
    assert.ok(eng.every((e) => e.t > 5 && e.t < 31) && rotor.every((e) => e.t > 9 && e.t < 19.5));
    assert.ok(r.said.every((e, i) => !i || e.t - r.said[i - 1].t >= 1.75 || (e.id === 'vws:lowrotor' && r.said.slice(0, i).every((x) => x.id === 'vws:eng1'))), `a word (0.8 s) and a second of quiet, but the first LOW ROTOR at once: ${r.said.map((e) => e.t.toFixed(1)).join(' ')}`);
    const both = r.said.filter((e) => e.t > 11 && e.t < 18).map((e) => e.id); assert.ok(both.every((id, i) => !i || id !== both[i - 1]), `in turns: ${both.join(' ')}`);
    assert.equal(r.count('vws:altlow'), 1); assert.ok(r.has('vws:altlow').ft < 51);
  },
  async 'the F-35 with its horns and chimes switched off: the tone that stands for a word sounds as long as that word would'() {
    const fly = async (prefs) => { const r = await hear('f35', { engines: [{ n1: 0.75 }], altitude: 1500 * FT, ias: 170 * KT, fuel: 2500, position: { x: 9e4 } }, (t, f) => { f.verticalSpeed = f.altitude / FT > 300 ? -900 * FPM : 0; if (t > 60) f.fuel = 700; }, 90, { prefs }); return [r.count('vms:toldg'), r.count('vms:fuelLow'), r.count('vms:altitude')]; };
    assert.deepEqual(await fly(null), [1, 1, 1]);
    assert.deepEqual(await fly({ voice: 'all', chimes: false }), [1, 1, 1]);
    assert.deepEqual(await fly({ voice: 'critical', chimes: false }), [1, 0, 1]);
    assert.deepEqual(await fly({ voice: 'off', chimes: false }), [0, 0, 0]);
  },
  async 'the F-22 and KAAN with the chimes switched off: fire and low fuel, for which they have only the tone'() {
    for (const id of ['f22', 'kaan']) {
      const fly = async (prefs) => { const r = await hear(id, { engines: [{ n1: 0.75 }, { n1: 0.75 }], altitude: 9000 * FT, ias: 250 * KT, fuel: 5000, position: { x: 9e4 } }, (t, f) => { f.warnings = { fire: t > 10 }; if (t > 30) f.fuel = 700; }, 50, { prefs }); return [r.count('icaw:failure'), r.count('icaw:fuel_low')]; };
      assert.deepEqual(await fly(null), [1, 1], id);
      assert.deepEqual(await fly({ voice: 'all', chimes: false }), [1, 1], id);
      assert.deepEqual(await fly({ voice: 'critical', chimes: false }), [1, 0], id);
      assert.deepEqual(await fly({ voice: 'off', chimes: false }), [0, 0], id);
    }
  },
  async 'the choice in the settings: only what is vital, or nothing'() {
    const dive = (prefs) => hear('b737', { altitude: 2600 * FT, ias: 160 * KT, gear: 1, gearHandleDown: true, flapsIndex: 7, vSpeeds: { vls: 60 } }, (t, f) => { f.verticalSpeed = f.altitude / FT > 500 && !f.saved ? -4200 * FPM : (f.saved = 8); f.throttle = 0.1; }, 40, { prefs });
    const all = await dive(null), some = await dive({ voice: 'critical', chimes: true }), none = await dive({ voice: 'off', chimes: false });
    assert.ok(all.has('gpws:pullup') && some.has('gpws:pullup')); assert.equal(none.said.length, 0); assert.ok(some.said.length <= all.said.length); assert.deepEqual(Object.keys(none.loops), []);
  },
};
for (const [name, f] of Object.entries(tests)) { try { await f(); console.log('ok  ' + name); } catch (e) { console.log('YOK ' + name + '\n    ' + (e.message || e).split('\n').slice(0, 6).join('\n    ')); process.exitCode = 1; } }
assert.ok(ctx);
