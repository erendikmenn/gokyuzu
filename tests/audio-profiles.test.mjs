// Every aircraft has an engine sound of its own, every loop a seamless window, and every tone one line through the crossfades.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LOOPS } from '../src/audio/loops/index.js';
import { AIRCRAFT_IDS } from '../src/sim/schema.js';
import { receiverFor } from '../src/refuel/receivers.js';

const built = existsSync(new URL('../assets/audio/', import.meta.url));   // (assets/ is not in git)
if (!built) console.log('SKIP the sound files the profiles and the weather name: no assets/audio');
const manifest = built && JSON.parse(readFileSync(new URL('../assets/audio/manifest.json', import.meta.url), 'utf8'));
const engine = (i, n1s, pow, ab = 0) => ({ i, n1: n1s, n1s, pow, ab, rev: 0, on: 1, lit: 1 });
const jets = new Map();

for (const id of AIRCRAFT_IDS) {
  const { default: p } = await import(`../src/audio/profiles/${id}.js`);
  const { default: spec } = await import(`../src/aircraft/${id}/spec.js`);
  assert.equal(p.id, id);
  assert.equal(p.engines, spec.engines ?? 1, id + ' engine count');
  const loops = [...p.layers.map((l) => l.file), ...(p.alerts.systems || []).flatMap((mk) => Object.values(mk().loops || {}).map((l) => l.file))];
  if (built) for (const file of loops) {
    const m = LOOPS[file] || manifest[file];
    assert.ok(LOOPS[file] || m?.m4a, `${id}: ${file} is not in the manifest`);
    assert.ok(m.loopStart > 0 && m.loopDur > 0.2, `${id}: ${file} has no loop window and would click at its seam`);
  }
  if (built) for (const file of Object.values(p.shots)) assert.ok(LOOPS[file] || manifest[file]?.m4a, `${id}: ${file} is not in the manifest`);
  assert.equal(new Set(p.layers.map((l) => l.id)).size, p.layers.length, id + ' layer names');

  const boom = [p.shots.refuelLatch, p.shots.refuelRelease, p.layers.find((l) => l.id === 'refuel_flow')].filter(Boolean).length;
  assert.equal(boom, receiverFor(id) ? 3 : 0, id + ': latch, flow and release are heard by those who take fuel from the boom');

  if (p.category !== 'fighter') continue;
  const roar = p.layers.find((l) => l.id === 'roar_hi').file, burner = p.layers.find((l) => l.id === 'ab').file;
  assert.ok(!jets.has(roar) && !jets.has(burner), `${id} borrows the jet of ${jets.get(roar)}`);
  jets.set(roar, id); jets.set(burner, id);
  // the loops of one shaft: at any speed the audible ones play the same tone (in units of the first loop's own)
  const whine = ['lo', 'mid', 'hi'].map((k) => p.layers.find((l) => l.id === 'whine_' + k));
  const slow = engine(0, p.idleRef, 0), own = whine.map((l) => whine[0].rate({}, slow) / l.rate({}, slow));
  for (let x = p.idleRef; x <= 1; x += 0.05) {
    const e = engine(0, x, (x - p.idleRef) / (1 - p.idleRef)), heard = whine.map((l, i) => (l.gain({}, e) > 0.05 ? l.rate({}, e) * own[i] : null)).filter(Boolean);
    assert.ok(heard.length && Math.max(...heard) / Math.min(...heard) < 1.01, `${id}: two pitches at ${x.toFixed(2)}`);
  }
  // no flame, no jet; the compressor goes on turning
  const cold = { ...engine(0, 0.2, 0), on: 0.5, lit: 0 }, s = { cockpit: false, pow: 0, canopy: 0, g: 1 };
  assert.equal(p.layers.find((l) => l.id === 'roar_lo').gain(s, cold), 0);
  assert.ok(whine[0].gain(s, cold) > 0);
}

