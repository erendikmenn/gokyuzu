// Falling snow in a mission (src/missions/systems/snow): shown before the first frame, driven by the mission's wind, still while
// the game is paused, never inside the cockpit.
import * as THREE from 'three';
import { create } from '../src/missions/systems/snow/index.js';
import { SYSTEM_IDS } from '../src/missions/systems/index.js';

let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
check('snow is a mission system', SYSTEM_IDS.includes('snow'));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), f = { velocity: new THREE.Vector3(-70, -4, 14) }, state = { cameraRig: { view: 'cockpit' } };
const mission = { snow: 0.6, weather: { windFromDeg: 230, windKt: 6 } }, s = create({ mission, state, scene, camera, flight: () => f }), mesh = scene.children[0], u = mesh.material.uniforms;
check('snow: nothing is shown before it is prepared, then it is (compiled behind the loading screen)', !mesh.visible && (s.prepare(), mesh.visible) && s.falling, `${mesh.geometry.instanceCount} flakes`);
const a = u.uAt.value.clone(); for (let i = 0; i < 60; i++) s.update(1 / 60); const b = u.uAt.value;
const to = (mission.weather.windFromDeg + 180) * Math.PI / 180, kt = mission.weather.windKt * 0.514444, wrap = (v) => ((v % 46) + 69) % 46 - 23;
check('snow: it falls and goes with the wind', Math.abs(wrap(a.x - b.x) - Math.sin(to) * kt) < 0.05 && Math.abs(wrap(a.z - b.z) + Math.cos(to) * kt) < 0.05 && wrap(a.y - b.y) < -1, `${wrap(a.x - b.x).toFixed(1)}, ${wrap(a.y - b.y).toFixed(1)}, ${wrap(a.z - b.z).toFixed(1)} m in 1 s`);
check('snow: none inside the cockpit', u.uNear.value > 3 && (state.cameraRig.view = 'chase', s.update(0), u.uNear.value < 1));
// the streaks: as long as the eye moves through the flakes, short for a camera that stands (the tower), no jump at a cut
const run = (v) => { for (let i = 0; i < 5; i++) { camera.position.addScaledVector(v, 1 / 60); s.update(1 / 60); } return u.uStreak.value.length(); };
const fast = run(f.velocity), still = run(new THREE.Vector3()); camera.position.x += 5000; s.update(1 / 60); const cut = u.uStreak.value.length();
check('snow: long streaks in flight, flakes for a standing camera, none across a cut', fast > still * 8 && cut < fast * 1.2, `${fast.toFixed(2)} m, ${still.toFixed(2)} m, ${cut.toFixed(2)} m`);
mesh.onBeforeRender({ getDrawingBufferSize: (q) => q.set(640, 360) }); s.update(1 / 60); check('snow: flakes are sized in the pixels that are really drawn', u.uView.value.x === 640);
// a mission's air reaches the sky and the ground
const { readFileSync } = await import('node:fs'), src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
check('a mission\'s air goes from the plan to the haze, the day look and the snow line', /air: plan\?\.mission\.air/.test(src('app/main.js')) && /\bair\b/.test(src('world-sf/index.js')) && /ctx\.air\?\.haze/.test(src('world-sf/environment.js')) && /ctx\.air\?\.snowLine/.test(src('world-sf/terrain.js')));
// under a closed sky (air.cover) the haze over the ground, the sky above it and the light are one grey; without it the haze is what it was
{ const { patchAerialPerspective } = await import('../src/world-sf/environment-atmosphere.js'), p = { sunDir: new THREE.Vector3(0.4, 0.4, 0.8), sunColor: [2, 1.8, 1.4], ambient: [0.1, 0.1, 0.12], haze: 1, grade: null, curve: true };
  const haze = (more) => { patchAerialPerspective({ ...p, ...more }); return THREE.ShaderChunk.fog_pars_fragment; }, open = haze({}), shut = haze({ cover: [0.4, 0.5, 0.6] }), env = src('world-sf/environment.js');
  check('a closed sky: the far ground ends in the grey of the cloud, an open one is untouched', shut.replace(/ *air = vec3\(0\.400000,0\.500000,0\.600000\);.*\n/, '') === open && open === haze({ cover: null }));
  check('a closed sky: the dome and the light map show the same grey, the sun throws no shadow', /col = vec3\(\$\{cover\./.test(env) && /sunIntensity > 1e-3 && !cover/.test(env) && /patchAerialPerspective\(\{[^}]*night: nightAir, cover[, }]/.test(env)); }
// the field's lamps in that air: gone at 7 km, the approach lights before the edges, the edges before the runway; every other flight as it was
{ const { buildLights, lightAir, updateLights, CLEAR_AIR, LIGHT_TYPES } = await import('../src/world-sf/airports_lights.js'), { ATMO } = await import('../src/world-sf/environment-atmosphere.js'), { buildMission, MISSIONS, useRunways } = await import('../src/missions/tr/catalog.js');
  useRunways(JSON.parse(readFileSync(new URL('../data/tr/runways.json', import.meta.url), 'utf8')));
  const plan = MISSIONS.map((m) => m.id), air = buildMission('tr-erzurum-kar').air, Y = 1757, k = lightAir(air, Y), seen = (type) => Math.log(LIGHT_TYPES[type][4] * 0.55 * 0.35 / 0.001) / k,   // (the shader's day power and its smallest dot; 0.001: just seen on the grey, from pictures of the game)
     ground = Math.log(10) / (air.haze * ATMO.betaHe * Math.exp(-Y / ATMO.HH));
  check('a closed sky: the approach lights first, then the edges, then the runway', seen(7) < 3500 && seen(7) > 2000 && seen(7) > seen(0) + 400 && seen(0) > ground && ground > 1000, `${seen(7).toFixed(0)}, ${seen(0).toFixed(0)}, ${ground.toFixed(0)} m`);
  const lamps = () => buildLights({ icao: 'LTCE', origin: [0, 0] }, { 'lights.pos': new Float32Array([0, 0, 0.3, 0, 60, 0.3]), 'lights.type': new Uint8Array([7, 0]), 'lights.hdg': new Float32Array([-1, -1]), 'lights.param': new Float32Array(2), 'lights.mode': new Uint8Array(2) }, { terrain: { getHeight: () => Y } });
  const fade = (a) => { const m = lamps(); updateLights([m], { time: 0, day: 1, camera, renderer: { getDrawingBufferSize: (q) => q.set(1440, 900) }, air: a }); return m.material.uniforms; };
  const others = plan.map((id) => buildMission(id).air).filter((a) => a && !a.cover);
  check('a closed sky: nothing at 7 km, not even the flashers', LIGHT_TYPES[9][4] * 0.55 * 3 * 0.35 * Math.exp(-k * 7200) < 1e-5);
  check('free flight, other maps and every mission under an open sky: the lamps shine and fade as before (4.5e-5 per metre)', CLEAR_AIR === 4.5e-5 && [undefined, null, ...others].every((a) => fade(a).uFogDensity.value === 4.5e-5 && fade(a).uGain.value === 1) && others.length > 0 && Math.abs(fade(air).uFogDensity.value / k - 1) < 0.001, `${others.length} missions with an air of their own`); }
const at = u.uAt.value.clone(); s.update(0); check('snow: it stands still while the game is paused', at.equals(u.uAt.value));
{ const calm = create({ mission: { snow: 0 }, state, scene, camera, flight: () => f }); calm.prepare(); check('snow: a rate of 0 draws nothing', !calm.falling); }
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
