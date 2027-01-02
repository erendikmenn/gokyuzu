// The weather's list of clouds (cloud-field.js), the volumes made from it (cloud-volume.js) and what they leave of the sunlight (cloud-ground.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { RECIPES, TOP, CEILING, createCloudField, clearPlaces, hash } from '../src/world-sf/cloud-field.js';
import { cityLights } from '../src/world-sf/night_sky.js';
import { LEVELS, SLICES, FLOOR, STEP_UP, createCloudVolume } from '../src/world-sf/cloud-volume.js';
import { applyCityDaylight } from '../src/maps/world/city-daylight.js';
import { sunAt, insideAt, aimShade, clearShade, shadeGround, shadeStanding, wetPavements, PAINTED } from '../src/world-sf/cloud-ground.js';
import { buildLights } from '../src/world-sf/airports_lights.js';
import { createTerrainMaterial, createTerrainShared, terrainMaterialState } from '../src/world-sf/terrain-material.js';

// ---- the same weather everywhere ----
const source = readFileSync(new URL('../src/world-sf/cloud-field.js', import.meta.url), 'utf8').replace(/\/\/.*|\/\*[^]*?\*\//g, '');
assert.deepEqual([...new Set(source.match(/Math\.\w+/g))].sort(), ['Math.abs', 'Math.ceil', 'Math.floor', 'Math.imul', 'Math.max', 'Math.min', 'Math.round', 'Math.sqrt'].filter((x) => source.includes(x)), 'only arithmetic a Rust twin gives bit by bit');
assert.ok(!/Math\.random|Date|\*\*/.test(source));
assert.equal(hash(1, 2, 3, 4), hash(1, 2, 3, 4)); assert.notEqual(hash(1, 2, 3, 4), hash(1, 2, 3, 5));
const key = (c) => `${c.kind} ${c.x} ${c.z} ${c.puffs.length} ${c.puffs[0].rx}`;
for (const kind of Object.keys(RECIPES)) {
  const a = createCloudField({ kind, seed: 5 }), b = createCloudField({ kind, seed: 5 });
  b.cells(90000, 90000, 200000, 120000);   // (another order of asking)
  const all = a.cells(-60000, -60000, 60000, 60000), again = b.cells(-60000, -60000, 60000, 60000);
  assert.ok(all.length > 3, kind); assert.deepEqual(all, again, kind);
  assert.notDeepEqual(createCloudField({ kind, seed: 6 }).cells(-60000, -60000, 60000, 60000).map(key), all.map(key));
  for (const c of all) for (const p of c.puffs) {
    for (const v of Object.values(p)) assert.ok(Number.isFinite(v));
    assert.ok(Math.hypot(p.x - c.x, p.z - c.z) + Math.max(p.rx, p.rz) <= c.reach + 1e-6 && Math.abs(p.c * p.c + p.s * p.s - 1) < 1e-9);
    assert.ok(p.y + p.ry < TOP, `${c.kind} up to ${p.y + p.ry}`);
  }
  // a cell is found from every rectangle it reaches into, however far away its middle is
  const small = new Set(a.cells(3000, -9000, 9000, -3000).map(key));
  for (const c of all) if (c.x + c.reach > 3000 && c.x - c.reach < 9000 && c.z + c.reach > -9000 && c.z - c.reach < -3000) assert.ok(small.has(key(c)), `${c.kind} missing`);
}
// ---- low air over airports stays clear ----
const keepClear = [{ x: 10000, z: -5000, r: 14000 }], field = createCloudField({ kind: 'firtina', seed: 1, keepClear });
assert.ok(createCloudField({ kind: 'firtina', seed: 1 }).cells(0, -15000, 20000, 5000).some((c) => c.base < 3000 && Math.hypot(c.x - 10000, c.z + 5000) < 14000));
for (const c of field.cells(-20000, -35000, 40000, 25000)) assert.ok(c.base >= 3000 || Math.hypot(c.x - 10000, c.z + 5000) >= 14000 + c.r, 'a low cloud over the airport');
// (with the maps' own files: the airports' places stand in them under `center`)
for (const map of ['ist', 'tr', 'sf']) {
  const { airports } = JSON.parse(readFileSync(new URL(`../data/${map}/runways.json`, import.meta.url))), places = clearPlaces(airports, cityLights(map));
  assert.equal(places.length, airports.length + cityLights(map).length); assert.ok(airports.length >= 3 && cityLights(map).length >= 3 && places.every((p) => Number.isFinite(p.x + p.z) && p.r >= 5000));
  for (const kind of ['parcali', 'firtina']) { const f = createCloudField({ kind, seed: 2, keepClear: places }); for (const a of airports) for (const c of f.cells(a.center.x - 9000, a.center.z - 9000, a.center.x + 9000, a.center.z + 9000)) assert.ok(c.base >= 3000 || Math.hypot(c.x - a.center.x, c.z - a.center.z) > 14000, `${map} ${a.icao}: a low cloud`); }
}

// ---- the volumes: after any flight every voxel that is shown holds its own place in the world ----
const at = (rt) => ({ x: rt.viewport.x, y: rt.viewport.y, w: rt.viewport.z, h: rt.viewport.w });
const held = new Map();
const stage = {
  renderer: { setRenderTarget() {}, setClearColor() {} }, draw() {},
  pass(m, rt, y = 0) {
    if (m.name !== 'cloud-body' && m.name !== 'cloud-light') return;
    const v = at(rt), n = rt.width, u = m.uniforms, step = u.uAt.value.z;
    assert.ok(v.x >= 0 && v.y >= 0 && v.x + v.w <= n && v.y + v.h <= n && Number.isInteger(v.x + v.y + v.w + v.h), 'inside the volume');
    if (y !== 0 && y !== rt.depth - 1) return;
    if (!held.has(rt)) held.set(rt, [new Map(), new Map()]);
    const book = held.get(rt)[y ? 1 : 0];
    for (let i = v.x; i < v.x + v.w; i++) for (let j = v.y; j < v.y + v.h; j++) book.set(j * n + i, [Math.round(u.uAt.value.x / step) + i - u.uFrom.value.x, Math.round(u.uAt.value.y / step) + j - u.uFrom.value.y]);
  },
};
const mapSun = new THREE.Vector3(0.6, 0.5, 0.62).normalize(), volume = createCloudVolume({ stage, field, sunDir: mapSun });
assert.deepEqual(volume.bodyMat.uniforms.uDeck.value.map((d) => d.w), [0, 1].map((k) => +(k < field.recipe.decks.length)), 'a sheet that is not there is off');
const wrap = (i, n) => ((i % n) + n) % n;
function check() {
  volume.levels.forEach((l, k) => {
    const [x0, z0, x1, z1] = volume.uniforms.uBox.value[k].toArray().map((v) => Math.round(v / l.voxel));
    for (const [rt, div] of [[l.body, 1], [l.light, 2]]) for (const book of held.get(rt) || []) {
      if (div === 2 && l.jobs.length) continue;   // (the light follows a moment later)
      for (let i = x0 / div; i < x1 / div; i += 7) for (let j = z0 / div; j < z1 / div; j += 5) assert.deepEqual(book.get(wrap(j, l.n / div) * l.n / div + wrap(i, l.n / div)), [i + 0, j + 0], `level ${k}`);
    }
  });
}
volume.update({ x: 0, z: 0 }, 1e9); check();
assert.equal(volume.busy, 0); for (const [k, l] of LEVELS.entries()) assert.equal(volume.uniforms.uBox.value[k].z - volume.uniforms.uBox.value[k].x, l.n * l.voxel);
let x = 0, z = 0;
for (let i = 0; i < 160; i++) { x += 333; z -= i < 80 ? 290 : -410; volume.update({ x, z }, i % 3 ? 40 : 300); if (i % 8 === 0) check(); }   // (faster than any aircraft per slice of work)
volume.update({ x, z }, 1e9); volume.update({ x, z }, 1e9); check();
volume.update({ x: x + 5e5, z }, 1e9); check();
assert.ok(FLOOR + SLICES * STEP_UP > TOP);
// (World's grid turns on a long flight, and the sun with it: the shade is made again where the camera is, and until the new map is there the old one keeps the sun it was made with)
{
  const at = { x: x + 5e5, z }, { shade } = volume, was = mapSun.clone(), up = new THREE.Vector3(0, 1, 0); volume.update(at, 1e9); volume.update(at, 1e9);
  const made = shade.changed; for (let i = 0; i < 200; i++) volume.update(at, 4);
  assert.ok(shade.changed === made && shade.sun.equals(was), 'nothing moved: the map stays');
  mapSun.applyAxisAngle(up, 1.3); const turned = mapSun.clone(); volume.update(at, 4);
  assert.ok(shade.changed === made && shade.sun.equals(was));
  mapSun.applyAxisAngle(up, 0.001); let n = 0; while (shade.changed === made && n < 2000) { volume.update(at, 4); n++; }
  assert.ok(n > 1 && n < 2000 && shade.sun.equals(turned), `one sun for the whole map, after ${n} frames`);
  for (let i = 0; i < 400; i++) volume.update(at, 4);
  assert.equal(shade.changed, made + 1, 'a turn nobody can see makes no new map');
  mapSun.applyAxisAngle(up, 0.02); for (let i = 0; i < 400; i++) volume.update(at, 4);
  assert.ok(shade.changed === made + 2 && shade.sun.equals(mapSun), 'a degree does');
  mapSun.copy(was); volume.update(at, 1e9); volume.update(at, 1e9);
}
// (many times as fast there is always a strip of a volume to fill: the map of the shade goes along all the same, whichever way; at a usual speed it waits for the volumes)
for (const [vx, vz] of [[4000, 300], [-3200, 2400], [-200, -4000]]) {
  const at = { x: x + 5e5, z }, { shade } = volume; let off = 0, idle = 0; volume.update(at, 1e9); volume.update(at, 1e9);
  for (let i = 0; i < 2400; i++) {
    at.x += vx / 60; at.z += vz / 60; volume.update(at, 4); if (!volume.busy) idle++;
    off = Math.max(off, Math.abs(at.x - shade.at.x - 0.5 / shade.at.z), Math.abs(at.z - shade.at.y - 0.5 / shade.at.z));
  }
  assert.ok(idle < 60 && off < 30000, `the camera stays well inside the map: ${Math.round(off)} m from its middle, ${idle} frames without work`);
}
{
  const at = { x: x + 5e5, z }, shadePass = stage.pass; let early = 0, begun = 0, going = false; volume.update(at, 1e9); volume.update(at, 1e9);
  stage.pass = (m, ...rest) => { if (m.name === 'cloud-shade') { if (!going) { begun++; if (volume.busy) early++; } going = true; } return shadePass(m, ...rest); };
  for (let i = 0, made = volume.shade.changed; i < 2400; i++) { at.x += 250 / 60; volume.update(at, 4); if (volume.shade.changed !== made) { made = volume.shade.changed; going = false; } }
  stage.pass = shadePass; assert.ok(begun > 4 && early === 0, `${early} of ${begun} maps begun before the volumes were ready`);
}

// ---- rain: part of the same list ----
for (const kind of ['parcali', 'kapali']) { const f = createCloudField({ kind, seed: 4 }); assert.equal(f.rains, false); assert.equal(f.shafts(-9e4, -9e4, 9e4, 9e4).length, 0); assert.equal(f.rainAt(1234, -5678).rate, 0); }
for (const kind of ['yagmur', 'firtina']) {
  const airport = { x: 7000, z: -3000, r: 14000 }, a = createCloudField({ kind, seed: 4, keepClear: [airport] }), b = createCloudField({ kind, seed: 4, keepClear: [airport] });
  const all = a.shafts(-9e4, -9e4, 9e4, 9e4); assert.ok(a.rains && all.length > 5);
  assert.deepEqual(b.shafts(-9e4, -9e4, 9e4, 9e4), all, 'the same rain in the same weather');
  let wet = 0;
  for (let x = -5e4; x < 5e4; x += 2500) for (let z = -5e4; z < 5e4; z += 2500) { const r = a.rainAt(x, z); assert.ok(r.rate >= 0 && r.rate <= 1); assert.deepEqual(a.rainAt(x, z, all), r, 'with the shafts at hand or without'); if (r.rate > 0.05) { wet++; assert.ok(r.base > 1400 && r.top > r.base && r.top < 12000); } }
  assert.ok(kind === 'yagmur' ? wet > 1200 : wet > 10 && wet < 400, `${kind}: ${wet} of 1600 places wet`);
  const hard = all.reduce((m, s) => (s.rate > m.rate ? s : m)); assert.ok(a.rainAt(hard.x, hard.z).rate > 0.4 * hard.rate);
}

// ---- a day of rain has no hole over an airport, but room for a circuit under it: the highest field of the map says how high the sheet lies ----
for (const y of [0, 962, 1757]) {
  const f = createCloudField({ kind: 'yagmur', seed: 3, keepClear: [{ x: 7000, z: -3000, r: 14000, y }, { x: 90000, z: 0, r: 6000 }] }), at = f.recipe.decks[0].base, plain = RECIPES.yagmur.decks[0].base;
  assert.equal(at, Math.max(plain, y + CEILING)); assert.ok(at - 130 - y > 600 && f.rainAt(7000, -3000).base === at, `${y} m: ${at}`);
  assert.ok(f.cells(-9e4, -9e4, 9e4, 9e4).every((c) => c.base > at - 200), 'its towers go up with it');
  assert.equal(createCloudField({ kind: 'firtina', seed: 3, keepClear: [{ x: 0, z: 0, r: 9000, y }] }).recipe, RECIPES.firtina, 'single clouds keep away from airports instead');
}
// ---- high country (Erzurum, Kars, Van lie at 1,700 m and more): single low clouds rise with it and do not lie on the grass; a plain far from it and a map without it keep theirs ----
for (const kind of ['parcali', 'firtina']) {
  const place = (y) => [{ x: 0, z: 0, r: 14000, y }, { x: 500000, z: 0, r: 14000, y: 30 }, { x: 60000, z: 9000, r: 9000 }], f = createCloudField({ kind, seed: 5, keepClear: place(1757) }), plain = createCloudField({ kind, seed: 5, keepClear: place(962) }), flat = createCloudField({ kind, seed: 5, keepClear: place(0) });
  const near = f.cells(-5e4, -5e4, 5e4, 5e4), bases = (g, x) => g.cells(x - 5e4, -5e4, x + 5e4, 5e4).map((c) => c.base);
  assert.ok(near.length > 5 && near.every((c) => c.base - 1757 > 700 && c.top <= TOP - 300), `${kind}: ${Math.min(...near.map((c) => c.base))}`);
  assert.deepEqual(bases(f, 500000), bases(flat, 500000)); assert.deepEqual(bases(plain, 0), bases(flat, 0), 'Ankara keeps its sky');
  const steps = f.cells(0, -4e4, 3e5, 4e4).map((c) => [c.x, c.base]).sort((a, b) => a[0] - b[0]); assert.ok(steps[0][1] > steps[steps.length - 1][1]);
}
for (const map of ['sf', 'ist', 'tr']) { const { airports } = JSON.parse(readFileSync(new URL(`../data/${map}/runways.json`, import.meta.url))); for (const a of airports) assert.ok(!Number.isFinite(a.elevation) || clearPlaces([a]).every((p) => p.y === a.elevation)); }

// ---- the light that is left ----
const sun = new THREE.Vector3(0.2, 0.95, 0.2).normalize(), storm = field.cells(-60000, -60000, 60000, 60000).find((c) => c.kind === 'storm');
assert.ok(sunAt(field, { x: storm.x, y: storm.base - 300, z: storm.z }, sun) < 0.3, 'dark under a storm');
assert.equal(sunAt(field, { x: storm.x, y: 12800, z: storm.z }, sun), 1, 'full sun above everything');
assert.ok(insideAt(field, { x: storm.x, y: storm.base + 2500, z: storm.z }) === 1 && insideAt(field, { x: storm.x, y: storm.base - 400, z: storm.z }) === 0 && insideAt(field, { x: storm.x, y: 12800, z: storm.z }) === 0, 'in the storm, under it, over it');
for (const kind of ['kapali', 'yagmur']) { const f = createCloudField({ kind, seed: 2 }); assert.ok(sunAt(f, { x: 0, y: 500, z: 0 }, sun) < 0.4 && sunAt(f, { x: 0, y: 12800, z: 0 }, sun) === 1, `${kind}: little sun under a sheet, all of it above`); }

// ---- the terrain's shader: the hook adds the shade, and without clouds the text and the program key are what they were ----
const image = { uImg: { value: null }, uImgXform: { value: new THREE.Vector4() } };
const text = (more) => { const m = createTerrainMaterial({ ...createTerrainShared({ rootMinX: 0, rootMinZ: 0 }), ...more }, image), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(sh); return { m, sh, key: m.customProgramCacheKey() }; };
const plain = text(), scene = new THREE.Group(); scene.add(new THREE.Mesh(new THREE.BufferGeometry(), plain.m));
const version = plain.m.version, u = shadeGround(scene, volume.shade, sun), shaded = text();
assert.ok(plain.m.version > version, 'materials that are there already are compiled again');
assert.ok(!plain.sh.fragmentShader.includes('sfCloudOpen') && !shaded.sh.fragmentShader.includes('sfWetAt') && shaded.sh.fragmentShader.split('color *= sfCloudOpen').length === 3 && shaded.sh.uniforms.uCloudAt === u.uCloudAt && shaded.key !== plain.key);
// (World's grid turns on a long flight and the sun with it: the ground looks for its shade along the sun of the map, in the uniforms its programs hold)
{
  const now = sun.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 1.3), held = shaded.sh.uniforms.uCloudSun, { z, w } = held.value, up = Math.max(sun.y, 0.08);
  assert.ok(Math.abs(held.value.x - sun.x / up) < 1e-12 && Math.abs(held.value.y - sun.z / up) < 1e-12);
  aimShade(u, now);
  assert.ok(held === u.uCloudSun && Math.abs(held.value.x - now.x / up) < 1e-9 && Math.abs(held.value.y - now.z / up) < 1e-9 && held.value.z === z && held.value.w === w, 'the direction alone changes');
  // (a sun below 4.6 degrees: still from its side, and no farther than the map's own ray goes sideways in a metre of its step)
  for (const el of [4, 1, -0.5]) {
    const e = el * Math.PI / 180, low = new THREE.Vector3(-Math.cos(e) * 0.8, Math.sin(e), Math.cos(e) * 0.6); aimShade(u, low);
    assert.ok(Math.abs(held.value.x - low.x / 0.08) < 1e-9 && Math.abs(held.value.y - low.z / 0.08) < 1e-9 && Math.hypot(held.value.x, held.value.y) <= 12.5, `${el} degrees`);
  }
  aimShade(u, sun);
  assert.ok(/uCloudShade\.value = volume\.shade\.texture; aimShade\(ground, volume\.shade\.sun\);[^]*?march\.render/.test(readFileSync(new URL('../src/world-sf/clouds.js', import.meta.url), 'utf8')), 'every frame, before the ground is drawn');
  const rainText = readFileSync(new URL('../src/world-sf/cloud-rain.js', import.meta.url), 'utf8');
  assert.ok(/float shadeAt\(vec3 p\) \{ vec2 uv = \(p\.xz \+ uShadeSun\.xz \/ max\(uShadeSun\.y, 0\.08\)/.test(rainText) && rainText.includes('uShadeSun: { value: volume.shade.sun }'), 'the veils of rain read the map the same way');
}
// (a surveyed region of World: vSfWorld is in the survey's metres there, so the clouds are asked about the place in the scene)
{
  shadeGround(new THREE.Group(), volume.shade, sun, { rain: { tRain: { value: null }, uRainAt: { value: new THREE.Vector4() } }, storm: { uBolts: { value: [] } } });
  const clouds = (region) => text(region ? { uRegionView: { value: new THREE.Matrix4() }, uSurfaceFade: { value: 1 } } : {}).sh.fragmentShader;
  const ask = /(sfCloudOpen|sfWetAt|stormLight)\( (.*?vSfWorld|\( .*?cameraPosition \))/g, native = [...clouds(false).matchAll(ask)], region = [...clouds(true).matchAll(ask)];
  assert.ok(native.length >= 5 && native.every((m) => m[2] === 'vSfWorld'), `${native.length}`);
  assert.deepEqual(region.map((m) => m[1]), native.map((m) => m[1]));
  assert.ok(region.every((m) => m[2] === '( ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition )'));
}
// (with rain: wet land; and the pavements, each once, whatever else hooks into them; they ask for the place in the scene, vWxz is one in their pattern)
const rainMap = { tRain: { value: null }, uRainAt: { value: new THREE.Vector4() } }, wetU = shadeGround(new THREE.Group(), volume.shade, sun, { rain: rainMap, over: 0.9 }), wetLand = text();
assert.ok(wetLand.sh.fragmentShader.includes('sfWetAt( vSfWorld.xz ) * sfLandA * ( 1.0 - sfSnow );') && wetLand.sh.uniforms.tRain === rainMap.tRain && wetU.uCloudOver.value === 0.9);
const runway = new THREE.MeshStandardMaterial({ name: 'apt-runway' }), sign = new THREE.MeshStandardMaterial({ name: 'apt-sign' }), field2 = new THREE.Group(); let before = 0;
runway.onBeforeCompile = (sh) => { before++; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMacro; varying vec2 vWxz;'); };
field2.add(new THREE.Mesh(new THREE.BufferGeometry(), runway), new THREE.Mesh(new THREE.BufferGeometry(), sign));
const look = wetPavements(field2, wetU), signKey = sign.customProgramCacheKey(), signVersion = sign.version; look(); look();
const rw = { uniforms: {}, vertexShader: '', fragmentShader: THREE.ShaderLib.standard.fragmentShader }; runway.onBeforeCompile(rw, null);
assert.ok(before === 1 && rw.fragmentShader.split('float sfWetAt(').length === 2 && rw.fragmentShader.includes('sfWetAt( ( ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition ).xz )') && runway.customProgramCacheKey().endsWith('wet') && sign.customProgramCacheKey() === signKey && sign.version === signVersion);
// (wet is darker in whatever colour three's lights read: it has changed its name once)
{
  const read = [...new Set([...THREE.ShaderChunk.lights_physical_pars_fragment.matchAll(/material\.(diffuse(?!Roughness)\w+)/g)].map((m) => m[1]))]; assert.ok(read.length);
  for (const name of read) for (const [what, f] of [['land', wetLand.sh.fragmentShader], ['runway', rw.fragmentShader]]) assert.ok(f.includes(`material.${name} *= dry;`), `${what}: ${name}`);
}
// (a lamp's streak runs towards the eye in the axes its direction is given in: the scene's, or the survey's in a region of World)
for (const regionView of [null, { value: new THREE.Matrix4() }]) {
  const lamps = buildLights({ origin: [0, 0], icao: 'TEST', radius: 200 }, { 'lights.pos': new Float32Array(3), 'lights.type': Uint8Array.of(11), 'lights.hdg': Float32Array.of(-1), 'lights.param': new Float32Array(1), 'lights.mode': new Uint8Array(1) },
    { nightK: 1, regionView, renderer: {}, terrain: { getHeight: () => 0 } });
  const field = new THREE.Group(); field.add(lamps); wetPavements(field, wetU)();
  const { defines, uniforms, vertexShader } = lamps.getObjectByName('apt-lights-wet').material;
  const region = 'APT_REGION' in defines, seen = vertexShader.replace(/#ifdef APT_REGION\n([^#]*)(?:#else\n([^#]*))?#endif/g, (_, a, b = '') => region ? a : b);
  assert.ok(vertexShader.includes('vCol *= 0.42 * wet;'), 'damp ground mirrors less');
  assert.equal(region, !!regionView); assert.equal(uniforms.uRegionView, regionView || undefined);
  assert.equal(seen.includes('vec3 toCam = -(mat3(uRegionView) * eye);'), region); assert.equal(seen.includes('off = inverse(mat3(uRegionView)) * off;'), region);
  assert.equal(seen.includes('vec3 toCam = -(transpose(mat3(viewMatrix)) * eye) / dist0;'), !region); assert.equal(seen.includes('off = mat3(viewMatrix) * off;'), !region);
}
// (clouds off: no shade, no grey under it, and the sun as it is)
{
  const u = { uCloudAt: { value: new THREE.Vector4(-60000, -60000, 1 / 120000, 1) }, uCloudSun: { value: new THREE.Vector4(1, 1, 5, 0.4) } };
  assert.equal(clearShade(u), true); assert.equal(u.uCloudAt.value.w, 0); assert.equal(u.uCloudSun.value.z, 1); assert.equal(clearShade(u), false);
}
// (what stands on the ground has the light of its own place, not the aircraft's; the aircraft's materials are left alone)
{
  const world = new THREE.Group(), layer = (name, ...m) => { const g = new THREE.Group(); g.name = name; for (const k of m) g.add(new THREE.Mesh(new THREE.BufferGeometry(), k)); world.add(g); return g; };
  const one = new THREE.MeshStandardMaterial(), two = new THREE.MeshStandardMaterial(), wake = new THREE.MeshLambertMaterial(), skin = new THREE.MeshStandardMaterial(), lamp = new THREE.ShaderMaterial();
  one.onBeforeCompile = (sh) => { sh.fragmentShader += '// one'; }; two.onBeforeCompile = (sh) => { sh.fragmentShader += '// two'; };
  const city = layer('city', one, two, lamp); layer('sf-ships', wake); layer('F16_rig', skin); const own = skin.customProgramCacheKey(), plainLamp = lamp.customProgramCacheKey(), look = shadeStanding(world, wetU, { storm: true }); look(); const v = one.version; look();
  assert.ok(one.version === v && one.customProgramCacheKey() !== two.customProgramCacheKey(), 'once, and two materials that differ keep two programs');
  assert.ok(skin.customProgramCacheKey() === own && lamp.customProgramCacheKey() === plainLamp);
  for (const [m, lib] of [[one, 'standard'], [wake, 'lambert']]) {
    const sh = { uniforms: {}, vertexShader: '', fragmentShader: THREE.ShaderLib[lib].fragmentShader }; m.onBeforeCompile(sh, null);
    assert.ok(sh.fragmentShader.split('float sfCloudOpen(').length === 2 && ['getSunLightInfo( sunLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );'].every((l) => sh.fragmentShader.split(l).length === 2 && sh.fragmentShader.includes(l + ' directLight.color *= cloudOpen * uCloudSun.z;')) && sh.fragmentShader.includes('+= material.diffuseColor * stormLight( cloudAt')   // (the colour a wet runway has got darker in)
       && sh.uniforms.uCloudSun === wetU.uCloudSun, `${lib}: three's sun is where the change expects it`);
  }
  // (the land beyond the tiles and San Francisco's fog bank are no layers of standing things, but the sun is theirs too)
  const { createFogBank } = await import('../src/world-sf/environment-fogbank.js'), bank = createFogBank({ sunDir: sun, sunE: [1, 1, 1], amb: [0.1, 0.1, 0.1] }).mesh, ringM = new THREE.MeshStandardMaterial(), ring = new THREE.Mesh(new THREE.BufferGeometry(), ringM);
  ring.name = 'sf-horizon-ring'; layer('sf-terrain').add(ring); world.add(bank); shadeStanding(world, wetU);
  const fog = { uniforms: {}, vertexShader: '', fragmentShader: bank.material.fragmentShader }; bank.material.onBeforeCompile(fog, null);
  assert.ok(fog.fragmentShader.includes('uSunE * bankOpen') && fog.fragmentShader.split('uSunE').length === 3 && fog.uniforms.uCloudShade === wetU.uCloudShade && /shade$/.test(bank.material.customProgramCacheKey()) && /shade$/.test(ringM.customProgramCacheKey()));
  // (World: everything below one layer, a surveyed region two deeper; its ground has the shade from shadeGround, its painted landmarks a light of their own)
  {
    const earth = layer('world-terrain'), survey = new THREE.Group(), fields = new THREE.Group(), house = new THREE.MeshStandardMaterial(), hall = new THREE.MeshStandardMaterial(), soil = new THREE.MeshStandardMaterial({ name: 'sf-terrain' });
    const tower = new THREE.MeshBasicMaterial({ name: PAINTED, vertexColors: true }), board = new THREE.MeshBasicMaterial({ toneMapped: false }), put = (g, m) => g.add(new THREE.Mesh(new THREE.BufferGeometry(), m)), keys = (...m) => m.map((x) => /shade$/.test(x.customProgramCacheKey()));
    survey.name = 'native-region-tr'; fields.name = 'airports'; survey.add(fields); earth.add(survey); put(earth, house); put(earth, soil); put(earth, tower); put(earth, board); put(fields, hall);
    shadeStanding(world, wetU, { night: true })(earth); assert.deepEqual(keys(house, hall, soil, tower, board), [true, true, false, false, false], 'at night a landmark is lit by its lamps');
    const cart = new THREE.MeshStandardMaterial(); layer('ground-ops', cart);
    look(); assert.deepEqual(keys(soil, tower, board, cart), [false, true, false, true], 'the vehicles at a stand like their stand-ins in World');
    // (the light a street throws on World's walls is the sun of that street, not the one at the aircraft)
    const wall = new THREE.MeshStandardMaterial(); applyCityDaylight(wall); put(earth, wall); look();
    const day = { uniforms: {}, vertexShader: '', fragmentShader: THREE.ShaderLib.standard.fragmentShader }; wall.onBeforeCompile(day, null);
    const at = day.fragmentShader.indexOf('vec3 bounce = ( sunLights[0].color * cloudOpen * uCloudSun.z ) *'); assert.ok(at > day.fragmentShader.indexOf('float cloudOpen =') && day.fragmentShader.split('sunLights[0].color').length === 2);
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }; tower.onBeforeCompile(sh, null);
    assert.ok(sh.uniforms.uCloudAt === wetU.uCloudAt && sh.vertexShader.includes('#include <project_vertex>\n vCloudView = mvPosition.xyz;')
      && sh.fragmentShader.includes('outgoingLight *= mix( 0.35, 1.0, sfCloudOpen( ( vec4( vCloudView, 0.0 ) * viewMatrix ).xyz + cameraPosition ) );\n#include <opaque_fragment>'));
    for (const [text, one] of [[sh.vertexShader, 'varying vec3 vCloudView;'], [sh.fragmentShader, 'varying vec3 vCloudView;'], [sh.fragmentShader, 'float sfCloudOpen('], [sh.fragmentShader, 'uniform sampler2D uCloudShade;']]) assert.ok(text.split(one).length === 2 && text.indexOf(one) < text.indexOf('void main() {'), one);
    // (what is asked about before it is in the scene, and the same material is not changed again when it comes)
    const soon = new THREE.Group(), pier = new THREE.MeshStandardMaterial(); put(soon, pier); const other = new THREE.MeshStandardMaterial(); put(earth, other); look(soon); assert.deepEqual(keys(other), [false], 'only what was asked about'); const v = pier.version; assert.deepEqual(keys(pier), [true]); earth.add(soon); look(); assert.equal(pier.version, v);
    const strip = new THREE.Group(), tar = new THREE.MeshStandardMaterial({ name: 'apt-runway' }), wets = wetPavements(earth, wetU); wets(); put(strip, tar); look(strip); wets(strip); assert.ok(tar.customProgramCacheKey().endsWith('shadewet')); const w = tar.version; fields.add(strip); look(); wets(); assert.equal(tar.version, w);
  }
  const late = new THREE.MeshStandardMaterial(); city.add(new THREE.Mesh(new THREE.BufferGeometry(), late)); look(); assert.ok(late.customProgramCacheKey().endsWith('shade'), 'what comes in later too');
}
terrainMaterialState.clouds = null;
const after = text(); assert.equal(after.sh.fragmentShader, plain.sh.fragmentShader); assert.equal(after.key, plain.key);
console.log('PASS cloud field: one weather per seed, clear air over airports; volumes hold their place after any flight; shade on ground, houses and aircraft, each its own; the same rain everywhere, wet land and runways');
