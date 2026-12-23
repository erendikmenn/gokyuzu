// Depth programs linked ahead (src/core/shadow-programs.js): one stand-in per kind of caster, seen with the material
// the shadow pass would use, and compiled the way that pass draws (render target, the scene's lights, no fog).
import * as THREE from 'three';
import { compileShadows, depthStandIns } from '../src/core/shadow-programs.js';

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
  const own = mesh(std()); own.customDepthMaterial = new THREE.MeshDepthMaterial();
  check('no shadow, or a depth material of its own: nothing', depthStandIns(group(mesh(std(), { cast: false }), own)).length === 0);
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
process.exit(failed ? 1 : 0);
