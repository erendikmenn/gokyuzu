// Volumetric clouds (?hava=; docs/visual/hava.md): loaded only where clouds-gate.js lets them in.
import * as THREE from 'three';
import { raysOf } from './clouds-gate.js';
import { installCloudStage, screenTriangle, GROUND_LAYERS, SKY_LAYERS } from './cloud-stage.js';
import { sheetMaterial } from './cloud-sheet.js';
import { createCloudNoise } from './cloud-noise.js';
import { createCloudField, clearPlaces } from './cloud-field.js';
import { cityLights } from './night_sky.js';
import { createCloudVolume, SLICES } from './cloud-volume.js';
import { createCloudMarch } from './cloud-march.js';
import { createLandDepth } from './cloud-land.js';
import { shadeGround, aimShade, clearShade, sunAt, insideAt } from './cloud-ground.js';
import { hideBehind } from './cloud-behind.js';
import { planClouds } from './cloud-plan.js';
import { createCloudRain, rainTriangles } from './cloud-rain.js';
import { createStorm } from './cloud-storm.js';
import { createNearRain } from './rain-near.js';
import { createWetGlass } from './rain-glass.js';
import { createGreySky } from './cloud-sky.js';
import { createWeatherSound } from './weather-sound.js';
import { airShare } from './clouds-air.js';
import { sunTransmittance, ATMO } from './environment-atmosphere.js';

/**
 * Where a mountain stands in a cloud near the camera. Only there do the clouds need the ground's distance (cloud-land.js); everywhere else they
 * stand clear of the ground and the frame's own depth test cuts them.
 */
function createPeaks(terrain, field) {
  const BLOCK = 4000, NEAR = 18000, tops = new Map(), { recipe } = field;
  const low = Math.min(...recipe.lattices.map((l) => l.base[0] - 45), ...recipe.decks.map((d) => d.base - 130));
  const top = (i, j) => {   // the highest of the ground in a block, 25 looks
    const key = i * 4096 + j; let h = tops.get(key);
    if (h === undefined) { h = -1e9; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) h = Math.max(h, terrain.getHeight((i + (a + 0.5) / 5) * BLOCK, (j + (b + 0.5) / 5) * BLOCK)); h += 120; tops.set(key, h); }
    return h;
  };
  const N = Math.ceil(NEAR / BLOCK), SIDE = 2 * N + 1, high = (i, j) => { const h = top(i, j); return h >= low && (recipe.decks.some((d) => d.base - 130 < h) || field.cells(i * BLOCK, j * BLOCK, (i + 1) * BLOCK, (j + 1) * BLOCK).some((c) => c.base < h)); };
  let was = false, goal = null, at = { x: 1e9, z: 1e9 };
  return {
    low,
    /** all: now, for a jump; else a few blocks a frame, and until they are through the last answer holds. */
    near(p, all = false) {
      if (!terrain || !terrain.getHeight) return false;
      if (!goal && Math.abs(p.x - at.x) + Math.abs(p.z - at.z) > 1500) { goal = { x: p.x, z: p.z, k: 0, i: Math.floor(p.x / BLOCK) - N, j: Math.floor(p.z / BLOCK) - N }; tops.clear(); }   // (finer heights may have come in)
      for (let n = all ? SIDE * SIDE : 6; goal && n > 0; n--) {
        const found = high(goal.i + goal.k % SIDE, goal.j + Math.floor(goal.k / SIDE));
        if (found || ++goal.k === SIDE * SIDE) { was = found; at = goal; goal = null; }
      }
      return was;
    },
  };
}