if (built) { // ---- the weather (played by src/world-sf/weather-sound.js, which stays silent for a file the list does not name)
  const thunder = { near: [6, 8], mid: [9, 12], far: [10, 14] }, loops = { rain_glass: [8, 10], rain_outside: [8, 10], snow_glass: [6, 8] };
  const takes = (k) => (k === 'far' ? [''] : ['', '_2', '_3']).map((n) => `weather/thunder_${k}${n}`);
  for (const [k, [a, b]] of Object.entries(thunder)) for (const file of takes(k)) {
    const m = manifest[file];
    assert.ok(m?.m4a && m.dur >= a && m.dur <= b && !m.loopDur, file);
    assert.ok(m.peak <= -2.9 && m.peak >= -3.6 && m.peak - m.lufs > 15, file + ' keeps its dynamics');
  }
  for (const [k, [a, b]] of Object.entries(loops)) {
    const m = manifest[`weather/${k}`];
    assert.ok(m?.m4a && m.loopStart > 0 && m.loopDur >= a && m.loopDur <= b, k);
    assert.ok(Math.abs(m.lufs - manifest['common/wind_ext'].lufs) < 0.5, k + ' is as loud as the wind');
  }
}
console.log('audio profiles: ok');

{ // ---- at full power the jet covers the shaft tones abeam and behind; ahead the inlet stays
  const { fighterEngineLayers } = await import('../src/audio/profiles/fighter.js');
  const L = fighterEngineLayers('x', {}).filter((l) => l.id.startsWith('whine')), at = (l, pow) => ({ ...l.dir({}, { pow }) });
  assert.ok(L.length === 4);
  for (const l of L) {
    const idle = at(l, 0.1), full = at(l, 1);
    assert.equal(full.front, idle.front);
    assert.ok(full.rear < idle.rear / 3.5 && full.side < idle.side / 3.5, l.id);
  }
}

{ // ---- … and the jet gains abeam what they leave: full power there stays above an airliner's
  const { fighterEngineLayers } = await import('../src/audio/profiles/fighter.js');
  for (const l of fighterEngineLayers('x', {}).filter((l) => l.id.startsWith('roar'))) {
    assert.equal(l.dir, 'rear', 'the measured pattern of the jet stays');
    assert.equal(l.abeam({}, { pow: 0.1, ab: 0 }), 1);
    assert.ok(l.abeam({}, { pow: 1, ab: 0 }) > 1.4);
  }
}
{ // the spoken warnings and the engine loops in git: each file is what the list says (its hash is its address), and none is there for nothing
  const { createHash } = await import('node:crypto'), { readdirSync } = await import('node:fs'), { VOICES } = await import('../src/audio/voices/index.js');
  for (const [where, list, ext, tool] of [['voices', VOICES, '.mp3', 'gen_cockpit_words.py'], ['loops', LOOPS, '.m4a', 'loops_in_code.py']]) {
    const dir = new URL(`../src/audio/${where}/`, import.meta.url), there = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -4)).sort();
    assert.deepEqual(there, Object.keys(list).sort());
    for (const f of there) assert.equal(createHash('sha256').update(readFileSync(new URL(f + ext, dir))).digest('hex').slice(0, 10), list[f].h, `${f}: run tools/audio/${tool}`);
  }
  // … nor an MP3 beside them, for a browser without AAC
  const dir = new URL('../src/audio/loops/', import.meta.url), mp3 = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort();
  assert.deepEqual(mp3, Object.keys(LOOPS).filter((f) => LOOPS[f].mp3).sort());
  for (const f of mp3) assert.equal(createHash('sha256').update(readFileSync(new URL(f + '.mp3', dir))).digest('hex').slice(0, 10), LOOPS[f].mp3, `${f}: run tools/audio/loops_in_code.py`);
  // … and no layer that only the code's loops carry is without its file (the asset pack has none to fall back on)
  for (const id of ['f16', 'f22', 'f35', 'kaan', 'nf5', 'f4', 'a320neo', 'b737', 'a350']) {
    const p = (await import(`../src/audio/profiles/${id}.js`)).default;
    for (const l of p.layers.filter((l) => l.id === 'cabin')) assert.ok(LOOPS[l.file]?.loopDur > 1 && LOOPS[l.file].mp3 && l.ext === 0, l.file);
    for (const k of ['roar_hi', 'ab']) if (p.category === 'fighter') { const e = { pow: 1, ab: 1 }, r = [k, k + '_2'].map((n) => p.layers.find((l) => l.id === n).rate({}, e)); assert.ok(r[1] / r[0] < 0.95, `${id}: ${k} twice at one speed`); }
    assert.ok(p.layers.some((l) => l.id === 'cabin'), id);
  }
}
