// Where a flight went (src/core/flight-log.js): places and bridges by name, steps for way, height, speed and time, full stops,
// the paints looked at; every code has a name in the report. Run: node tests/flight-log.test.mjs
import { readFileSync } from 'node:fs';
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: '' }, configurable: true });
globalThis.location = { search: '?telemetry=1', hostname: 'localhost', origin: 'http://localhost', href: 'http://localhost/' };
globalThis.document = { addEventListener() {}, visibilityState: 'visible' };
globalThis.addEventListener = () => {};
const { airBucket, altBucket, createFlightLog, lookedAt, placeCode, placesOf, speedBucket, wayBucket } = await import('../src/core/flight-log.js');
const { composeQueries } = await import('../src/sim/world-query.js');

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const report = readFileSync(new URL('../tools/analytics/report.py', import.meta.url), 'utf8');

const maps = { sf: { id: 'sf' }, ist: (await import('../src/maps/ist.js')).MAP, tr: (await import('../src/maps/tr.js')).MAP };
const world = (id) => { const runways = json(`data/${id}/runways.json`); return { runways, landmarks: json(`data/${id}/landmarks.json`), ...composeQueries({ getHeight: () => 0, isWater: () => false }, [], runways) }; };
const worlds = { sf: world('sf'), ist: world('ist'), tr: world('tr') };