/** @param {{renderer, state, wanted: {kind: string, seed: number}, params: URLSearchParams, fine?: boolean, plan?: object}} o  plan: what the world was made with (cloud-plan.js); fine: a ray for 2 x 2 pixels instead of 3 x 3 (ultra); state: main.js's (world, rig) */
export function installClouds({ renderer, state, wanted, params, fine = false, plan = null }) {
  const { scene, camera } = state, env = state.world.environment, clouds = { kind: wanted.kind, seed: wanted.seed, enabled: true };
  /** Up to here (m along the view) things belong to the own aircraft: clouds are neither ended by them nor drawn over them. */
  function own() {
    const rig = state.rig && state.rig.object;
    if (!rig) return 1;
    return Math.min(400, camera.position.distanceTo(rig.position) + ((state.rig.bounds && state.rig.bounds.length) || 20) * 0.7);
  }
  /** The preset can change in flight, by the player or by the guard of the graphics memory: below high there are no clouds, and what they hold goes back. */
  let preset = null, blow = null;   // (blow: tells the flight how much of the clouds' air it gets, clouds-air.js)
  function allowed() {
    const id = state.quality ? state.quality.id : fine ? 'ultra' : 'high', rays = raysOf(id);
    if (id !== preset) { const had = preset; preset = id; if (march) { if (rays) march.divide = rays; if (had && !rays) { if (rest) rest(); for (const part of [noise, volume, march, rain, land]) if (part) part.release(); last.set(1e9, 0, 0); } } }
    if (blow) blow(rays > 0);
    return rays > 0;
  }
  const mesh = new THREE.Mesh(screenTriangle()), stageOf = (o) => installCloudStage({ renderer, scene, camera, mesh, enabled: () => { const on = allowed() && clouds.enabled && !state.halted; if (!on && rest) rest(); if (on && over) over.step(camera.position.y); return on; }, ...o });
  let noise = null, volume = null, march = null, rain = null, land = null; const last = new THREE.Vector3(1e9, 0, 0);
  let over = null;   // the grey sky of a closed sheet (cloud-sky.js)
  let rest = null;   // gives the ground and the aircraft their full sun back while the clouds are off
  mesh.name = 'clouds';
  clouds.mesh = mesh;

  if (wanted.kind === 'levha') {
    mesh.material = sheetMaterial(params);
    const u = mesh.material.uniforms, key = env.sunColor;
    u.uLight.value.set(key.r, key.g, key.b).multiplyScalar(0.25).addScalar(env.night ? 0.02 : 0.12);
    clouds.stage = stageOf({
      below: () => camera.position.y < u.uSheet.value.x,
      prepare(cam, stage) {
        u.uFar.value = cam.far; u.uOwn.value = own();
        u.uInvProj.value.copy(cam.projectionMatrixInverse); u.uCamRot.value.setFromMatrix4(cam.matrixWorld);
      },
    });
    return clouds;
  }

  // The key light at a height: the sun through the air above it, at night the moon. White is what the sun is at 30 degrees up at 6 km: a
  // camera set for daylight shows the lit side of a cloud white, and warm only when the sun is low.
  const sun = env.sun.intensity, mu = env.lightDirection.y, white = sunTransmittance(6000, 0.5), lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const keyAt = (h) => {
    if (env.night > 0) return new THREE.Vector3(env.sun.color.r, env.sun.color.g, env.sun.color.b).multiplyScalar(sun * 2.4);   // (paler than it is, like the game's night air: the tone curve takes most of a dark pixel away)
    const t = sunTransmittance(h, mu), c = t.map((v, i) => v / white[i]);
    return new THREE.Vector3(...c).multiplyScalar(ATMO.sunE * lum(t) / lum(c));
  };
  /** What others may read between the frames (the airports: when to switch their lights on): the day under a closed sheet is dark for all of them. */
  let outside = sun;
  const air = { kind: wanted.kind, seed: wanted.seed, keepClear: clearPlaces(state.world.runways?.airports, cityLights(state.choice && state.choice.map)) };
  const field = clouds.field = createCloudField(air);
  /** main.js, for every aircraft of this flight: it flies through the air of these clouds (src/flight/weather-field.js, the same list), and only while they are drawn. */
  clouds.fly = (view) => {
    let share = null;
    blow = (shown) => { const now = airShare(shown, state.refuel ? state.refuel.fleet : [], share); if (now !== share) { share = now; view.setWeather({ clouds: { ...air, share } }); } };
    allowed();
  };
  const peaks = clouds.peaks = createPeaks(state.world.terrain, field);
  const rainMesh = field.rains ? new THREE.Mesh(rainTriangles()) : null; if (rainMesh) rainMesh.name = 'clouds-rain';
  let ground = null, standing = null, behind = null, wetten = null, storm = null, near = null, glass = null, sound = null, left = 1, then = 0; const speed = new THREE.Vector3(), pace = new THREE.Vector3(), rigWas = new THREE.Vector3(1e9, 0, 0); const clear = new THREE.Color();
  clouds.stage = stageOf({
    rain: rainMesh, below: () => camera.position.y < peaks.low,
    prepare(cam, stage) {
      const alpha = renderer.getClearAlpha(); renderer.getClearColor(clear); renderer.setClearColor(0, 0);
      try {
        const jump = last.distanceToSquared(cam.position) > 2500 * 2500;   // a start, a reset: everything is worked out at once
        if (jump) march.forget();
        noise.step(jump ? 1e9 : 8);
        volume.update(cam.position, jump ? 1e9 : volume.busy > SLICES * 3 ? 10 : 4);
        const now = performance.now(), dt = state.paused ? 0 : (now - then) / 1000; then = now;
        if (dt > 0 && !jump) speed.copy(cam.position).sub(last).divideScalar(dt);
        last.copy(cam.position);
        const flash = storm ? storm.update(dt, cam.position, stage.width, stage.height) : 0;
        // the sunlight on the aircraft (what stands on the ground takes it back in its shader), and what lightning adds to it
        if (ground) {
          const rig = state.rig && state.rig.object, want = sunAt(field, rig ? rig.position : cam.position, env.lightDirection);
          left = jump ? want : THREE.MathUtils.damp(left, want, 5, dt); const lit = left + flash * (env.night > 0 ? 6 : 0.5); env.sun.intensity = sun * lit; ground.uCloudAt.value = volume.shade.at;
          ground.uCloudShade.value = volume.shade.texture; aimShade(ground, volume.shade.sun); ground.uCloudSun.value.z = 1 / lit; standing();
        }
        const wet = rain && rain.update(cam.position, jump), high = peaks.near(cam.position, jump), meets = !!land && (jump || wet || high);
        const o = { depth: meets ? land.render(cam) : null, own: own() };
        march.render(cam, o); behind();
        if (near) falling(cam, dt, flash);
        if (wetten && (clouds.stage.frames & 63) === 0) wetten();
        if (rain) { rainMesh.userData.on = wet; if (wet) rain.render(cam, o); else rain.clear(); }
      } finally { renderer.setClearColor(clear, alpha); }
    },
    after() { env.sun.intensity = outside; },
  });
  /** What falls around the eye and on the glass: rain, and snow where it freezes (0 degrees lies near 2300 m in the game's air). */
  function falling(cam, dt, flash) {
    const p = cam.position, r = field.fallAt(p.x, p.y, p.z), rate = p.y < r.top ? r.rate : 0, snow = Math.min(1, Math.max(0, (p.y - 2100) / 700)), rig = state.rig && state.rig.object;
    clouds.falls = { rate, snow };
    if (rig) { if (dt > 0) { pace.copy(rig.position).sub(rigWas).divideScalar(dt); if (pace.lengthSq() > 1.2e6) pace.set(0, 0, 0); } rigWas.copy(rig.position); }
    const inside = !!state.cameraRig && state.cameraRig.view === 'cockpit';
    sound.update({ rate, snow, inside, speed: pace.length(), paused: !!state.paused });
    near.update({ rate, snow, cam: p, v: speed.lengthSq() > 1.2e6 ? pace : speed, dt, inside, width: clouds.stage.width, height: clouds.stage.height });
    glass.update({ object: rig, rate, snow, speed: pace.length(), dt, flash });
  }
  noise = clouds.noise = createCloudNoise(clouds.stage);
  volume = clouds.volume = createCloudVolume({ stage: clouds.stage, field, sunDir: env.lightDirection });
  if (!plan?.dress || plan.kind !== wanted.kind || plan.night !== env.night > 0) { plan = planClouds(wanted); plan.begin(scene, env.night > 0); plan.late = true; }   // (the world was made without one: its materials change now)
  const bolts = plan.storm, stormy = field.recipe.lattices.some((l) => l.kind === 'storm');
  march = clouds.march = createCloudMarch({ stage: clouds.stage, volume, noise, env: { ...env, night: env.night, keyAt }, storm: bolts });
  march.divide = raysOf(fine ? 'ultra' : 'high');
  if (state.world.terrain && state.world.terrain.object) land = clouds.land = createLandDepth({ stage: clouds.stage, terrain: state.world.terrain.object });
  mesh.material = march.composite;
  const compile = (o) => { if (renderer.compileAsync) Promise.resolve(renderer.compileAsync(o, camera, scene)).catch(() => {}); };
  behind = hideBehind(scene, march.composite.uniforms, { compile, skip: (o) => GROUND_LAYERS.has(o.name) || SKY_LAYERS.has(o.name) || o.name === 'prewarm' || o.name === 'mission-markers' || /^(clouds|rain)|_rig$/.test(o.name) || !!(state.rig && o === state.rig.object) });
  const closed = Math.min(1, Math.max(0, ...field.recipe.decks.map((d) => (d.cover - 0.3) * 1.45)));   // (how much of the sky the sheets close)
  if (rainMesh) { rain = clouds.rain = createCloudRain({ stage: clouds.stage, field, march, volume, noise, env: { night: env.night, lightDirection: env.lightDirection, keyAt }, closed, storm: bolts, map: plan.rain, terrain: state.world.terrain && state.world.terrain.getHeight ? state.world.terrain : null }); rainMesh.material = rain.composite; }
  if (closed > 0.5 && !(env.night > 0)) { const d = field.recipe.decks[0]; over = clouds.over = createGreySky({ renderer, scene, at: d.base + d.thick * 0.5 }); }
  if (state.world.terrain && state.world.terrain.object) ground = clouds.ground = shadeGround(state.world.terrain.object, volume.shade, env.lightDirection, { beyond: 1 - 0.62 * Math.max(0.12, closed), over: Math.max(0.7, closed), uniforms: plan.uniforms, late: plan.late }); if (ground) { standing = plan.standing; outside = sun * Math.max(0.12, 1 - 0.9 * Math.max(0, closed - 0.5) * 2); }
  if (rain) { near = clouds.near = createNearRain({ scene, sky: march.sky.texture, storm: bolts, wind: field.wind }); glass = clouds.glass = createWetGlass({ sky: march.sky.texture, fine: noise.fine }); sound = clouds.sound = createWeatherSound({ audio: state.audio }); }
  if (stormy) storm = clouds.storm = createStorm({ scene, field, uniforms: bolts, front: () => march.composite.uniforms, groundAt: (x, z) => (state.world.getGroundHeight ? state.world.getGroundHeight(x, z) : 0), insideAt: (p) => insideAt(field, p), onStrike: (e) => sound.expect(e), onThunder: (s) => { const e = camera.matrixWorld.elements; sound.thunder(s, { x: camera.position.x, z: camera.position.z, right: { x: e[0], z: e[2] } }, !!state.cameraRig && state.cameraRig.view === 'cockpit'); } });
  // what is seen only later (the first rain, the first stroke) compiles now, not in the frame that needs it
  if (near) { const early = new THREE.Group(); early.add(new THREE.Mesh(near.mesh.geometry, near.mesh.material), new THREE.Mesh(new THREE.PlaneGeometry(), glass.material)); if (storm) early.add(new THREE.Mesh(storm.bolt.mesh.geometry, storm.bolt.material)); compile(early); }
  if (ground) { wetten = plan.wetten; plan.dress(); }   // (what has come into the scene since the plan was made)
  // what comes in flight has all of that before its programs are linked, in the same order as here
  if (ground && state.world.beforeLinking) state.world.beforeLinking(plan.dress);
  rest = () => { march.composite.uniforms.tLight.value = march.composite.uniforms.tFront.value = null; if (rain) rain.dry(); if (over) over.rest(); if (storm) storm.rest(); if (near) { near.mesh.visible = false; glass.rest(); sound.rest(); } if (ground) { standing(); if (clearShade(ground)) { left = 1; env.sun.intensity = sun; } } };   // (what comes in meanwhile is dressed as its stand-ins are)
  return clouds;
}
