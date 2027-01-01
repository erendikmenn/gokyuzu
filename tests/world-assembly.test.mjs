// The world put together (src/world-sf/index.js) on a made-up server: a map that has only some of its layers yet, a layer whose
// files are damaged, a lost connection, day and night, the quality menu, and when streaming may begin.  node tests/world-assembly.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

globalThis.location = { search: '?terrainbatch=0&fogbank=0', origin: 'http://localhost', pathname: '/', href: 'http://localhost/' };
const { net, seconds, card, building, cityFiles, terrainFiles, quality } = await import('./small-world.mjs');
const THREE = await import('three');
const { assetData, isNetworkError } = await import('../src/core/assets.js');
const { createSFWorld } = await import('../src/world-sf/index.js');
globalThis.requestAnimationFrame = (f) => setTimeout(f, 16);

const MAP = { id: 'deneme', name: 'Deneme', data: 'data/deneme/', assets: 'assets/deneme/' };
const SF = { ...MAP, id: 'sf' };   // (San Francisco's own rules: every file has to be there)
const RUNWAYS = { airports: [{ icao: 'TEST', elevation: 12, center: { x: 0, z: 0 }, runways: [{ length: 2000, width: 45, ends: [{ ident: '09', x: -1000, z: 0 }, { ident: '27', x: 1000, z: 0 }] }] }] };
const loader = {
  loadJSON: (p) => assetData(p, 'json'), loadBinary: (p) => assetData(p),
  loadGLTF: async (p) => { await assetData(p); return { scene: building() }; }, gltf: { parseAsync: async () => ({ scene: building() }) },
};
const said = { error: [], warn: [] };
for (const k of ['error', 'warn']) console[k] = (...a) => { said[k].push(a.map(String).join(' ')); if (process.env.LOUD) console.log(k, ...a); };
if (!process.env.LOUD) console.info = () => {};

async function make(files, opts = {}) {
  net.files.clear(); net.log.length = 0; net.down = false; said.error.length = said.warn.length = 0;
  files();
  const scene = new THREE.Scene(), renderer = card(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.5, 80000), steps = [];
  camera.position.set(500, 300, 500); camera.updateMatrixWorld(true);
  const world = await createSFWorld({ scene, renderer, camera, loader, map: MAP, quality: quality('low', 14, { shadows: false }), focus: { x: 0, z: 0 },
    onProgress: (p, label) => steps.push([p, label]), ...opts });
  return { world, scene, renderer, camera, steps };
}
const region = () => net.files.set('region.json', { local: { minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000 } });
const onlyRegion = () => { region(); net.files.set('runways.json', RUNWAYS); };
const some = () => { onlyRegion(); terrainFiles(); cityFiles(); net.files.set('landmarks.json', { landmarks: [] }); net.files.set('landmarks/index.json', { landmarks: [] }); };

// ---- a map that has nothing but its region and its runways: the sea, the airport's ground, only the empty layer of
// the landmarks, and no error said
{
  const { world, steps, camera } = await make(onlyRegion);
  assert.equal(world.layers.length, 1);
  assert.deepEqual(said.error, []);
  assert.equal(world.getGroundHeight(0, 0), 12);
  assert.equal(world.getGroundHeight(9000, 9000), 0);
  assert.ok(world.isWater(9000, 9000) && !world.isWater(0, 0));
  assert.equal(world.getObstacleHeight(0, 0), -Infinity);
  assert.ok(world.isOnRunway(0, 20) && !world.isOnRunway(0, 30) && !world.isOnRunway(1200, 0));
  assert.deepEqual(world.towers, []);
  assert.ok(steps.every(([p, label], i) => p >= (i ? steps[i - 1][0] : 0) && p <= 1 && typeof label === 'string' && label), `the loading bar only goes forward: ${steps.map((s) => s[0].toFixed(2))}`);
  assert.deepEqual(steps.at(-1), [1, 'Hazır']);
  for (let k = 0; k < 20; k++) world.update(0.1, camera);
}

// ---- without even its region there is no map; and a lost connection is told to the caller, who shows it
await assert.rejects(make(() => {}));
await assert.rejects(make(() => { some(); net.down = true; }), (e) => isNetworkError(e));
// (San Francisco has all of its files: one that is missing is not passed over)
await assert.rejects(make(region, { map: SF }), (e) => e.status === 404);

// ---- the ships' code cannot be fetched while the connection is away: asked for again a minute after the last try, and they come then
{
  let lost = 5, tries = 0;   // (loadCode asks five times by itself)
  const hooks = registerHooks({ resolve(name, context, next) {
    if (!name.endsWith('/ships.js')) return next(name, context);
    tries++;
    if (lost-- > 0) throw new TypeError('Failed to fetch dynamically imported module');
    return next(name, context);
  } });
  const { world, scene, camera } = await make(some, { night: true, map: SF }), before = scene.children.length;
  world.setPlayable();
  for (let k = 0; k < 40; k++) { world.update(1, camera); await seconds(1); }
  assert.ok(tries >= 1 && said.warn.some((w) => /no ships/.test(w)), `given up for now: ${tries} ${said.warn}`);
  assert.equal(scene.children.length, before);
  lost = 0;
  for (let k = 0; k < 90; k++) { world.update(1, camera); await seconds(1); }
  assert.equal(scene.children.length, before + 1, `they came: ${tries} ${said.warn}`);
  hooks.deregister();
}