// ---- names
{
  check('codes: Turkish letters, no height, nine letters', placeCode('Ağrı Dağı 5.137 m') === 'agridagi' && placeCode('Iğdır') === 'igdir' && placeCode('İzmir') === 'izmir' && placeCode('Kahramanmaraş') === 'kahramanm' && placeCode('Hakkâri') === 'hakkari');
  const known = report.match(/^VISIT_TR = \{([\s\S]*?)^\}/m), names = new Set([...(known ? known[1] : '').matchAll(/'(\w+)': '/g)].map((m) => m[1]));
  for (const id of Object.keys(maps)) {
    const all = placesOf(maps[id], worlds[id]), codes = all.map((o) => o.code), twice = codes.filter((c, i) => codes.indexOf(c) !== i && c !== 'baybr');
    check(`${id}: every place its own code of at most nine letters, each named in the report`, all.length > 10 && !twice.length && codes.every((c) => /^\w{3,9}$/.test(c)) && codes.every((c) => names.has(c)),
      `${all.length} twice ${twice} unnamed ${codes.filter((c) => !names.has(c)).join(' ')}`);
  }
  check('steps', wayBucket(0.4) === '0' && wayBucket(1) === '1-5' && wayBucket(149) === '50-150' && wayBucket(9000) === '500+' && altBucket(0.9) === '0' && altBucket(36) === '30-40' && speedBucket(1200) === '1000+' && airBucket(4.9) === '1-5');
}

// ---- flights
const sent = [];
function game(id, over = {}) {
  sent.length = 0;
  const view = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, onGround: true, crashed: false, agl: 0, altitude: 0, heading: 0, resets: 0 };
  const state = { view, world: { ...worlds[id], ...over }, def: { id: 'f16' }, readyAt: 1 };
  const log = createFlightLog({ state, map: () => maps[id], send: (t, d) => sent.push([t, d]) });
  let ts = 5000;
  return { log, view, state,
    /** Seconds of flight in a straight line to (x, z) at a height; one tick a second. */
    to(x, z, alt, kt, ground = false) {
      const p = view.position, v = kt / 1.943844, d = Math.hypot(x - p.x, z - p.z), n = Math.max(1, Math.round(d / v)), sx = p.x, sz = p.z, sy = p.y;
      for (let i = 1; i <= n; i++) {
        p.x = sx + (x - sx) * i / n; p.z = sz + (z - sz) * i / n; p.y = sy + (alt - sy) * i / n;
        view.velocity = { x: (x - sx) / n, y: 0, z: (z - sz) / n }; view.onGround = ground; view.agl = ground ? 0 : p.y; view.altitude = p.y; view.heading = (Math.atan2(x - sx, -(z - sz)) * 180 / Math.PI + 360) % 360;
        log.tick(ts += 1000);
      }
    },
    stand(n) { view.velocity = { x: 0, y: 0, z: 0 }; view.onGround = true; view.agl = 0; for (let i = 0; i < n; i++) log.tick(ts += 1000); } };
}
{
  const g = game('tr'), r = worlds.tr.runways.airports.find((a) => a.icao === 'LTFM').runways.find((x) => x.id.startsWith('09')), [a, b] = r.ends;
  Object.assign(g.view.position, { x: a.x, z: a.z }); g.stand(2); g.to(a.x + (b.x - a.x) * 0.3, a.z + (b.z - a.z) * 0.3, 0, 140, true);
  const t = g.log.fields('takeoff'), e = g.log.fields('end');
  check('a runway far from the middle of its airport is that airport', t.ap === 'LTFM' && t.rwy === '09' && t.ad === undefined && e.ap === 'LTFM' && e.ad === undefined && e.vp.startsWith('LTFM'), JSON.stringify([t, e]));
}
const at = (id, icao, i = 0) => { const r = worlds[id].runways.airports.find((a) => a.icao === icao).runways[i]; return { a: r.ends[0], b: r.ends[1], id: r.id }; };
{
  const g = game('sf'), r = at('sf', 'KSFO'), o = at('sf', 'KOAK');
  check('before the first second of flight: no summary; a crash already has its place', JSON.stringify(g.log.fields('end')) === '{}' && g.log.fields('crash').ap === 'KSFO');
  Object.assign(g.view.position, { x: r.a.x, z: r.a.z }); g.stand(3);
  g.to((r.a.x + r.b.x) / 2, (r.a.z + r.b.z) / 2, 0, 100, true);
  const t = g.log.fields('takeoff');
  g.to(-9273, -21000, 300, 300);
  const before = g.log.fields('end');
  g.to(-4393, -23016, 400, 300); g.to(o.a.x, o.a.z, 0, 250); g.to(o.a.x + (o.b.x - o.a.x) * 0.2, o.a.z + (o.b.z - o.a.z) * 0.2, 0, 140, true);
  const l = g.log.fields('land');
  check('take-off and landing: the airport, the runway end it came in over, where the leg began', t.ap === 'KSFO' && t.rwy && t.ad === undefined && l.ap === 'KOAK' && l.rwy === o.id.split('/')[0] && l.ad === undefined && l.fr === 'KSFO', JSON.stringify([t, l, o.id]));
  g.log.fields('takeoff'); g.to(o.b.x, o.b.z, 200, 160);
  check('up again without standing: touch and go', JSON.stringify(sent) === JSON.stringify([['stop', { ac: 'f16', ap: 'KOAK', rwy: l.rwy, go: 1 }]]), JSON.stringify(sent)); sent.length = 0;
  g.to(o.b.x + 3000, o.b.z, 300, 200); g.to(o.b.x, o.b.z, 0, 150); g.to(o.b.x + (o.a.x - o.b.x) * 0.3, o.b.z + (o.a.z - o.b.z) * 0.3, 0, 140, true);
  const l2 = g.log.fields('land'), at2 = g.view.position;
  g.to(at2.x + (o.a.x - at2.x) * 0.1, at2.z + (o.a.z - at2.z) * 0.1, 4, 130); g.log.fields('takeoff');   // (half a second up: the model calls it a take-off)
  g.to(at2.x + (o.a.x - at2.x) * 0.1, at2.z + (o.a.z - at2.z) * 0.1, 0, 120, true); const l3 = g.log.fields('land'); g.stand(5);
  check('a hop on landing begins no new leg', l2.fr === 'KOAK' && l3.fr === undefined && l3.ap === 'KOAK', JSON.stringify([l2, l3]));
  check('standing for two seconds after a landing: one full stop, at that runway', l2.rwy === o.id.split('/')[1] && JSON.stringify(sent) === JSON.stringify([['stop', { ac: 'f16', ap: 'KOAK', rwy: l2.rwy }]]), JSON.stringify(sent));
  const e = g.log.fields('end');
  check('the end: places in the order they were reached, way, height, speed, minutes, where and how it ended', before.fe === 'a' && e.vp.startsWith('KSFO.') && e.vp.indexOf('ggb') > 0 && e.vp.indexOf('alcatraz') > e.vp.indexOf('ggb') && e.vp.indexOf('KOAK') > e.vp.indexOf('alcatraz')
    && e.km === '50-150' && e.mxa === '1-5' && e.mxs === '250-400' && e.air === '5-15' && e.ap === 'KOAK' && e.rwy && e.ad === undefined && e.fe === 's' && e.ub === undefined, JSON.stringify(e));
  check('no coordinate and nothing longer than a value may be', Object.values(e).every((v) => v === undefined || (String(v).length <= 120 && !/\d{3}\.\d|-\d{4}/.test(String(v)))));
}
{
  const g = game('tr'); Object.assign(g.view.position, { x: 0, y: 9000, z: 0 });
  for (const l of maps.tr.labels.filter((x) => x.major && (x.k === 'hub' || x.k === 'city')).slice(0, 40)) g.to(l.x, l.z, 9000, 900);
  const e = g.log.fields('end');
  check('a long flight: the first twelve places, short enough for one value; high above an airport is not at it', e.vp.split('.').length === 12 && e.vp.length <= 119 && !/[A-Z]{4}/.test(e.vp) && e.km === '500+' && e.air === '60+', `${e.vp.length} ${e.vp}`);
}
{
  const p = json('data/ist/landmarks.json').landmarks, b = (id) => p.find((x) => x.id === id);
  const deck = (x, z) => { for (const id of ['bogazici', 'galata_bridge', 'ataturk_bridge', 'halic_metro']) { const o = b(id); if (Math.abs(z - o.z) < 12 && Math.abs(x - o.x) < 300) return { bottom: id === 'bogazici' ? 60 : 15, top: 70 }; } return { bottom: -Infinity, top: 0 }; };
  const g = game('ist', { getObstacleSpan: deck }), o = b('bogazici'), h = b('ataturk_bridge');
  Object.assign(g.view.position, { x: o.x, y: 200, z: o.z - 3000 }); g.log.tick(1);
  g.to(o.x, o.z - 1000, 90, 400); g.to(o.x, o.z + 1003, 90, 480);
  check('over the deck is not under it', g.log.fields('end').ub === undefined);
  g.to(o.x, o.z + 1000, 40, 300); g.to(o.x, o.z - 1007, 40, 480); g.to(h.x, h.z - 900, 10, 300); g.to(h.x, h.z - 60, 10, 200); g.to(h.x, h.z + 60, 10, 150);
  check('under the deck between two seconds at 480 kt; on the Golden Horn the bridge it was', g.log.fields('end').ub === 'bogazici.ataturkko', g.log.fields('end').ub);
}
{
  const g = game('sf'); g.stand(4);
  check('never left the ground', g.log.fields('end').fe === 'g' && g.log.fields('end').air === '0' && g.log.fields('end').km === '0');
  g.to(3000, 0, 500, 300); const km = g.log.fields('end').km;
  g.view.resets = 1; Object.assign(g.view.position, { x: -60000, y: 500, z: 0 }); g.log.tick(9e5); g.log.tick(9.01e5);
  check('put back at a start: the way between is not flown', g.log.fields('end').km === km);
  g.view.resets = 2; Object.assign(g.view.position, { x: 0, y: 0, z: 0 }); g.stand(4);
  check('a crash or R and back on the runway: that is no landing; the next leg begins in the air until it takes off', g.log.fields('end').fe === 'g' && g.log.fields('land').fr === 'air');
  g.log.fields('land'); g.view.resets = 3; g.log.tick(9.02e5); g.log.fields('land'); g.log.fields('crash'); g.view.resets = 4; g.log.tick(9.03e5);
  check('R before it stood: told as such, once; after a crash the crash says it', JSON.stringify(sent.map(([t, q]) => [t, q.go])) === '[["stop",2]]', JSON.stringify(sent));
  g.state.simHost = { resetting: true }; Object.assign(g.view.position, { x: 90000 }); g.log.tick(9.05e5); g.state.simHost.resetting = false; g.log.tick(9.06e5);
  check('a reset a worker has not answered yet: no way', g.log.fields('end').km === km);
  g.view.crashed = true; g.view.position.x = -60000; g.log.tick(9.1e5);
  check('a wreck', g.log.fields('end').fe === 'c' && g.log.fields('crash').ap === 'KSFO' && g.log.fields('crash').ad === '15+' && g.log.fields('crash').rwy === undefined);
}
{
  lookedAt('f16', 'soloturk'); lookedAt('f16', ''); lookedAt('f16', 'soloturk'); lookedAt('f4', 'gri');
  const g = game('sf');
  g.state.readyAt = 0; g.state.view = null;
  check('paints looked at, first look first: with the flight, or when the page is left in the menu', g.log.fields('fly').lp === 'f16.soloturk_f16.std_f4.gri' && g.log.fields('end').lp === g.log.fields('fly').lp);
  g.state.readyAt = 1; check('…not told twice', g.log.fields('end').lp === undefined);
}
{
  const g = game('tr'); g.to(20000, 20000, 1000, 400); const n = 2000, t = process.hrtime.bigint();
  for (let i = 0; i < n; i++) g.log.tick(1e6 + i * 1000);
  const ms = Number(process.hrtime.bigint() - t) / 1e6 / n; check('one second of it costs less than 0.2 ms', ms < 0.2, `${ms.toFixed(4)} ms`);
}

const w = Math.max(...rows.map((r) => r.name.length)); let bad = 0;
for (const r of rows) { if (!r.ok) bad++; console.log(`${r.ok ? 'ok  ' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`); }
console.log(`\n${rows.length - bad}/${rows.length} passed${bad ? `, ${bad} FAILED` : ''}`);
process.exit(bad ? 1 : 0);
