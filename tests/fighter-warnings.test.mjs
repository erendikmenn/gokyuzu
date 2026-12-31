// The warnings that did not always come: a message is over when it was HEARD, not when it was asked for. Each case is one that used to lose or
// cut a warning (src/audio/index.js voices, src/audio/alertlogic.js), with files as long as the real ones.
import assert from 'node:assert/strict';
import { VOICES } from '../src/audio/voices/index.js';
import { nearbyRunways } from '../src/flight/fixedwing-autopilot.js';
import { ctx, flight, lasts, listen, net, tick, wait } from './small-audio.mjs';

const KT = 0.514444, FT = 0.3048, FPM = 1 / 196.85, HZ = 20;
const LONG = { v_pullup: 0.9, v_terrain2: 1.5, v_bankangle: 1.8, v_glideslope: 0.9, v_lowrotor: 4.5, v_eng1out: 5, v_eng2out: 5, v_altlow: 4 };
lasts.of = (file) => VOICES[/([^/]+\/[^/]+?)\.(mp3|m4a|wav)/.exec(file)?.[1]]?.dur ?? LONG[/([^/]+?)\.(m4a|wav)/.exec(file)?.[1]] ?? 0.8;
net.runways = { airports: [{ icao: 'TEST', runways: [{ width: 45, ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0, elevation: 0 }, { ident: '18', x: 0, z: -3000, headingTrue: 180, elevation: 0 }] }] }] };

const spec = async (id) => (await import(`../src/aircraft/${id}/spec.js`)).default;
/** An aircraft in the air, level and content; run(sec, change) flies on. said: [{ id, at, end, whole }] what was heard and for how long. */
async function up(id, over = {}) {
  const f = flight(await spec(id), { altitude: 9000 * FT, agl: 9000 * FT, ias: 300 * KT, airspeed: 300 * KT, fuel: 3000, gear: 0, engines: [{ n1: 0.75 }, { n1: 0.75 }], heading: 0, position: { x: 9e4, y: 2700, z: 0 }, ...over });
  const a = await listen(id), said = [], tones = [], loops = new Set(); let from = a.trace.length;
  const read = () => {
    for (const e of a.trace.slice(from)) {
      if (e.kind === 'voice') said.push({ id: e.id, at: ctx.currentTime, long: lasts.of(e.rel + '.m4a'), cut: null });
      if (e.kind === 'voice-') said.at(-1).cut = ctx.currentTime - said.at(-1).at;
      if (e.kind === 'tone') tones.push(e.id);
      if (e.kind === 'loop+') loops.add(e.id);
    }
    from = a.trace.length;
  };
  const S = {
    f, a, said, tones, loops, read,
    async run(sec, change) {
      for (let i = 0; i < sec * HZ; i++) {
        change?.(i / HZ, f);
        f.altitude += f.verticalSpeed / HZ; f.agl = Math.max(0, f.altitude); f.position.y = f.altitude; f.airspeed = f.ias; f.velocity = { x: 0, y: f.verticalSpeed, z: -f.ias };
        tick(a, f); for (let k = 0; k < 4; k++) await null; read();
      }
      return S;
    },
    whole: (tag) => said.filter((e) => e.id === tag && (e.cut === null || e.cut > 0.6 * e.long)),
    ids: () => said.map((e) => (e.cut === null ? e.id : `${e.id}(${e.cut.toFixed(1)} s)`)).join(' '),
  };
  await S.run(2);
  return S;
}

