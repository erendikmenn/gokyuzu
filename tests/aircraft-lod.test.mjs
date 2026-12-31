// LOD-first start (src/app/aircraft-lod.js): the download-rate estimate that decides between the LOD stand-in and the
// full model. Run: node tests/aircraft-lod.test.mjs
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

let entries = [];
globalThis.performance.getEntriesByType = (t) => (t === 'resource' ? entries : []);
const { measuredMbps, graftLod } = await import('../src/app/aircraft-lod.js');
const THREE = await import('three');
const { readFileSync } = await import('node:fs');
// a response body: bytes over [responseStart, responseEnd] ms; transferSize = body + ~300 B of headers
const net = (bytes, start, end) => ({ transferSize: bytes + 300, encodedBodySize: bytes, responseStart: start, responseEnd: end });

entries = [net(1e6, 0, 1000)];
check('1 MB in 1 s over the network ≈ 8 Mbit/s', Math.abs(measuredMbps() - 8) < 0.01, measuredMbps());
entries = [net(1e6, 0, 1000), net(1e6, 500, 1500)];
check('overlapping downloads share the time (2 MB in 1.5 s)', Math.abs(measuredMbps() - 2e6 * 8 / 1.5e6) < 0.01, measuredMbps());
entries = [{ transferSize: 0, encodedBodySize: 5e6, responseStart: 0, responseEnd: 2 }];
check('memory / disk cache hits alone: no estimate', measuredMbps() === null);
// a revalidated copy (304): only headers move, encodedBodySize reports the cached body, in a few ms
entries = [{ transferSize: 310, encodedBodySize: 800e3, responseStart: 100, responseEnd: 103 }, { transferSize: 290, encodedBodySize: 400e3, responseStart: 104, responseEnd: 106 }];
check('304 revalidations are not a download (was ~3000 Mbit/s: full model on a slow line)', measuredMbps() === null, measuredMbps());
entries = [net(1e6, 0, 1000), { transferSize: 310, encodedBodySize: 5e6, responseStart: 1000, responseEnd: 1002 }];
check('a real download next to 304s keeps its own rate', Math.abs(measuredMbps() - 8) < 0.01, measuredMbps());

// a LOD whose legs are part of its one mesh (F-16, F-22, F-4), started in the air: the legs become a part of their own
const triangle = (y) => [0, y, 0, 1, y, 0, 0, y, 1];
function lodScene(own) {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...triangle(5), ...triangle(-2)], 3)).setIndex([0, 1, 2, 3, 4, 5]);
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: 'skin' })));
  if (own) { const n = new THREE.Group(); n.name = 'gear_nose'; scene.add(n); }
  return scene;
}
function skeleton() {
  const root = new THREE.Group(), leg = new THREE.Group(), g = new THREE.BufferGeometry();
  leg.name = 'gear_main_L';
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.1, -2.1, -0.1), new THREE.Vector3(1.1, -1.9, 1.1));
  const m = new THREE.Mesh(g); m.userData.placeholder = true;
  leg.add(m); root.add(leg);
  return root;
}
const parts = (root) => { const a = []; root.traverse((o) => { if (o.userData.lod) a.push(o); }); return a; };
const height = (m) => m.geometry.attributes.position.getY(m.geometry.index.array[0]);
{
  const root = skeleton(), { legs, geometries } = graftLod(root, lodScene(false), { airborne: true }), all = parts(root);
  check('air start: the legs are a part of their own', legs.length === 1 && legs[0].geometry.index.count === 3 && height(legs[0]) === -2, legs.length);
  check('air start: the body keeps the rest', all.length === 2 && all.filter((m) => !legs.includes(m)).every((m) => m.geometry.index.count === 3 && height(m) === 5), all.length);
  check('air start: both temporary geometries are disposed after the swap', geometries.length === 2 && all.every((m) => geometries.includes(m.geometry)));
  const ground = skeleton(), g = graftLod(ground, lodScene(false));
  check('ground start: one mesh, no legs of its own', g.legs.length === 0 && parts(ground).length === 1);
  check('a LOD with its own gear nodes is left to the rig', graftLod(skeleton(), lodScene(true), { airborne: true }).legs.length === 0);
  // (an online player's aircraft: the bay doors hang on the skeleton's own, to be shut; a rod of the legs outside every leg is still a leg)
  const bay = (name) => { const r = skeleton(); r.children[0].name = name; return r; };
  const door = bay('gear_door_nose'), d = graftLod(door, lodScene(false), { airborne: true, doors: true });
  check('doors: they hang on their own node, not with the legs', d.legs.length === 0 && door.children[0].children.some((m) => m.userData.lod && height(m) === -2), d.legs.length);
  check('a player\'s own aircraft: they go with the legs', graftLod(bay('gear_door_nose'), lodScene(false), { airborne: true }).legs.length === 1);
  check('the rods between the legs are legs', graftLod(bay('link_main_L'), lodScene(false), { airborne: true }).legs.length === 1);
  check('the legs follow the gear', /for \(const m of legs\) m\.visible = v\.gear > /.test(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8')));
}

let pass = 0;
for (const r of results) { console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `  (${r.detail})`}`); if (r.ok) pass++; }
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
