// Depth programs linked ahead (src/core/shadow-programs.js): one stand-in per kind of caster, seen with the material
// the shadow pass would use, and compiled the way that pass draws (render target, the scene's lights, no fog).
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { beginLinking, compileAll, compileSeen, compileShadows, depthStandIns, inTime } from '../src/core/shadow-programs.js';

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? `: ${extra}` : ''}`); if (!ok) failed++; };
const geo = (normal = true) => { const g = new THREE.BoxGeometry(); if (!normal) g.deleteAttribute('normal'); return g; };
const mesh = (mat, o = {}) => { const m = o.batched ? new THREE.BatchedMesh(1, 24, 36, mat) : o.n ? new THREE.InstancedMesh(geo(), mat, o.n) : new THREE.Mesh(geo(o.normal), mat); m.castShadow = o.cast !== false; return m; };
const std = (p) => new THREE.MeshStandardMaterial(p);
const group = (...list) => { const g = new THREE.Group(); g.add(...list); return g; };
const map = new THREE.Texture();

{
  const plain = depthStandIns(group(mesh(std()), mesh(std({ color: 1 })), mesh(std({ roughness: 0.2 }))));
  check('three plain casters: one program', plain.length === 1, plain.length);
  check('the mesh itself keeps its material', plain[0].material.isMeshDepthMaterial && Object.getPrototypeOf(plain[0]).material.isMeshStandardMaterial);
  check('three draws a front-side caster by its back faces', plain[0].material.side === THREE.BackSide, plain[0].material.side);
}
{
  const kinds = depthStandIns(group(mesh(std()), mesh(std(), { normal: false }), mesh(std(), { n: 2 }), mesh(std(), { batched: true }), mesh(std({ side: THREE.DoubleSide })), mesh(std({ map })), mesh(std({ map, alphaTest: 0.4, side: THREE.DoubleSide }))));
  check('normals, instancing, batching, side, texture and cut-out each make a program', kinds.length === 7, kinds.length);
  const cut = kinds.at(-1).material;
  check('cut-out: tested and textured', cut.alphaTest > 0 && !!cut.map);
}
{
  const own = mesh(std({ map, alphaTest: 0.4, side: THREE.DoubleSide })); own.customDepthMaterial = new THREE.MeshDepthMaterial();
  const list = depthStandIns(group(mesh(std(), { cast: false }), own)), d = own.customDepthMaterial;
  check('no shadow: nothing; a depth material of its own: that one, set as three sets it', list.length === 1 && list[0].material === d && d.side === THREE.DoubleSide && d.alphaTest === 0.4 && d.map === map);
}
{
  const g = () => depthStandIns(group(mesh(std())))[0].material;
  check('the depth materials are kept (their programs stay)', g() === g());
}
{
  const calls = []; let target = 'ekran';
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0); scene.add(new THREE.DirectionalLight());
  const r = { isWebGLRenderer: true, shadowMap: { enabled: true }, getRenderTarget: () => target, setRenderTarget: (t) => { target = t; },
    compileAsync(obj, cam, lit) { const o = [], l = []; obj.traverse((x) => o.push(x)); lit.traverseVisible((x) => { if (x.isLight) l.push(x); }); obj.traverseVisible((x) => l.push(x)); calls.push({ o, l, fog: lit.fog, target }); return Promise.reject(new Error('kayıp')); } };
  await compileShadows(r, group(mesh(std())), null, scene);
  const c = calls[0];
  check('compiled for a render target, one light, no fog; a failure does not surface', c.o.length === 1 && c.l.length === 1 && !c.fog && c.target.isRenderTarget === true);
  check('the render target is put back', target === 'ekran', String(target));
  r.shadowMap.enabled = false; await compileShadows(r, group(mesh(std())), null, scene);
  await compileShadows({ ...r, isWebGLRenderer: false, shadowMap: { enabled: true } }, group(mesh(std())), null, scene);
  check('shadows off, or WebGPU: nothing', calls.length === 1);
}
// ---- a mesh that only casts (src/core/shadow-proxy.js) has a depth program and none for the view, which never draws it ----
{
  const { shadowOnly } = await import('../src/core/shadow-proxy.js');
  const calls = [], scene = new THREE.Scene(), r = { isWebGLRenderer: true, shadowMap: { enabled: true, render() {} }, getRenderTarget: () => null, setRenderTarget() {},
    compileAsync(obj, cam, lit) { const o = []; obj.traverse((x) => { if (x.isMesh && x.material) o.push(x.material); }); calls.push(o); return Promise.resolve(obj); } };
  const seen = mesh(std()), cast = shadowOnly(mesh(std()), r, THREE.BackSide), all = group(seen, cast), proxy = cast.material;
  await compileAll(r, all, null, scene);
  check('the view links the visible mesh alone, the shadow pass one program for both', calls.length === 2 && calls[0].length === 1 && calls[0][0] === seen.material && calls[1].length >= 1 && calls[1].every((m) => m.isMeshDepthMaterial), JSON.stringify(calls.map((c) => c.map((m) => m.type))));
  check('and the caster has its material back', cast.material === proxy && proxy.name === 'shadow-proxy');
  // begun beside the downloads: the same programs, and nobody waits
  const begun = []; r.compile = (obj) => { const o = []; obj.traverse((x) => { if (x.isMesh && x.material) o.push(x.material); }); begun.push(o); };
  const waited = calls.splice(0); beginLinking(r, all, null, scene);
  check('begun ahead: the same programs as those waited for, and no wait', calls.length === 0 && JSON.stringify(begun.map((o) => o.map((m) => m.type))) === JSON.stringify(waited.map((o) => o.map((m) => m.type))) && cast.material === proxy, JSON.stringify(begun.map((o) => o.map((m) => m.type))));
  r.compile = () => { throw new Error('context lost'); };
  beginLinking(r, all, null, scene); await new Promise((d) => setTimeout(d));
  check('a card that is gone says nothing here', cast.material === proxy);
  r.compileAsync = () => { throw new Error('context lost'); };
  let threw = false; try { compileSeen(r, all, null, scene); } catch { threw = true; }
  check('also when three gives up', threw && cast.material === proxy);
}
// ---- in the shadow pass every kind of mesh has a depth material of its own (src/core/shadow-proxy.js): three does not look programs up again ----
{
  const { setShadowRenderer, proxyCaster } = await import('../src/core/shadow-proxy.js'), before = mesh(std(), { n: 2 });
  let seen = null; const list = {}, r = { shadowMap: { render() { seen = Object.fromEntries(Object.entries(list).map(([k, o]) => [k, o.customDepthMaterial])); } } };
  setShadowRenderer(r);
  const own = new THREE.MeshDepthMaterial(), colour = mesh(std(), { n: 2 }); colour.setColorAt(0, new THREE.Color());
  Object.assign(list, { plain: mesh(std()), n1: mesh(std(), { n: 2 }), n2: mesh(std({ map }), { n: 3 }), colour, batch: mesh(std(), { batched: true }), cut: mesh(std({ map, alphaTest: 0.4 }), { n: 2 }), own: mesh(std(), { n: 2 }), before });
  list.own.customDepthMaterial = own;
  check('outside the pass nothing is set', ['plain', 'n1', 'batch', 'cut'].every((k) => list[k].customDepthMaterial === undefined) && list.own.customDepthMaterial === own && proxyCaster(list.n1, { instanced: true }));
  r.shadowMap.render();
  check('instanced casters share one, batched ones another', seen.n1?.isMeshDepthMaterial && seen.n1 === seen.n2 && seen.batch?.isMeshDepthMaterial && seen.batch !== seen.n1);
  check('instance colours (another program) have their own', seen.colour?.isMeshDepthMaterial && seen.colour !== seen.n1);
  check('plain meshes and cut-outs stay with three, a material set by hand stays', seen.plain === undefined && seen.cut === undefined && seen.own === own && seen.before === undefined);
  check('and after the pass nothing is set again', list.n1.customDepthMaterial === undefined && list.batch.customDepthMaterial === undefined);
}
{   // a card that never says that a program is ready
  const t0 = performance.now(), nothing = await inTime(new Promise(() => {}), 40), waited = performance.now() - t0, there = await inTime(Promise.resolve('linked'), 1e6);
  check('what waits for programs waits a while at most', nothing === undefined && waited > 30 && waited < 2000 && there === 'linked', waited);
  const real = globalThis.setTimeout; let ms = 0; globalThis.setTimeout = (f, t) => { ms = t; return real(f, 0); }; await inTime(new Promise(() => {})); globalThis.setTimeout = real; check('half a minute, if nobody says otherwise', ms === 30000, ms);
  check('an error stays one', await inTime(Promise.reject(new Error('lost')), 1e6).then(() => false, (e) => e.message === 'lost'));
  const text = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  check('the full aircraft, the marks of free flight and the tanker too', /compileAircraftViews\(up\.rig, \(\) => inTime\(compileAll\(/.test(text('app/main.js')) && /compile: \(obj\) => inTime\(renderer\.compileAsync\(/.test(text('app/main.js')) && /warm\(\(mesh\) => inTime\(renderer\.compileAsync\(/.test(text('app/main.js')) && /inTime\(compileAll\(renderer, object, camera, scene\)\), done\)/.test(text('refuel/kc135-rig.js')));
  // (how long: until then the simple aircraft flies and nothing stands still, so on a slow card a short limit would make the first draw wait for the rest)
  const app = text('app/main.js');
  check('the full aircraft has five minutes, and comes after an error too', /inTime\(compileAll\(renderer, up\.rig\.object, camera, scene\), 300000\)\)\s*\.then\(\(\) => state\.world\?\.warm\?\.\(up\.rig\.object\)\)\.catch\(\(\) => \{\}\)\.then\(\(\) => \{ up\.compiled = true;/.test(app));
  check('its inner glass too, and both are waited for', /inTime\(renderer\.compileAsync\(mesh, camera, scene\), 300000\)/.test(app) && /return glass \? Promise\.all\(\[all, glass\]\) : all;/.test(app));
  check('a mission starts after half a minute, linked or not', /compile: \(o\) => inTime\(compileInScene\(o\)\), quality,/.test(app));
  check('the marks have the usual half minute', /compile: \(obj\) => inTime\(renderer\.compileAsync\(obj, camera, scene\)\),/.test(app));
  check('an error does not stop the tanker\'s row', /p\.then\(next, next\)/.test(text('refuel/kc135-rig.js')));
  check('programs that are ready are used beside the flight, once a second', /ctx\.playable && queue && \(sweepIn -= dt\) <= 0\) \{[^}]*sweepIn = 1;\s*queue\.sweep\(\);/.test(text('world-sf/index.js')));
  check('all that comes in flight waits so', /inTime\(compileAll\(renderer, obj, camera, scene\)\)\.then\(\(\) => queue\.warm\(obj, soon\)\)/.test(readFileSync(new URL('../src/world-sf/index.js', import.meta.url), 'utf8')));
}
// ---- both programs of a see-through material with two sides are waited for (three's own compileAsync asks for the last one alone) ----
{
  const program = (n) => ({ program: {}, n, isReady() { return --this.n < 0; } }), back = program(3), front = program(0), given = program(1e9), other = program(1e9);
  const glass = std(), elsewhere = std(), of = new Map([[glass, { programs: new Map([['back', back], ['front', front], ['given', given]]), currentProgram: front }], [elsewhere, { programs: new Map([['other', other]]) }]]);
  const r = { info: { programs: [other, back, front, given] }, properties: { get: (m) => of.get(m) || {} }, compileAsync(obj) { setTimeout(() => { given.program = undefined; }, 15); return Promise.resolve(obj); } }, all = group(mesh(glass), mesh([glass, std()]));
  const got = await Promise.race([compileSeen(r, all, null, new THREE.Scene()), new Promise((go) => setTimeout(go, 5000, 'late'))]);
  check('every side is linked before the first draw, and one that was given back holds nobody up', got === all && back.n < 0, String(back.n));
  check('the program of something else is not waited for', got === all && other.n === 1e9, String(other.n));
  let n = 0; const caster = mesh(std()); caster.castShadow = true;      // (the depth materials are everybody's: three's own wait)
  const s = { ...r, isWebGLRenderer: true, shadowMap: { enabled: true }, getRenderTarget: () => null, setRenderTarget() {}, properties: { get: () => ({ programs: new Map([['other', other]]) }) }, compileAsync: async () => { n++; } };
  check('nor somebody else\'s shadow', await Promise.race([compileShadows(s, group(caster), null, new THREE.Scene()).then(() => 'there'), new Promise((go) => setTimeout(go, 2000, 'late'))]) === 'there' && n === 1);
}
process.exit(failed ? 1 : 0);