const tests = {
  async 'BINGO cut by PULLUP, or asked for while a longer message goes on, is said afterwards, once'() {
    let s = await up('f16', { fuel: 900 });
    await s.run(0.3, (t, f) => { f.fuel = 880; });
    await s.run(3, (t, f) => { f.warnings = { pullUp: true }; }); await s.run(20, (t, f) => { f.warnings = {}; });
    assert.equal(s.whole('vms:bingo').length, 1, s.ids()); assert.ok(s.said.some((e) => e.id === 'vms:pullup'));
    s = await up('f16', { fuel: 900 });
    await s.run(20, (t, f) => { f.fuel = 880; f.warnings = { hydraulic: true }; });
    assert.equal(s.whole('vms:warning').length, 1, s.ids()); assert.equal(s.whole('vms:bingo').length, 1, s.ids());
  },
  async 'a page put aside, or a volume of nothing, at the moment of the warning: it comes when the sound is back'() {
    for (const [off, on] of [[(a) => a.setPaused(true), (a) => a.setPaused(false)], [() => { document.hidden = true; }, () => { document.hidden = false; }]]) {
      const s = await up('f16', { fuel: 900 });
      await s.run(0.2, (t, f) => { f.fuel = 870; }); off(s.a); await s.run(3); on(s.a); await wait(15); await s.run(15);
      assert.equal(s.whole('vms:bingo').length, 1, s.ids());
    }
  },
  async 'a file that is still on its way holds nobody up'() {
    let come; const slow = new Promise((ok) => { come = ok; }), read = globalThis.fetch;
    globalThis.fetch = async (url) => { if (/v_altitude/.test(url)) await slow; return read(url); };
    try {
      const s = await up('f16', { fuel: 3000, altitude: 700 * FT, ias: 250 * KT });
      await s.run(4, (t, f) => { f.verticalSpeed = f.altitude / FT > 420 ? -3000 * FPM : 0; f.warnings = { pullUp: t > 3 }; });
      assert.ok(s.said.some((e) => e.id === 'vms:pullup'), s.ids()); assert.equal(s.said.filter((e) => e.id === 'vms:altitude').length, 0);
      come(); await wait(10); await s.run(6, (t, f) => { f.warnings = {}; });
      assert.equal(s.whole('vms:altitude').length, 1, s.ids());
    } finally { globalThis.fetch = read; come(); }
  },
  async 'nor does it when it is the more urgent one: BINGO does not wait for the file of PULLUP'() {
    let come; const slow = new Promise((ok) => { come = ok; }), read = globalThis.fetch;
    globalThis.fetch = async (url) => { if (/v_pullup/.test(url)) await slow; return read(url); };
    try {
      const s = await up('f16', { fuel: 900 });
      await s.run(5, (t, f) => { f.warnings = { pullUp: true }; f.fuel = t > 1 ? 880 : 900; }); assert.deepEqual(s.said.map((e) => e.id), ['vms:bingo'], s.ids());
      come(); await wait(10); await s.run(1); assert.equal(s.said.at(-1).id, 'vms:pullup', s.ids());
    } finally { globalThis.fetch = read; come(); }
  },
  async 'PULLUP repeats without a gap for anything less urgent, and never ends in half a word of its own'() {
    const s = await up('f16', { fuel: 900 });
    await s.run(8, (t, f) => { f.fuel = 860; f.warnings = { pullUp: true, hydraulic: true }; });
    const all = s.said.slice(s.said.findIndex((e) => e.id === 'vms:pullup'));
    assert.ok(all.length >= 3 && all.every((e) => e.id === 'vms:pullup' && e.cut === null), s.ids());
    await s.run(12, (t, f) => { f.warnings = { hydraulic: true }; });
    assert.equal(s.whole('vms:warning').length, 1, s.ids()); assert.equal(s.whole('vms:bingo').length, 1, s.ids());
  },
  async 'a sink rate that trembles round its limit: one WARNING, not one a second'() {
    const s = await up('f16', { altitude: 5000 * FT, ias: 170 * KT });
    await s.run(40, (t, f) => { f.verticalSpeed = (-250 + 60 * Math.sin(t * 3)) * FPM; });
    assert.equal(s.said.filter((e) => e.id === 'vms:warning').length, 1, s.ids()); assert.ok(s.loops.has('vms:lgHorn'));
  },
  async 'the dispenser: CHAFF FLARE once a programme, LOW at two, OUT with the last one, nothing for an empty press'() {
    const s = await up('f16'), press = async (d, sec) => { s.a.flares(d); await s.run(sec); }, count = (w) => s.whole('vms:' + w).length;
    for (let left = 5; left > 2; left--) await press({ left, limited: true }, 0.8);
    assert.deepEqual([count('chaffflare'), count('low'), count('out')], [1, 0, 0], s.ids());
    await s.run(4); await press({ left: 2, limited: true }, 5); assert.deepEqual([count('chaffflare'), count('low')], [2, 1], s.ids());
    await press({ left: 1, limited: true }, 5); await press({ left: 0, limited: true }, 6); assert.equal(count('out'), 1, s.ids());
    const n = s.said.length; await press({ left: 0, limited: true, empty: true }, 4); await press({ left: 0, limited: true, empty: true }, 4); assert.equal(s.said.length, n, s.ids());
    const u = await up('f16'); u.a.flares({ left: 0, limited: false }); await u.run(6); assert.deepEqual(u.said.map((e) => e.id), ['vms:chaffflare'], 'without a limit: no LOW, no OUT');
  },
  async 'ALTITUDE once when a take-off sinks back to the runway, none in a climb'() {
    const go = async (back) => { const s = await up('f16', { altitude: 0, agl: 0, onGround: true, gear: 1, gearHandleDown: true, ias: 160 * KT, throttle: 1 });
      return s.run(40, (t, f) => { f.onGround = t < 1; f.gearHandleDown = t < 4; f.gear = t < 4 ? 1 : 0; f.verticalSpeed = t < 1 ? 0 : (t < 14 || !back ? 2400 : f.altitude / FT > 330 ? -1500 : 0) * FPM; }); };
    assert.equal((await go(false)).said.length, 0);
    const s = await go(true); assert.ok(s.whole('vms:altitude').length >= 1, s.ids()); assert.ok(s.said[0].at < ctx.currentTime - 15);
  },
  async 'LOCK is the F-16\'s word alone'() {
    const s = await up('f16'); assert.equal(s.a.radarLock(), true); await s.run(3); assert.deepEqual(s.said.map((e) => e.id), ['vms:lock']);
    for (const id of ['f4', 'f35', 'f22']) assert.equal((await up(id)).a.radarLock(), false, id);
  },
  async 'each fighter by its own manual: horn, low-speed tone and the F-35\'s tones for words'() {
    const forgot = (f) => { f.ias = 170 * KT; f.throttle = 0.5; f.verticalSpeed = -500 * FPM; };
    let s = await up('nf5', { altitude: 5000 * FT }); await s.run(6, (t, f) => { forgot(f); f.verticalSpeed = 0; }); assert.ok(s.loops.has('vms:lgHorn'), 'NF-5: speed, height and thrust, level too');
    s = await up('nf5', { altitude: 5000 * FT }); await s.run(6, (t, f) => { forgot(f); f.engines = [{ n1: 1 }, { n1: 1 }]; }); assert.ok(!s.loops.has('vms:lgHorn'), 'NF-5: not at full thrust');
    s = await up('nf5', { altitude: 5000 * FT, gearHandleDown: true }); await s.run(3, (t, f) => { forgot(f); f.gear = t / 4; }); assert.ok(!s.loops.has('vms:lgHorn'), 'NF-5: the lever is down');
    s = await up('f35', { altitude: 5000 * FT, fuel: 4000 }); await s.run(6, (t, f) => forgot(f)); assert.ok(s.tones.includes('vms:toldg') && !s.said.length, `${s.tones} ${s.ids()}`);
    await s.run(3, (t, f) => { f.warnings = { pullUp: true }; }); assert.ok(s.said.length && s.said.every((e) => e.id === 'vms:pullup'));
  },
  async 'BINGO counts the way home'() {
    const near = await up('f16', { fuel: 1500 }); await near.run(4); assert.equal(near.said.length, 0);
    const far = await up('f16', { fuel: 1500, position: { x: 200 * 1852, y: 2700, z: 0 } }); await far.run(8); assert.equal(far.whole('vms:bingo').length, 1, far.ids());
  },
  async 'BINGO is not said again when home comes nearer and then goes away'() {
    const s = await up('f16', { fuel: 990, position: { x: 82 * 1852, y: 2700, z: 0 } });
    await s.run(55, (t, f) => { f.position.x = (60 + Math.abs(22 - t)) * 1852; }); assert.equal(s.whole('vms:bingo').length, 1, s.ids());
  },
  async 'three times cut short is enough: BINGO does not alternate with PULLUP for ever'() {
    const s = await up('f16', { fuel: 900 });
    await s.run(30, (t, f) => { f.fuel = 880; const e = s.said.at(-1); f.warnings = { pullUp: e?.id === 'vms:bingo' && ctx.currentTime - e.at > 0.3 }; });
    assert.equal(s.said.filter((e) => e.id === 'vms:bingo').length, 3, s.ids());
  },
  async '737: BANK ANGLE behind a longer message is said while the bank lasts; PULL UP comes without the file of "terrain, terrain"'() {
    let s = await up('b737', { altitude: 3000 * FT, ias: 220 * KT, vSpeeds: { vls: 60 }, fuel: 6000 });
    await s.run(9, (t, f) => { f.warnings = { pullUp: t < 1.2 }; f.roll = 38; });
    assert.equal(s.whole('gpws:bank').length, 1, s.ids());
    net.gone = /v_terrain2/;
    try {
      s = await up('b737', { altitude: 2300 * FT, ias: 220 * KT, vSpeeds: { vls: 60 }, fuel: 6000 });
      let ground = 0; const f = s.f;
      for (let i = 0; i < 12 * HZ; i++) { ground = Math.min(1900 * FT, ground + 45 * FT / HZ * 2.2); f.agl = f.altitude - ground; tick(s.a, f); for (let k = 0; k < 4; k++) await null; s.read(); }
      assert.ok(s.said.some((e) => e.id === 'gpws:pullup'), s.ids());
    } finally { net.gone = null; }
  },
  async 'a file that never comes: PULL UP is said all the same, and neither the gear horn nor the radio waits for it'() {
    const read = globalThis.fetch; let come; const never = new Promise((ok) => { come = ok; });
    globalThis.fetch = async (url) => { if (/v_terrain2|v_warning/.test(url)) await never; return read(url); };
    try {
      let s = await up('b737', { altitude: 2300 * FT, ias: 220 * KT, vSpeeds: { vls: 60 }, fuel: 6000 });
      let ground = 0; const f = s.f;
      for (let i = 0; i < 12 * HZ; i++) { ground = Math.min(1900 * FT, ground + 45 * FT / HZ * 2.2); f.agl = f.altitude - ground; tick(s.a, f); for (let k = 0; k < 4; k++) await null; s.read(); }
      assert.ok(s.said.some((e) => e.id === 'gpws:pullup'), s.ids());
      s = await up('f16', { altitude: 5000 * FT, ias: 170 * KT }); await s.run(8, (t, g) => { g.verticalSpeed = -500 * FPM; });
      assert.equal(s.a.trace.filter((e) => /^loop/.test(e.kind) && e.id === 'vms:lgHorn').at(-1)?.kind, 'loop+', 'the horn goes on');
      s = await up('f16'); await s.run(5, (t, g) => { g.warnings = { hydraulic: true }; }); assert.equal(s.a.alertActive, false, 'the radio may speak');
    } finally { globalThis.fetch = read; come(); }
  },
  async 'BINGO is not said again at each bounce of a landing'() {
    for (const [id, fuel, tag] of [['f16', 700, 'vms:bingo'], ['f22', 1000, 'icaw:bingo']]) {
      const s = await up(id, { fuel, gear: 1, gearHandleDown: true, altitude: 100 * FT, ias: 140 * KT });
      await s.run(24, (t, f) => { f.onGround = (t > 6 && t < 7) || (t > 9 && t < 10) || (t > 14 && t < 15); });
      assert.equal(s.whole(tag).length, 1, s.ids()); assert.ok(s.tones.filter((x) => x === 'icaw:fuel_low').length <= 1, `${s.tones}`);
    }
  },
  async 'the F-35\'s tone for a warning that began while the sound was away comes afterwards, once'() {
    const s = await up('f35', { fuel: 4000 }), burn = (t, f) => { f.warnings = { fire: true }; };
    s.a.setVolumes({ voice: 0 }); await s.run(4, burn); assert.equal(s.tones.length, 0); s.a.setVolumes({ voice: 1 }); await wait(10); await s.run(6, burn);
    assert.deepEqual(s.tones, ['vms:fire']);
  },
  async 'a touch-and-go with a light still on: its warning is not given again'() {
    for (const [id, got] of [['f35', (s) => s.tones.filter((x) => x === 'vms:hyd').length], ['f16', (s) => s.whole('vms:warning').length]]) {
      const s = await up(id, { fuel: 4000, gear: 1, gearHandleDown: true, altitude: 100 * FT, ias: 160 * KT });
      await s.run(40, (t, f) => { f.warnings = { hydraulic: true }; f.onGround = t > 8 && t < 18; }); assert.equal(got(s), 1, `${id} ${s.tones} ${s.ids()}`);
    }
  },
  async 'F-22: ENGINE FAIL once for a landing on one engine, however it bounces; two failures at once: two tones, one after the other'() {
    let s = await up('f22', { fuel: 4000, gear: 1, gearHandleDown: true, altitude: 100 * FT, ias: 160 * KT });
    await s.run(24, (t, f) => { f.engines = [{ n1: 0 }, { n1: 0.75 }]; f.onGround = (t > 6 && t < 7) || (t > 11 && t < 12); }); assert.equal(s.whole('icaw:eng0').length, 1, s.ids());
    s = await up('f22', { fuel: 4000 }); const from = s.a.trace.length; await s.run(6, (t, f) => { f.warnings = { fire: true, hydraulic: true }; });
    const at = s.a.trace.slice(from).filter((e) => e.kind === 'tone').map((e) => e.t); assert.ok(at.length === 2 && at[1] - at[0] > 0.4, `${at}`);
  },
  async 'F-35: a speed that swings round the limit gives the wheels\' tone once'() {
    const s = await up('f35', { altitude: 5000 * FT, fuel: 4000 });
    await s.run(24, (t, f) => { f.ias = (190 + 6 * Math.sin(t * 2 * Math.PI / 6)) * KT; f.throttle = 0.5; f.verticalSpeed = -500 * FPM; }); assert.deepEqual(s.tones, ['vms:toldg']);
  },
  async 'unlimited fuel: no BINGO, however far from home'() {
    const s = await up('f16', { fuel: 3200, position: { x: 480 * 1852, y: 2700, z: 0 }, _fuelUnlimited: true }); await s.run(8); assert.equal(s.said.length, 0, s.ids());
  },
  async 'a long frame is no new start: what was said stays said'() {
    const s = await up('f16', { fuel: 860 }); await s.run(6); assert.equal(s.whole('vms:bingo').length, 1);
    ctx.currentTime += 1; s.f.position = { ...s.f.position, x: s.f.position.x + 300 }; await s.run(8); assert.equal(s.whole('vms:bingo').length, 1, s.ids());
  },
  async 'UH-60: ALTITUDE LOW is dropped once well above it; a rotor that slows down cuts ENGINE OUT short'() {
    let s = await up('uh60', { altitude: 300 * FT, ias: 40, rotorRPM: 1, engines: [{ n1: 0.95 }, { n1: 0.95 }], fuel: 900 });
    s.a.setVolumes({ voice: 0 }); await s.run(30, (t, f) => { f.verticalSpeed = (f.altitude / FT < 40 || f.up ? (f.up = true, 1500) : -900) * FPM; });
    s.a.setVolumes({ voice: 1 }); await wait(10); await s.run(6, (t, f) => { f.verticalSpeed = 0; }); assert.equal(s.said.length, 0, s.ids());
    s = await up('uh60', { altitude: 1500 * FT, ias: 40, rotorRPM: 1, fuel: 900 });
    await s.run(5, (t, f) => { f.engines = [{ n1: 0 }, { n1: 0 }]; f.rotorRPM = t > 1.5 ? 0.85 : 1; });
    assert.deepEqual(s.said.slice(0, 2).map((e) => e.id), ['vws:eng1', 'vws:lowrotor'], s.ids()); assert.ok(s.said[1].at - s.said[0].at < 2, s.ids());
  },
  async 'BINGO counts the way to a runway the world map streamed in'() {
    const old = net.runways, at = (icao, x) => ({ icao, runways: [{ width: 45, ends: [{ ident: '36', x, z: 0, headingTrue: 0, elevation: 0 }, { ident: '18', x, z: -3000, headingTrue: 180, elevation: 0 }] }] });
    net.runways = { airports: [at('FAR', 250 * 1852)] }; nearbyRunways(net.runways, [at('NEAR', 9e4)]);
    try { const s = await up('f16', { fuel: 1500 }); await s.run(8); assert.equal(s.whole('vms:bingo').length, 0, s.ids()); } finally { net.runways = old; }
  },
  async 'UH-60: ALTITUDE LOW whose file cannot be had does not silence ENGINE OUT'() {
    net.gone = /v_altlow/;
    try {
      const s = await up('uh60', { altitude: 200 * FT, ias: 20, rotorRPM: 1, engines: [{ n1: 0.95 }, { n1: 0.95 }], fuel: 900 });
      await s.run(40, (t, f) => { f.engines[0].n1 = 0.1; f.verticalSpeed = f.altitude / FT > 40 ? -600 * FPM : 0; });
      assert.ok(s.whole('vws:eng1').length >= 6, s.ids());
    } finally { net.gone = null; }
  },
  async 'UH-60: a slow rotor is said first, even over ALTITUDE LOW, and that is said afterwards'() {
    const s = await up('uh60', { altitude: 300 * FT, ias: 40, rotorRPM: 1, engines: [{ n1: 0.95 }, { n1: 0.95 }], fuel: 900 });
    await s.run(28, (t, f) => { f.verticalSpeed = f.altitude / FT > 20 ? -900 * FPM : 0; f.rotorRPM = f.altitude / FT < 40 && t < 26 && (f.low = (f.low || 0) + 1) < 8 * HZ ? 0.88 : 1; });
    const cut = s.said.find((e) => e.id === 'vws:altlow'); assert.ok(cut?.cut !== null, s.ids()); assert.equal(s.said[1]?.id, 'vws:lowrotor', s.ids());
    assert.equal(s.whole('vws:altlow').length, 1, s.ids());
    const both = await up('uh60', { altitude: 1500 * FT, ias: 40, rotorRPM: 1, fuel: 900 }); await both.run(2, (t, f) => { f.engines = [{ n1: 0 }, { n1: 0 }]; f.rotorRPM = 0.85; });
    assert.equal(both.said[0].id, 'vws:lowrotor', both.ids());
  },
  async 'a new start: what was said is forgotten'() {
    const s = await up('f16', { fuel: 860 }); await s.run(6); assert.equal(s.whole('vms:bingo').length, 1);
    s.f.resets++; s.f.fuel = 3000; await s.run(4); await s.run(6, (t, f) => { f.fuel = 860; }); assert.equal(s.whole('vms:bingo').length, 2, s.ids());
  },
};
const only = process.argv[2];
for (const [name, f] of Object.entries(tests)) if (!only || name.includes(only)) { try { await f(); console.log('ok  ' + name); } catch (e) { console.log('YOK ' + name + '\n    ' + (e.stack || e).split('\n').slice(0, 14).join('\n    ')); process.exitCode = 1; } }
