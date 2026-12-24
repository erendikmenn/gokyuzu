// The first real draw of things that are about to show (src/core/first-draw.js): a few a frame, into a picture of its own, with the scene's lights
// and nothing else in it, and everything it turns over is back at once.
//   node tests/first-draw.test.mjs
import fs from 'node:fs';
import * as THREE from 'three';
import { createFirstDraw, drawnParts } from '../src/core/first-draw.js';

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `: ${info}` : ''}`); };

function setup({ samples = 4, target = true, slow = () => 0 } = {}) {
  const props = new WeakMap(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 1, 1000), pictures = [], disposed = [];
  let lost = false, clock = 0, frames = 0, bound = null;
  const like = new THREE.WebGLRenderTarget(1920, 1080, { samples, depthTexture: new THREE.DepthTexture(1920, 1080, THREE.FloatType) });
  like.texture.colorSpace = THREE.SRGBColorSpace; like.texture.internalFormat = 'RGBA8'; like.isXRRenderTarget = true; like.resolveDepthBuffer = false;
  const renderer = {
    isWebGLRenderer: true, info: { autoReset: true }, shadowMap: { autoUpdate: true, needsUpdate: true },
    getContext: () => ({ isContextLost: () => lost }),
    properties: { get: (o) => { if (!props.has(o)) props.set(o, {}); return props.get(o); } },
    getRenderTarget: () => bound, setRenderTarget(t) { bound = t; if (t && !t.__heard) { t.__heard = true; t.addEventListener('dispose', () => disposed.push(t)); } },
    // (as three walks it: hidden ones with all below them are left out, lights and things count by their layer)
    render(s, cam) {
      const seen = [], lights = [];
      const walk = (o) => { if (!o.visible) return; if (o.layers.test(cam.layers)) { if (o.isLight) lights.push(o.name); else if (o.geometry) seen.push(o.name + (o.frustumCulled ? '?' : '')); } o.children.forEach(walk); };
      walk(s);
      pictures.push({ frame: frames, seen, lights, into: bound, size: bound && [bound.width, bound.height, bound.samples, bound.texture.internalFormat, bound.isXRRenderTarget, bound.depthTexture?.type], shadows: this.shadowMap.autoUpdate || this.shadowMap.needsUpdate, background: s.background });
      clock += slow(seen);
    },
  };
  const program = (ready = true) => ({ isReady: () => ready });
  const mesh = (name, { bytes = 1200, material = new THREE.MeshStandardMaterial(), p = program() } = {}) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes / 4), 3));
    if (p) renderer.properties.get(material).currentProgram = p;
    const m = new THREE.Mesh(g, material); m.name = name; return m;
  };
  const sun = new THREE.DirectionalLight(); sun.name = 'sun'; scene.add(sun); scene.background = new THREE.Color(1, 0, 0);
  const first = createFirstDraw(renderer, { scene, camera, like: () => (target ? like : null), frame: async () => { frames++; clock += 16; }, now: () => clock });
  return { renderer, scene, camera, first, mesh, pictures, disposed, program, lose: () => { lost = true; } };
}
const names = (s) => s.pictures.flatMap((p) => p.seen);

{
  const s = setup(), rig = new THREE.Group(), hidden = new THREE.Group(), lamp = new THREE.PointLight(); lamp.name = 'own lamp';
  rig.visible = false; hidden.visible = false; s.scene.add(rig); rig.add(s.mesh('body'), hidden, lamp); hidden.add(s.mesh('cockpit'));
  const shade = s.mesh('shadow only'); shade.userData.shadowProxy = true; const part = s.mesh('in a batch'); part.layers.mask = 0; rig.add(shade, part);
  const before = JSON.stringify([rig.visible, hidden.visible, rig.children.map((o) => [o.layers.mask, o.visible, o.frustumCulled]), s.scene.children.map((o) => o.layers.mask)]);
  await s.first.draw(rig);
  check('hidden parts are drawn too, without shadow-only ones and those a common draw shows', names(s).sort().join() === 'body,cockpit', names(s).join());
  check('with the lights the frame has, not those of a hidden aircraft', s.pictures.every((p) => p.lights.join() === 'sun'), s.pictures.map((p) => p.lights.join('+')).join(' | '));
  check('into four by four pixels of the frame\'s own kind', s.pictures.every((p) => p.size.join() === [4, 4, 4, 'RGBA8', true, THREE.FloatType].join()), s.pictures[0]?.size.join());
  check('no shadow map, no background', s.pictures.every((p) => !p.shadows && p.background === null));
  check('everything is as it was', before === JSON.stringify([rig.visible, hidden.visible, rig.children.map((o) => [o.layers.mask, o.visible, o.frustumCulled]), s.scene.children.map((o) => o.layers.mask)])
    && s.scene.background !== null && s.scene.matrixWorldAutoUpdate && s.renderer.info.autoReset && s.renderer.shadowMap.autoUpdate && s.renderer.shadowMap.needsUpdate && s.renderer.getRenderTarget() === null);
  check('the little picture is given back', s.disposed.length === 1);
  const n = s.pictures.length; await s.first.draw(rig); check('nothing twice', s.pictures.length === n);
  const again = s.mesh('body'); again.geometry = rig.children[0].geometry; rig.add(again); await s.first.draw(rig); check('the same shape with another material is another first draw', s.pictures.length === n + 1);
}
{
  const s = setup(), g = new THREE.Group(); s.scene.add(g); for (let i = 0; i < 40; i++) g.add(s.mesh(`m${i}`));
  await s.first.draw(g);
  const most = Math.max(...s.pictures.map((p) => p.seen.length)), perFrame = new Set(s.pictures.map((p) => p.frame)).size === s.pictures.length;
  check('all of them, a few a frame', names(s).length === 40 && most <= 8 && perFrame, `${s.pictures.length} frames, at most ${most}`);
}
{
  const s = setup(), g = new THREE.Group(); s.scene.add(g); for (let i = 0; i < 6; i++) g.add(s.mesh(`m${i}`, { bytes: 3 << 20 }));
  await s.first.draw(g); check('big ones alone', s.pictures.every((p) => p.seen.length === 1), s.pictures.map((p) => p.seen.length).join());
}
{
  const s = setup({ slow: (seen) => seen.length * 10 }), g = new THREE.Group(); s.scene.add(g); for (let i = 0; i < 20; i++) g.add(s.mesh(`m${i}`));
  await s.first.draw(g); const tail = s.pictures.slice(3).map((p) => p.seen.length);
  check('slow ones one at a time, and frames left alone after one that was felt', Math.max(...tail) <= 2 && names(s).length === 20 && s.pictures.at(-1).frame > s.pictures.length, tail.join());
}
{
  const s = setup(), g = new THREE.Group(); s.scene.add(g); g.add(s.mesh('linking', { p: s.program(false) }), s.mesh('never compiled', { p: null }), s.mesh('ready'));
  await s.first.draw(g); check('what is not linked is left alone (a draw would wait for the link)', names(s).join() === 'ready', names(s).join());
}
{
  const s = setup(), g = new THREE.Group(); s.scene.add(g); for (let i = 0; i < 40; i++) g.add(s.mesh(`m${i}`));
  let left = 3; await s.first.draw(g, () => left-- > 0); check('stops when it is no longer wanted', s.pictures.length <= 3 && s.disposed.length === 1, s.pictures.length);
  s.lose(); const n = s.pictures.length; await s.first.draw(g); check('nothing on a lost context', s.pictures.length === n);
}
{
  const s = setup({ target: false }), g = new THREE.Group(); s.scene.add(g); g.add(s.mesh('m'));
  await s.first.draw(g); check('without a target of the frame\'s own: nothing', s.pictures.length === 0);
}
{
  const s = setup(), g = new THREE.Group(); s.scene.add(g); g.add(s.mesh('m')); const { render } = s.renderer; s.renderer.render = () => { throw new Error('no'); };
  const warn = console.warn; console.warn = () => {}; await s.first.draw(g); console.warn = warn; s.renderer.render = render;
  check('a draw that fails leaves nothing turned over and holds nobody up', s.scene.background !== null && s.renderer.getRenderTarget() === null && g.children[0].layers.mask === 1 && s.disposed.length === 1);
}
const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
check('the full aircraft is drawn once before it takes the place of the simple one', /warm\?\.\(up\.rig\.object\)\)\.then\(\(\) => firstDraw\?\.draw\(up\.rig\.object, /.test(main));
check('a cockpit that comes in flight is, too, before it is seen', /warm: \(\) => Promise\.resolve\(state\.world\?\.warm\?\.\(cockpitScene, 'now'\)\)\.then\(\(\) => firstDraw\?\.draw\(cockpitScene, /.test(main));
check('and one nobody has looked into, once the first seconds are over', /compileInScene\(cockpitScene\)\.catch\(\(\) => \{\}\)\.then\(\(\) => drawAhead\(rig, cockpitScene, true\)\)/.test(main) && /readyAt < 3000 \|\| state\.upgrade \|\| state\.deckStrips\?\.left/.test(main));
check('and the outside of an aircraft whose flight began in the cockpit', /else if \(cameraRig\.view === 'cockpit'\) drawAhead\(state\.rig, state\.rig\.object, false\);/.test(main));
{
  // drawAhead itself, out of main.js: what is drawn when, with the player looking somewhere else meanwhile
  const text = main.match(/async function drawAhead\([\s\S]*?\n}\n/)?.[0] ?? '';
  const flight = async (view, inside, { later = () => {} } = {}) => {
    const rig = { object: 'outside' }, state = { rig, halted: false, readyAt: 0, upgrade: null, deckStrips: null, world: { warm: async (o, soon) => { got.push(`warm ${o} ${soon}`); } } }, cameraRig = { view }, got = []; let at = 0;
    const sleep = async (ms) => { at += ms; if (at >= 1000) state.readyAt ||= 1000; later(at, state, cameraRig); };
    const run = new Function('state', 'cameraRig', 'firstDraw', 'performance', 'sleep', `${text}; return drawAhead;`)(state, cameraRig, { draw: async (o, still) => { got.push(`draw ${o} ${still()} at ${at}`); } }, { now: () => at }, sleep);
    await run(rig, inside ? 'cockpit' : 'outside', inside); return got.join(', ');
  };
  const a = await flight('cockpit', false), b = await flight('exterior', true);
  check('three seconds after the start, pictures first', a === 'warm outside true, draw outside true at 4000' && b === 'warm cockpit true, draw cockpit true at 4000', `${a} | ${b}`);
  const c = await flight('cockpit', false, { later: (at, s, cam) => { if (at === 2000) cam.view = 'exterior'; } }), d = await flight('cockpit', false, { later: (at, s) => { if (at === 2000) s.rig = {}; } });
  check('not when the player has looked meanwhile, or flies another aircraft', c === '' && d === '', `${c} | ${d}`);
}
process.exit(failed ? 1 : 0);
