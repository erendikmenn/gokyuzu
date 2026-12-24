// The rescue missions of the Türkiye map (src/missions/tr/rescue.js, src/missions/systems/rescue/), flown from "Başla" to the
// result card with the real helicopter model over the shipped ground: a good pilot, and beginners with late hands on a keyboard.
// Run: node tests/missions-tr-kurtarma.test.mjs [id | kisa]   (kisa: everything but the flights)
import { trWorld, flyMission, missing, brief } from './tr-mission-flight.mjs';
import { heliPilot } from './tr-heli-pilot.mjs';
import { buildMission, missionById } from '../src/missions/tr/catalog.js';
import { createFire } from '../src/missions/systems/rescue/fire-sim.js';
import { createTank, createFootprint, fallTime, TANK } from '../src/missions/systems/rescue/water.js';
import { createBucket, LENGTH, REACH } from '../src/missions/systems/rescue/bucket.js';
import { createMarkers } from '../src/world-sf/markers.js';
import { createWinch, HOIST } from '../src/missions/systems/rescue/winch.js';
import { soundsOf } from '../src/missions/systems/sound/catalogue.js';
import * as THREE from 'three';

if (missing) { console.log(`SKIP  ${missing}`); process.exit(0); }
const quick = process.argv[2] === 'kisa', only = quick ? undefined : process.argv[2];
let bad = 0, ran = 0;
const check = (name, ok, detail = '') => { ran++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const DT = 1 / 60, IDS = ['tr-orman-yangini', 'tr-ege-arama', 'tr-erciyes-dagci', 'tr-kar-koyu', 'tr-pilot-kurtarma'];
const BEGINNER = { lag: 0.35, keys: true, late: 1.7, wander: 5, think: 1.6, kt: 75, noise: 0.25 };
const day = (i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10).replace(/-/g, '');
const world = trWorld({ fields: ['LTBS', 'LTCI', 'LTAN'] }), H = world.getGroundHeight;

// ---- fire, water, hoist: the numbers behind them
if (!only) {
  const site = missionById('tr-orman-yangini'), M = buildMission(site.id).rescue.fire;
  const burn = (wind, s = 240) => { const f = createFire({ ...M, groundAt: H, windFromDeg: 168, windKt: wind }), v = Array.from(f.v); for (let t = 0; t < s; t += DT) f.update(DT); let up = 0; for (let i = 0; i < f.n; i++) up += f.v[i] - v[i]; return { f, up: up / f.n }; };
  const calm = burn(0), windy = burn(16);
  check('the fire climbs the slope, faster with the wind behind it', calm.up > 4 && windy.up > calm.up * 1.5 && windy.up < 120, `${calm.up.toFixed(0)} m and ${windy.up.toFixed(0)} m in four minutes`);
  { // finer ground comes after the start: on the card (the clock stands) and in the flight; the flames are drawn between two cells, a burning one and its dark neighbour
    let h = 130; const g = createFire({ x: 0, z: 0, up: 0, length: 200, groundAt: () => h, windFromDeg: 180, windKt: 8 }), off = () => Math.max(...Array.from(g.y, (y) => Math.abs(y - h)));
    h = 85; for (let k = 0; k < 30; k++) g.settle?.(4); const card = off(); h = 60; for (let k = 0; k < 30; k++) { g.update(DT); g.settle?.(4); }
    check('no flame hangs in the air when finer ground comes', card < 0.2 && off() < 0.2, `${card.toFixed(1)} m on the card, ${off().toFixed(1)} m in the flight`); }
  check('left alone it grows', calm.f.strength > 1.03 && calm.f.strength < 1.6, calm.f.strength.toFixed(2));
  const f = createFire({ ...M, groundAt: H, windFromDeg: 225, windKt: 0 }), r = { a: {}, b: {}, mid: {} }; f.run(TANK.swath, r);
  const L = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z), ux = (r.b.x - r.a.x) / L, uz = (r.b.z - r.a.z) / L, v = 34, drop = (h, side, l = TANK.litres) => createFootprint().set(r.a.x - ux * 37 - uz * side, r.a.z - uz * 37 + ux * side, h, ux * v, uz * v, 0, 0, l, TANK.swath / v);
  const d = (h, s) => f.wouldDouse(drop(h, s));
  check('a drop along the front works best low and in the middle', d(27, 0) > 0.35 && d(27, 0) > d(27, 25) * 1.5 && d(27, 0) > d(110, 0) * 1.3, [d(27, 0), d(27, 25), d(110, 0)].map((x) => x.toFixed(2)).join(' '));
  const foot = drop(27, 0); let sum = 0; for (let a = -80; a <= 260; a += 4) for (let b = -70; b <= 70; b += 4) sum += foot.depth(r.a.x + ux * a - uz * b, r.a.z + uz * a + ux * b) * 16;
  check('the water on the ground is the water in the tank', Math.abs(sum / TANK.litres - 1) < 0.12, `${sum.toFixed(0)} of ${TANK.litres} l`);
  check('one drop never ends it, three good ones do', d(27, 0) < 0.55, d(27, 0).toFixed(2));
  { const tank = createTank(), b = createBucket(), hang = (litres, kt) => { b.reset(0, 0, litres); for (let t = 0; t < 40; t += DT) b.update(DT, null, 0, -kt * 0.514444, 0, 0, litres); return Math.asin(b.z / LENGTH) * 180 / Math.PI; };
    const dip = (y) => { tank.reset(0); b.reset(0, 0, 0); let t = 0; for (; !tank.full && t < 60; t += DT) { b.update(DT, y, 0, 0, 0, 0, tank.litres); tank.fill(DT, b.sub); } return t; };
    check('dipped it fills in some twelve seconds, slower half in the water, over the water never', dip(REACH - 1.4) > 9 && dip(REACH - 1.4) < 16 && dip(REACH - 0.6) > dip(REACH - 1.4) * 1.3 && dip(REACH + 0.3) >= 60, `${dip(REACH - 1.4).toFixed(0)} s, ${dip(REACH - 0.6).toFixed(0)} s`);
    check('full it hangs nearly straight at 70 kt, empty it trails behind, never as far as the tail', hang(2500, 70) > 2 && hang(2500, 70) < 8 && hang(0, 70) > 22 && hang(0, 70) < 34 && Math.abs(hang(0, 0)) < 0.5, `${hang(2500, 70).toFixed(1)} and ${hang(0, 70).toFixed(1)} degrees`);
    let most = 0; b.reset(0, 0, 2500); for (let t = 0; t < 60; t += DT) { b.update(DT, null, 0, 0, t < 3 ? 3 : 0, 0, 2500); if (t > 30) most = Math.max(most, Math.hypot(b.x, b.z)); } check('a swing dies down within half a minute', most < 0.25, `${most.toFixed(2)} m`); }
  check('water falls faster from low', fallTime(20) < fallTime(40) && fallTime(40) > 2.8 && fallTime(40) < 4);
  const w = createWinch({ y: 0, work: 7 }), timed = (up) => { let s = 0; w.reset(); for (; w.state !== 'in' && s < 200; s += DT) w.update(DT, true, up + HOIST.y); return s; }, a = timed(10), b = timed(20);
  check('the hoist: half a minute from 10 m, longer from higher up', a > 22 && a < 45 && b > a + 12, `${a.toFixed(0)} s, ${b.toFixed(0)} s`);
}

