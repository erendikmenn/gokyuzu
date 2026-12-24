// Late objects made ready in small steps (src/world-sf/warm-queue.js): one program or a few MB of textures per tick, in the
// order they were asked for, nothing twice, nothing behind the loading screen.
//   node tests/warm-queue.test.mjs
import * as THREE from 'three';
import { createWarmQueue } from '../src/world-sf/warm-queue.js';

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `: ${info}` : ''}`); };

function setup({ playable = true, textures = true } = {}) {
  const props = new WeakMap(), log = [[]];
  let lost = false, clock = 0;
  const renderer = {
    isWebGLRenderer: true,
    getContext: () => ({ isContextLost: () => lost, LINK_STATUS: 1, getProgramParameter: (p) => !p.broken, getProgramInfoLog: () => 'log' }),
    info: { programs: [] },
    properties: { get: (o) => { if (!props.has(o)) props.set(o, {}); return props.get(o); } },
    initTexture(t) { log.at(-1).push(t.name); props.get(t).__webglTexture = {}; },
  };
  const program = (name, { ready = true, broken = false, drawn = false } = {}) => { const p = { type: 'T', name, program: { broken }, isReady: () => ready, finish() { ready = true; }, getUniforms() { log.at(-1).push(name); if (!drawn) clock += 3; } }; renderer.info.programs.push(p); return p; };
  const mesh = (p, ...maps) => {
    const m = new THREE.MeshStandardMaterial();
    ['map', 'normalMap', 'roughnessMap'].forEach((k, i) => { if (maps[i]) m[k] = maps[i]; });
    renderer.properties.get(m).currentProgram = p;
    return new THREE.Mesh(new THREE.BufferGeometry(), m);
  };
  const map = (name, size) => { const t = new THREE.Texture({ width: size, height: size }); t.name = name; t.needsUpdate = true; return t; };
  const { warm, sweep } = createWarmQueue(renderer, { active: () => playable, textures: () => textures, wait: async () => { log.push([]); }, now: () => clock });
  return { renderer, warm, sweep, log, program, mesh, map, lose: () => { lost = true; } };
}
function renderedBy(s, name) { return s.renderer.info.programs.find((p) => p.name === name); }
const steps = (log) => log.map((s) => s.join('+')).filter(Boolean).join(' | ');

{
  const s = setup(), p1 = s.program('p1'), p2 = s.program('p2'), big = s.map('big', 2048), a = s.map('a', 512), b = s.map('b', 512);
  const first = new THREE.Group(); first.add(s.mesh(p1, big, a), s.mesh(p2, b), s.mesh(p1, a));
  const second = s.mesh(p2, s.map('c', 512), a);
  await Promise.all([s.warm(first, true), s.warm(second, true)]);
  check('one program a tick, then textures within the budget of a tick, objects in order, nothing twice', steps(s.log) === 'p1 | p2 | big | a+b | c', steps(s.log));
}
{
  const s = setup({ textures: false });
  await s.warm(s.mesh(s.program('p'), s.map('t', 512)), true);
  check('short of GPU memory: programs only', steps(s.log) === 'p', steps(s.log));
  await s.warm(s.mesh(s.program('q'), s.map('u', 512)), 'now');
  check('unless the next frame needs all of them', steps(s.log) === 'p | q | u', steps(s.log));
}
{
  const s = setup();
  await s.warm(s.mesh(s.program('p'), s.map('t', 512)));
  check('not about to be drawn: programs only', steps(s.log) === 'p', steps(s.log));
}
{
  const s = setup({ playable: false });
  await s.warm(s.mesh(s.program('p'), s.map('t', 512)), true);
  check('behind the loading screen: nothing', steps(s.log) === '', steps(s.log));
}
{
  const s = setup();
  s.lose();
  await s.warm(s.mesh(s.program('p'), s.map('t', 512)), true);
  check('context lost: nothing, and it still resolves', steps(s.log) === '', steps(s.log));
}
{
  const s = setup(), late = s.program('late', { ready: false });
  s.program('a'); s.program('b');
  const errors = [], real = console.error;
  console.error = (m) => errors.push(m);
  s.program('kirik', { broken: true });
  await s.warm(s.mesh(renderedBy(s, 'a')));
  s.sweep(); await s.sweep();
  check('sweep: every linked program once, one a tick, a program still linking later', steps(s.log) === 'a | b | kirik', steps(s.log));
  late.finish(); await s.sweep();
  console.error = real;
  check('sweep again: only the late one', steps(s.log) === 'a | b | kirik | late', steps(s.log));
  check('a failed link is reported once', errors.length === 1 && /Shader Error T kirik: log/.test(errors[0]), errors.join());
}
{
  const s = setup();
  for (const n of ['x', 'y', 'z']) s.program(n, { drawn: true });
  s.program('yeni');
  await s.sweep();
  check('sweep: programs drawn already cost no tick', steps(s.log) === 'x+y+z+yeni', steps(s.log));
}
{
  const s = setup(); for (const n of ['a', 'b', 'c', 'd']) s.program(n);
  const p = s.program('kopru'), sweeping = s.sweep();
  await Promise.resolve();
  await s.warm(s.mesh(p, s.map('t', 512)), true);
  const before = steps(s.log).split(' | ').indexOf('kopru');
  await sweeping;
  check('an object about to be shown goes before the rest of a sweep', before >= 0 && before <= 2 && ['a', 'b', 'c', 'd', 'kopru', 't'].every((n) => s.log.flat().filter((x) => x === n).length === 1), steps(s.log));
}
process.exit(failed ? 1 : 0);