// ---- terrain and a city: both are there, the heights come through, night is told to the layers, the menu's quality too
for (const night of [false, true]) {
  const { world, scene, camera } = await make(some, { night, map: SF });
  assert.deepEqual(said.error, []);
  assert.equal(world.layers.length, 3, 'airports, city and landmarks');
  assert.equal(world.getGroundHeight(9000, 9000), 50);
  assert.equal(world.environment.night, night ? 1 : 0);
  assert.ok(scene.children.includes(world.terrain.object) && world.layers.every((l) => scene.children.includes(l.object)));
  const asked = [], shadows = [];
  for (const part of [world.environment, world.terrain, ...world.layers]) { const f = part.setQuality; part.setQuality = (q) => { asked.push(q.id); shadows.push(q.shadows); f.call(part, q); }; }
  world.setQuality({ ...quality('low', 14), shadows: false }, true);
  assert.deepEqual(shadows, [false, false, true, true, true], 'what stands on the ground is marked as casting before the sun does');
  asked.length = 0;
  world.setQuality(quality('high', 16));
  assert.deepEqual(asked, Array(5).fill('high'));
  world.terrain.setQuality = () => { throw new Error('no'); };
  world.setQuality(quality('low', 14));
  assert.equal(asked.at(-1), 'low', 'one part that cannot does not keep the others from it');
  assert.equal(said.error.length, 1);
  world.setPlayable();
  for (let k = 0; k < 30; k++) { world.update(0.1, camera); await seconds(0.1); }
  assert.ok(net.asked('ships') === 0 || night, 'no ships by day in the classic look');
}

// ---- a layer whose files are damaged is left out, and said; the rest of the world is there
{
  const { world } = await make(() => { some(); net.files.set('city/index.json', 'damaged'); }, { map: SF });
  assert.equal(world.layers.length, 2);
  assert.equal(said.error.length, 1);
  assert.match(said.error[0], /Şehir/);
  assert.equal(world.getGroundHeight(9000, 9000), 50);
}