// ---- what once went wrong
if (!only) {
  const M = buildMission('tr-orman-yangini').rescue.fire, grown = (kt, from) => { const f = createFire({ ...M, groundAt: H, windFromDeg: from, windKt: kt }); for (let t = 0; t < 300; t += DT) f.update(DT); return f.strength; };
  check('more wind, more fire, from wherever it blows', grown(20, 168) > grown(4, 168) + 0.01 && grown(20, 258) > grown(4, 258) + 0.01, [grown(4, 168), grown(20, 168), grown(20, 258)].map((x) => x.toFixed(3)).join(' '));
  const w = createWinch({ y: 0, work: 7 }), run = (s, ok, gone, up = 13) => { for (let t = 0; t < s; t += DT) w.update(DT, ok, up + HOIST.y, gone); };
  run(14, true, false); const there = w.state; run(0.1, false, true, 60); const leaving = w.state, L = w.len; run(30, false, true, 60); const home = w.state; run(60, true, false); check('the helicopter leaves: the winchman is taken in, and it begins again when it is back', there === 'work' && leaving === 'back' && L < 14 && home === 'idle' && w.state === 'in', `${there}, ${leaving}, ${home}, ${w.state}`);
  const scene = new THREE.Scene(), mk = createMarkers(scene), hill = (x, z) => 100 + x * 0.2 - z * 0.1; let pad = null; const off = () => { const P = pad.geometry.attributes.position; let most = 0; for (let i = 0; i < 98; i++) { const x = pad.position.x + P.getX(i) * pad.scale.x, z = pad.position.z + P.getZ(i) * pad.scale.x; most = Math.max(most, Math.abs(pad.position.y + P.getY(i) * pad.scale.y - hill(x, z) - 0.35)); } return most; };
  mk.setPad({ x: 10, y: 102, z: 20, r: 35, open: true, groundAt: hill }); scene.traverse((o) => { if (o.isMesh && o.visible && o.scale.x === 35) pad = o; }); const lies = off(); let up = 0; mk.setPad({ x: 10, y: 102, z: 20, r: 35, open: true, groundAt: (x, z) => hill(x, z) - up }); up = 3; for (let i = 0; i < 60; i++) mk.update(DT); up = 0; const late = off() - 3; mk.setPad({ x: 10, y: 102, z: 20, r: 35 });
  check('the ring lies on the slope, also when finer ground comes later; the plain one stays flat', lies < 1e-3 && Math.abs(late) < 0.11 && Array.from({ length: 98 }, (_, i) => pad.geometry.attributes.position.getY(i)).every((y) => Math.abs(y) < 1e-6), lies.toFixed(4)); mk.dispose();
  for (let k = 0; k < 40; k++) { const m = buildMission('tr-orman-yangini', k ? day(k) : null), to = m.weather.windFromDeg + 180; if (Math.cos((to - m.rescue.fire.up) * Math.PI / 180) < 0.5) { check('the wind drives the fire up the slope, as the card says', false, `${m.weather.windFromDeg}`); break; } if (k === 39) check('the wind drives the fire up the slope, as the card says', true); }
  let kept = 0; await flyMission('tr-orman-yangini', { world, secs: 3, pilot: (f, inp, rt, t) => { const R = rt.systems.rescue; if (t > 1 && !kept) { R.drop(); R.update(0, {}, 'brief'); kept = R.wantDrop ? -1 : 1; } if (t > 1 && R.tank.dropping) kept = -2; } });
  check('the water key on the card or in a pause drops nothing', kept === 1, `${kept}`);
}

// ---- the way to the cabin door: whatever way the nose points and wherever they stand, never by the tail rotor, never through the disc or the fuselage
if (!only) {
  const { createWay, wayTo, along, underRotor } = await import('../src/missions/systems/rescue/way.js'), spec = (await import('../src/aircraft/uh60/spec.js')).default, T = spec.tailRotor.position, way = createWay(), p = { x: 0, z: 0, a: 0 };
  const own = (q, hx, hz, h) => { const s = Math.sin(h * Math.PI / 180), c = Math.cos(h * Math.PI / 180), x = q.x - hx, z = q.z - hz; return { right: x * c + z * s, back: -(x * s - z * c) }; };
  let tail = 1e9, disc = 1e9, jump = 0, long = 0, most = 0, door = 0, n = 0;
  for (let h = 0; h < 360; h += 10) for (let a = 0; a < 360; a += 10) for (const d of [13, 16, 20, 28, 41, 55]) {
    const hx = 900000, hz = -300000, x = hx + d * Math.sin(a * Math.PI / 180), z = hz - d * Math.cos(a * Math.PI / 180); if (underRotor(x, z, hx, hz, h)) continue;      // (he is told to land elsewhere)
    wayTo(way, x, z, hx, hz, h); n++; long = Math.max(long, way.len); most = Math.max(most, way.n); let was = null;
    for (let k = 0; k <= way.len + 0.1; k += 0.25) {
      along(way, k, p); const q = own(p, hx, hz, h); tail = Math.min(tail, Math.hypot(q.right - T[0], q.back - T[2])); if (k < way.len - 10) disc = Math.min(disc, Math.hypot(q.right, q.back)); if (was) jump = Math.max(jump, Math.hypot(p.x - was.x, p.z - was.z)); was = { x: p.x, z: p.z };
    }
    along(way, way.len, p); const e = own(p, hx, hz, h); door = Math.max(door, Math.hypot(Math.abs(e.right) - 1.75, e.back + 0.1));
  }
  check('nobody walks by the tail rotor or through the helicopter', n > 5000 && tail >= 8 && disc > 9.5 && jump < 0.3 && door < 0.01 && long < 100 && most <= 14, `${n} ways: ${tail.toFixed(1)} m from the tail rotor, ${disc.toFixed(1)} m from the middle before the door, the longest ${long.toFixed(0)} m in ${most} points`);
}

// ---- the search is one: who only flies on from the start does not find him; who turns to the smoke does
if (!only) for (const id of ['tr-ege-arama', 'tr-pilot-kurtarma']) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), m = buildMission(id), d = m.objectives[0]; let said = ''; const go = (turns) => {
    const o = new objectives.find(d, { sys: {} }), s = { x: m.start.x, z: m.start.z, y: 200, hdg: m.start.hdg, dt: 0.1 }; o.start(); said = ''; o.say = (w) => { said ||= w; };
    for (let t = 0; t < 150 && o.status === 'active'; t += 0.1) { const L = Math.hypot(d.man.x - s.x, d.man.z - s.z); if (turns && L < 1600) s.hdg = Math.atan2(d.man.x - s.x, -(d.man.z - s.z)) * 180 / Math.PI; s.x += Math.sin(s.hdg * Math.PI / 180) * 4.6; s.z -= Math.cos(s.hdg * Math.PI / 180) * 4.6; o.update(s); }
    return o.status;
  };
  check(`${id}: he is found by the smoke, not by flying straight on`, go(false) === 'active' && /duman/.test(said) && go(true) === 'done', `straight on: ${go(false)}, and the crew says "${said}"; to the smoke: ${go(true)}`);
}

