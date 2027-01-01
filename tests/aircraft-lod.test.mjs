// LOD-first start (src/app/aircraft-lod.js): the download-rate estimate that decides between the LOD stand-in and the
// full model. Run: node tests/aircraft-lod.test.mjs
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

let entries = [];
globalThis.performance.getEntriesByType = (t) => (t === 'resource' ? entries : []);
const { measuredMbps, graftLod, rigStandIn } = await import('../src/app/aircraft-lod.js');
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
  // (the bay doors hang on the skeleton's own, to be shut; a rod of the legs outside every leg is still a leg)
  const bay = (name) => { const r = skeleton(); r.children[0].name = name; return r; };
  const door = bay('gear_door_nose'), d = graftLod(door, lodScene(false), { airborne: true });
  check('doors: they hang on their own node, not with the legs', d.legs.length === 0 && door.children[0].children.some((m) => m.userData.lod && height(m) === -2), d.legs.length);
  check('the rods between the legs are legs', graftLod(bay('link_main_L'), lodScene(false), { airborne: true }).legs.length === 1);
  // (the full model's file has its doors shut, the LOD has them open: the type's rig says where, and the doors shut with it)
  const hinged = () => {
    const r = bay('gear_door_nose'), g = r.children[0].children[0].geometry, slide = new THREE.Object3D(); slide.name = 'slide_nose'; r.add(slide);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.1, -1.1, -2.1), new THREE.Vector3(1.1, 0.1, -1.9));   // (shut; a quarter turn about X opens it: y = -2)
    return r;
  };
  let told = null;
  const createRig = (r) => { const slide = r.getObjectByName('slide_nose'), rest = Math.abs(r.children[0].rotation.x) + slide.position.y; return { rest, update: (dt, v) => { told = v; r.children[0].rotation.x = -v.gear * Math.PI / 2; slide.position.y = v.gear; } }; };
  const standIn = async (make, lod, airborne, rigOf = createRig) => { const roots = []; return { ...(await rigStandIn(async () => roots[roots.push(make()) - 1], rigOf, lod, airborne)), root: roots[0], skeletons: roots.length }; };
  const inAir = await standIn(hinged, lodScene(false), true), shut = inAir.root, panel = parts(shut).find((m) => height(m) === -2);
  check('air start: the bay door of the LOD hangs on its hinge', panel?.parent === shut.children[0] && inAir.lodParts.legs.length === 0, panel?.parent?.name);
  check('air start: the skeleton is at rest again for its own rig', inAir.rig.rest === 0, inAir.rig.rest);
  const at = (y) => { shut.children[0].rotation.x = y; shut.updateMatrixWorld(true); return new THREE.Vector3().fromBufferAttribute(panel.geometry.attributes.position, 0).applyMatrix4(panel.matrixWorld); };
  check('air start: open where the LOD has it, shut a quarter turn on', panel && at(-Math.PI / 2).distanceTo(new THREE.Vector3(0, -2, 0)) < 1e-6 && Math.abs(at(0).y) < 1e-6, panel && at(0).toArray());
  {
    const l = lodScene(false), root = skeleton(); l.children[0].material.name = 'gear_piston';
    check('a rod with the paint of the legs outside every leg is a leg, and only that', graftLod(root, l, { airborne: true }).legs.length === 2 && parts(root).length === 2, parts(root).length);
  }
  const airliner = lodScene(false); airliner.name = 'b737_lod';
  check('no second skeleton on the ground, for gear with nodes of its own and for the airliners', (await Promise.all([standIn(hinged, lodScene(false), false), standIn(hinged, lodScene(true), true), standIn(hinged, airliner, true)])).every((x) => x.skeletons === 1) && inAir.skeletons === 2);
  const legged = await standIn(skeleton, lodScene(false), true, () => ({ update: (dt, v) => { told = v; } })), [leg] = legged.lodParts.legs, state = { gear: 1, onGround: false, gearCompression: [0, 0, 0] };
  legged.rig.update(0.1, state);
  check('air start: the legs show with the gear down, the struts of the rig stay beside them', leg.visible && told.gearCompression[1] === 0.35 && state.gearCompression[1] === 0, told.gearCompression);
  legged.rig.update(0.1, { ...state, gear: 0 }); const up = !leg.visible;
  legged.rig.update(0.1, { gear: 1, onGround: true, gearCompression: [0.2, 0.6, 0.5] });
  check('air start: the legs go with the gear up; on the ground the struts stay beside them too', up && told.gearCompression.every((c) => c === 0.35) && told.loads?.join() === '0.2,0.6,0.5', [told.gearCompression, told.loads]);
  {
    // (the F-4's rig on its empty nodes, without its file: the chute waits for the nose wheel, by `loads` where the struts are held)
    const root = new THREE.Group(), node = {};
    for (const n of ['eye_pilot', 'contact_nose', 'contact_main_L', 'contact_main_R', 'chute', 'chute_door']) { root.add(node[n] = new THREE.Group()); node[n].name = n; }
    node.chute_door.userData.open_angle = 1;
    const rig = (await import('../src/aircraft/f4/model.js')).createRig(root), held = [0.35, 0.35, 0.35];
    const go = (seconds, v) => { for (let t = 0; t < seconds; t += 0.05) rig.update(0.05, { gear: 1, airspeed: 75, wheelSpeed: 75, engines: [{ throttle: 0 }, { throttle: 0 }], lights: {}, ...v }); return node.chute.visible; };
    const land = (...states) => { go(1, { onGround: true, airspeed: 0, wheelSpeed: 0, gearCompression: held }); go(6, { onGround: false, wheelSpeed: 0, gearCompression: [0, 0, 0] }); return states.map((v) => go(1, { onGround: true, ...v })).join(); };
    check('F-4: the brake chute waits for the nose wheel', land({ gearCompression: [0, 0.6, 0.6] }, { gearCompression: [0.2, 0.4, 0.4] }) === 'false,true');
    check('F-4 stand-in: so it does with its struts held', land({ gearCompression: held, loads: [0, 0.6, 0.6] }, { gearCompression: held, loads: [0.2, 0.4, 0.4] }) === 'false,true');
  }
  // (the F-4's leg doors close half of each main well: nothing above them may be hidden with the legs)
  const { have, build, settle } = await import('./real-rigs.mjs');
  if (have('f4')) {
    const rig = await build('f4'), seen = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    settle(rig, { gear: 0, onGround: false });
    const doors = ['gear_door_nose_fwd', 'gear_door_main_L_strut', 'gear_door_main_L_wheel', 'gear_door_main_R_strut', 'gear_door_main_R_wheel'];
    check('F-4 stand-in, gear up: its leg doors are in view', doors.every((n) => seen(rig.object.getObjectByName(n))), doors.filter((n) => !seen(rig.object.getObjectByName(n))).join(' '));
  }
  check('main.js builds the stand-in with it', /await rigStandIn\(\(\) => parseSkeleton\(json, loader\.draco\), def\.createRig, lod\.scene, airborne\)/.test(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8')));
}

let pass = 0;
for (const r of results) { console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `  (${r.detail})`}`); if (r.ok) pass++; }
console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
