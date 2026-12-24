// The first real draw of things that are about to show (src/core/first-draw.js): a few a frame, into a picture of its own, with the scene's lights
// and nothing else in it, and everything it turns over is back at once.
//   node tests/first-draw.test.mjs
import fs from 'node:fs';
import * as THREE from 'three';
import { createFirstDraw, drawnParts, firstDrawPlace } from '../src/core/first-draw.js';
import { classifyDevice, preferReversedDepth } from '../src/core/gpu-device.js';
import { switchedOff } from '../src/core/switches.js';
import { createFramePacer } from '../src/app/frame-pacing.js';
import { setShadowRenderer } from '../src/core/shadow-proxy.js';
import { batchRigParts } from '../src/core/rig-draw-batch.js';

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `: ${info}` : ''}`); };

function setup({ samples = 4, target = true, canvas = false, slow = () => 0 } = {}) {
  const props = new WeakMap(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 1, 1000), pictures = [], disposed = [];
  let lost = false, clock = 0, frames = 0, bound = null;
  const like = new THREE.WebGLRenderTarget(1920, 1080, { samples, depthTexture: new THREE.DepthTexture(1920, 1080, THREE.FloatType) });
  like.texture.colorSpace = THREE.SRGBColorSpace; like.texture.internalFormat = 'RGBA8'; like.isXRRenderTarget = true; like.resolveDepthBuffer = false;
  const renderer = {
    isWebGLRenderer: true, info: { autoReset: true }, shadowMap: { autoUpdate: true, needsUpdate: true },
    getContext: () => ({ isContextLost: () => lost }),
    properties: { get: (o) => { if (!props.has(o)) props.set(o, {}); return props.get(o); } },
    box: new THREE.Vector4(0, 0, 1280, 720), getPixelRatio: () => 1.5, getViewport(v) { return v.copy(this.box); }, setViewport(x, y, w, h) { if (x.isVector4) this.box.copy(x); else this.box.set(x, y, w, h); },
    getRenderTarget: () => bound, setRenderTarget(t) { bound = t; if (t && !t.__heard) { t.__heard = true; t.addEventListener('dispose', () => disposed.push(t)); } },
    // (as three walks it: hidden ones with all below them are left out, lights and things count by their layer)
    render(s, cam) {
      const seen = [], lights = [];
      const walk = (o) => { if (!o.visible) return; if (o.layers.test(cam.layers)) { if (o.isLight) lights.push(o.name); else if (o.geometry) seen.push(o.name + (o.frustumCulled ? '?' : '')); } o.children.forEach(walk); };
      walk(s);
      pictures.push({ frame: frames, seen, lights, into: bound, box: this.box.toArray().map((v) => v * 1.5).join(), size: bound && [bound.width, bound.height, bound.samples, bound.texture.internalFormat, bound.isXRRenderTarget, bound.depthTexture?.type], shadows: this.shadowMap.autoUpdate || this.shadowMap.needsUpdate, background: s.background });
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
  const waits = [], first = createFirstDraw(renderer, { scene, camera, like: () => (target ? like : null), canvas, frame: async () => { frames++; clock += 16; }, done: async () => { waits.push(pictures.length); frames += 3; clock += 48; }, now: () => clock });
  return { renderer, scene, camera, first, mesh, pictures, disposed, program, waits, props: (o) => props.get(o), lose: () => { lost = true; }, late: (ms) => { clock += ms; } };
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
  const s = setup(), g = new THREE.Group(), p = s.program(); s.scene.add(g); for (let i = 0; i < 40; i++) g.add(s.mesh(`m${i}`, { p }));
  await s.first.draw(g);
  const most = Math.max(...s.pictures.map((p) => p.seen.length)), perFrame = new Set(s.pictures.map((p) => p.frame)).size === s.pictures.length;
  check('all of them, a few a frame', names(s).length === 40 && most <= 8 && s.pictures.slice(0, 2).every((p) => p.seen.length <= 3) && perFrame, `${s.pictures.length} frames, at most ${most}`);
}
{
  const s = setup(), g = new THREE.Group(), p = s.program(); s.scene.add(g); for (let i = 0; i < 6; i++) g.add(s.mesh(`m${i}`, { p, bytes: 3 << 20 }));
  await s.first.draw(g); check('big ones alone', s.pictures.length === 6 && s.pictures.every((p) => p.seen.length === 1), s.pictures.map((p) => p.seen.length).join());
}
{
  const s = setup({ slow: (seen) => seen.length * 10 }), g = new THREE.Group(), p = s.program(); s.scene.add(g); for (let i = 0; i < 20; i++) g.add(s.mesh(`m${i}`, { p }));
  await s.first.draw(g); const tail = s.pictures.slice(4).map((p) => p.seen.length);
  check('slow ones one at a time, and frames left alone after one that was felt', Math.max(...tail) <= 2 && names(s).length === 20 && s.pictures.at(-1).frame > s.pictures.length, tail.join());
}
{
  // a frame that took much longer than the others: the next one is left alone, and then there are fewer at a time. Waiting for the card is no such frame
  const s = setup(), g = new THREE.Group(), p = s.program(), q = s.program(); s.scene.add(g); for (let i = 0; i < 40; i++) g.add(s.mesh(`m${i}`, { p })); g.add(s.mesh('new', { p: q })); for (let i = 0; i < 10; i++) g.add(s.mesh(`n${i}`, { p }));
  let felt = 0; const { render } = s.renderer; s.renderer.render = function (scene, cam) { render.call(this, scene, cam); if (s.pictures.length === 6) { felt = s.pictures[5].seen.length; s.late(40); } };
  await s.first.draw(g); const at = s.pictures.map((x) => x.frame), len = s.pictures.map((x) => x.seen.length), k = s.pictures.findIndex((x) => x.seen.includes('new'));
  check('after a frame that was felt one is left alone, and fewer follow', at[6] - at[5] === 2 && at[5] - at[4] === 1 && len[6] <= (felt >> 1) + 1 && names(s).length === 51, `${len} in frames ${at}`);
  check('the parts before a new program are a picture of their own', len[k] === 1 && s.waits.includes(k + 1), `${len[k]}`);
  check('waiting for the card is not taken for a frame that was felt', at[k + 1] - at[k] === 3 && len[k + 1] >= len[k - 2] - 1 && at[k + 2] - at[k + 1] === 1, `${at.slice(k - 2, k + 3)} ${len.slice(k - 2, k + 3)}`);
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
  // the first use of a program is what takes long at the driver: one such program a picture, and nothing more until the card is through with it
  const s = setup(), g = new THREE.Group(), p = [s.program(), s.program(), s.program()]; s.scene.add(g); for (let i = 0; i < 30; i++) g.add(s.mesh(`${'abc'[i % 3]}${i}`, { p: p[i % 3] }));
  await s.first.draw(g); const had = new Set(), news = s.pictures.map((x) => { const n = new Set(x.seen.map((o) => o[0]).filter((c) => !had.has(c))); for (const c of n) had.add(c); return n.size ? (x.seen.length === 1 ? 1 : 9) : 0; });
  const at = news.flatMap((n, i) => (n ? [i + 1] : []));
  check('one new program a picture, alone in it, and the card is waited for after each', at.length === 3 && !news.includes(9) && s.waits.join() === at.join() && names(s).length === 30, `${news.join('')}, waited after ${s.waits}`);
  const again = s.mesh('again', { p: p[0] }); g.add(again); await s.first.draw(g); check('a program that was used is not waited for again', s.waits.length === 3 && names(s).at(-1) === 'again');
}
{
  // an aircraft as it is, with its moving parts joined: the parts are drawn by nobody, the common draw with everything in it though it is hidden
  const s = setup(), rig = new THREE.Group(), leg = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  Object.assign(s.renderer, { extensions: { has: () => true } }); s.renderer.info.render = { frame: 0 }; setShadowRenderer(s.renderer);
  rig.visible = false; leg.visible = false; s.scene.add(rig); rig.add(leg);
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1 + i), steel); m.name = `flap${i}`; (i < 3 ? leg : rig).add(m); }
  const lone = s.mesh('body'); rig.add(lone); s.scene.updateMatrixWorld(true);
  const [batch] = batchRigParts(rig, s.renderer, ''); batch.name = 'joined'; s.renderer.properties.get(steel).currentProgram = s.program();
  for (let i = 0; i < 5; i++) batch.setVisibleAt(i, i === 4);
  batch._instanceInfo.push({ visible: false, active: false, geometryIndex: 0 });   // (one that was taken out: three refuses to be asked about it)
  batch.perObjectFrustumCulled = true; let within = 0, culled = 0; const { render } = s.renderer; s.renderer.render = function (scene, cam) { if (batch.layers.test(cam.layers)) { culled += batch.perObjectFrustumCulled; for (let i = 0; i < 5; i++) within += batch.getVisibleAt(i); } return render.call(this, scene, cam); };
  await s.first.draw(rig);
  check('the parts of a common draw are left to it', batch.settled().length === 5 && names(s).sort().join() === 'body,joined', names(s).join());
  check('and it is drawn with all of them, hidden as they are, wherever the camera looks', within === 5 && culled === 0 && batch.perObjectFrustumCulled && batch._instanceInfo[5].visible === false && [0, 1, 2, 3, 4].map((i) => batch.getVisibleAt(i)).join() === 'false,false,false,false,true', within);
  setShadowRenderer(null);
}
{
  // a display asks to be drawn as long as somebody sees it (avionics/index.js): this is nobody
  const s = setup(), g = new THREE.Group(); let told = 0, other = 0; s.scene.add(g); const a = s.mesh('screen'), b = s.mesh('other'), hook = () => { told++; }; hook.watches = {}; a.onBeforeRender = hook; b.onBeforeRender = () => { other++; }; g.add(a, b);
  const { render } = s.renderer; s.renderer.render = function (scene, cam) { for (const o of [a, b]) if (o.layers.test(cam.layers)) o.onBeforeRender(); return render.call(this, scene, cam); };
  let busy = null; await s.first.draw(g, () => { busy = s.first.busy; return true; });
  check('displays do not take it for a look at them', told === 0 && other === 1 && a.onBeforeRender === hook, `${told} ${other}`);
  check('it says when it is at it', busy === true && s.first.busy === false);
}
{
  // what it turns over, seen from inside: the counters of the frame go on, the target of before is bound again, nothing is worked out twice
  const s = setup(), g = new THREE.Group(), own = new THREE.WebGLRenderTarget(8, 8); s.scene.add(g); g.add(s.mesh('m')); s.renderer.setRenderTarget(own); own.__heard = true;
  let inside = null; const { render } = s.renderer; s.renderer.render = function (scene, cam) { inside = [this.info.autoReset, scene.matrixWorldAutoUpdate, s.props(this.getRenderTarget()).__useRenderToTexture]; return render.call(this, scene, cam); };
  let depth = 0; const { setRenderTarget } = s.renderer; s.renderer.setRenderTarget = function (t) { if (t?.depthTexture && !t.__seen) { t.__seen = true; t.depthTexture.addEventListener('dispose', () => depth++); } setRenderTarget.call(this, t); };
  await s.first.draw(g);
  check('the counters are not reset, the matrices not worked out again, antialiased as the frame is', inside?.join() === 'false,false,false', inside?.join());
  check('the target of before is bound again, and the depth picture is given back', s.renderer.getRenderTarget() === own && depth === 1, depth);
}
{
  const s = setup({ target: false }), g = new THREE.Group(); s.scene.add(g); g.add(s.mesh('m'));
  await s.first.draw(g); check('without a target of the frame\'s own: nothing', s.pictures.length === 0);
}
{
  // where the frame goes into the canvas: only in the game's own frame, right before it is drawn (it begins by clearing the canvas), one picture a frame
  const s = setup({ target: false, canvas: true }), g = new THREE.Group(), p = s.program(), q = s.program(); s.scene.add(g); for (let i = 0; i < 12; i++) g.add(s.mesh(`m${i}`, { p })); g.add(s.mesh('new', { p: q }));
  const settle = async () => { for (let i = 0; i < 20; i++) await null; }, before = s.renderer.box.toArray().join(); let over = false, per = [], inFrame = false, out = 0;
  const { render } = s.renderer; s.renderer.render = function (scene, cam) { if (!inFrame) out++; return render.call(this, scene, cam); };
  s.first.draw(g).then(() => { over = true; }); await settle();
  check('canvas: nothing without a frame of the game', s.pictures.length === 0 && s.first.busy && !over);
  for (let i = 0; i < 30 && !over; i++) { const n = s.pictures.length; inFrame = true; s.first.beforeFrame(); inFrame = false; per.push(s.pictures.length - n); await settle(); }
  check('canvas: all of them, one picture a frame, always inside the frame', over && !s.first.busy && names(s).length === 13 && Math.max(...per) === 1 && out === 0, `${per} ${out}`);
  check('canvas: into four by four of its pixels, and its size is back', s.pictures.every((x) => x.into === null && x.box === '0,0,4,4') && s.renderer.box.toArray().join() === before, s.pictures[0]?.box);
  check('canvas: the card is waited for after each new program, the last one too: it would be felt in the frame that shows it all', s.waits.length === 2, s.waits.join());
  check('canvas: two frames before the next step is asked for are one picture', await (async () => { const h = new THREE.Group(); s.scene.add(h); for (let i = 0; i < 9; i++) h.add(s.mesh(`t${i}`, { p })); const n = s.pictures.length, end = s.first.draw(h); await settle(); const asked = s.first.waits; inFrame = true; s.first.beforeFrame(); const then = s.first.waits; s.first.beforeFrame(); const m = s.pictures.length; for (let i = 0; i < 20; i++) { await settle(); s.first.beforeFrame(); } inFrame = false; await end; return asked && !then && m === n + 1 && !s.first.waits; })());
  s.first.beforeFrame(); check('canvas: a frame with nothing waiting is left alone', names(s).length === 22);
  const h = new THREE.Group(); let wanted = true; s.scene.add(h); for (let i = 0; i < 9; i++) h.add(s.mesh(`h${i}`, { p })); const end = s.first.draw(h, () => wanted); await settle(); inFrame = true; s.first.beforeFrame(); await settle(); wanted = false; s.first.beforeFrame(); await end;
  check('canvas: stops when it is no longer wanted', names(s).length < 25 && !s.first.busy);
  const bad = s.mesh('bad', { p }); h.add(bad); s.renderer.render = () => { throw new Error('no'); }; const warn = console.warn; let said = 0; console.warn = () => { said++; }; const w = s.first.draw(h); await settle(); s.first.beforeFrame(); await w; console.warn = warn;
  check('canvas: an error stays here, the game\'s frame goes on', said === 1 && s.renderer.box.toArray().join() === before && !s.first.busy);
}
{
  // Metal makes one pipeline for a program with one layout of vertices and one blending, and all of it at the first draw: eight in one picture stood still for eight.
  const kinds = async (canvas, change, n = 8, read = null) => {
    const s = setup({ target: !canvas, canvas }), g = new THREE.Group(), p = s.program(); s.scene.add(g); if (read) p.getAttributes = () => Object.fromEntries(read.map((k) => [k, {}]));
    for (let i = 0; i < 2 * n; i++) { const m = s.mesh(`${i % n}:${i}`, { p }); change(m, i % n); g.add(m); }   // (each kind twice: the second one is nothing new)
    let over = false; const end = s.first.draw(g).then(() => { over = true; }); for (let i = 0; canvas && i < 200 && !over; i++) { s.first.beforeFrame(); for (let k = 0; k < 20; k++) await null; } await end;
    const had = new Set(), mixed = s.pictures.filter((x) => { const news = new Set(x.seen.map((o) => o.split(':')[0]).filter((c) => !had.has(c))); for (const c of news) had.add(c); return news.size > 0 && x.seen.length > 1; }).length;
    return { all: names(s).length === 2 * n, kinds: s.first.stats.kinds, mixed, waits: s.waits.length, pictures: s.pictures.length };
  };
  const more = (m, i) => { for (let k = 0; k < i; k++) m.geometry.setAttribute(`a${k}`, new THREE.BufferAttribute(new Float32Array(3), 3)); }, show = (r) => JSON.stringify(r);
  let r = await kinds(true, more); check('canvas: one program with eight layouts is eight first uses, each alone and waited for', r.all && r.kinds === 8 && r.mixed === 0 && r.waits === 8, show(r));
  r = await kinds(false, more); check('into a picture (Direct3D, Macs with an M chip): by the program alone, as it was measured', r.all && r.kinds === 1 && r.waits === 1, show(r));
  r = await kinds(true, more, 8, ['position', 'a0']); check('canvas: what the program does not read makes no other layout', r.all && r.kinds === 2, show(r));
  r = await kinds(true, (m, i) => { Object.assign(m.material, [{}, { transparent: true }, { blending: THREE.AdditiveBlending }, { transparent: true, premultipliedAlpha: true }, { colorWrite: false }, { alphaToCoverage: true }, { side: THREE.DoubleSide }, { depthWrite: false, polygonOffset: true }][i]); });
  check('canvas: blending counts, the side and the depth do not', r.all && r.kinds === 6, show(r));
  r = await kinds(true, (m, i) => { const pack = new THREE.InterleavedBuffer(new Float32Array(32), i === 2 ? 8 : 4), at = (x) => m.geometry.setAttribute('uv', x); if (i < 3) at(new THREE.InterleavedBufferAttribute(pack, 2, i === 1 ? 2 : 0)); if (i === 3) at(new THREE.BufferAttribute(new Uint16Array(8), 2, true)); if (i === 4) at(new THREE.BufferAttribute(new Uint16Array(8), 2)); if (i === 5) at(new THREE.BufferAttribute(new Float32Array(8), 2)); }, 6);
  check('canvas: so do the place in a shared buffer, its step, the kind of number', r.all && r.kinds === 6, show(r));
  const order = (m, i) => { const g = m.geometry, names = ['normal', 'uv']; for (const k of i ? names.reverse() : names) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(6), k === 'uv' ? 2 : 3)); };
  r = await kinds(true, order, 2); check('canvas: the order they were added in does not', r.all && r.kinds === 1, show(r));
}
{
  const s = setup(), g = new THREE.Group(); s.scene.add(g); g.add(s.mesh('m')); const { render } = s.renderer; s.renderer.render = () => { throw new Error('no'); };
  const warn = console.warn; console.warn = () => {}; await s.first.draw(g); console.warn = warn; s.renderer.render = render;
  check('a draw that fails leaves nothing turned over and holds nobody up', s.scene.background !== null && s.renderer.getRenderTarget() === null && g.children[0].layers.mask === 1 && s.disposed.length === 1);
}
{
  // what a measurement reads: every picture with its name, its time on the page and how long the card was at it
  for (const canvas of [false, true]) {
    const s = setup({ target: !canvas, canvas, slow: () => 2 }), g = new THREE.Group(), p = s.program(), q = s.program(); s.scene.add(g); g.add(s.mesh('one', { p }), s.mesh('two', { p }), s.mesh('three', { p: q }));
    let over = false; const end = s.first.draw(g).then(() => { over = true; }); for (let i = 0; canvas && i < 40 && !over; i++) { s.first.beforeFrame(); for (let k = 0; k < 20; k++) await null; } await end;
    const { log, parts, frames } = s.first.stats; check(`${canvas ? 'canvas' : 'target'}: what it did can be read`, parts === 3 && frames === 3 && log.map((e) => `${e.name} ${e.parts} ${e.first} ${e.ms} ${e.wait}`).join() === `one 1 true 2 48,two 1 false 2 null,three 1 true 2 ${canvas ? 48 : null}`, JSON.stringify(log));
  }
}
{
  const s = setup(), g = new THREE.Group(), p = s.program(); s.scene.add(g); for (let i = 0; i < 450; i++) g.add(s.mesh(`m${i}`, { p, bytes: 3 << 20 })); await s.first.draw(g); check('the record ends somewhere', s.first.stats.log.length === 400 && s.first.stats.parts === 450, s.first.stats.log.length);
}
const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
{
  // which device draws first where, by address: the two statements of main.js themselves, with the devices as they call themselves
  const text = main.match(/const firstPlace = [\s\S]*?\nconst firstDraw = [^\n]*\n/)?.[0] ?? '', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/', WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', IOS = '605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', BLINK = '537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
  const devices = {
    'Windows, Intel': { ua: WIN, gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)' },
    'Windows, no card': { ua: WIN, gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)' },
    'Windows, Firefox': { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0', gpu: 'ANGLE (AMD, Radeon R9 200 Series Direct3D11 vs_5_0 ps_5_0)' },
    'Mac, Intel, Chrome': { ua: `${MAC}${BLINK}`, gpu: 'ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)' },
    'Mac, Intel, Safari': { ua: `${MAC}605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`, gpu: 'Apple GPU' },
    'Mac, Intel, Firefox': { ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0', gpu: 'Intel(R) UHD Graphics 630, or similar' },
    'Mac, M4, Chrome': { ua: `${MAC}${BLINK}`, gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)' },
    'Mac, no card': { ua: `${MAC}${BLINK}`, gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)' },
    iPhone: { ua: `Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/${IOS}`, platform: 'iPhone', maxTouchPoints: 5, gpu: 'Apple GPU' },
    iPad: { ua: `${MAC}605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`, platform: 'MacIntel', maxTouchPoints: 5, screenW: 810, screenH: 1080, gpu: 'Apple GPU' },
    Android: { ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', maxTouchPoints: 5, gpu: 'Mali-G715' },
    'Android, Firefox': { ua: 'Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0', maxTouchPoints: 5, gpu: 'Mali-G715, or similar' },
    Linux: { ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', gpu: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)' },
    ChromeOS: { ua: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', gpu: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL ES 3.2)' },
  };
  const where = (d, search, node = false) => {
    const params = new URLSearchParams(search), deep = params.get('depth') === 'rz' || (params.get('depth') !== 'log' && preferReversedDepth(d)), target = {}, waits = [];
    const made = new Function('backend', 'depthTarget', 'params', 'switchedOff', 'detectDevice', 'firstDrawPlace', 'createFirstDraw', 'renderer', 'scene', 'camera', 'nextFrame', 'cardDone', 'CARD_WAIT', `${text}; return firstDraw;`)(
      { isNode: node }, deep ? { target } : null, params, (n, x) => switchedOff(n, x, { search }), () => d, firstDrawPlace, (r, o) => o, {}, {}, {}, () => {}, (ms) => { waits.push(ms); }, 700);
    if (made) { made.done(); if (made.canvas !== !deep || (made.like() === target) !== deep || waits[0] !== (deep ? 700 : 2000)) return 'WRONG'; }
    return made ? (made.canvas ? 'canvas' : 'target') : '-';
  };
  const by = ['', '?first=rz', '?first=0', '?first=1', '?off=first', '?depth=rz', '?depth=rz&first=rz', '?depth=log', '?cast=0&steps=0'], C = 'canvas', T = 'target', N = '-';
  const want = {
    'Windows, Intel': [T, T, N, T, N, T, T, N, T], 'Mac, Intel, Safari': [T, T, N, T, N, T, T, N, T], 'Mac, M4, Chrome': [T, T, N, T, N, T, T, C, T],
    'Mac, Intel, Chrome': [C, N, N, C, N, T, T, C, C], iPhone: [C, N, N, C, N, T, T, C, C], iPad: [C, N, N, C, N, T, T, C, C], Android: [C, N, N, C, N, T, T, C, C],
  }, none = [N, N, N, C, N, T, T, N, N];
  for (const [name, d] of Object.entries(devices)) { const got = by.map((a) => where(classifyDevice(d), a)); check(`where it draws: ${name}`, got.join() === (want[name] || none).join(), got.join(' ')); }
  check('where it draws: nowhere on the node path', by.every((a) => where(classifyDevice(devices.iPhone), a, true) === '-'));
}
{
  // a mission card is drawn five times a second, the ground under the map never: the parts do not wait for that (the frame's own statement, the real pacer)
  const wish = main.match(/pacer\.decide\(ts, mode, (\{[^}]*\})\);/)?.[1] ?? '{}', ask = new Function('firstDraw', 'state', 't0', 'lastInteraction', 'PACE', `return ${wish};`), took = {}, rate = {};
  for (const mode of ['flight', 'overlay', 'map', 'mapPaused', 'covered', 'hidden']) {
    const s = setup({ target: false, canvas: true }), g = new THREE.Group(), p = Array.from({ length: 15 }, () => s.program()), pacer = createFramePacer({ deviceClass: 'integrated' }); s.scene.add(g); for (let i = 0; i < 69; i++) g.add(s.mesh(`m${i}`, { p: p[i % 15] }));
    let over = false, n = 0, sims = 0; s.first.draw(g).then(() => { over = true; });
    for (; n < 600 && !over; n++) { const ts = 1000 + n * 16.67; pacer.raf(ts); const { sim, draw } = pacer.decide(ts, mode, ask(s.first, {}, 1e6, 0, { interactMs: 1200 })); sims += sim; if (draw) s.first.beforeFrame(); for (let i = 0; i < 20; i++) await null; }
    took[mode] = over ? Math.round(n * 16.67) : -1; rate[mode] = sims / n; if (mode === 'map' && pacer.decide(1000 + n * 16.67, mode, ask(s.first, {}, 1e6, 0, { interactMs: 1200 })).draw) took[mode] = 'still drawing';
  }
  check('under a mission card and the map it is through as soon as in flight, and then nothing more is drawn there', ['overlay', 'map', 'mapPaused', 'covered'].every((m) => took[m] > 0 && took[m] <= took.flight * 1.1) && took.hidden === -1, JSON.stringify(took));
  check('the flight under it keeps its own rate', rate.map === 1 && rate.overlay < 0.4 && rate.mapPaused < 0.4 && rate.covered < 0.4, JSON.stringify(rate));
  check('a frame drawn under the open map does not end the count of the flight\'s frames', /if \(state\.readyAt\) \{ if \(mode === 'map'\) perf\.carry\(ts\); else perf\.frame\(ts, mode, t0,/.test(main));
}
{
  // the full aircraft: no first draw before all of its pictures are on the card, two MB a frame
  const text = main.match(/const picturesUp = [^\n]*\n/)?.[0] ?? '', go = async (left, change = () => {}) => { const up = { textures: { left } }, state = { upgrade: up, halted: false }; let n = 0; await new Function('state', 'nextFrame', `${text}; return picturesUp;`)(state, async () => { n++; up.textures.left--; change(state, n); if (n > 50) throw new Error('for ever'); })(up); return n; };
  check('the pictures of the full aircraft come before it', await go(7) === 7 && await go(0) === 0 && await go(7, (s, n) => { if (n === 2) s.upgrade = null; }) === 2 && await go(7, (s, n) => { if (n === 3) s.halted = true; }) === 3
    && /warm\?\.\(up\.rig\.object\)\)\.then\(\(\) => firstDraw && picturesUp\(up\)\)\.then\(\(\) => firstDraw\?\.draw\(up\.rig\.object, /.test(main));
}
check('the game says when it is about to draw: right before it does, where an error of the frame is caught', /\n {6}firstDraw\?\.beforeFrame\(\);[^\n]*\n {6}renderer\.render\(scene, camera\);\n {6}gpu\.renderOk\(\);\n {4}\} catch/.test(main) && main.split('beforeFrame').length === 2);
check('a measurement can ask the game what was drawn unseen', /Object\.assign\(state, \{ [^}]*\bfirstDraw\b[^}]*\}\);/.test(main));
check('such a frame is not taken for the time of the scene', /mode === 'flight' && !firstDraw\?\.waits\) card\.begin\(\);/.test(main) && /pacer\.drawn\(ts, mode, t0 - state\.readyAt > 8000 && !firstDraw\?\.busy, /.test(main) && /cpu > 50 \|\| firstDraw\?\.busy\) fpsHitch = true/.test(main));
const files = (dir) => fs.readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}${e.name}/`) : e.name.endsWith('.js') ? [dir + e.name] : []));
const keeps = files('../src/').filter((f) => /\.autoClear(Color|Depth|Stencil)?\b\s*=(?!=)|\bautoClear\w*: false/.test(fs.readFileSync(new URL(f, import.meta.url), 'utf8'))); check('and nobody turns the clearing off (but the node path)', keeps.join() === '../src/world-sf/node/shadows.js', keeps.join());
check('a cockpit that comes in flight is, too, before it is seen', /warm: \(\) => \(looking\(\) \? Promise\.resolve\(state\.world\?\.warm\?\.\(cockpitScene, 'now'\)\)\.then\(\(\) => firstDraw\?\.draw\(cockpitScene, /.test(main));
check('and one nobody has looked into, once the first seconds are over', /compileInScene\(cockpitScene\)\.catch\(\(\) => \{\}\)\.then\(\(\) => drawAhead\(rig, cockpitScene, true\)\)/.test(main) && /readyAt < 3000 \|\| state\.upgrade \|\| state\.deckStrips\?\.left/.test(main));
check('and the outside of an aircraft whose flight began in the cockpit', /else if \(cameraRig\.view === 'cockpit'\) drawAhead\(state\.rig, state\.rig\.object, false\);/.test(main));
{
  // drawAhead itself, out of main.js: what is drawn when, with the player looking somewhere else meanwhile
  const text = main.match(/async function drawAhead\([\s\S]*?\n}\n/)?.[0] ?? '';
  const flight = async (view, inside, { later = () => {}, budget = 1700 } = {}) => {
    const rig = { object: 'outside' }, state = { rig, halted: false, readyAt: 0, upgrade: null, deckStrips: null, world: { warm: async (o, soon) => { got.push(`warm ${o} ${soon}`); } } }, cameraRig = { view }, got = []; let at = 0;
    const sleep = async (ms) => { at += ms; if (at >= 1000) state.readyAt ||= 1000; later(at, state, cameraRig); };
    const run = new Function('quality', 'state', 'cameraRig', 'firstDraw', 'performance', 'sleep', `${text}; return drawAhead;`)({ gpuBudgetMB: budget }, state, cameraRig, { draw: async (o, still) => { got.push(`draw ${o} ${still()} at ${at}`); } }, { now: () => at }, sleep);
    await run(rig, inside ? 'cockpit' : 'outside', inside); return got.join(', ');
  };
  const a = await flight('cockpit', false), b = await flight('exterior', true);
  check('three seconds after the start, pictures first', a === 'warm outside true, draw outside true at 4000' && b === 'warm cockpit true, draw cockpit true at 4000', `${a} | ${b}`);
  const small = await flight('cockpit', false, { budget: 900 }), tablet = await flight('cockpit', false, { budget: 1400 }); check('nothing ahead of time where the card has little memory', small === '' && tablet === '', `${small}${tablet}`);
  const c = await flight('cockpit', false, { later: (at, s, cam) => { if (at === 2000) cam.view = 'exterior'; } }), d = await flight('cockpit', false, { later: (at, s) => { if (at === 2000) s.rig = {}; } });
  check('not when the player has looked meanwhile, or flies another aircraft', c === '' && d === '', `${c} | ${d}`);
}
process.exit(failed ? 1 : 0);