// ---- the words on the ground: far away with the thousands' dot, and a stretcher is lifted in, it does not climb in
if (!only) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), d = buildMission('tr-pilot-kurtarma').objectives.find((o) => o.type === 'board'), o = new objectives.board(d, { sys: { rescue: { take() {} } } }), words = new Set();
  o.start(); o.onLanding({ stars: 3, points: 90, fpm: 100 }, { x: d.x + 4650, z: d.z }); const far = o.message; o.onLanding({ stars: 3, points: 90, fpm: 100, label: 'İyi' }, { x: d.x + 20, z: d.z });
  for (let k = 0; k < 1500 && o.status === 'active'; k++) { o.update({ x: d.x + 20, z: d.z, y: d.y + 2, gs: 0, onGround: true, hdg: 0, dt: 0.1 }); words.add(o.progress); }
  check('far away he hears it with the thousands\' dot, and the stretcher is lifted in', far.startsWith('4.650\u00a0m uzağa indin') && words.has('Sedye içeri alınıyor') && !words.has('Biniyor') && o.status === 'done', `${far}; ${[...words].join(' › ')}`);
}

// ---- down beside him with the blades over him: the strip says so until one has gone and come down on the mark, which is far enough from him on every heading
if (!only) for (const id of ['tr-pilot-kurtarma']) for (const day of [null, '20261225', '20261226', '20261227']) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), { underRotor } = await import('../src/missions/systems/rescue/way.js'), d = buildMission(id, day).objectives.find((o) => o.type === 'board');
  let bad = 0; for (let h = 0; h < 360; h += 5) if (underRotor(d.man.x, d.man.z, d.x, d.z, h)) bad++;
  const o = new objectives.board(d, { sys: { rescue: { take() {} } } }), s = { x: d.man.x + 8, z: d.man.z, y: d.y + 2, gs: 0, onGround: true, hdg: 0, dt: 0.1 }, card = { stars: 3, points: 90, fpm: 100, label: 'İyi' }, said = [];
  const run = (t) => { for (let k = 0; k < t * 10 && o.status === 'active'; k++) o.update(s); said.push(o.progress); };
  o.start(); o.onLanding(card, s); run(20); s.onGround = false; s.y += 10; run(3); s.x = d.x; s.z = d.z; s.y -= 10; s.onGround = true; run(1); const stay = o.stay; o.onLanding(card, s); run(1); run(150);
  check(`${id} ${day || ''}: too near him one is told so until one has moved, and the mark is far enough`, !bad && said[0] === 'Çok yakın: kalk' && said[1] === 'Biraz açığa in' && stay && !/yakın|açığa/.test(said[2] + said[3]) && o.status === 'done', `${said.join(' › ')}; ${Math.hypot(d.x - d.man.x, d.z - d.man.z).toFixed(0)} m from him, under the blades on ${bad} of 72 headings`);
}

// ---- and one who does not take off: standing, turning or sliding on the ground he is never left without a word and without anybody coming
if (!only) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), { underRotor } = await import('../src/missions/systems/rescue/way.js'), d = buildMission('tr-pilot-kurtarma').objectives.find((o) => o.type === 'board'), away = Math.atan2(d.z - d.man.z, d.x - d.man.x);
  const go = (move, from = 9) => {
    const o = new objectives.board(d, { sys: { rescue: { take() {} } } }), s = { x: d.man.x + Math.cos(away) * from, z: d.man.z + Math.sin(away) * from, y: d.y + 2, gs: 0, onGround: true, hdg: 0, dt: 0.1 }; let blank = 0, most = 0, last = '';
    o.start(); o.onLanding({ stars: 3, points: 90, fpm: 100, label: 'İyi' }, s);
    for (let k = 0; k < 2400 && o.status === 'active'; k++) { const x = s.x, z = s.z; move(s, k / 10); s.gs = Math.hypot(s.x - x, s.z - z) / 0.1; o.update(s); blank = o.come.state === 'wait' && !o.progress && s.onGround && Math.hypot(s.x - d.x, s.z - d.z) < d.r ? blank + 0.1 : 0; most = Math.max(most, blank); last = o.progress; }
    return { most, last, state: o.status, under: underRotor(d.man.x, d.man.z, s.x, s.z, s.hdg) };
  };
  const slide = (to, v) => (s, t) => { if (t > 5 && t < 5 + to / v) { s.x += Math.cos(away) * v * 0.1; s.z += Math.sin(away) * v * 0.1; } };
  // (a hop under half a metre is no landing for the flight model: no result of it ever comes)
  const hop = (to, v) => (s, t) => { slide(to, v)(s, t); s.onGround = !(t > 5 && t < 5 + Math.abs(to) / Math.abs(v)); };
  const cases = { 'hops 18 m clear, very low': [go(hop(18, 2.8)), 'done', 'İçeride'], 'lands outside the ring, hops to the mark': [go(hop(-50, -2.8), 75), 'done', 'İçeride'], 'lands outside the ring, hops to beside him': [go(hop(-66, -2.8), 75), 'active', 'Çok yakın: kalk'], stands: [go(() => {}), 'active', 'Çok yakın: kalk'], 'turns on the spot': [go((s, t) => { s.hdg = t * 6 % 360; }), 'active', 'Çok yakın: kalk'], 'slides 18 m clear': [go(slide(18, 2.8)), 'done', 'İçeride'], 'slides out of the ring': [go(slide(65, 2.8)), 'active', 'Uzaktasın: kalk'], 'rocks to and fro': [go((s, t) => { const q = 0.06 * Math.sin(t * 0.7); s.x += Math.cos(away) * q; s.z += Math.sin(away) * q; }), 'active', 'Çok yakın: kalk'] };
  const wrong = Object.entries(cases).filter(([n, [r, state, word]]) => r.most > (/hops/.test(n) ? 5.5 : 3) || r.state !== state || r.last !== word);
  check('too near him and not taking off: the strip says so as long as nobody comes', !wrong.length, Object.entries(cases).map(([n, [r]]) => `${n}: ${r.last || '(nothing)'} (${r.state}, blank ${r.most.toFixed(1)} s)`).join('; '));
}

// ---- off again while they are on their way, and down beyond the ring: nobody comes there, so the strip does not say "stay"; flown or slid back in, they board
if (!only) for (const id of ['tr-pilot-kurtarma', 'tr-kar-koyu']) for (const slides of [false, true]) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), d = buildMission(id).objectives.find((o) => o.type === 'board'), out = d.man ? Math.atan2(d.z - d.man.z, d.x - d.man.x) : 0, card = { stars: 3, points: 90, fpm: 100, label: 'İyi' };
  const o = new objectives.board(d, { sys: { rescue: { take() {} } } }), s = { y: d.y + 2, agl: 0, gs: 0, onGround: true, hdg: 0, dt: 0.1 }, at = (m) => { s.x = d.x + Math.cos(out) * m; s.z = d.z + Math.sin(out) * m; }, said = [];
  const run = (t) => { for (let k = 0; k < t * 10 && o.status === 'active'; k++) o.update(s); said.push(o.progress); }, land = (m) => { at(m); s.onGround = true; s.agl = 0; o.onLanding(card, s); };
  o.start(); land(0); run(3); const on = o.come.state; s.onGround = false; s.agl = 20; run(2); land(d.r + 30); run(60); const far = o.status, stay = o.stay; if (!slides) { s.onGround = false; s.agl = 2; run(1); }
  if (slides) at(0); else { s.onGround = false; s.agl = 20; run(2); land(0); } run(200);
  check(`${id}: off again with them on their way and down ${d.r + 30} m off, ${slides ? 'slid' : 'flown'} back in`, /come|go/.test(on) && said[1] === 'Yanlarına in' && said[2] === 'Uzaktasın: kalk' && (slides || said[3] === 'Yanlarına in') && far === 'active' && !stay && o.status === 'done', `${on}: ${said.join(' › ')} (${o.status})`);
}

