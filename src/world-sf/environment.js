// W1: sky, sun + cascaded shadows, aerial perspective / marine haze, environment map, exposure.
// Query params (for dev/tuning): sunEl, sunAz (deg), haze (marine haze multiplier), exposure, shadows=0, fogbank=0|1,
// envI (environment intensity), envsun (sun disk in the environment map, see ENV_SUN_DISK_SCALE), night=1 (a moonless
// night: sun 10° below the horizon; a mission's `night: true` reaches here as ctx.night)
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { ATMO, sunTransmittance, createSkyLUT, SKY_LUT_SAMPLE, atmoGLSL, AIR_GLSL, dayGrade, dayAirGLSL, farPlane, SKY_ORDER, groundRule, patchAerialPerspective } from './environment-atmosphere.js';
import { createFogBank, loadBankHeight, wantsFogBank } from './environment-fogbank.js';
import { createShadowEconomy } from './environment-shadows.js';
import { chooseDaylight, stagingTarget } from './daylight.js';
import { LOOKFX } from './lookfx.js';
import { NIGHTFX } from './night.js';
import { NIGHT_SKY_PARS, NIGHT_SKY_MAIN, NIGHT_SKY_DITHER, NIGHT_AIR, carryGlow, cityGlow, glowCentres, regionalGlow, nightSkyUniforms, createStars } from './night_sky.js';

const D2R = Math.PI / 180;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const NO_BANK = { inside: 0, topAbove: 0 };
/** Brightness of the sun disk in the environment map relative to the sun disk of the visible sky dome (see below). */
const ENV_SUN_DISK_SCALE = 0.2;

