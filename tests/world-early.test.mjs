// What the first seconds of a flight would read comes while the start waits for the programs (world index.js setEarly, main.js
// prewarm), and neither before that nor when nobody says so. The real layers on a made-up server.
//   node tests/world-early.test.mjs
import * as THREE from 'three';
import fs from 'node:fs';
import { net, seconds, cityFiles, building, terrainFiles, makeTerrain, quality } from './small-world.mjs';
import { createCity } from '../src/world-sf/city.js';

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `: ${info}` : ''}`); };
const camera = (x, y, z) => { const c = new THREE.PerspectiveCamera(60, 1.6, 1, 80000); c.position.set(x, y, z); c.lookAt(x + 100, y - 50, z); c.updateMatrixWorld(true); return c; };
const cam = camera(-1500, 200, -1500), run = async (layer, s) => { for (let t = 0; t < s; t += 0.25) { layer.update(0.25, cam); await seconds(0.25); } };

{
  net.files.clear(); net.log.length = 0; cityFiles();
  const ctx = { quality: { id: 'low', deviceClass: 'software', cityLodScale: 1 }, renderer: null, focus: { x: 50000, z: 50000 }, playable: false, terrain: { getHeight: () => 0 }, loader: { gltf: { parseAsync: async () => ({ scene: building() }) } } };
  const c = await createCity(ctx); await c.ready;
  await run(c, 5); check('city: the loading screen waits for nothing far away', c.stats.loaded === 0 && net.asked('.glb') === 0, `${c.stats.loaded} tiles`);
  ctx.early = true; await run(c, 20); const early = c.stats.loaded;
  check('city: the far tiles come while the programs are linked', early > 0, `${early} tiles`);
  ctx.playable = true; const asked = net.asked('.glb'); await run(c, 5);
  check('city: the flight asks for none of them again', c.stats.loaded === early && net.asked('.glb') === asked, `${c.stats.loaded} tiles, ${net.asked('.glb')} requests`);
}
{
  net.files.clear(); net.log.length = 0; terrainFiles();
  const ctx = { playable: false }, t = await makeTerrain(quality('high', 12), ctx), late = () => net.asked('detail.png');
  await run(t, 5); check('ground: its detail picture is not in the way of the start', late() === 0, `${late()} requests`);
  ctx.early = true; await run(t, 2); check('ground: it comes while the programs are linked', late() === 1, `${late()} requests`);
  ctx.playable = true; await run(t, 5); check('ground: once', late() === 1, `${late()} requests`);
}
// phones, tablets (memory of the page at its start) and slow lines (the cockpit comes then) keep the old order
const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
check('not on phones, tablets and slow lines', /if \(!handheld && !state\.slowLine && [^\n]*\) state\.world\?\.setEarly\?\.\(\)/.test(main));
const prewarm = /^async function prewarm\(\) \{\n[\s\S]*?^\}$/m.exec(main)[0], said = prewarm.indexOf('\n  state.world?.setLinking?.();\n');
check('every start says so before it links the programs (world city-programs.js)', said > prewarm.indexOf('document.hidden') && prewarm.includes('document.hidden') && said < prewarm.indexOf('compileAll(') &&
  /^ *setLinking\(\) \{ ctx\.linking = true; \},$/m.test(fs.readFileSync(new URL('../src/world-sf/index.js', import.meta.url), 'utf8')));
process.exit(failed ? 1 : 0);