// ---- off again and down just outside the ring, by one metre to eight: "take off" is followed by "land beside them", never by "stay"
if (!only) for (const over of [1, 4, 8]) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), d = buildMission('tr-pilot-kurtarma').objectives.find((o) => o.type === 'board'), out = Math.atan2(d.z - d.man.z, d.x - d.man.x), o = new objectives.board(d, { sys: { rescue: { take() {} } } });
  const s = { y: d.y + 2, gs: 0, hdg: 0, dt: 0.1 }, said = [], fly = (m, agl, t) => { s.x = d.x + Math.cos(out) * m; s.z = d.z + Math.sin(out) * m; s.agl = agl; s.onGround = !agl; for (let k = 0; k < t * 10; k++) { o.update(s); if (o.progress !== said.at(-1)) said.push(o.progress); } };
  o.start(); fly(0, 0, 0); s.onGround = true; s.agl = 0; o.onLanding({ stars: 3, points: 90, fpm: 100, label: 'İyi' }, s); fly(0, 0, 3); fly(0, 20, 2); fly(d.r + over, 3, 1); fly(d.r + over, 0, 0); s.onGround = true; s.agl = 0; o.onLanding({ stars: 3, points: 90, fpm: 100, label: 'İyi' }, s); fly(d.r + over, 0, 20); said.length = 0; fly(d.r + over, 0, 1); fly(d.r + over, 3, 2); fly(d.r + over, 20, 2);
  check(`down ${over} m beyond the ring, then off: "take off", then where to`, said.join(' › ') === 'Uzaktasın: kalk › Yanlarına in', said.join(' › '));
}
// ---- off again while they lay him on the stretcher, and down beyond the ring: they finish, then nobody comes there
if (!only) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), d = ['tr-pilot-kurtarma', 'tr-kar-koyu'].flatMap((id) => buildMission(id).objectives).find((o) => o.type === 'board' && o.fetch), out = Math.atan2(d.z - d.man.z, d.x - d.man.x), o = new objectives.board(d, { sys: { rescue: { take() {} } } });
  const s = { x: d.x, z: d.z, y: d.y + 2, agl: 0, gs: 0, onGround: true, hdg: 0, dt: 0.1 }, step = () => { o.update(s); return o.progress; }; o.start(); o.onLanding({ stars: 3, points: 90, fpm: 100, label: 'İyi' }, s);
  for (let k = 0; k < 3000 && o.come.state !== 'pick'; k++) step(); s.x += Math.cos(out) * (d.r + 30); s.z += Math.sin(out) * (d.r + 30); const at = step(); for (let k = 0; k < 100; k++) step();
  check('down beyond the ring while they lay him on the stretcher: first that, then "take off"', at === 'Sedyeye alıyorlar' && o.progress === 'Uzaktasın: kalk' && o.status === 'active', `${at} › ${o.progress} (${o.come.state})`);
}

// ---- the height beside the ring says what the cable does
if (!only) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), { hoverReadout } = await import('../src/missions/objectives.js'), d = buildMission('tr-ege-arama').objectives[1], o = new objectives.hoist(d, { sys: { rescue: { wind: { x: 0, z: 0, speed: 0 }, take() {} } } });
  const at = (y, hdg = 0, x = d.x - 1.75, z = d.z) => { o.start(); o.update({ x, z, y, gs: 0, onGround: false, hdg, dt: 0.1 }); const r = hoverReadout(o.def, { x, z, y, gs: 0, onGround: false, hdg }); return `${r.ok ? 'ok' : r.text.slice(0, 7)}/${o.winch.state}`; };
  const got = [at(13), at(20.6), at(23), at(13, 90, d.x, d.z - 1.75), at(13, 0, d.x + 13)]; check('green is the height at which the cable goes down, and the arm is what counts', got.join() === 'ok/down,ok/down,▼ alçal/idle,ok/down,13 m (8/idle', got.join(', '));
}

// ---- the nose into the wind, and nobody is flown off on the cable
if (!only) {
  const { objectives } = await import('../src/missions/systems/rescue/objectives.js'), m = buildMission('tr-ege-arama'), d = m.objectives[1], said = [], R = { wind: { x: Math.sin(120 * Math.PI / 180) * 4, z: -Math.cos(120 * Math.PI / 180) * 4, speed: 4 }, take() {} };      // (from 300°)
  const o = new objectives.hoist(d, { sys: { rescue: R } }), s = { x: d.x, z: d.z, y: 13, vs: 0, gs: 0, onGround: false, hdg: 212, dt: 0.1 }, fly = (t) => { for (let k = 0; k < t * 10 && o.status === 'active'; k++) { o.update(s); if (o.message) { said.push(o.message); o.message = null; } } };
  o.start(); fly(6); const once = said.filter((w) => /rüzgâr/.test(w)); s.hdg = 300; fly(10); const kept = said.filter((w) => /rüzgâr/.test(w)).length;
  check('with the wind from the side he is told once which way to turn', once.join() === 'Burnunu rüzgâra ver: sağa dön' && kept === 1, once.join());
  o.start(); s.hdg = 290; said.length = 0; fly(8); check('with the nose into the wind nobody says so', !said.some((w) => /rüzgâr/.test(w)), said.join());
  fly(15); const up = o.winch.state, L = o.winch.len; s.gs = 8; s.x += 200; fly(6); const held = o.winch.len, words = said.filter((w) => /halat/.test(w)).length; s.gs = 1; fly(40);
  check('who flies off with somebody on the cable stops the hoist, and slowing down goes on with it', up === 'up' && L > 2 && Math.abs(held - L) < 0.01 && words === 2 && o.status === 'done', `${up}, ${L.toFixed(1)} m, ${held.toFixed(1)} m, told ${words} times, then ${o.status}`);
}