export async function createEnvironment(ctx) {
  const { scene, renderer } = ctx;
  const q = new URLSearchParams(location.search);
  const num = (k, d) => (q.has(k) && q.get(k) !== '' && !Number.isNaN(+q.get(k)) ? +q.get(k) : d);
  // (main.js passes the decided value: a mission, the menu's choice, a resumed flight, ?night=1 on İstanbul; pages
  // that pass nothing keep ?night=1)
  const night = typeof ctx.night === 'boolean' ? ctx.night : q.get('night') === '1';
  const own = ctx.sun || {};   // a mission's own sun ({ el, az } in degrees: sunrise over Nemrut)
  const look = chooseDaylight(q, ctx.air ? 'staging' : stagingTarget(), night || num('sunEl', own.el ?? 20) <= 0);   // (a mission's winter air is made for the day look: without it no snow lies, and haze is brown)
  const sunElDeg = num('sunEl', night ? -10 : own.el ?? (look.golden ? 9 : 20));
  const sunEl = sunElDeg * D2R, sunAz = num('sunAz', own.az ?? (look.golden ? 312 : 255)) * D2R;
  ctx.daylight = look.enabled;
  // night factor: 0 with the sun up, 1 from 8° below the horizon (nautical twilight on). The sky LUT and the sun light go
  // dark by themselves (sunTransmittance is 0 below ≈ −3°); the ambient (multiple scattering) term does not, so it is
  // scaled down to a floor of a few per cent (starlight + the city's sky glow) — haze, the hemisphere fill and
  // the aerial perspective all read it. The airport lights, landmark floodlights / obstruction lights and the aircraft
  // lights fade in from the sun's elevation already (airports.js, landmarks.js); the city's window lights are switched
  // on through env.night (src/world-sf/index.js).
  const nightK = clamp01(-sunElDeg / 8);
  const haze = num('haze', ctx.air?.haze ?? (look.enabled ? (look.golden ? 1.32 : 1.13) : 0.85));   // (ctx.air: a mission's own air and snow, { haze, snowLine, cover })
  const useBank = wantsFogBank(q, look.enabled || nightK > 0);

  // heading convention: azimuth clockwise from north (-Z); +X = east
  const sunDirection = new THREE.Vector3(Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl), -Math.cos(sunAz) * Math.cos(sunEl)).normalize();
  ctx.sunDirection = sunDirection;   // shared with the terrain (baked terrain shadows are valid for this sun only)
  // the moon (night pages): azimuth 140°, elevation 35°; its phase in the night sky follows the real sun
  const ma = 140 * D2R, me = 35 * D2R;
  const moonDir = new THREE.Vector3(Math.sin(ma) * Math.cos(me), Math.sin(me), -Math.cos(ma) * Math.cos(me));
  // night sky (NIGHTFX.sky, src/world-sf/night_sky.js): WebGL only, the node path keeps the LUT sky
  const nightSky = nightK > 0 && NIGHTFX.sky && !renderer.isWebGPURenderer;

  // The sky LUT, environment map, and terrain shadow atlas are baked
  // once in the survey grid. Turn the live illumination as the route
  // grid turns, keeping the vectors referenced by cloud and cockpit shaders.
  const regional = ctx.map?.id === 'world' && !!ctx.map.regions && !renderer.isWebGPURenderer;
  ctx.sunTurns = regional;   // (for light baked into colours: ctx.sunDirection is then a true bearing at every place, not one in the grid)
  const up = new THREE.Vector3(0, 1, 0);
  const sceneSun = regional ? sunDirection.clone() : sunDirection;
  const lightDirection = nightK > 0 && NIGHTFX.moon ? moonDir.clone() : sceneSun;

  // sun color at low altitude (through the whole atmosphere, incl. the haze layer)
  const Tg = sunTransmittance(30, sunDirection.y);
  const sunRGB = Tg.map((t) => t * ATMO.sunE);
  if (look.enabled) {
    sunRGB[0] *= 1.14;
    sunRGB[1] *= 1.04;
    sunRGB[2] *= 0.94;
  }
  // a mission's closed sky (ctx.air.cover: how bright the cloud is, linear): one grey from the haze over the ground to the zenith, no
  // disc, and of the sun the little that comes through, without a shadow. WebGL only: the node path keeps the open sky
  const cover = ctx.air?.cover && look.enabled && !renderer.isWebGPURenderer ? [0.97, 1, 1.05].map((v) => v * ctx.air.cover) : null;
  if (cover) sunRGB.splice(0, 3, ...cover.map((v) => v * 0.5));
  const ms = ATMO.sunE * (ATMO.ms * 0.25 / Math.PI + 0.012 * Math.max(sunDirection.y + 0.2, 0));
  const amb = 1 - 0.95 * nightK;
  const ambient = [ms * 0.92 * amb, ms * 0.98 * amb, ms * (1.08 - 0.1 * nightK) * amb];

  const grade = look.enabled && LOOKFX.grade ? dayGrade(sunElDeg) : null, phone = !!ctx.quality && ctx.quality.deviceClass === 'phone';
  const longView = LOOKFX.far && (look.enabled || nightK > 0), nightAir = nightSky && NIGHTFX.air ? NIGHT_AIR : null;   // (the classic day stays as it is)
  patchAerialPerspective({ sunDir: sunDirection, sunColor: sunRGB, ambient, haze, grade, curve: longView && !phone, night: nightAir, cover, rotating: regional && !nightAir });
  // THREE.Fog as a parameter block for the patched chunks: near = haze multiplier, far = time (s)
  scene.fog = new THREE.Fog(0x000000, haze, 0);
  if (nightAir || regional) carryGlow(scene.fog.color);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // the day look is exposed for sunlit ground, as a camera is: ground of 20 % reflectance comes out in the middle of the
  // range (it lay a stop below), a white fuselage in the sun stays under full white; other sun heights are metered from there
  const flat = (el) => Math.sin(el) * sunTransmittance(30, Math.sin(el), 16)[1] + 0.35;
  const dayExposure = grade ? 1.55 * (flat(20 * D2R) / flat(Math.max(sunEl, 0.02))) ** 0.6 : 1.14;
  renderer.toneMappingExposure = num('exposure', look.enabled ? dayExposure : 1.05 + 0.45 * nightK);
  // night (NIGHTFX.tone, docs/visual/gece.md): Khronos PBR Neutral keeps the lights' hues (ACES turns sodium orange
  // yellow and aviation red orange) and has almost no toe (ACES crushes the moonlit range to black). Night pages
  // only: the mapper is a program define, a night page compiles its programs with it at load.
  if (nightK > 0 && NIGHTFX.tone && !renderer.isWebGPURenderer) {
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = num('exposure', 1.0);
  }

  // ---------------- sky ----------------
  const lut = createSkyLUT(renderer);
  lut.uniforms.uSunDir.value.copy(sunDirection);
  lut.uniforms.uHaze.value = haze;
  lut.uniforms.uCamH.value = 300;
  lut.render();
  const Tcam = sunTransmittance(300, sunDirection.y);
  const sunDisk = new THREE.Vector3(...Tcam.map((t) => Math.min(t * ATMO.sunE * 4000, 60000)));
  const skyUniforms = {
    uLut: { value: lut.texture }, uSunDir: { value: sunDirection.clone() }, uCamH: { value: 300 },
    uSunDisk: { value: sunDisk },
    uSunE: { value: new THREE.Vector3(...sunRGB) }, uAmb: { value: new THREE.Vector3(...ambient) },
    uBank: { value: new THREE.Vector2() },
  };
  if (nightSky) Object.assign(skyUniforms, nightSkyUniforms(ctx.map && ctx.map.id, moonDir, sunDirection));
  const skyMat = new THREE.ShaderMaterial({
    name: 'sf-sky',
    uniforms: skyUniforms,
    vertexShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
        #ifdef SF_SKY_FAR
          #ifdef USE_REVERSED_DEPTH_BUFFER
            gl_Position.z = 0.0;
          #else
            gl_Position.z = gl_Position.w;
          #endif
        #endif
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uLut; uniform vec3 uSunDir; uniform float uCamH; uniform vec3 uSunDisk;
      uniform vec3 uSunE; uniform vec3 uAmb;
      varying vec3 vDir;
      ${atmoGLSL()}
      ${SKY_LUT_SAMPLE}
      uniform vec2 uBank;
      ${grade ? AIR_GLSL + dayAirGLSL(haze, grade) : ''}
      ${NIGHT_SKY_PARS}
      void main() {
        #ifndef SF_SKY_FAR
          #include <logdepthbuf_fragment>
        #endif
        vec3 dir = normalize(vDir);
#ifdef SF_NIGHT_SKY
        vec3 col = vec3(0.0);
#else
        vec3 col = sampleSkyLUT(uLut, dir, uSunDir, uCamH);
#endif
        float r = ATM_RG + max(uCamH, 1.0);
        float horizon = -acos(clamp(ATM_RG / r, -1.0, 1.0));
        float el = asin(clamp(dir.y, -1.0, 1.0));
${NIGHT_SKY_MAIN}        float cs = dot(dir, uSunDir);
        float sunR = 0.00475;
        float d = acos(clamp(cs, -1.0, 1.0));
        if (d < sunR * 1.3 && el > horizon) {
          float x = clamp(d / sunR, 0.0, 1.0);
          float limb = 1.0 - 0.6 * (1.0 - sqrt(max(1.0 - x * x, 0.0)));
          col += uSunDisk * limb * (1.0 - smoothstep(0.85, 1.3, d / sunR));
        }
        #ifdef SF_DAY_AIR
          col = dayAir(col, dir, el, horizon, max(uCamH, 1.0), uSunDir, uSunE, uAmb);
        #endif
        if (uBank.x > 0.001) {
          float tExit = dir.y > 1e-3 ? uBank.y / dir.y : 1e9;
          col = mix(col, uSunE * 0.06 + uAmb * 1.5, (1.0 - exp(-0.022 * tExit)) * uBank.x);
        }
        #ifdef SF_DAYLIGHT
          float glow = pow(max(cs, 0.0), 9.0);
          float high = smoothstep(-0.06, 0.35, dir.y);
          col *= mix(vec3(1.12,1.09,1.06), vec3(0.78,1.07,1.45), high);
          col += vec3(1.0,0.69,0.40) * (0.11*glow + 0.40*pow(max(cs,0.0),58.0));
          col += vec3(0.043,0.043,0.066) * (1.0-high);
        #endif
${cover ? `        col = vec3(${cover.map((v) => v.toFixed(4)).join(',')});\n` : ''}        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
${NIGHT_SKY_DITHER}
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  if (nightSky) skyMat.defines = nightAir ? { SF_NIGHT_SKY: 1, SF_NIGHT_AIR: 1 } : { SF_NIGHT_SKY: 1 };
  if (look.enabled) skyMat.defines = grade ? { SF_DAY_AIR: 1 } : { SF_DAYLIGHT: 1 };
  // (node path, src/world-sf/node/environment.js: the environment map's dome below stays ungraded: a key of its own)
  if (grade) { skyMat.userData.dayAir = true; skyMat.userData.nodeKey = 'sf-sky'; skyMat.customProgramCacheKey = () => 'sf-sky-day'; }
  // (last of the opaque parts: GROUND_ORDER, environment-atmosphere.js. The node path keeps the sky first: its dome is 60 km away and
  // would paint over the land beyond)
  groundRule.on &&= !renderer.isWebGPURenderer;
  if (!renderer.isWebGPURenderer) skyMat.defines = { ...skyMat.defines, SF_SKY_FAR: 1 };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), skyMat);
  dome.name = 'sf-sky-dome';
  dome.frustumCulled = false;
  dome.renderOrder = renderer.isWebGPURenderer ? -1000 : SKY_ORDER;
  dome.scale.setScalar(60000);
  // (inside the far plane: 60 km, or less when the far plane is nearer; the dome's colour depends on direction only)
  dome.onBeforeRender = (r, s, cam) => { dome.position.copy(cam.position); dome.scale.setScalar(Math.min(60000, cam.far * 0.9)); dome.updateMatrixWorld(); };
  scene.add(dome);
  const stars = nightSky ? createStars() : null;
  if (stars) {
    // star size cap from the display's DPR (the render ratio may be capped below it on phones), scaled each frame by
    // the current render ratio (dynamic resolution)
    const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
    stars.material.uniforms.uCapCss.value = dpr > 1.5 ? 1.5 : 1e3;
    stars.material.uniforms.uPx.value = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
    dome.add(stars);
  }

  // ---------------- environment map (PMREM of the sky, ground-ish lower hemisphere) ----------------
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envUniforms = {};
  for (const k of Object.keys(skyUniforms)) {
    const v = skyUniforms[k].value;
    envUniforms[k] = { value: v && v.clone && !v.isTexture ? v.clone() : v };
  }
  // The sun disk in the environment map at a fifth of its brightness (the visible dome keeps it). The lighting was tuned
  // on three r186; r187's PMREM (cube mips instead of CubeUV) keeps far more of the disk's energy in its rough levels
  // (measured: the env-only diffuse light of an up-facing surface ×1.5-1.8 with the disk, ×1.0-1.08 without it), which
  // brightened every lit surface. The scale matches r186's diffuse / rough environment light; mirror-like reflections
  // of the sun in the env map are dimmer than on r186. The direct sun is a SunLight, so the env copy of the sun is a
  // double count; 0 would be the physical value (an art change). The disk is ~1.5 texels of a PMREM cube face, so the
  // energy it leaves depends on where it falls: calibrated for the default sun (?sunEl=20, ?sunAz=255) only.
  // ?envsun=1 = r187's own result. Measurements: docs/perf/three-r187-inventory.md.
  envUniforms.uSunDisk = { value: sunDisk.clone().multiplyScalar(Math.max(0, num('envsun', ENV_SUN_DISK_SCALE))) };
  const envMat = new THREE.ShaderMaterial({ uniforms: envUniforms, vertexShader: skyMat.vertexShader, fragmentShader: skyMat.fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false });
  envMat.userData.nodeKey = 'sf-sky';
  if (nightSky) { envMat.defines = { SF_NIGHT_SKY: 1 };   // (without SF_NIGHT_AIR: the dome's new colour does not light anything)
    envUniforms.uMoonOn.value = 0; }   // (no moon disk, no dither in the env map)   // (node path: the sky dome's port, src/world-sf/node/environment.js)
  const envDome = new THREE.Mesh(new THREE.SphereGeometry(100, 64, 32), envMat);
  envScene.add(envDome);
  let envRT = pmrem.fromScene(envScene, 0, 1, 1000);
  scene.environment = envRT.texture;
  scene.environmentIntensity = num('envI', 1.0);
  pmrem.dispose();
  // node path (WebGPURenderer, docs/perf/webgpu-port.md): pipelines compile asynchronously and a draw is skipped until
  // its pipeline is ready, so the one-shot LUT and environment-map renders are repeated a few times during the first
  // seconds (not on WebGL, where they compile synchronously)
  let nodeRedo = renderer.isWebGPURenderer ? 6 : 0, nodeRedoT = 0;
  const redoNode = (dt) => {
    nodeRedoT += dt;
    if (nodeRedoT < 0.5) return;
    nodeRedoT = 0; nodeRedo--;
    // (the environment map is baked from the 300 m LUT, as on WebGL; then the LUT goes back to the camera height)
    const h = lut.uniforms.uCamH.value;
    lut.uniforms.uCamH.value = 300;
    lut.render();
    const g = new THREE.PMREMGenerator(renderer), old = envRT;
    envRT = g.fromScene(envScene, 0, 1, 1000);
    scene.environment = envRT.texture;
    g.dispose(); old.dispose();
    lut.uniforms.uCamH.value = h;
    lut.render();
  };

  // ---------------- lights ----------------
  const sunColor = new THREE.Color(sunRGB[0], sunRGB[1], sunRGB[2]);
  const sunIntensity = Math.max(sunColor.r, sunColor.g, sunColor.b);
  // (below ≈ −3° the transmittance is 0: a white light of intensity 0, not 0 × 1/0 = NaN in the colour uniforms)
  if (sunIntensity > 1e-6) sunColor.multiplyScalar(1 / sunIntensity); else sunColor.setRGB(1, 1, 1);
  const sun = new SunLight(sunColor, sunIntensity);
  sun.name = 'sf-sun';
  sun.position.copy(sunDirection);
  const shadowsOn = q.get('shadows') !== '0' && sunIntensity > 1e-3 && !cover;   // (no sun, no shadow pass: night costs less, not more)
  sun.castShadow = shadowsOn;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.near = 1;
  const shadowDist = num('shadowDist', 1600);
  sun.shadow.camera.far = shadowDist;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.35;
  sun.shadow.radius = 1.5;
  scene.add(sun);
  // night: a dim bluish moon light, ≈ 3 % of the default sun, no shadows; only created at night (the day's light set
  // and shader programs are unchanged). The layers get the night factor explicitly (index.js: setNight / setDaylight):
  // their sun searches take the brightest directional light, which at night is this one. (The UH-60's cabin fill
  // finds it too and reads ≈ 3 % day from its intensity: dark, as wanted.)
  // (NIGHTFX.moon, docs/visual/gece.md: the SunLight itself becomes the moon instead: the same light set as by day, so
  // no night-only light count in every lit program and one directional light less per fragment. ctx.sunDirection stays
  // the real sun (sky LUT, the terrain's baked sun visibility); env.lightDirection is the light's.)
  let moon = null;
  if (nightK > 0) {
    const day = sunTransmittance(30, Math.sin(20 * D2R)).map((t) => t * ATMO.sunE);
    const moonI = 0.03 * nightK * Math.max(...day);
    if (NIGHTFX.moon) {
      sun.color.setRGB(0.62, 0.72, 1.0);
      sun.intensity = moonI;
      sun.position.copy(moonDir);
      sun.castShadow = false;
    } else {
      moon = new THREE.DirectionalLight(new THREE.Color(0.62, 0.72, 1.0), moonI);
      moon.name = 'sf-moon';
      moon.position.copy(moonDir);
      moon.castShadow = false;
      scene.add(moon);
    }
    scene.userData.nightK = nightK;   // (read by the UH-60's cabin fill, src/aircraft/uh60/model.js)
  }
  // depth-only atlas, a real single cascade on 1-cascade presets, the far cascade every second frame (environment-shadows.js)
  const shadowEco = createShadowEconomy(renderer, sun);
  // weak hemisphere fill for non-PBR (Lambert/Phong) materials, which ignore scene.environment
  const hemi = new THREE.HemisphereLight(new THREE.Color(ambient[0] * 1.6, ambient[1] * 1.7, ambient[2] * 2.1), new THREE.Color(0.18 * amb, 0.17 * amb, 0.15 * amb), 0.15);
  hemi.name = 'sf-hemi';
  scene.add(hemi);

  // ---------------- Golden Gate fog bank ----------------
  const regionalBank = useBank && ctx.map?.id === 'world' && !!ctx.map.regions;
  const makeBank = () => createFogBank({ sunDir: sunDirection, sunE: sunRGB, amb: ambient, ground: null });
  let bank = useBank && (!ctx.map || ctx.map.fogBank) ? makeBank() : null;
  let bankGroundRequested = false, showBank = true;
  let viewer = null;   // the camera of the last update (the shadow cascades' schedule)
  if (bank) scene.add(bank.mesh);

  function updateBank(dt, camera, frame) {
    if (regionalBank) {
      const inBay = showBank && frame?.id === 'sf' && frame.blend > 0;
      if (!inBay) {
        if (bank) bank.mesh.visible = false;
        return NO_BANK;
      }
      if (!bank) {
        // Other cities never request the Bay's fog map or allocate its mesh.
        bank = makeBank();
        bank.mesh.matrixAutoUpdate = false;
        if (quality) bank.setQuality(quality.fogDetail || 'high');
        scene.add(bank.mesh);
      }
      bank.mesh.visible = true;
      bank.mesh.matrix.copy(frame.matrix);
      bank.mesh.matrixWorldNeedsUpdate = true;
      bank.uniforms.uCoverage.value = frame.blend;
      camera = frame.camera;
    }
    if (!bank?.mesh.visible) return NO_BANK;
    if (!bankGroundRequested) { bankGroundRequested = true; loadBankHeight().then((g) => bank.setGround(g)); }
    const result = bank.update(dt, camera);
    if (regionalBank) result.inside *= frame.blend;
    return result;
  }

  function orientLight(yaw) {
    sceneSun.copy(sunDirection).applyAxisAngle(up, yaw);
    skyUniforms.uSunDir.value.copy(sceneSun);
    if (lightDirection !== sceneSun) lightDirection.copy(moonDir).applyAxisAngle(up, yaw);
    if (moon) moon.position.copy(moonDir).applyAxisAngle(up, yaw);
    if (nightSky) {
      skyUniforms.uRealSun.value.copy(sceneSun);
      skyUniforms.uMoonDir.value.copy(moonDir).applyAxisAngle(up, yaw);
      stars.rotation.y = yaw;
    }
    sun.position.copy(lightDirection);
    scene.environmentRotation.y = yaw;
  }

  const farGrows = longView && !q.has('far');
  let farStart = 0, time = 0, lutTimer = 0, lastLutH = 300, quality = null;
  const env = {
    // (for the airliners' flight decks: their finish and the head's pitch, WebGL only as before; the world itself reads ctx.daylight)
    daylight: look.enabled && !renderer.isWebGPURenderer,
    sunDirection: sceneSun,
    /** 0 = day … 1 = night (sun ≥ 8° below the horizon): the city's window lights (index.js). */
    night: nightK,
    sun, moon, hemi, dome, get bank() { return bank; },
    /** Whether the light casts shadows at all here (not at night, not with ?shadows=0), whatever the quality. */
    shadowsOn,
    /** Direction toward the scene's key light: the sun, or at night (NIGHTFX.moon) the moon. */
    lightDirection,
    sunColor: sunColor.clone().multiplyScalar(sunIntensity),
    skyUniforms,
    lut,
    /** Live quality change (CONTRACTS-SF.md §8): shadows, shadowMapSize, shadowCascades, fog detail. */
    setQuality(qq) {
      if (!qq) return;
      const on = qq.shadows !== false && shadowsOn;
      if (sun.castShadow !== on) sun.castShadow = on;   // renderer.shadowMap.enabled is set by main.js
      const size = qq.shadowMapSize || 4096;
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        shadowEco.reset();   // (the map is reallocated / resized by the next shadow pass)
      }
      // shadowCascades 1 = a short shadow range (500 m) for both cascades; with 2 (high / ultra, 1.6 km) the far one is
      // re-rendered every second frame (environment-shadows.js). A real single cascade (only the near ~130 m, same texel size) is available as
      // quality.shadowSingleCascade / ?shadowsingle=1 but not used by any preset: it removes the shadows of airport lamps
      // and buildings at 130–500 m on tablets (refshots tablet-ist-free-ltfm), a visible change.
      sun.shadow.camera.far = (qq.shadowCascades || 2) >= 2 ? shadowDist : Math.min(shadowDist, 500);
      shadowEco.setCascades(qq.shadowSingleCascade || q.get('shadowsingle') === '1' ? 1 : 2);
      shadowEco.setAlternate((qq.shadowCascades || 2) >= 2);
      if (bank) bank.setQuality(qq.fogDetail || 'high');
      quality = qq;
    },
    get quality() { return quality; },
    /** Right before the frame is drawn (main.js): shadow-map cascades for this frame. */
    beforeRender() {
      shadowEco.beforeRender(viewer);
    },
    shadowEco,
    /** Show/hide the Golden Gate fog bank (also removes the in-fog visibility effect). */
    setFogBank(on) { showBank = !!on; if (bank && (!regionalBank || !on)) bank.mesh.visible = showBank; },
    get fogBankEnabled() { return !!bank && bank.mesh.visible; },
    update(dt, camera, frame) {
      viewer = camera;
      const yaw = regional ? frame?.yaw || 0 : 0;
      if (regional) orientLight(yaw);
      if (nodeRedo > 0) redoNode(dt);
      time += dt;
      if (stars) { stars.material.uniforms.uTime.value = time; if (renderer.getPixelRatio) stars.material.uniforms.uPx.value = renderer.getPixelRatio(); }
      if (scene.fog && scene.fog.isFog) scene.fog.far = time % 100000;
      const b = updateBank(dt, camera, frame);
      skyUniforms.uBank.value.set(b.inside, b.topAbove);
      if (nightAir && frame) regionalGlow(skyUniforms, frame);
      else if (nightAir) {
        const id = ctx.map && ctx.map.id, { x, z } = camera.position;
        glowCentres(id, x, z, skyUniforms.uGlowC.value);
        skyUniforms.uGlowAir.value = cityGlow(id, x, z, skyUniforms.uGlowC.value);
      }
      if (scene.fog && scene.fog.isFog) scene.fog.color.setRGB(b.inside, b.topAbove / 1000, nightAir ? skyUniforms.uGlowAir.value : yaw);
      const h = Math.max(camera.position.y, 1);
      skyUniforms.uCamH.value = h;
      if (farGrows) {
        // (in steps of 4 %)
        const far = farPlane(h, farStart || (farStart = camera.far));
        if (Math.abs(far - camera.far) > camera.far * 0.04 || (far === farStart && camera.far !== far)) { camera.far = far; camera.updateProjectionMatrix(); }
      }
      lutTimer += dt;
      if (!nightSky && lutTimer > 0.2 && Math.abs(h - lastLutH) > Math.max(20, lastLutH * 0.03)) {
        lut.uniforms.uCamH.value = h;
        lut.render();
        lastLutH = h;
        lutTimer = 0;
      }
    },
  };
  if (ctx.quality) env.setQuality(ctx.quality);   // before the first frame: no 4096² allocation on a low preset
  return env;
}