// ---- streaming begins when the first picture is shown: when the game says so, some seconds later if it asks for that, or by itself
{
  const { world, camera } = await make(onlyRegion);
  world.update(0.1, camera); assert.equal(world.playable, false);
  world.setPlayable(); assert.equal(world.playable, true);
}
{
  const { world, camera } = await make(onlyRegion);
  world.setPlayable(3);
  world.update(5, camera); assert.equal(world.playable, false, 'not before the time that was asked for');
  await seconds(3.1);
  world.update(0.1, camera); assert.equal(world.playable, true);
}
{
  const { world, camera } = await make(onlyRegion);
  for (let k = 0; k < 39; k++) world.update(0.1, camera);
  assert.equal(world.playable, false);
  for (let k = 0; k < 3; k++) world.update(0.1, camera);
  assert.equal(world.playable, true);
}
// ---- a second visit whose first one ended early is still treated as a slow line; one that has everything is not
{
  const packs = () => { onlyRegion(); net.files.set('packs.json', { city: { trees: { lod1: 'city/trees1.glb' } }, terrain: {} }); };
  assert.equal((await make(packs, { slowLine: null })).world.slowLine, true);
  assert.equal((await make(() => { packs(); net.files.set('trees1.glb', 'x'); }, { slowLine: null })).world.slowLine, false);
  assert.equal((await make(packs, { slowLine: false })).world.slowLine, false);
  // where memory is tight the full atlas never comes in flight: a start that has all the rest takes it behind the loading screen
  const rest = () => { packs(); net.files.set('packs.json', { city: { atlasSmall: 'city/small/', trees: { lod1: 'city/trees1.glb' } }, terrain: {} }); net.files.set('trees1.glb', 'x'); };
  const on = (deviceClass) => make(rest, { slowLine: null, quality: { ...quality('high', 14, { shadows: false }), deviceClass } });
  assert.equal((await on('desktop')).world.slowLine, true);
  assert.equal((await on('entry')).world.slowLine, false);
}
// ---- the loading screen links what airports are drawn with where the flight begins by one; far from all of them only in a browser that cannot link
// beside the flight (they were linked for every start: some fifteen programs)
{
  const packs = () => { onlyRegion(); net.files.set('packs.json', { prewarm: 'packs/prewarm.glb' }); net.files.set('prewarm.glb', 'x'); };
  const given = { ...loader, loadGLTF: async (p) => { await assetData(p); const g = new THREE.Group(); for (const prewarm of ['tree', 'building', 'agent']) { const m = building().children[0]; m.material = new THREE.MeshStandardMaterial({ name: prewarm }); m.userData.prewarm = prewarm; g.add(m); } return { scene: g }; } };
  const links = (yes) => { const r = card(); r.extensions.has = (n) => yes && n === 'KHR_parallel_shader_compile'; return r; };
  const standIns = async (x, yes) => {
    const { scene } = await make(packs, { focus: { x, z: 0 }, loader: given, renderer: links(yes), quality: quality('medium', 15, { shadows: true }) });
    const all = scene.getObjectByName('prewarm').children;
    return { names: all.map((m) => m.material.name).filter((n) => /tree|building|agent/.test(n)).sort().join(' '), n: all.length };
  };
  const at = await standIns(0, true), far = await standIns(20000, true), alone = await standIns(20000, false), near = await standIns(14000, true);
  assert.equal(at.names, 'agent building tree'); assert.ok(at.n >= 5, `the parked aircraft's own material and the fence too (${at.n})`);
  assert.deepEqual(near, at, 'an approach, 14 km out');
  assert.deepEqual(far, { names: 'tree', n: 1 }, '20 km from the only field: nothing of airports');
  assert.deepEqual(alone, at, 'a browser without parallel linking: as before');
}
// ---- what comes in flight is shown to whoever asked for it before its programs are linked; if that fails it is linked all the same
{
  const packs = () => { onlyRegion(); net.files.set('packs.json', { prewarm: 'packs/prewarm.glb' }); net.files.set('prewarm.glb', 'x'); };
  const stand = (x, name) => { const m = building().children[0]; m.name = name; m.userData = { prewarm: 'landmark', lod: 0, at: [[x, 0]] }; return m; };
  const given = { ...loader, loadGLTF: async (p) => { await assetData(p); return { scene: new THREE.Group().add(stand(40000, 'first'), stand(80000, 'second'), stand(120000, 'third')) }; } };
  const { world, camera, renderer } = await make(packs, { loader: given }), told = [];
  const mark = (what) => (o) => { const f = []; o.traverse((k) => { if (k.isMesh) f.push(k); }); told.push([what, f.length]); };
  renderer.compileAsync = async (o) => { mark('link')(o); return o; };
  world.beforeLinking((o) => { mark('dress')(o); if (told.length > 2) throw new Error('no'); });   // (fails once, and is not asked again)
  world.setPlayable(); told.length = 0;
  for (const x of [40000, 80000, 120000]) { camera.position.set(x, 300, 0); camera.updateMatrixWorld(true); for (let k = 0; k < 60; k++) { world.update(0.1, camera); await seconds(0.1); } }
  assert.deepEqual(told.map((t) => t[0]), ['dress', 'link', 'dress', 'link', 'link'], `${JSON.stringify(told)} ${said.warn}`);
  assert.ok(said.warn.some((w) => /beforeLinking/.test(w)));
}
// ---- what was linked behind the loading screen before anybody had asked is shown to him, and linked again: the stand-ins of the city's two
// materials are nowhere in the scene, and a tile would link its program in the frame that first shows it. Not in flight, where all of it is in use
for (const flying of [false, true]) {
  const asked = [], renderer = card(); renderer.compileAsync = async (o) => { asked.push(o); return o; };
  const { world, scene, camera } = await make(some, { map: SF, renderer }), before = new Set(asked), dressed = [];
  const loose = [...before].filter((o) => { let p = o; while (p.parent) p = p.parent; return p !== scene; }); assert.ok(loose.length, 'something is linked beside the scene');
  if (flying) { world.setPlayable(); world.update(0.1, camera); }
  asked.length = 0; world.beforeLinking((o) => { assert.ok(!asked.includes(o)); dressed.push(o); });
  for (const o of loose) { assert.equal(dressed.includes(o), !flying); assert.equal(asked.includes(o), !flying); }
}
// ---- a world that is told of its clouds as it is made: everything is dressed before it is linked, the first time already, and nothing has to be again
for (const night of [false, true]) {
  const order = [], known = new Set(), renderer = card(), begun = [];
  renderer.extensions.has = (n) => n === 'KHR_parallel_shader_compile';
  renderer.compileAsync = async (o) => { order.push(['link', o]); return o; };
  renderer.compile = (o) => { order.push(['link', o]); return new Set(); };
  const plan = { begin(scene, dark) { begun.push([scene, dark]); return (o = scene) => { known.add(o); order.push(['dress', o]); }; } };
  const { world, scene } = await make(some, { map: SF, renderer, night, lights: Promise.resolve(), clouds: Promise.resolve(plan) });
  assert.deepEqual(begun, [[scene, night]]);
  const links = order.filter(([what]) => what === 'link').length; assert.ok(links > 1);
  const so = new Set(); for (const [what, o] of order) if (what === 'dress') so.add(o); else assert.ok(so.has(o) || o === scene && so.has(scene) || [...so].some((d) => { let p = o; while (p && p !== d) p = p.parent; return p === d; }), 'dressed before it is linked');
  order.length = 0; world.beforeLinking(() => {}); assert.ok(order.every(([, o]) => o === scene), 'only the scene is looked at once more');
}
console.log('PASS the world is put together from what is there, says what is damaged and passes a lost connection on');
process.exit(0);   // (the small world's clock never stops)