// ---- the places
if (!only) for (const id of IDS) for (let k = 0; k < 20; k++) {
  const m = buildMission(id, k ? day(k) : null), faults = [];
  for (const o of m.objectives) {
    if (o.type === 'fill' && !(world.isWater(o.x, o.z) && world.isWater(o.x + 70, o.z) && world.isWater(o.x - 70, o.z) && world.isWater(o.x, o.z + 70) && world.isWater(o.x, o.z - 70))) faults.push('fill not over open water');
    if (o.type === 'hoist' && Math.abs(H(o.x, o.z) - o.y) > 1.5 && !(o.y === 0 && world.isWater(o.x, o.z))) faults.push(`hoist ${H(o.x, o.z).toFixed(1)}`);
    if (o.type === 'board' || o.type === 'deliver') {
      let lo = 1e9, hi = -1e9, top = 0; for (let a = 0; a < 24; a++) for (const q of [0, 5, 10, 15]) { const x = o.x + Math.cos(a / 12 * Math.PI) * q, z = o.z + Math.sin(a / 12 * Math.PI) * q, y = H(x, z), s = world.getObstacleSpan(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); if (s.top > y + 0.5) top++; }
      if (hi - lo > 3.2 || top || Math.abs(H(o.x, o.z) - o.y) > 1.6) faults.push(`${o.label}: ${(hi - lo).toFixed(1)} m uneven, ${top} obstacles, ground ${H(o.x, o.z).toFixed(1)} for ${o.y}`);
    }
  }
  const s = m.start; if (s.alt - H(s.x, s.z) < 40) faults.push(`starts ${(s.alt - H(s.x, s.z)).toFixed(0)} m over the ground`);
  if (faults.length || k === 19) check(`${id}: level, free places and open water${k === 19 ? ' on 20 days' : ` (${day(k)})`}`, !faults.length, faults.join(' · '));
  if (faults.length) break;
}

// ---- what we built is right side out: the card draws one side only, a part wound the wrong way shows its inside
{
  const P = await import('../src/missions/systems/rescue/props.js'), { OUTFITS, bodyOf } = await import('../src/missions/systems/rescue/people.js'), { HOIST } = await import('../src/missions/systems/rescue/winch.js'), V = await import('../src/missions/systems/rescue/village.js');
  /** Closed parts of a geometry with a volume below nothing, or with neighbours that face opposite ways. */
  const inside = (g) => {
    const p = g.getAttribute('position'), ix = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i), id = new Map(), up = [], T = [], parts = new Map(), at = (i) => [p.getX(i), p.getY(i), p.getZ(i)];
    const corner = (i) => { const k = at(i).map((x) => x.toFixed(3)).join(); if (!id.has(k)) { id.set(k, up.length); up.push(up.length); } return id.get(k); }, root = (a) => { while (up[a] !== a) a = up[a]; return a; };
    for (let i = 0; i < ix.length; i += 3) { const v = [ix[i], ix[i + 1], ix[i + 2]], t = v.map(corner); if (new Set(t).size < 3) continue; T.push([t, v]); up[root(t[1])] = root(t[0]); up[root(t[2])] = root(t[0]); }
    for (const [t, v] of T) {
      const r = root(t[0]); let s = parts.get(r); if (!s) parts.set(r, s = { v: 0, E: new Map(), o: at(v[0]) });
      const [A, B, C] = v.map((i) => at(i).map((x, k) => x - s.o[k])); s.v += A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0]);
      for (let k = 0; k < 3; k++) { const e = `${t[k]}>${t[(k + 1) % 3]}`; s.E.set(e, (s.E.get(e) || 0) + 1); }
    }
    let bad = 0; for (const s of parts.values()) { let wrong = false, open = false; for (const [e, n] of s.E) if (!s.E.has(e.split('>').reverse().join('>'))) { if (n > 1) wrong = true; else open = true; } if (wrong || !open && s.v < -1e-6) bad++; }
    return bad;
  };
  const all = [...Object.entries(P).filter(([n]) => n.endsWith('Geometry')).flatMap(([n, f]) => n === 'houseGeometry' ? [0, 1, 2].map((k) => [`${n} ${k}`, f(k)]) : [[n, n === 'hoistGeometry' ? f(HOIST) : f()]]), ...Object.keys(OUTFITS).map((n) => [n, bodyOf(n)]), ['mosque', V.mosqueGeometry()], ['pole', V.poleGeometry()], ['pole and mosque in one mesh', V.oneMesh([[V.poleGeometry(), [{ x: 3, y: 2, z: 5, a: 0.7 }]], [V.mosqueGeometry(), [{ x: 30, y: 4, z: -5, a: 2.1, t: 0.9 }]]], null).mesh.geometry], ['ambulance', (await import('../src/missions/systems/rescue/ambulance.js')).ambulanceGeometry()]];
  const bad = all.filter(([, g]) => inside(g) || !g.attributes.position.array.every(Number.isFinite)).map(([n, g]) => `${n}: ${inside(g)}`);
  { const { createPerson } = await import('../src/missions/systems/rescue/people.js'), p = createPerson('medic', null), top = (low) => { p.pose('carry', 1, 1, low); return p.bones[2].getWorldPosition(new THREE.Vector3()); }, a = top(0), b = top(1); check('under the blades they bend forward', a.y - b.y > 0.08 && a.z - b.z > 0.15, `${(a.y - b.y).toFixed(2)} m lower, ${(a.z - b.z).toFixed(2)} m forward`); }
  check('nothing we built is inside out', !bad.length, bad.join(', ') || `${all.length} shapes`);
}

// ---- the pictures, without a card: everything they move stays where it should, all the way through a flight
/** The view of a flight in progress (people and their things), driven beside it. → watch(f, rt, t) and what it saw */
async function pictures() {
  const { createPeopleView } = await import('../src/missions/systems/rescue/people-view.js'), { materials } = await import('../src/missions/systems/rescue/props.js');
  const seen = { rope: [], work: 9e9, sling: 9e9, load: 9e9, tail: 9e9, lost: 0, ms: 0, n: 0, parts: 0 }, a = new THREE.Vector3(), b = new THREE.Vector3(), rig = new THREE.Group(), scene = new THREE.Scene();
  scene.add(rig);
  let v = null, prev = 0; const cam = { position: new THREE.Vector3() };
  const watch = (f, rt, t) => {
    const sys = rt.systems.rescue, p = f.position, q = f.quaternion, s = { x: p.x, y: p.y, z: p.z, agl: p.y - H(p.x, p.z), gs: Math.hypot(f.velocity.x, f.velocity.z), onGround: f.onGround, hdg: f.heading, dt: DT };
    rig.position.copy(p); rig.quaternion.copy(q); cam.position.copy(p);
    if (!v) { v = createPeopleView({ sys, spec: rt.mission.rescue, mission: rt.mission, env: { groundAt: H }, scene, camera: cam, state: { rig: { object: rig } }, quality: {}, touch: false, world, flight: () => f }, materials()); v.reset(); rig.traverse(() => seen.parts++); }
    const cur = sys.current && sys.current.status === 'active' ? sys.current : null, t0 = performance.now();
    v.update(DT, s, rt.phase, cur, s.agl < 30 && s.gs < 20 ? 0.8 : 0); seen.ms += performance.now() - t0; seen.n++;
    if (t - prev < 0.2) return; prev = t; scene.updateMatrixWorld();
    scene.traverse((o) => { if (!Number.isFinite(o.matrixWorld.elements.reduce((x, y) => x + y, 0))) seen.lost++; });
    const at = (n, o) => { const m = scene.getObjectByName(n); return m && m.visible ? m.getWorldPosition(o) : null; };
    if (cur && cur.winch && cur.winch.state === 'work' && at('rescue_winchman', a)) { const S = rt.mission.rescue.scene; seen.work = Math.min(seen.work, Math.hypot(a.x - S.x, a.z - S.z)); const k = cur.winch.t / cur.def.work, C = scene.getObjectByName('rescue_climber'); if (C && C.visible && k > 0.4 && k < 0.54) { a.set(0, 1, 0).applyQuaternion(C.getWorldQuaternion(new THREE.Quaternion())); const T = scene.getObjectByName('stretcher_empty'); b.set(0, 0, -1).applyQuaternion(T.getWorldQuaternion(new THREE.Quaternion())); seen.lies = Math.min(seen.lies ?? 9, a.dot(b)); } if (cur.winch.t > 1) { at('rescue_winchman', a); b.set(HOIST.x, HOIST.y, HOIST.z).applyQuaternion(q).add(p); seen.rope.push(Math.atan2(Math.hypot(a.x - b.x, a.z - b.z), b.y - a.y) * 180 / Math.PI); } }
    if (cur && cur.winch && cur.winch.state === 'up' && at('rescue_winchman', a) && at(rt.mission.rescue.scene.kind === 'sea' ? 'rescue_swimmer' : 'stretcher', b)) seen.sling = Math.min(seen.sling, a.distanceTo(b));
    if (cur && cur.come && cur.come.state === 'load' && at('stretcher', a)) seen.load = Math.min(seen.load, a.distanceTo(p));
    if (s.agl < 8) { b.set(0.36, 0, 9.71).applyQuaternion(q).add(p); for (const n of ['stretcher', 'stretcher_empty', 'rescue_bearer']) if (at(n, a)) seen.tail = Math.min(seen.tail, Math.hypot(a.x - b.x, a.z - b.z)); }
  };
  return { watch, seen };
}

if (!only || only === 'tr-kar-koyu') {
  // the village: a lane along the slope, houses with their doors to it, room for the rotor, everything on foot from the lane
  const { layVillage, LANE } = await import('../src/missions/systems/rescue/village.js'), { rng } = await import('../src/missions/util.js'), M = buildMission('tr-kar-koyu'), S = M.rescue.scene, h = (x, z) => H(S.x + x, S.z + z) - S.y;
  {
    const { oneMesh } = await import('../src/missions/systems/rescue/village.js'), g = new THREE.BoxGeometry(2, 4, 6).translate(1, 2, 0), c = new Float32Array(g.attributes.position.count * 3).fill(0.5); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const e = { x: 10, y: 7, z: -20, a: 0.8, t: 0.5 }, o = oneMesh([[g, [{ x: 0, y: 0, z: 0, a: 0 }, e]]], new THREE.MeshBasicMaterial()), want = g.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(0.8).setPosition(10, 7, -20)), n = g.attributes.position.count, off = () => { let m = 0; for (const k of ['position', 'normal']) for (let i = 0; i < n * 3; i++) m = Math.max(m, Math.abs(o.mesh.geometry.attributes[k].array[n * 3 + i] - want.attributes[k].array[i])); return m; };
    o.set(); const first = off(); e.y = 9; want.translate(0, 2, 0); o.set(); check('the houses in one mesh stand where each was put, and follow the ground', first < 1e-4 && off() < 1e-4 && Math.abs(o.mesh.geometry.attributes.color.array[n * 3] - 0.25) < 1e-6, `${first.toExponential(1)}, ${off().toExponential(1)}`);
  }
  for (const n of [34, 20]) {
    const v = layVillage({ h, r: rng(41), n, from: M.start.hdg * Math.PI / 180 }), all = [...v.houses, v.mosque], off = (p) => Math.min(...v.lane.map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
    const rise = Math.max(...v.lane.slice(1).map((p, i) => Math.abs(h(p.x, p.z) - h(v.lane[i].x, v.lane[i].z)) / 6)), near = Math.min(...[...all, ...v.poles, ...v.trees].map((p) => Math.hypot(p.x, p.z))), tight = Math.min(...all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
    const doors = v.houses.filter((a) => { const q = v.lane.reduce((m, p) => (Math.hypot(p.x - a.x, p.z - a.z) < Math.hypot(m.x - a.x, m.z - a.z) ? p : m)), l = Math.hypot(q.x - a.x, q.z - a.z); return (-Math.sin(a.a) * (q.x - a.x) - Math.cos(a.a) * (q.z - a.z)) / l > 0.6; }).length;
    check(`a village of ${n}: houses along one lane, doors to it, none where one lands`, v.houses.length >= n * 0.85 && doors === v.houses.length && rise < 0.1 && near > 60 && tight > 14 && Math.min(...all.map(off)) > LANE + 7 && v.poles.length >= 6 && v.trees.length >= 8 && v.paths.length === all.length, `${v.houses.length} houses, ${v.poles.length} poles, ${v.trees.length} poplars; lane ${(rise * 100).toFixed(0)} %, nearest ${near.toFixed(0)} m, ${tight.toFixed(0)} m apart`);
  }
}

if (!only || only === 'tr-orman-yangini') {
  // the fire's picture follows the fire: burnt pines behind it, no puffs from a dead front, water that lands where the packet does
  const { create } = await import('../src/missions/systems/rescue/index.js'), { createRescueView } = await import('../src/missions/systems/rescue/view.js');
  const mission = buildMission('tr-orman-yangini'), scene = new THREE.Scene(), rig = new THREE.Group(), F = mission.rescue.fire, env = { groundAt: H, sys: {} };
  scene.add(rig);
  const f = { position: new THREE.Vector3(F.x, 420, F.z), velocity: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, o = { mission, env, scene, world, state: { rig: { object: rig } }, camera: { position: f.position.clone() }, say() {}, flight: () => f, quality: { id: 'medium' }, earlyDepth: true, touch: false };
  const sys = env.sys.rescue = create(o), view = await createRescueView({ ...o, sys, spec: mission.rescue });
  sys.reset(); view.reset();
  const s = { x: F.x, y: 420, z: F.z, agl: 70, gs: 20, onGround: false, hdg: 0 }, wood = () => scene.getObjectByName('forest_fire').userData.trees, dark = () => wood().filter((t) => t.k > 0.7).length, drawn = () => { const m = []; scene.traverse((o) => { if (/^fire_pine(_depth)?$/.test(o.name) && o.visible) m.push(o); }); return m; };
  const d0 = dark(); let ms = 0, most = 0, n = 0;
  for (let t = 0; t < 120; t += DT) { s.x = F.x + 200 * Math.sin(t / 9); rig.position.set(s.x, s.y, s.z); sys.update(DT, s, 'run'); const t0 = performance.now(); view.update(DT, s, 'run', null); const q = performance.now() - t0; ms += q; n++; if (t > 5) most = Math.max(most, q); }
  check('pines stand on the slope and burn behind the front', wood().length > 700 && d0 > 60 && dark() > d0 + 25 && dark() < wood().length * 0.6, `${wood().length} pines, ${d0} black at the start, ${dark()} two minutes later`);
  { const m = drawn(), tris = m.reduce((n, o) => n + o.count * (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3, 0), n = (name) => m.filter((o) => o.name === name).reduce((k, o) => k + o.count, 0); check('the wood stays cheap: each tree drawn once for how near it is and once for its colour, few triangles', n('fire_pine') === wood().length && n('fire_pine_depth') === wood().length && tris < 220000, `${n('fire_pine')} and ${n('fire_pine_depth')} trees, ${Math.round(tris / 1000)} thousand triangles`); }
  { const { pineTexture } = await import('../src/missions/systems/rescue/pines.js'), t = pineTexture(256), share = (l) => { let c = 0; for (let i = 3; i < l.data.length; i += 4) if (l.data[i] > 127) c++; return c / (l.width * l.height); }, a = share(t.mipmaps[0]), b = share(t.mipmaps[4]); check('a pine far away keeps its needles', a > 0.12 && Math.abs(b / a - 1) < 0.2, `${(a * 100).toFixed(0)} % near by, ${(b * 100).toFixed(0)} % at a sixteenth`); }
  { const { SIZE, COLUMN: C } = await import('../src/missions/systems/rescue/fire-view.js'), gap = Object.entries(SIZE).map(([k, z]) => [k, C.rise * (1 - C.quick + C.quick * 2.64) / C.life * (C.life * z.stems / z.smoke) / (2 * z.s0 * 0.9)]); check('the column of smoke has no holes: each puff rises into the one before it', gap.every(([, g]) => g < 0.9), gap.map(([k, g]) => `${k} ${g.toFixed(2)}`).join(', ')); }
  check('the picture of the fire costs the processor little', ms / n < 0.35, `${(ms / n).toFixed(3)} ms a frame, ${most.toFixed(1)} at most`);
  for (let i = 0; i < 24; i++) view.sheet(s, 20, 5, 0, 100, 3); for (let i = 0; i < 10; i++) view.steam({ x: F.x + i, z: F.z, sig: 8 });
  view.update(DT, s, 'run', null); let nan = 0; scene.traverse((q) => { const g = q.geometry; if (g) for (const k in g.attributes) { const a = g.attributes[k].array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) nan++; } });
  check('no number is lost on the way to the card', nan === 0, `${nan}`);
}

/** What a flight asks of the sound system. → watch(f, rt, t) and what it heard */
function ears() {
  const heard = { once: {}, on: {}, calls: 0, secs: 0 }; let set = false;
  const watch = (f, rt, t) => {
    heard.secs = t; if (set) return; set = true; const y = rt.systems.sound, play = y.play, loop = y.loop;
    y.play = (id, o) => { heard.once[id] = (heard.once[id] || 0) + 1; heard.calls++; play.call(y, id, o); };
    y.loop = (id, k, o) => { heard.on[id] = Math.max(heard.on[id] || 0, k); (heard.now ||= {})[id] = k; heard.calls++; loop.call(y, id, k, o); };
  };
  return { watch, heard };
}
const NOISE = {
  'tr-orman-yangini': ['fire-roar', 'fire-flare', 'fire-hiss', 'bucket-fill', 'tank-drop', 'job-done'], 'tr-ege-arama': ['sea', 'whistle', 'smoke-hiss', 'hoist', 'hoist-stop', 'hook-on', 'door-in', 'job-done'],
  'tr-erciyes-dagci': ['mountain-wind', 'whistle', 'hoist', 'hoist-stop', 'hook-on', 'door-in', 'job-done'], 'tr-kar-koyu': ['snow-steps', 'stretcher-in', 'door-in', 'job-done'], 'tr-pilot-kurtarma': ['smoke-hiss', 'chute-flap', 'run-steps', 'stretcher-in', 'door-in', 'job-done'],
};

// ---- the weight: a crash with the water gone or somebody aboard, then "Tekrar dene"
for (const [id, what] of [['tr-orman-yangini', 'the bucket empty'], ['tr-ege-arama', 'one aboard']]) {
  if (quick || only && only !== id) continue;
  let start = 0, before = 0;
  const r = await flyMission(id, { world, assist: true, secs: 120, pilot(f, inp, rt, t) {
    const R = rt.systems.rescue; if (!start) start = f.mass;
    if (t > 1 && !before) { if (R.tank && R.tank.litres > 0) R.drop(); else { if (!R.tank) R.take(1); before = -1; } }
    if (before) { if (!f.crashed) before = f.mass; if (f.assist?.on) f.setAssist(false); inp.pitch = -1; inp.throttle = 0; }   // (assisted it stays 5 m above the sea at 156 kt)
  } });
  const base = buildMission(id).rescue.base; r.rt.update(0); const after = r.f.mass; r.rt.resetFlight(); const again = r.f.mass, R = r.rt.systems.rescue;
  check(`${id}: crashed with ${what}, the next try starts at the first weight`, !r.result.ok && /^Kaza/.test(r.result.reason) && Math.abs(before - start) > 60 && Math.abs(after - base) < 30 && Math.abs(again - start) < 30 && R.aboard === 0 && (!R.tank || R.tank.full), `${[start, before, after, again].map(Math.round).join(' · ')} kg, ${r.result.reason}`);
}

// ---- the flights
for (const id of IDS) {
  if (quick || only && only !== id) continue;
  const m = buildMission(id);
  const pic = id === 'tr-orman-yangini' ? null : await pictures();
  const ear = ears(), hands = heliPilot(world, { self: id === 'tr-orman-yangini' });
  const good = await flyMission(id, { world, pilot(f, inp, rt, t) { ear.watch(f, rt, t); hands(f, inp, rt, t); }, assist: true, secs: 700, watch: pic && pic.watch });
  check(`${id}: a good pilot`, good.result.ok && good.result.stars >= 2 && good.result.time < 400 && m.limit > good.result.time * 1.3, brief(good));
  const bare = await flyMission(id, { world, pilot: heliPilot(world, { self: id === 'tr-orman-yangini' }), assist: false, secs: 700 });
  check(`${id}: the same pilot without the assisted flight`, bare.result.ok && bare.result.stars >= 2, brief(bare));
  if (pic) {
    const S = pic.seen, hoist = m.objectives.some((o) => o.type === 'hoist');
    check(`${id}: its people are where the work is`, S.lost === 0 && (hoist ? S.work < 2 && S.sling < 0.8 : S.load < 3 && S.tail > 8), hoist ? `winchman ${S.work.toFixed(1)} m from him, ${S.sling.toFixed(1)} m apart on the way up` : `${S.load.toFixed(1)} m from the middle of the cabin, never nearer than ${S.tail.toFixed(1)} m to the tail rotor`);
    if (id === 'tr-erciyes-dagci') check('before he is covered he lies on his back on the stretcher, his head at its head', S.lies > 0.98, `${S.lies}`);
    if (hoist) { const q = S.rope.sort((x, y) => x - y), mid = q[q.length >> 1], top = q[Math.floor(q.length * 0.9)]; check(`${id}: the cable hangs straight down to the man at work`, mid < 5 && top < 8, `${mid.toFixed(1)} degrees, one time in ten more than ${top.toFixed(1)}`); }
    check(`${id}: moving them costs little`, S.ms / S.n < 0.6, `${(S.ms / S.n).toFixed(3)} ms a frame`);
  }
  const E = ear.heard, silent = NOISE[id].filter((n) => !E.once[n] && !E.on[n]), known = new Set(soundsOf(m)), late = [...Object.keys(E.once), ...Object.keys(E.on)].filter((n) => !known.has(n)), stuck = Object.keys(E.now || {}).filter((n) => E.now[n] > 0 && n !== 'fire-roar');
  check(`${id}: is heard`, !silent.length && !late.length && !stuck.length && E.once['job-done'] === 1 && E.calls / E.secs < 6, `${E.calls} calls in ${Math.round(E.secs)} s${silent.length ? `; never: ${silent}` : ''}${late.length ? `; not loaded: ${late}` : ''}${stuck.length ? `; still on at the end: ${stuck}` : ''}`);
  // (nine flights say little where two or three of ten fail: the same code won 2 to 9 of them, by the draw of the hands. The fire flies more)
  let won = 0; const times = [], why = [], n = id === 'tr-orman-yangini' ? 60 : 9;
  for (let i = 0; i < n; i++) {
    const r = await flyMission(id, { world, day: i ? day(i * 7) : null, pilot: heliPilot(world, { ...BEGINNER, seed: i + 1 }), assist: true, secs: 760 });
    if (r.result.ok) { won++; times.push(Math.round(r.result.time)); } else why.push(r.result.reason);
  }
  check(`${id}: beginners succeed two times out of three`, won >= n * 2 / 3, `${won} of ${n} in ${Math.min(...times)}-${Math.max(...times)} s${why.length ? `; ${why.slice(0, 9).join(', ')}` : ''}`);
  if (id === 'tr-pilot-kurtarma') {      // on twenty days, by both: nobody is kept on the ground beside him till the time is up
    const lost = []; let told = 0;
    for (const [who, hands] of [['good', {}], ['beginner', BEGINNER]]) for (let i = 0; i < 20; i++) { let c = false; const r = await flyMission(id, { world, day: day(i), pilot: heliPilot(world, { ...hands, seed: i + 1 }), assist: true, secs: 760, watch(f, rt) { c ||= !!(rt.objective && rt.objective.close); } }); told += c; if (!r.result.ok) lost.push(`${who} ${day(i)}: ${r.result.reason}`); }
    check(`${id}: twenty days, a good pilot and a beginner, all come home`, !lost.length, `${40 - lost.length} of 40, ${told} told to land farther off${lost.length ? `; ${lost.join(', ')}` : ''}`);
  }
  if (id === 'tr-pilot-kurtarma') {      // from wherever he comes, the crew brings him over the mark, never down beside the man with the blades over him
    const def = missionById(id), build = def.build; let near = 0, off = 0, fine = 0;
    for (const a of [0, 60, 120, 180, 240, 300]) {
      def.build = (p) => { const x = build(p), pad = x.objectives.find((o) => o.type === 'board'), h = a * Math.PI / 180; x.objectives = [pad]; x.start = { ...x.start, x: pad.x - Math.sin(h) * 700, z: pad.z + Math.cos(h) * 700, alt: pad.y + 90, hdg: a, kt: 60 }; return x; };
      const r = await flyMission(id, { world, pilot: heliPilot(world), assist: true, secs: 200, watch(f, rt) { const o = rt.objective; if (o && o.close) near++; if (o && f.onGround) off = Math.max(off, Math.hypot(f.position.x - o.def.x, f.position.z - o.def.z)); } }); fine += r.result && r.result.ok ? 1 : 0;
    }
    def.build = build; check(`${id}: from six directions he comes down on the mark`, fine === 6 && !near && off < 9, `${fine} of 6, at most ${off.toFixed(1)} m from it`);
  }
}
// ---- the hover hold beside the target: the crew puts it on, the pilot's own key takes it off, and it stays off for eight seconds
if (!only) {
  const { createCrewHover } = await import('../src/missions/systems/rescue/crew.js'), c = createCrewHover(), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5, brake: 0 };
  const f = { position: { x: 5, y: 30, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, collective: 0.5, agl: 30, heading: 0, verticalSpeed: 0, onGround: false, assist: { on: true }, autopilot: { on: false, mode: 'hover', altitude: 30 }, command() { this.autopilot.on = !this.autopilot.on; } };
  const off = () => { let t = 0; f.command(); while (!f.autopilot.on && t < 20) { c.control(inp, 0.1, f); t += 0.1; } return t; };
  c.aim({ x: 0, y: 0, z: 0, h: 30 }); c.control(inp, 0.1, f); check('beside the target the crew switches the hover hold on', f.autopilot.on);
  const first = off(), again = off(); check('the pilot takes it off: eight seconds nobody puts it back on, every time', [first, again].every((t) => t > 7.5 && t < 8.5), `${first.toFixed(1)}, ${again.toFixed(1)} s`);
  // (a swipe of the lever or a number key: the model drops the hold by itself, src/flight/helicopter.js _readLever; nobody asked for that)
  c.reset(); c.aim({ x: 0, y: 0, z: 0, h: 30 }); f.autopilot.on = false; c.control(inp, 0.1, f); for (let k = 0; k < 20; k++) c.control(inp, 0.1, f); inp.throttle = 0.7; c.control(inp, 0.1, f); f.autopilot.on = false; c.control(inp, 0.1, f);
  check('a swipe of the lever does not count as the pilot\'s key', f.autopilot.on);
}
// ---- the fire by night: on two days of five, one drop on a smaller fire
if (!quick && (!only || only === 'tr-orman-yangini')) {
  const id = 'tr-orman-yangini', nights = Array.from({ length: 60 }, (_, i) => day(i)).filter((d) => buildMission(id, d).night), m = buildMission(id, nights[0]);
  check('the fire comes by night on two days of five, never on the plain card', nights.length > 14 && nights.length < 34 && !buildMission(id).night && !m.sun && m.objectives.length === 1 && /Tek atışta/.test(m.goal) && !/\{/.test(m.brief + m.goal + buildMission(id).brief + buildMission(id).goal), `${nights.length} of 60`);
  const good = await flyMission(id, { world, day: nights[0], pilot: heliPilot(world, { self: true }), assist: true, secs: 500 }), bare = await flyMission(id, { world, day: nights[1], pilot: heliPilot(world, { self: true }), assist: false, secs: 500 });
  check('by night: a good pilot, with and without the assisted flight', good.result.ok && good.result.stars >= 2 && bare.result.ok && bare.result.stars >= 2, `${brief(good)}; ${brief(bare)}`);
  const many = Array.from({ length: 200 }, (_, i) => day(i)).filter((d) => buildMission(id, d).night), n = 240; let won = 0; const why = {};
  for (let i = 0; i < n; i++) { const r = await flyMission(id, { world, day: many[i % many.length], pilot: heliPilot(world, { ...BEGINNER, seed: i + 1 }), assist: true, secs: 500 }), k = r.result.ok ? `${r.result.stars}★` : r.result.reason.replace(/%\d+/, '%…'); if (r.result.ok) won++; why[k] = (why[k] || 0) + 1; }
  check('by night: beginners succeed two times out of three', won >= n * 2 / 3, `${won} of ${n}: ${Object.entries(why).map(([k, c]) => `${k} ${c}`).join(', ')}`);
}
console.log(bad ? `${bad} of ${ran} FAILED` : `all ${ran} passed`);
process.exit(bad ? 1 : 0);
