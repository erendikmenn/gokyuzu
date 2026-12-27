// W3: San Francisco Bay landmarks layer (Golden Gate, Bay Bridge, towers, Alcatraz, ...).
// Assets are built offline in Blender (blender/landmarks/*.py) → assets/sf/landmarks/*.glb + index.json
// (placements, LOD distances, collision primitives, light positions). See CONTRACTS-SF.md §6.1 (Layer).
import * as THREE from 'three';
import { createTraffic } from './landmarks_traffic.js';
import { isNetworkError, reportLoadFailure, retryIn } from '../core/assets.js';
import { createCollision, exportHeights, exportPrims } from './landmark-collision.js';
import { MAPEXP, mapExpOn } from './mapexp.js';
import { landmarkGroups, mergeLandmarkGroup, LM_DEFAULT } from './landmark-groups.js';
import { NIGHTFX } from './night.js';
import { createFarBatch, farBatchSupported, MID_NAMES } from './landmark-batch.js';
import { createPictures, fits } from './landmark-pictures.js';
import { bakePositions, proxyCaster, proxyGeometrySteps, proxiesSupported, shadowSideOf } from '../core/shadow-proxy.js';
import { casterProxy } from '../core/caster-batch.js';
import { drain, inSlices, nextFrame } from '../core/slices.js';
import { detectDevice } from '../core/gpu-device.js';
import { switchedOff } from '../core/switches.js';

const BASE = 'assets/sf/landmarks/';
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();

// ---------------------------------------------------------------------------------------------- glow lights
// Additive point sprites with a minimum on-screen size so aviation lights stay visible from far away.
export function createGlow(maxCount, night = false) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(maxCount * 3);
  const col = new Float32Array(maxCount * 3);
  const size = new Float32Array(maxCount);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  if (night) geo.setAttribute('aBridge', new THREE.BufferAttribute(new Float32Array(maxCount), 1));
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 800 }, uMinPx: { value: 2.2 } },
    vertexShader: /* glsl */`
      attribute vec3 aColor; attribute float aSize;
#ifdef LM_NIGHT
      attribute float aBridge;
      varying float vBridge, vBridgeReach, vCrowd;
#endif
      uniform float uScale; uniform float uMinPx;
      varying vec3 vColor; varying float vFade;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float px = aSize * uScale / max(-mv.z, 0.1);
        float minPx = uMinPx;
#ifdef LM_NIGHT
        vBridge = aBridge;
        vBridgeReach = 1.0; vCrowd = 1.0;
        if (aBridge > 0.5 && mv.z < -0.1) {
          // The fixture lies inside a luminaire or a rope widened by half a pixel.
          // Move its depth to the near skin along the sightline, preserving screen XY and terrain occlusion.
          vBridgeReach = 1.0 - smoothstep(2200.0, 10000.0, length(mv.xyz));
          float lift = min(0.9 + (-mv.z) / uScale, 4.0);
          mv.xyz *= 1.0 - min(lift / (-mv.z), 0.45);
          minPx = mix(1.0, 3.5, vBridgeReach);
          // aBridge: metres between neighbouring lamps. Lamps whose smallest discs share pixels split the light, so a
          // bridge full of LEDs goes from single points to a soft glow and never to a white sheet (once no lamp can be told
          // from the next, the glow stays below the city's lights: 0.35 instead of 0.9).
          float apart = aBridge * uScale / (-mv.z * max(px, minPx));
          vCrowd = min(1.0, mix(0.35, 0.9, smoothstep(0.4, 1.0, apart)) * apart * apart);
        }
        vFade = clamp(px / minPx, step(0.5, aBridge) * 0.62, 1.0);
#else
        vFade = clamp(px / uMinPx, 0.35, 1.0);
#endif
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(px, minPx, 256.0);
        vColor = aColor;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor; varying float vFade;
#ifdef LM_NIGHT
      varying float vBridge, vBridgeReach, vCrowd;
#endif
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d) * 2.0;
        if (r > 1.0) discard;
        float halo = exp(-r * r * 5.0);
        float core = 1.0 - smoothstep(0.0, 0.32, r);
#ifdef LM_NIGHT
        if (vBridge > 0.5) {
          halo *= 1.0 - smoothstep(0.78, 1.0, r);
          core = 1.0 - smoothstep(0.12, 0.55, r);
        }
#endif
        gl_FragColor = vec4(vColor * (halo * 0.9 + core * 1.6) * vFade, 1.0);
#ifdef LM_NIGHT
        #include <colorspace_fragment>
        // SRC_ALPHA, ONE blending: dim even overlapping sRGB cores at long range.
        gl_FragColor.a *= vBridgeReach * vBridgeReach * vCrowd;
#endif
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  // night (docs/visual/gece.md "bridge"): aColor is linear (THREE.Color converts the hex colours) but was written to
  // the sRGB framebuffer as is, too dark and too saturated; the night program converts it.
  if (night) { mat.defines = { LM_NIGHT: 1 }; mat.customProgramCacheKey = () => 'lm-glow-night'; }
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 10;
  points.name = 'landmark_lights';
  points.userData.nodeObject = 'sf-landmark-lights';   // (node path: an instanced sprite, src/world-sf/node/ports.js)
  const lights = [];
  let lastT = -1, lastNight = -1, lastCount = -1, boundsDirty = false, blinking = [];
  return {
    points, lights,
    clear() { lights.length = 0; lastCount = -1; geo.setDrawRange(0, 0); },
    add(worldPos, color, sizeM, period, duty, phase, intensity, kind, bridgeFixture) {
      if (lights.length >= maxCount) return;
      const i = lights.length;
      pos.set([worldPos.x, worldPos.y, worldPos.z], i * 3);
      size[i] = sizeM;
      if (night) {
        geo.attributes.aBridge.setX(i, bridgeFixture || 0);   // (metres between lamps, 0: not a bridge's)
        geo.attributes.aBridge.needsUpdate = true;
      }
      const c = new THREE.Color(color);
      lights.push({ r: c.r, g: c.g, b: c.b, period, duty, phase, intensity, kind });
      geo.setDrawRange(0, lights.length);
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      // (bounds once per batch of adds, in update(): per add it walked the whole 8192-point buffer, 160 ms on SF's
      // ~1000 lights at every world-data rebuild, 0.7 s with a 4x slower CPU)
      boundsDirty = true;
    },
    /** Light i (in the order they were added) at another height. */
    setY(i, y) {
      if (i >= lights.length || pos[i * 3 + 1] === Math.fround(y)) return;
      pos[i * 3 + 1] = y;
      geo.attributes.position.needsUpdate = true;
      boundsDirty = true;
    },
    update(t, camera, renderer, night) {
      if (boundsDirty) { boundsDirty = false; geo.computeBoundingSphere(); }
      const h = renderer ? renderer.domElement.height : 900;
      mat.uniforms.uScale.value = h / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      // colours change with the day / night factor (all of them) and as a light blinks (that one: periods of 0.75 s and more, looked at 20 times a second)
      const all = Math.abs(night - lastNight) >= 0.01 || lights.length !== lastCount;
      if (!all && t - lastT < 0.05 && t >= lastT) return;
      lastT = t;
      if (all) { lastNight = night; lastCount = lights.length; blinking = []; }
      const A = geo.attributes.aColor;
      let from = -1, to = -1;
      for (let j = 0, n = all ? lights.length : blinking.length; j < n; j++) {
        const i = all ? j : blinking[j], L = lights[i];
        const on = !(L.period > 0) || ((t / L.period + L.phase) % 1) < L.duty;
        if (all) { if (L.period > 0) blinking.push(i); } else if (on === L.on) continue;
        L.on = on;
        // aviation lights are dimmer by day; navigation/street lights only at night
        const k = (L.kind === 'warn' ? 0.7 + 1.3 * night : L.kind === 'lamp' ? night * 1.2 : 0.25 + 0.9 * night) * L.intensity * (on ? 1 : 0.04);
        col[i * 3] = L.r * k; col[i * 3 + 1] = L.g * k; col[i * 3 + 2] = L.b * k;
        // (one upload for neighbours; what is far apart goes on its own)
        if (from >= 0 && !all && i - to > 64) { A.addUpdateRange(from * 3, (to - from + 1) * 3); from = i; }
        if (from < 0) from = i;
        to = i;
      }
      if (to < 0) return;
      // (only what changed: it was 38 KB 20 times a second over San Francisco, by day too. three empties the list as it uploads; while nothing is
      // drawn it would grow)
      A.addUpdateRange(from * 3, (to - from + 1) * 3);
      if (all || A.updateRanges.length > 64) { A.clearUpdateRanges(); A.addUpdateRange(0, lights.length * 3); }
      A.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------------------------------------- bridge necklaces
// Night (docs/visual/gece.md "bridge"): the LED "necklace" along the main cables of the Bosphorus suspension bridges,
// as glow points on each main cable between the towers (landmark-local frame: x across, y up = m MSL, z along the
// span). The cable is a parabola from the tower saddle (the towers' top obstruction lights: x, y, ±half) down to just
// above the deck at mid-span; x narrows from the saddle to the deck edge. Cool white, ~10 m apart.
const NECKLACE = {
  bogazici: { half: 537, saddleX: 16.5, saddleY: 164, midX: 15.3, midY: 71, step: 10 },
  fsm: { half: 545, saddleX: 19.4, saddleY: 164, midX: 17.6, midY: 70.5, step: 10 },
};
function necklaceLights(n) {
  const out = [], cnt = Math.round(2 * n.half / n.step);
  for (const side of [-1, 1]) {
    for (let i = 1; i < cnt; i++) {
      const z = -n.half + (2 * n.half * i) / cnt, u = (z / n.half) ** 2;
      // FSM: saturated violet / blue pearls (pastels clip to white under the core gain and read as the white tower wash)
      const lilac = n === NECKLACE.fsm && i % 3 !== 0;
      out.push({ p: [side * (n.midX + (n.saddleX - n.midX) * u), n.midY + (n.saddleY - n.midY) * u, z], c: lilac ? '#7a3cff' : n === NECKLACE.fsm ? '#2f6bff' : '#dbe8ff', s: n === NECKLACE.fsm ? 3.0 : 2.6, i: n === NECKLACE.fsm ? 1.45 : 1.25, k: 'lamp' });
    }
  }
  return out;
}

// collision grid: src/world-sf/landmark-collision.js (no three.js: the sim worker's world mirror uses it too)

// ---------------------------------------------------------------------------------------------- materials
// Thin ropes (suspenders, hand ropes) are centimetres wide: without MSAA they break into dashes at a distance.
// *_cable materials push their vertices out along the normal by up to one pixel across the rope.
const ROPE = { uLmPixel: { value: 0.001 } };
function widenRopes(m) {
  // The Bosphorus cards keep their physical diameters through LOD1 (4.2 km).
  const fadeScale = { value: m.name.startsWith('bs_') ? 0.5 : 1 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLmPixel = ROPE.uLmPixel;
    sh.uniforms.uLmFadeScale = fadeScale;
    sh.vertexShader = 'uniform float uLmPixel, uLmFadeScale;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec4 lmView = modelViewMatrix * vec4(transformed, 1.0);
        float lmDist = max(-lmView.z, 0.0);
        transformed += normalize(objectNormal) * (lmDist * uLmPixel * 0.5) * (1.0 - smoothstep(2500.0, 4000.0, lmDist * uLmFadeScale));
      }`);
  };
  m.customProgramCacheKey = () => 'lm-rope';
  m.userData.uniforms = { uLmPixel: ROPE.uLmPixel, uLmFadeScale: fadeScale };
}

function applyShadows(root, cast, receive) {
  const px = PROXIES.get(root);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
  if (px) { for (const o of px.sources) o.castShadow = false; px.mesh.castShadow = cast; px.mesh.receiveShadow = false; }
}

// ------------------------------------------------------------------------------------- one shadow draw per near LOD
// The casting LOD (LOD0) draws one shadow call per mesh and cascade (Oracle Park 10 meshes: 20 calls). Its opaque meshes
// cast through one shadow-only proxy per face side instead (src/core/shadow-proxy.js: the same shadow map); cut-out and
// see-through ones keep casting themselves. Terrain anchors move the sources' vertices: the proxy follows (refreshProxy).
// (built with the first casting: on low it was a merged copy of every near landmark for nothing; later applyShadows turns the
// proxy on or off with the LOD's casting)
const _pm = new THREE.Matrix4();
const BUILDING = new WeakMap();  // a model a landmark is made of right now → until then
const PROXIES = new WeakMap();   // LOD object → { mesh, sources } (not userData: Object3D.clone copies that)
const shown = (o, root) => { for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false; return true; };
const buildProxy = (obj, renderer, cast) => drain(proxySteps(obj, renderer, cast));
/** The same as a generator: a place to stop around the copy of the positions and every few thousand triangles of the sorting. */
export function* proxySteps(obj, renderer, cast) {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const bySide = new Map();
  obj.traverse((o) => {
    if (!proxyCaster(o) || o.userData.shadowProxy || !shown(o, obj)) return;
    if (_pm.multiplyMatrices(inv, o.matrixWorld).determinant() < 0) return;   // mirrored: three flips its faces, a baked copy would not
    const k = shadowSideOf(o.material); if (!bySide.has(k)) bySide.set(k, []); bySide.get(k).push(o);
  });
  // one proxy per LOD, for the face side with the most casters (the others keep casting themselves)
  let side = null, list = [];
  for (const [k, l] of bySide) if (l.length > list.length) { side = k; list = l; }
  if (list.length < 2 || !proxiesSupported(renderer)) return;   // (node path: no proxy, no geometry copy)
  const geometry = yield* proxyGeometrySteps(list.map((o) => o.geometry), list.map((o) => new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
  yield;
  const mesh = casterProxy(renderer, geometry, side);
  if (!mesh) return;
  mesh.name = `${obj.name || 'lod'}_shadow`;
  yield;
  if (mesh.recut) { const cut = yield* mesh.cutSteps(); yield; mesh.recut(cut); yield; }
  obj.add(mesh);
  mesh.updateMatrixWorld(true);   // (nothing else does in a StandingGroup: it would cast at the world's origin)
  PROXIES.set(obj, { mesh, sources: list });
  for (const o of list) o.castShadow = false;
  mesh.castShadow = cast;
}
/** Proxy vertices = the sources' vertices in the LOD object's frame (after placement / anchors). */
function refreshProxy(obj) {
  const px = PROXIES.get(obj);
  if (!px) return;
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const out = px.mesh.geometry.attributes.position;
  let v0 = 0;
  for (const o of px.sources) {
    const P = o.geometry.attributes.position;
    bakePositions(out.array, v0, P, _pm.multiplyMatrices(inv, o.matrixWorld));
    v0 += P.count;
  }
  out.needsUpdate = true;
  px.mesh.geometry.computeBoundingSphere();
  px.mesh.recut?.();
}

/** Shader pre-warm stand-in (world index.js): the material / shadow processing a landmark LOD `lod` gets. */
export function prepareLandmarkStandIn(obj, lod, shadowsOn, nightBridge = false) {
  const sink = { warn: [], lamp: [], bridge: nightBridge ? new Map() : null };
  prepareMaterials(obj, sink, { shadows: shadowsOn && lod < 2, cast: shadowsOn && lod === 0 });
}

/** Golden Gate towers at night: lit from below, the light fades with the height (y: m above the water). */
const TOWER_WASH = { lo: 25, hi: 215, foot: 1.15, top: 0.2 };
const towerWash = (y) => THREE.MathUtils.lerp(TOWER_WASH.foot, TOWER_WASH.top, THREE.MathUtils.smoothstep(y, TOWER_WASH.lo, TOWER_WASH.hi));
function washTower(m) {
  m.userData.towerWash = true;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vTowerWash;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vTowerWash = mix(${TOWER_WASH.foot}, ${TOWER_WASH.top}, smoothstep(${TOWER_WASH.lo}.0, ${TOWER_WASH.hi}.0, (modelMatrix * vec4(position, 1.0)).y))
        * (0.35 + 0.65 * abs(normalize(mat3(modelMatrix) * normal).x));`);   // (the faces along the road brighter than those across it: edges and set-backs read)
    sh.fragmentShader = 'varying float vTowerWash;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vTowerWash;');
  };
  m.customProgramCacheKey = () => 'lm-ggb-wash';
  m.needsUpdate = true;
}

export function bridgeNightEnabled(ctx) {
  return ctx.nightK > 0 && NIGHTFX.bridge && !ctx.renderer?.isWebGPURenderer;
}

export function prepareMaterials(root, sink, { shadows = true, cast = shadows } = {}) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = cast;
    o.receiveShadow = shadows;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      const n = m.name || '';
      if (n.includes('_emit')) {
        m.userData.baseEmissive ??= m.emissiveIntensity;
        const emitters = n.includes('warn') ? sink.warn : sink.lamp;
        if (!emitters.includes(m)) emitters.push(m);
      }
      if (sink.bridge && !m.userData.towerWash && /^ggb\d?_tower_emit$/.test(n)) washTower(m);
      // A prewarmed or shared material may already be prepared when the live night sink sees it.
      if (sink.bridge && !sink.bridge.has(m) &&
          (n.endsWith('_bridgeled') || (n.startsWith('bs_yss_') && n.endsWith('_cable')))) {
        // Tower flood colour per bridge (docs/visual/gece.md "bridge"): the three must read apart at night, so only YSS
        // keeps red towers; 15 Temmuz is washed warm white, FSM cool white (red stays on the blinking obstruction lights).
        const towerColor = n.startsWith('bs_bogazici_') ? 0xffd2a0 : n.startsWith('bs_fsm_') ? 0xd6e2ff : 0xfa2534;
        const whiteTower = n.endsWith('tower_bridgeled') && towerColor !== 0xfa2534;
        let color = towerColor;
        if (n.endsWith('_edge_bridgeled')) color = n.startsWith('bs_fsm_') ? 0xd4bbff : 0xff2921;
        if (n.endsWith('_suspender_cable')) color = 0x383842;
        const day = m.userData.bridgeDay ??= m.emissive.clone().multiplyScalar(m.emissiveIntensity).toArray();
        // (a white wash adds to a light albedo: weaker than the red so the panels and portals still read)
        const night = new THREE.Color(color).multiplyScalar(n.endsWith('_edge_bridgeled') ? 1.35 : whiteTower ? 0.42 : 0.82);
        m.emissive.fromArray(day);
        m.emissiveIntensity = 1;
        let towerNight;
        if (n.endsWith('_tower_bridgeled')) {
          towerNight = m.userData.towerNight ??= { value: 0 };
          const panels = n.startsWith('bs_bogazici_');
          const base = n.startsWith('bs_fsm_') ? 63 : 4;
          const top = n.startsWith('bs_yss_') ? 330 : 165;
          m.onBeforeCompile = sh => {
            sh.uniforms.uTowerNight = towerNight;
            sh.vertexShader = 'varying float vTowerWash;\n' + sh.vertexShader.replace('#include <begin_vertex>',
              `#include <begin_vertex>
               float h = (modelMatrix * vec4(position, 1.0)).y;
               vTowerWash = mix(1.32, 0.48, smoothstep(${base}.0, ${top}.0, h));
               ${panels ? 'vTowerWash *= 0.55 + 0.45 * abs(dot(normalize(mat3(modelMatrix) * normal), normalize(vec3(0.70, 0.16, -0.67))));' : ''}`);
            sh.fragmentShader = 'varying float vTowerWash; uniform float uTowerNight;\n' + sh.fragmentShader.replace(
              '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
               float wash = vTowerWash;
               ${panels ? 'wash *= clamp(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * 1.35, 0.22, 1.0);' : ''}
               totalEmissiveRadiance *= mix(1.0, wash, uTowerNight);`);
          };
          m.customProgramCacheKey = () => `lm-tower-wash-${base}-${top}-${panels}`;
          m.needsUpdate = true;
        }
        sink.bridge.set(m, { day: new THREE.Color().fromArray(day), night, towerNight });
      }
      if (m.userData.__lmPrepared) continue;
      m.userData.__lmPrepared = true;
      if (n.endsWith('_clip')) {
        m.transparent = false; m.alphaTest = 0.5; m.side = THREE.DoubleSide; m.depthWrite = true;
        m.alphaToCoverage = true;
      }
      if (n.endsWith('_blend')) { m.transparent = true; m.depthWrite = false; }
      if (n.includes('_glass')) { m.envMapIntensity = 1.4; }
      if (n.startsWith('bs_') && n.endsWith('_road') && m.map) m.map.anisotropy = 8;
      if (n.endsWith('_cable')) widenRopes(m);
    }
  });
}

// ---------------------------------------------------------------------------------------------- one draw per far LOD
// The far LODs (and any other LOD without textures) use 2–6 untextured, vertex-coloured standard materials that differ
// only in colour, roughness, metalness and lamp emission: 2–6 draw calls for a building a few dozen pixels tall, 25–85
// draw calls per frame in a city view (phone, İstanbul Bağcılar: 85 of 225). At load, the meshes of such an LOD are
// merged into one geometry that carries those parameters per vertex (colour × material colour, roughness, metalness,
// emission) and drawn with ONE shared material whose shader reads them instead of the uniforms: the same lighting, one
// draw call. Meshes with textures, see-through / cut-out / rope-widened / blinking / polygon-offset materials, a render
// order, or terrain anchors (re-snapped per vertex after placement) keep their own mesh; face sides are merged apart.
// The middle models (LOD1: seen from 0.6 to 6 km) join too, with their pictures as layers of an array (landmark-pictures.js): a view of İstanbul's old
// town had 35 draws and as many materials for them, a third of what the processor hands to the card. ?lmmid=0: as before.
const FAR = { lamp: { value: 0.02 }, warn: { value: 1 }, mats: new Map() };
const MID_MOST = 16384;   // vertices: a larger model keeps its own mesh (nothing is saved by copying it)
const PROXY = { enabled: true };
const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap', 'envMap', 'displacementMap'];
/** The shared far material for a face side (lamp emission follows FAR.lamp, set by the layer's update like the lamps). */
function farMaterial(side, batched = false) {
  const key = batched ? `batch${side}` : side;   // (a batch is its own program variant: one material each, no switching)
  let m = FAR.mats.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side });
  m.name = 'lm_far';
  m.userData.lmFar = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLmLamp = FAR.lamp;
    sh.vertexShader = 'attribute vec2 aLmPbr;\nattribute vec4 aLmEmit;\nuniform float uLmLamp;\nvarying vec2 vLmPbr;\nvarying vec3 vLmEmit;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLmPbr = aLmPbr;\n  vLmEmit = aLmEmit.rgb * mix(1.0, uLmLamp, aLmEmit.w);');
    sh.fragmentShader = 'varying vec2 vLmPbr;\nvarying vec3 vLmEmit;\n' + sh.fragmentShader
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vLmEmit;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLmPbr.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLmPbr.y;');
  };
  m.customProgramCacheKey = () => 'lm-far';
  m.userData.uniforms = { uLmLamp: FAR.lamp };   // (node path: read by src/world-sf/node/ports.js)
  FAR.mats.set(key, m);
  return m;
}
/** The middle models' material for a batch key (midKey): lm_far with pictures, warning lamps, and roughness and metalness as they are. */
function midMaterial(key, pictures) {
  const [side, , set] = key.split('|');
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: +side });
  m.name = 'lm_mid';
  const maps = { value: pictures.texture(set) };
  m.lmPictures = maps.value;   // (for the warm queue: it looks for textures among a material's own values)
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLmLamp = FAR.lamp; sh.uniforms.uLmWarn = FAR.warn; sh.uniforms.uLmMaps = maps;
    sh.vertexShader = 'attribute vec4 aLmPbr;\nattribute vec4 aLmEmit;\nuniform float uLmLamp, uLmWarn;\nvarying vec4 vLmPbr;\nvarying vec3 vLmEmit;\nvarying vec2 vLmUv;\n' + sh.vertexShader
      // (the building's place relative to the camera first, then its own metres: one after the other in world coordinates they lose half a millimetre, and
      // surfaces that share a plane, a cornice on its wall, would break up)
      .replace('#include <project_vertex>', `#ifdef USE_BATCHING
  vec3 lmAt = modelMatrix[3].xyz == vec3(0.0) ? -cameraPosition : (vec4(modelViewMatrix[3].xyz, 0.0) * viewMatrix).xyz;   // (the batch's place seen from the camera)
  vec4 mvPosition = vec4(mat3(viewMatrix) * (mat3(batchingMatrix) * transformed + (batchingMatrix[3].xyz + lmAt)), 1.0);
  gl_Position = projectionMatrix * mvPosition;
#else
  #include <project_vertex>
#endif`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLmPbr = aLmPbr; vLmUv = uv;\n  vLmEmit = aLmEmit.rgb * (aLmEmit.w > 1.5 ? uLmWarn : aLmEmit.w > 0.5 ? uLmLamp : 1.0);');
    sh.fragmentShader = 'uniform highp sampler2DArray uLmMaps;\nvarying vec4 vLmPbr;\nvarying vec3 vLmEmit;\nvarying vec2 vLmUv;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', 'vec4 lmMap = texture(uLmMaps, vec3(vLmUv, max(vLmPbr.z, 0.0)));\n  if (vLmPbr.z > -0.5) diffuseColor *= lmMap;')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vLmEmit;\n  vec4 lmGlow = texture(uLmMaps, vec3(vLmUv, max(vLmPbr.w, 0.0)));\n  if (vLmPbr.w > -0.5) totalEmissiveRadiance *= lmGlow.rgb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLmPbr.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLmPbr.y;');
  };
  m.customProgramCacheKey = () => 'lm-mid';
  return m;
}
/** What a middle model's merged mesh is drawn with: face side, does it receive shadows, which array of pictures ('': none). */
const midKey = (side, receive, set) => `${side}|${receive ? 1 : 0}|${set}`;
/** Can this mesh join its LOD's merged far mesh? (see above) `pictures`: that of a middle model, with pictures, warning lamps and
 *  opaque glass (its envMapIntensity does nothing: three takes the scene's for a material without an envMap of its own). */
function farMergeable(o, bridgeMaterials, pictures = null) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.userData.lmFar) return false;
  const m = o.material, g = o.geometry, n = m.name || '';
  if (/_(cloth|flag)$/.test(o.name)) return false;   // (a mission lowers the flag along its pole: src/missions/systems/show/flag.js)
  if (!m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.transparent || m.alphaTest > 0 || m.opacity < 1 || m.flatShading || m.wireframe) return false;
  if (bridgeMaterials?.has(m) || n.endsWith('_cable') || n.endsWith('_clip') || n.endsWith('_blend') || (!pictures && (n.includes('_glass') || n.includes('warn')))) return false;
  if ((m.envMapIntensity !== 1 && !pictures) || !m.toneMapped || !m.fog || m.visible === false || m.polygonOffset || !m.depthWrite || !m.depthTest || !m.colorWrite || m.blending !== THREE.NormalBlending) return false;
  if (!o.visible || o.renderOrder || !o.frustumCulled || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  for (const k of TEX_SLOTS) if (m[k] && !(pictures && (k === 'map' || k === 'emissiveMap') && fits(m[k]))) return false;
  if (pictures && (m.userData.towerWash || g.attributes.position?.count > MID_MOST || ((m.map || m.emissiveMap) && !g.attributes.uv) || (m.map && m.emissiveMap && pictures.keyOf(m.map) !== pictures.keyOf(m.emissiveMap)))) return false;
  if (!g.attributes.position || !g.attributes.normal || Object.keys(g.morphAttributes || {}).length) return false;
  if (g.attributes._anchor && g.attributes._anchor.itemSize !== 3) return false;
  return true;
}
const _col = new THREE.Vector3();
/** Anchored meshes re-snap by shifting their own Y (applyAnchors): merged, the shift is applied along the LOD's Y, the same
 *  thing only when the mesh → LOD transform keeps Y as it is (no tilt, no Y scale). */
function anchorKeepsY(M) { _col.setFromMatrixColumn(M, 1); return Math.abs(_col.x) < 1e-6 && Math.abs(_col.y - 1) < 1e-6 && Math.abs(_col.z) < 1e-6; }
/** An attribute's values as plain numbers, one vertex after the other (its own array where it is that already: three's getters cost ten times the copy). */
function numbers(a) {
  const n = a.itemSize, d = a.isInterleavedBufferAttribute ? a.data : null, src = d ? d.array : a.array;
  if (!d && src instanceof Float32Array) return src;
  const out = new Float32Array(a.count * n), step = d ? d.stride : n, at = d ? a.offset : 0;
  const k = a.normalized && !(src instanceof Float32Array) ? 1 / { Int8Array: 127, Uint8Array: 255, Uint8ClampedArray: 255, Int16Array: 32767, Uint16Array: 65535, Int32Array: 2147483647, Uint32Array: 4294967295 }[src.constructor.name] : 1;
  for (let i = 0, o = 0, s = at; i < a.count; i++, s += step) for (let j = 0; j < n; j++) { const v = src[s + j] * k; out[o++] = k !== 1 && v < -1 ? -1 : v; }
  return out;
}
/** Merge the mergeable meshes of an LOD object into one far mesh per face side; returns the draw calls saved.
 *  `min`: fewest meshes worth merging (1: a single mesh too, for the far batch). `undo`: far mesh → puts its sources back. `pictures`: a middle model, for the middle batch (per array of pictures; `receives`: shadows fall on it). */
export const collapseLod = (...a) => drain(collapseSteps(...a));
/** The same as a generator: a place to stop every 4,096 vertices; the object changes between two of them only. */
export function* collapseSteps(obj, bridgeMaterials, min = 2, pictures = null, receives = true, undo = null) {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const bySide = new Map();
  const M = new THREE.Matrix4(), N = new THREE.Matrix3();
  obj.traverse((o) => {
    if (!farMergeable(o, bridgeMaterials, pictures) || o.userData.shadowProxy) return;
    if (o.geometry.attributes._anchor && !anchorKeepsY(M.multiplyMatrices(inv, o.matrixWorld))) return;
    const k = o.material.side; if (!bySide.has(k)) bySide.set(k, []); bySide.get(k).push(o);
  });
  const layer = new Map();   // material → layers of its pictures, [map, emissiveMap]
  if (pictures) for (const [side, all] of [...bySide]) {
    bySide.delete(side);
    const sets = new Map(), bare = [];
    for (const o of all) {
      const m = o.material, t = m.map || m.emissiveMap;
      if (!t) { bare.push(o); continue; }
      if (!layer.has(m)) { layer.set(m, [m.map ? pictures.layer(m.map) : -1, m.emissiveMap ? pictures.layer(m.emissiveMap) : -1]); yield; }
      const [a, b] = layer.get(m);
      if ((m.map && a < 0) || (m.emissiveMap && b < 0)) continue;   // (no room in the array: it keeps its own mesh)
      const k = pictures.keyOf(t); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(o);
    }
    // what has no picture goes with the largest group that has
    let most = null;
    for (const [k, l] of sets) if (!most || l.length > sets.get(most).length) most = k;
    if (bare.length) { most ??= pictures.sets.keys().next().value ?? ''; sets.set(most, [...(sets.get(most) || []), ...bare]); }
    for (const [k, l] of sets) {
      l.sort((a, b) => a.material.id - b.material.id);   // (surfaces at one depth: the later one shows, as when each was drawn for itself)
      const parts = [[]]; let n = 0;
      for (const o of l) { n += o.geometry.attributes.position.count; if (n > MID_MOST) { parts.push([]); n = o.geometry.attributes.position.count; } parts[parts.length - 1].push(o); }
      parts.forEach((p, i) => { if (p.length) bySide.set(`${midKey(side, receives, k)}|${i}`, p); });
    }
  }
  let saved = 0;
  for (const [key, list] of bySide) {
    if (list.length < min) continue;
    const side = list[0].material.side;
    let nV = 0, nI = 0;
    for (const o of list) { const g = o.geometry; nV += g.attributes.position.count; nI += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), col = new Float32Array(nV * 3);
    const pbr = pictures ? new Float32Array(nV * 4) : new Uint8Array(nV * 2), emit = new Float32Array(nV * 4), uvs = pictures ? new Float32Array(nV * 2) : null;
    // terrain anchors travel with their vertices (a source without them: ground -100 = never re-snapped, anchorShift)
    const anchored = list.some((o) => o.geometry.attributes._anchor);
    const anc = anchored ? new Float32Array(nV * 3) : null;
    const idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
    let v0 = 0, i0 = 0;
    for (const o of list) {
      const g = o.geometry, m = o.material, P = g.attributes.position, n = P.count, X = numbers(P), Nn = numbers(g.attributes.normal);
      const C = m.vertexColors && g.attributes.color ? numbers(g.attributes.color) : null, cn = C ? C.length / n : 0;
      const y0 = g.attributes._anchor && g.userData.y0 ? g.userData.y0 : null;   // (a shared geometry an earlier copy already re-snapped: its design heights)
      M.multiplyMatrices(inv, o.matrixWorld);
      N.getNormalMatrix(M);
      const e = M.elements, f = N.elements;
      const lamp = m.userData.baseEmissive !== undefined, w = lamp ? ((m.name || '').includes('warn') ? 2 : 1) : 0;
      const ek = lamp ? m.userData.baseEmissive : m.emissiveIntensity;
      const er = m.emissive.r * ek, eg = m.emissive.g * ek, eb = m.emissive.b * ek, { r, g: gr, b: bl } = m.color;
      const [mapAt, glowAt] = layer.get(m) || [-1, -1], U = mapAt >= 0 || glowAt >= 0 ? numbers(g.attributes.uv) : null;
      const r8 = Math.round(THREE.MathUtils.clamp(m.roughness, 0, 1) * 255), m8 = Math.round(THREE.MathUtils.clamp(m.metalness, 0, 1) * 255);
      for (let i = 0, k = v0; i < n; i++, k++) {
        const a = i * 3, b = k * 3, x = X[a], y = y0 ? y0[i] : X[a + 1], z = X[a + 2], nx = Nn[a], ny = Nn[a + 1], nz = Nn[a + 2];
        const py = e[1] * x + e[5] * y + e[9] * z + e[13];
        pos[b] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[b + 1] = py; pos[b + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const u = f[0] * nx + f[3] * ny + f[6] * nz, v = f[1] * nx + f[4] * ny + f[7] * nz, t = f[2] * nx + f[5] * ny + f[8] * nz, q = 1 / (Math.sqrt(u * u + v * v + t * t) || 1);
        nor[b] = u * q; nor[b + 1] = v * q; nor[b + 2] = t * q;
        col[b] = C ? C[i * cn] * r : r; col[b + 1] = C ? C[i * cn + 1] * gr : gr; col[b + 2] = C ? C[i * cn + 2] * bl : bl;
        if (!pictures) { pbr[k * 2] = r8; pbr[k * 2 + 1] = m8; }
        else { const c = k * 4; pbr[c] = m.roughness; pbr[c + 1] = m.metalness; pbr[c + 2] = mapAt; pbr[c + 3] = glowAt; if (U) { uvs[k * 2] = U[i * 2]; uvs[k * 2 + 1] = U[i * 2 + 1]; } }
        const wash = m.userData.towerWash ? towerWash(py) * (0.35 + 0.65 * Math.abs(u * q)) : 1, d = k * 4;
        emit[d] = er * wash; emit[d + 1] = eg * wash; emit[d + 2] = eb * wash; emit[d + 3] = w;
        if ((i & 4095) === 4095) yield;
      }
      if (anc) {
        const A = g.attributes._anchor;
        if (A) anc.set(numbers(A), v0 * 3); else for (let i = 0; i < n; i++) anc[(v0 + i) * 3 + 1] = -100;
      }
      yield;
      if (g.index) { const I = g.index.array, c = g.index.count; for (let j = 0; j < c; j++) idx[i0 + j] = I[j] + v0; i0 += c; }
      else { for (let j = 0; j < n; j++) idx[i0 + j] = v0 + j; i0 += n; }
      v0 += n;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aLmPbr', pictures ? new THREE.BufferAttribute(pbr, 4) : new THREE.BufferAttribute(pbr, 2, true));
    if (pictures) geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aLmEmit', new THREE.BufferAttribute(emit, 4));
    if (anc) geo.setAttribute('_anchor', new THREE.BufferAttribute(anc, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    yield;
    geo.computeBoundingBox();
    yield;
    geo.computeBoundingSphere();
    yield;
    const far = new THREE.Mesh(geo, farMaterial(side));
    far.name = `${obj.name || 'lod'}_far`;
    far.userData.lmFar = true;
    if (pictures) far.userData.lmKey = key.slice(0, key.lastIndexOf('|'));
    far.castShadow = list.some((o) => o.castShadow);
    far.receiveShadow = list.some((o) => o.receiveShadow);
    obj.add(far);
    if (undo) { const from = list.map((o) => o.parent); undo.set(far, () => { far.removeFromParent(); list.forEach((o, i) => from[i].add(o)); }); }
    for (const o of list) o.removeFromParent();
    saved += list.length - 1;
  }
  return saved;
}

// ---------------------------------------------------------------------------------------------- landmarks
function placementY(def, terrain) {
  if (def.base !== 'terrain' || !terrain) return def.y || 0;
  // lowest ground under the footprint (foundations extend below the model origin)
  const pts = def.footprint || [[0, 0]];
  const c = Math.cos(-def.heading), s = Math.sin(-def.heading);
  let h = Infinity;
  for (const [lx, lz] of pts) {
    const wx = def.origin.x + lx * c + lz * s, wz = def.origin.z - lx * s + lz * c;
    h = Math.min(h, terrain.getHeight(wx, wz));
  }
  if (!Number.isFinite(h)) h = 0;
  return Math.max(h, def.minY ?? -Infinity) + (def.dy || 0);
}

// Ground anchors: buildings of multi-building sites (Alcatraz, Painted Ladies, ...) carry their design ground height;
// each one is re-snapped to the loaded terrain (over water the design height is kept, e.g. piers).
function anchorShift(ctx, group, ax, g, az, cache) {
  if (g <= -99) return 0;
  const key = `${Math.round(ax * 2)},${Math.round(az * 2)}`;
  let s = cache.get(key);
  if (s !== undefined) return s;
  s = 0;
  const t = ctx.terrain;
  if (t) {
    _v.set(ax, 0, az).applyMatrix4(ctx.regionView ? group.matrix : group.matrixWorld);
    const h = t.getHeight(_v.x, _v.z);
    const water = t.isWater ? t.isWater(_v.x, _v.z) : false;
    if (Number.isFinite(h) && !water) s = THREE.MathUtils.clamp(h - g, -40, 40) - group.position.y;
  }
  cache.set(key, s);
  return s;
}

/**
 * Puts the anchored buildings of a geometry on their ground: y = y as modelled + shift(ax, ground, az). A building's vertices
 * stand together, so each run of one anchor asks once, and only runs whose shift changed are written (asking per vertex took
 * 0.17 s on SF's piers, and every buffer went up again although nothing had moved). False: nothing moved.
 */
const RUNS = new WeakMap();   // geometry → its runs (not userData: BufferGeometry.clone shares that)
export function shiftAnchors(geo, shift) {
  const pos = geo.attributes.position, an = geo.attributes._anchor;
  if (!geo.userData.y0) geo.userData.y0 = Float32Array.from({ length: pos.count }, (_, i) => pos.getY(i));
  let runs = RUNS.get(geo);
  if (!runs) {
    RUNS.set(geo, runs = []);
    let r = null;
    for (let i = 0; i < pos.count; i++) {
      const x = an.getX(i), g = an.getY(i), z = an.getZ(i);
      if (r && r.x === x && r.g === g && r.z === z) r.end = i + 1; else runs.push(r = { from: i, end: i + 1, x, g, z, s: null });
    }
  }
  const y0 = geo.userData.y0;
  let moved = false;
  for (const r of runs) {
    const s = shift(r.x, r.g, r.z);
    if (s === r.s) continue;
    r.s = s; moved = true;
    for (let i = r.from; i < r.end; i++) pos.setY(i, y0[i] + s);
  }
  if (!moved) return false;
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return true;
}

/** A landmark stands still: its matrices change in place() and when an LOD is added, never per frame. three recomposed every
 *  node of every loaded LOD, hidden ones too, in each render (İstanbul: 470 nodes, 0.2 ms). settle() is the update. */
export class StandingGroup extends THREE.Group {
  updateMatrixWorld() {}
  settle() { super.updateMatrixWorld(true); }
}

const tick = () => new Promise((r) => setTimeout(r, 16));
/** In flight, before a building of `batches` shows for the first time: their pictures (a new array, or the layers it brought) and the buffers of a new
 *  batch go to the card, each in a frame of its own. (The warm queue has the first upload of an array where it takes textures at all, not later layers.) */
async function sendAhead(ctx, into, batches) {
  const r = ctx.renderer;
  if (!ctx.playable || !r?.initTexture) return;
  for (const b of batches) {
    const t = b.material.lmPictures;
    if (t) { await tick(); if (r.getContext().isContextLost()) return; try { r.initTexture(t); } catch { /* the first draw tries again */ } }
    await into.send(b);
  }
}
class Landmark {
  constructor(def, ctx, parent, sink, qs) {
    this.def = def;
    this.ctx = ctx;
    this.sink = sink;
    this.qs = qs;                 // shared quality state { lodScale, shadows }
    this.group = new StandingGroup();
    // Fixed within its survey, but its parent follows the World flight.
    if (ctx.regionView) this.group.updateMatrixWorld = THREE.Group.prototype.updateMatrixWorld;
    this.group.name = `landmark_${def.id}`;
    this.inst = def.instances || null;
    this.group.rotation.y = -def.heading;
    this.place();
    parent.add(this.group);
    this.lods = def.lods.map(() => null);     // loaded Object3D per LOD
    this.pending = def.lods.map(() => null);
    this.joined = def.lods.map(() => null);   // per LOD the merged meshes that a batch draws (batchOf)
    this.retryAt = def.lods.map(() => 0);     // a LOD that failed (connection, memory) is asked for again after this
    this.tries = def.lods.map(() => ({}));    // (its counts: core/assets.js retryIn)
    this.shown = -1;
    const b = def.bounds || { min: [-100, 0, -100], max: [100, 100, 100] };
    this.bmin = b.min; this.bmax = b.max;
    this.placedLevel = this.terrainLevel();
  }

  /** Lowest terrain height level (terrain.levelAt) under the origin and the corners of the bounds: placement and
   *  anchors depend on it; -1 when the terrain cannot tell. */
  terrainLevel() {
    const t = this.ctx.terrain;
    if (!t || !t.levelAt) return -1;
    const { def } = this, c = Math.cos(-def.heading), s = Math.sin(-def.heading);
    let lv = t.levelAt(def.origin.x, def.origin.z);
    for (const [lx, lz] of [[this.bmin[0], this.bmin[2]], [this.bmax[0], this.bmin[2]], [this.bmin[0], this.bmax[2]], [this.bmax[0], this.bmax[2]]]) {
      lv = Math.min(lv, t.levelAt(def.origin.x + lx * c + lz * s, def.origin.z - lx * s + lz * c));
    }
    return lv;
  }
  get onTerrain() { return this.def.base === 'terrain' || !!this.def.anchored; }

  /** (Re)compute the vertical placement from the terrain (called again once the terrain has streamed in). */
  place() {
    const { def, ctx } = this;
    if (this.bmin) this.placedLevel = Math.max(this.placedLevel ?? -1, this.terrainLevel());
    this.baseY = this.def.instances && def.base === 'terrain' ? 0 : placementY(def, ctx.terrain);
    this.group.position.set(def.origin.x, this.baseY, def.origin.z);
    this.group.settle();
    this.inv = (ctx.regionView ? this.group.matrix : this.group.matrixWorld).clone().invert();
    if (def.instances && def.base === 'terrain' && ctx.terrain) {
      // every copy sits on the ground under it
      this.inst = def.instances.map((p) => {
        _v.set(p[0], 0, p[2]).applyMatrix4(ctx.regionView ? this.group.matrix : this.group.matrixWorld);
        const g = ctx.terrain.getHeight(_v.x, _v.z);
        return [p[0], (Number.isFinite(g) ? Math.max(g, def.minY ?? -Infinity) : 0) + (p[1] || 0), p[2], p[3] || 0, p[4] || 1];
      });
    }
    // refresh already-built instanced meshes / anchored buildings (one still waiting for its programs: admit)
    this.placements = (this.placements || 0) + 1;
    this.anchorCache = new Map();
    for (const holder of this.lods || []) {
      if (!holder) continue;
      if (holder.userData.instanced) this.writeInstances(holder);
      this.applyAnchors(holder);
    }
    for (let i = 0; this.joined && i < this.joined.length; i++) this.refreshJoined(i);
  }

  applyAnchors(obj) {
    let moved = false;
    const shift = (ax, g, az) => anchorShift(this.ctx, this.group, ax, g, az, this.anchorCache);
    obj.traverse((o) => { if (o.isMesh && o.geometry.attributes._anchor && shiftAnchors(o.geometry, shift)) moved = true; });
    if (moved) refreshProxy(obj);
  }

  writeInstances(holder) {
    const tmp = new THREE.Object3D();
    for (const im of holder.children) {
      this.inst.forEach((p, k) => {
        tmp.position.set(p[0], p[1] || 0, p[2]);
        tmp.rotation.set(0, p[3] || 0, 0);
        tmp.scale.setScalar(p[4] || 1);
        tmp.updateMatrix();
        _m.multiplyMatrices(tmp.matrix, im.userData.base);
        im.setMatrixAt(k, _m);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
  }

  distanceTo(pos) {
    _v.copy(pos).applyMatrix4(this.inv);
    const dx = Math.max(this.bmin[0] - _v.x, 0, _v.x - this.bmax[0]);
    const dy = Math.max(this.bmin[1] - _v.y, 0, _v.y - this.bmax[1]);
    const dz = Math.max(this.bmin[2] - _v.z, 0, _v.z - this.bmax[2]);
    return Math.hypot(dx, dy, dz);
  }

  /** Farther than this the model is neither drawn nor downloaded: the map's streaming radius, and the landmark's own
   *  `hide` distance (small things: a pixel or two there), scaled like the LOD distances. */
  reach() { return Math.min(this.ctx.map?.landmarkStreamRadius || Infinity, (this.def.hide || Infinity) * this.qs.lodScale); }

  wantedLod(dist) {
    const L = this.def.lods, k = this.qs.lodScale;
    for (let i = 0; i < L.length; i++) if (dist < L[i].dist * k) return i;
    return L.length - 1;
  }

  /** Shadow flags for LOD i under the current quality: only the nearest LOD casts, LOD0/LOD1 receive. */
  shadowFlags(i) {
    const on = this.qs.shadows && this.def.shadows !== false;
    return { cast: on && i === 0, receive: on && i < 2 };
  }

  castsByProxy(i) { return i === 0 && !this.inst && PROXY.enabled; }
  castByProxy(obj, i) { if (this.castsByProxy(i)) buildProxy(obj, this.ctx.renderer, true); }

  setShadows(o, i) {
    const f = this.shadowFlags(i);
    applyShadows(o, f.cast, f.receive);
    if (f.cast && !PROXIES.has(o)) this.castByProxy(o, i);   // (loaded while shadows were off)
  }
  applyQuality() { this.lods.forEach((o, i) => { if (o) this.setShadows(o, i); }); }

  /** An LOD that waited for its programs and textures is ready. place() and applyQuality() only know the ready ones, so
   *  what they did meanwhile is done for it now (`was`: as it was when it was built). */
  admit(obj, i, was) {
    if (this.placements !== was.placements) {
      if (obj.userData.instanced) this.writeInstances(obj);
      this.applyAnchors(obj);
      this.refreshJoined(i);
    }
    const f = this.shadowFlags(i);
    if (f.cast !== was.cast || f.receive !== was.receive) this.setShadows(obj, i);
    this.lods[i] = obj;
  }

  load(i) {
    if (this.lods[i] || this.pending[i]) return this.pending[i] || Promise.resolve(this.lods[i]);
    if (this.retryAt[i] > performance.now()) return Promise.resolve(null);
    const url = this.def.lods[i].url;
    let was = null, made = null, ready = null;
    this.pending[i] = this.ctx.loader.loadGLTF(url).then(async (gltf) => {
      let obj = gltf.scene;
      while (BUILDING.has(obj)) await BUILDING.get(obj);   // (another landmark is making its own of the same model: one after the other)
      BUILDING.set(gltf.scene, new Promise((done) => { ready = () => { BUILDING.delete(gltf.scene); ready = null; done(); }; }));
      const run = (steps) => (this.ctx.playable ? inSlices(steps, nextFrame) : drain(steps));   // (a big one takes 50 ms or more: not in one frame of a flight)
      if (obj.parent) {   // (a second landmark on the same model: a copy, without the first one's shadow proxy)
        obj = obj.clone();
        const px = []; obj.traverse((o) => { if (o.userData.shadowProxy) px.push(o); });
        for (const o of px) o.removeFromParent();
      }
      const f = this.shadowFlags(i);
      was = { ...f, placements: this.placements };
      prepareMaterials(obj, this.sink, { shadows: f.receive, cast: f.cast });
      if (this.inst) obj = this.instantiate(obj);
      const undo = new Map();
      if (!this.inst && FAR.enabled) {   // one draw call for the untextured materials
        const t0 = performance.now(), to = this.batchOf(i);
        try { const n = await run(collapseSteps(obj, this.sink.bridge, to ? 1 : 2, to?.pictures, i < 2 && this.def.shadows !== false, undo)); FAR.saved += n; } catch (e) { console.warn(`[landmarks] ${url} not merged:`, e); }   // (what was not merged draws itself)
        FAR.ms += performance.now() - t0;
      }
      if (this.def.anchored) this.applyAnchors(obj);
      if (f.cast && this.castsByProxy(i)) await run(proxySteps(obj, this.ctx.renderer, true));   // (before hiding)
      obj.visible = false;
      this.group.add(made = obj);
      ready();
      obj.updateMatrixWorld(true);
      const batches = new Set();
      const into = this.inst ? null : this.batchOf(i);
      if (into) {   // drawn with all the others in one call (landmark-batch.js)
        const far = [], taken = []; let undone = false;
        obj.traverse((o) => { if (o.userData.lmFar) far.push(o); });
        for (const o of far) {
          try { batches.add(into.add(o, this.ctx.copied?.has(url))); taken.push(o); } catch (e) { console.warn(`[landmarks] ${url} not in the batch:`, e); undo.get(o)?.(); undone = true; }   // (no memory for another batch: its sources draw themselves)
        }
        if (undone && this.def.anchored) this.applyAnchors(obj);
        if (taken.length) this.joined[i] = taken;
        obj.updateMatrixWorld(true);
      }
      // shaders compiled before the LOD can be shown (not synchronously in the frame that first draws it)
      if (!this.ctx.precompile) return obj;
      const wait = [this.ctx.precompile(obj, true)];   // (its textures too: it was asked for because it is about to show)
      for (const b of batches) wait.push(b.userData.compiled ??= this.ctx.precompile(b, true));
      return Promise.all(wait).then(() => sendAhead(this.ctx, into, batches)).then(() => obj);
    }).then((obj) => {
      if (obj) this.admit(obj, i, was);
      return obj;
    }).catch((e) => {
      ready?.();
      if (made && this.lods[i] !== made) made.removeFromParent();   // (half ready: not left behind next to the next try's)
      const wait = retryIn(this.tries[i], e);
      if (wait !== null) {   // connection lost, no memory just now: the other LODs stay on screen, this one is requested again later
        this.pending[i] = null;
        this.retryAt[i] = performance.now() + wait;
        reportLoadFailure('landmarks', url, e, true);
        return null;
      }
      console.error(`[landmarks] ${url}`, e);   // missing or damaged model: not asked for again
      this.failed = true;
    });
    return this.pending[i];
  }

  /** The batch that draws LOD i: the far one for the coarsest, only where it neither casts nor receives shadows; the middle one for those between it and
   *  LOD0, which casts. null: the LOD draws itself. */
  batchOf(i) { return (i >= 2 && i === this.def.lods.length - 1 ? this.ctx.farBatch : i >= 1 ? this.ctx.midBatch : null) || null; }
  refreshJoined(i) { if (this.joined[i]) for (const m of this.joined[i]) this.batchOf(i).refresh(m); }
  /** Which LOD's merged meshes are drawn (-1: none). */
  showJoined(i) {
    if (i === this.joinedOn) return;
    this.joined.forEach((l, k) => { if (l && (k === i) !== (k === this.joinedOn)) for (const m of l) this.batchOf(k).show(m, k === i); });
    this.joinedOn = i;
  }

  // many copies of the same model (cranes, ...): one InstancedMesh per mesh
  instantiate(obj) {
    const holder = new THREE.Group();
    holder.userData.instanced = true;
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!o.isMesh) return;
      const im = new THREE.InstancedMesh(o.geometry, o.material, this.inst.length);
      im.castShadow = o.castShadow; im.receiveShadow = o.receiveShadow;
      im.userData.base = o.matrixWorld.clone();
      holder.add(im);
    });
    this.writeInstances(holder);
    return holder;
  }

  update(camPos) {
    const d = this.distanceTo(camPos);
    this.group.visible = d <= this.reach();
    if (!this.group.visible) { this.showJoined(-1); return; }
    const want = this.wantedLod(d);
    // prefetch the next finer LOD a bit early
    const pre = this.wantedLod(Math.max(0, d - 800));
    if (!this.lods[want]) this.load(want);
    if (pre !== want && !this.lods[pre]) this.load(pre);
    // show the wanted LOD if loaded, else the nearest loaded one (prefer coarser → finer)
    let show = -1;
    if (this.lods[want]) show = want;
    else {
      for (let k = want + 1; k < this.lods.length && show < 0; k++) if (this.lods[k]) show = k;
      for (let k = want - 1; k >= 0 && show < 0; k--) if (this.lods[k]) show = k;
    }
    if (show !== this.shown) {
      this.lods.forEach((o, k) => { if (o) o.visible = k === show; });
      this.shown = show;
    }
    this.showJoined(show);
  }
}


/** Mean distance between neighbouring lamps (m): lamps per occupied 30 m cube, as if each cube held one sheet of them. */
export function lampSpacing(lights, cell = 30) {
  const cells = new Set(lights.map((L) => L.p.map((v) => Math.floor(v / cell)).join()));
  return Math.max(1, cell / Math.sqrt(Math.max(1, lights.length / Math.max(1, cells.size))));
}
export async function createLandmarks(ctx) {
  const base = ctx.map ? `${ctx.map.assets}landmarks/` : BASE;   // the active map's (src/maps/index.js)
  const root = new THREE.Group();
  root.name = 'landmarks';
  const empty = { object: root, update() {}, heightAt: () => -Infinity, spanAt: (x, z, out = {}) => Object.assign(out, { bottom: -Infinity, top: -Infinity }), hitTest: () => null, query: { kind: 'empty', snapshot: () => [] }, ready: Promise.resolve() };
  let index;
  try {
    index = await ctx.loader.loadJSON(`${base}index.json`);
  } catch (e) {
    if (isNetworkError(e)) throw e;   // connection lost, not a missing build
    (ctx.map && ctx.map.id !== 'sf' ? console.info : console.warn)(`[landmarks] no ${base}index.json yet`, e.message);
    return empty;
  }
  // ?mapexp=e+ (İstanbul comparison prototype): re-modelled Galata Kulesi from assets/ist/_exp/landmarks/
  if (mapExpOn(ctx.map) && MAPEXP >= 4) {
    for (const d of index.landmarks || []) {
      if (d.id !== 'galata_kulesi') continue;
      d.lods = d.lods.map((l) => ({ ...l, url: l.url.replace('assets/ist/landmarks/', 'assets/ist/_exp/landmarks/') }));
      console.info('[mapexp] galata_kulesi from assets/ist/_exp/landmarks/');
    }
  }
  // Landmark groups (İstanbul, landmark-groups.js): also load <base>index_<group>.json for the map's default groups
  // (ist: 'ty', the mosque kit: sultanahmet_ty ... "replaces" the live sultanahmet ...) and every group listed in ?lm=
  // (comma separated, e.g. ?lm=a). ?lm=old: none of the default groups (the old mosque models). Ids already in index.json
  // are kept from index.json; an added entry with "replaces": "<id>" takes the place of that live landmark.
  const mapId = ctx.map ? ctx.map.id : null;
  const lmGroups = typeof location === 'undefined' ? [] : landmarkGroups(new URLSearchParams(location.search), mapId);
  const lmDefaults = (mapId && LM_DEFAULT[mapId]) || [];
  for (const g of lmGroups) {
    const tag = lmDefaults.includes(g) ? `lm ${g} (default)` : `?lm=${g}`;
    try {
      const extra = await ctx.loader.loadJSON(`${base}index_${g}.json`);
      const { added, removed } = mergeLandmarkGroup(index, extra);
      console.info(`[landmarks] ${tag}: +${added.length} from index_${g}.json${removed.length ? `, replacing ${removed.join(', ')}` : ''}`);
    } catch (e) {
      if (isNetworkError(e)) throw e;
      console.info(`[landmarks] ${tag}: no ${base}index_${g}.json`, e.message);
    }
  }
  const sink = { warn: [], lamp: [] };
  // ?lmfar=0: every far-LOD mesh keeps its own material (A/B)
  FAR.enabled = typeof location === 'undefined' || new URLSearchParams(location.search).get('lmfar') !== '0';
  FAR.saved = 0; FAR.ms = 0;
  // ?lmshadowproxy=0: every LOD0 mesh casts itself again (A/B)
  PROXY.enabled = typeof location === 'undefined' || new URLSearchParams(location.search).get('lmshadowproxy') !== '0';
  // graphics quality (CONTRACTS-SF.md §8): LOD distance scale + shadow policy, shared by every landmark
  const qs = { lodScale: 1, shadows: true, traffic: 1 };
  const readQuality = (q) => {
    if (!q) return;
    if (Number.isFinite(q.landmarkLodScale)) qs.lodScale = q.landmarkLodScale;
    if (typeof q.shadows === 'boolean') qs.shadows = q.shadows;
    qs.traffic = q.id === 'low' ? 0.35 : q.id === 'medium' ? 0.7 : 1;
  };
  readQuality(ctx.quality);
  const nightBridge = bridgeNightEnabled(ctx);
  if (nightBridge) {
    sink.bridge = new Map();
    for (const def of index.landmarks) {
      const necklace = NECKLACE[def.id];
      if (necklace || def.bridgeLights) def.lights = [
        ...(def.lights || []), ...(def.bridgeLights || []), ...(necklace ? necklaceLights(necklace) : []),
      ];
    }
  }
  const joins = !ctx.regionView && FAR.enabled && farBatchSupported(ctx.renderer), pictures = joins && new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('lmmid') !== '0' && !switchedOff('middle', detectDevice()) ? createPictures() : null;
  const small = ctx.quality?.deviceClass === 'phone' || ctx.quality?.deviceClass === 'tablet';
  const midBatch = pictures && createFarBatch(root, (key) => midMaterial(key, pictures), {
    vertices: (key) => (key.startsWith(`${THREE.FrontSide}|1|`) ? 1 << 15 : 1 << 13) >> (small ? 1 : 0),   // (double-sided and unshaded ones are few; 84 bytes a vertex, here and on the card)
    names: MID_NAMES, name: 'lm_mid_batch', near: true, keyOf: (mesh) => mesh.userData.lmKey, prepare: (b, key) => { b.userData.receives = key.split('|')[1] === '1'; b.receiveShadow = qs.shadows && b.userData.receives; },
  });
  if (midBatch) { midBatch.pictures = pictures; midBatch.open(midKey(THREE.FrontSide, true, '')); }   // (its program is linked behind the loading screen)
  const urls = index.landmarks.flatMap((d) => d.lods.map((l) => l.url)), copied = new Set(urls.filter((u, i) => urls.indexOf(u) !== i));   // (models of several landmarks: the later ones are copies)
  const lctx = joins ? Object.create(ctx, { farBatch: { value: createFarBatch(root, (side) => farMaterial(side, true)) }, midBatch: { value: midBatch }, copied: { value: copied } }) : ctx;
  const items = index.landmarks.map((def) => new Landmark(def, lctx, root, sink, qs));
  const groundAt = (x, z) => (ctx.terrain ? ctx.terrain.getHeight(x, z) : 0);
  let collision = createCollision(groundAt);
  const query = { kind: 'prims', sink: null, snapshot: () => [exportPrims(collision)] };   // (sim worker's world mirror)
  const glow = createGlow(8192, nightBridge);
  root.add(glow.points);

  // World-space collision primitives and lights. build: the whole grid from nothing (start, replace()). Otherwise the same
  // primitives and lights in the same order at the heights the terrain gives now, a few at a time (each yield is a place
  // to stop for this frame): on the ground a landmark only moves up or down, so grid, order and tree zones stay.
  const moved = new Set();   // primitives whose height changed since the worker's mirror was last told
  function* worldData(build) {
    if (build) { collision = createCollision(groundAt); glow.clear(); moved.clear(); }
    const q = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    const clear = [];   // tree clearing zones (world x, z) of the placed models -> ctx.treeClear (clear-zones.js)
    let n = 0, lights = 0, steps = 0;
    for (const it of items) {
      const { def, group } = it;
      const yawW = -def.heading;
      const copies = it.inst ? it.inst : [[0, 0, 0, 0, 1]];
      for (const inst of copies) {
        const tm = new THREE.Matrix4().compose(new THREE.Vector3(inst[0], inst[1] || 0, inst[2]),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), inst[3] || 0), new THREE.Vector3().setScalar(inst[4] || 1));
        const world = (ctx.regionView ? group.matrix : group.matrixWorld).clone().multiply(tm);
        const yawI = yawW + (inst[3] || 0);
        const sc = inst[4] || 1;
        if (!it.anchorCache) it.anchorCache = new Map();
        const dy = (p) => (p.ga ? anchorShift(ctx, group, p.ga[0], p.ga[1], p.ga[2], it.anchorCache) : 0);
        for (const p of def.collision || []) {
          if ((++steps & 31) === 0) yield;
          const nm = p.n || def.name;
          if (p.t === 'box') {
            q.set(p.c[0], p.c[1] + dy(p), p.c[2]).applyMatrix4(world);
            if (build) collision.addBox(q.x, q.y, q.z, p.h[0] * sc, p.h[1] * sc, p.h[2] * sc, yawI + (p.yaw || 0), nm, p.grade);
            else if (collision.setBoxY(collision.prims[n], q.y)) moved.add(n);
            n++;
          } else if (p.t === 'cap') {
            const s = dy(p);
            a.set(p.a[0], p.a[1] + s, p.a[2]).applyMatrix4(world);
            b.set(p.b[0], p.b[1] + s, p.b[2]).applyMatrix4(world);
            if (build) collision.addCapsule(a.x, a.y, a.z, b.x, b.y, b.z, p.r * sc, nm, !!p.g);
            else if (collision.setCapsuleY(collision.prims[n], a.y, b.y, !!p.g)) moved.add(n);
            n++;
          }
        }
        const apart = build && def.bridgeLights ? lampSpacing(def.bridgeLights) * sc : 0;
        for (const L of def.lights || []) {
          if ((++steps & 31) === 0) yield;
          q.set(L.p[0], L.p[1] + dy(L), L.p[2]).applyMatrix4(world);
          if (build) glow.add(q, L.c, L.s, L.per, L.duty, L.ph, L.i ?? 1, L.k || 'warn', apart && L.k === 'lamp' && !L.far ? apart : 0);   // (far: a lamp that does not fade)
          else glow.setY(lights, q.y);
          lights++;
        }
        if (build) for (const poly of def.clear || []) clear.push(poly.map((p) => { q.set(p[0], 0, p[1]).applyMatrix4(world); return [q.x, q.z]; }));
      }
    }
    if (!build) return;
    if (ctx.treeClear) ctx.treeClear.set('landmarks', clear);
    if (query.sink) query.sink({ t: 'lm', lazy: () => exportPrims(collision) });   // the sim worker's world mirror rebuilds too
  }
  let pass = null;   // (a height pass under way: refine())
  function buildWorldData() { pass = null; for (const _ of worldData(true)); }
  buildWorldData();
  // the terrain may still be streaming: re-place terrain-based landmarks once it is ready
  if (ctx.terrain && ctx.terrain.ready && typeof ctx.terrain.ready.then === 'function') {
    ctx.terrain.ready.then(() => {
      if (!items.some((it) => it.def.base === 'terrain')) return;
      for (const it of items) if (it.def.base === 'terrain') it.place();
      buildWorldData();
    }).catch(() => {});
  }

  // moving traffic on the bridges (loaded in the background; never blocks the layer)
  let traffic = null, trafficStarted = false;
  function startTraffic() {
    trafficStarted = true;
    createTraffic(ctx, items, (obj) => prepareMaterials(obj, sink, { shadows: false }))
      .then(async (tr) => {
        if (!tr) return;
        if (ctx.precompile) await ctx.precompile(tr.object, true);   // (on the Türkiye map the cars come with the first bridge in sight, in flight)
        traffic = tr; tr.setDensity(qs.traffic); root.add(tr.object);
      })
      .catch((e) => console.warn('[landmarks] traffic', e));
  }
  if (!ctx.map?.landmarkStreamRadius) startTraffic();

  // On a regional map adjacent cities can be hundreds of kilometres apart.
  // Keep distant metadata for collision and navigation, fetch those meshes on approach.
  const focus = new THREE.Vector3(ctx.focus?.x ?? 0, 300, ctx.focus?.z ?? 0);
  const initial = [];
  for (const it of items) {
    if (it.distanceTo(focus) > it.reach()) continue;
    const last = it.def.lods.length - 1;
    initial.push(it.load(last));
    const w = it.wantedLod(it.distanceTo(focus));
    if (w !== last) initial.push(it.load(w));
  }
  const ready = Promise.all(initial).then(() => { for (const it of items) it.update(focus); });
  // Landmarks on the ground are placed on the terrain loaded at the time; where finer heights arrive later (streaming,
  // the pinned cells that follow the start) a landmark within REFINE_R of the camera is placed again and the collision /
  // light heights follow (levels only count upward). At most every 3 s, and REFINE_MS a frame: in one go it was 13-24 ms on
  // a fast Mac (İstanbul: 10,000 primitives), several times that on a slow CPU.
  const REFINE_R = ctx.map?.landmarkStreamRadius ? 12000 : 6000, REFINE_MS = 1;
  let refineTimer = 3;
  const finer = [];   // landmarks to place again
  const refine = (dt, cam) => {
    if (!pass && (refineTimer -= dt) <= 0) {
      refineTimer = 3;
      for (const it of items) if (it.onTerrain && it.distanceTo(cam) <= REFINE_R && it.terrainLevel() > (it.placedLevel ?? -1)) finer.push(it);
      if (finer.length) pass = (function* () { while (finer.length) { finer.pop().place(); yield; } yield* worldData(false); })();
    }
    if (!pass) return;
    const t0 = performance.now();
    do { if (pass.next().done) pass = null; } while (pass && performance.now() - t0 < REFINE_MS);
    if (!query.sink) moved.clear();   // (no mirror: a new one starts from a snapshot)
    else if (moved.size) query.sink({ t: 'ly', lazy: () => { const m = exportHeights(collision, moved); moved.clear(); return m; } });
  };

  // day/night from the scene's sun (SunLight / directional light elevation)
  let sunLight = null;
  let sunCheck = 0;   // s until the next scene search for the sun (a full traverse: not every frame)
  let night = 0, nightOverride = null;   // (setNight: the environment's night factor wins over the light search)
  let t = 0;
  const camPos = new THREE.Vector3();
  function findSun() {
    let best = null;
    // the environment's sun is a three.js SunLight (isSunLight, direction from its position, no target); a
    // DirectionalLight elsewhere (as src/world-sf/airports.js findSun)
    ctx.scene.traverse((o) => { if ((o.isDirectionalLight || o.isSunLight) && (!best || o.intensity > best.intensity)) best = o; });
    return best;
  }

  return {
    object: root,
    ready,
    update(dt, camera) {
      t += dt;
      camera.getWorldPosition(camPos);
      for (const it of items) {
        it.update(camPos);
        if (!trafficStarted && it.group.visible && it.def.traffic?.length) startTraffic();
      }
      refine(dt, camPos);
      if (traffic) traffic.update(dt, camPos);
      sunCheck -= dt;
      if (nightOverride != null) night = nightOverride;
      else if ((!sunLight || !sunLight.parent) && sunCheck <= 0) { sunLight = findSun(); sunCheck = sunLight ? 0 : 2; }
      if (nightOverride == null && sunLight) {
        _v.copy(sunLight.position);
        if (sunLight.target) _v.sub(sunLight.target.position);
        const el = _v.normalize().y;
        night = THREE.MathUtils.clamp((0.12 - el) / 0.2, 0, 1);
      }
      for (const m of sink.lamp) m.emissiveIntensity = m.userData.baseEmissive * (0.02 + night);
      if (nightBridge) for (const [m, colors] of sink.bridge) {
        m.emissive.lerpColors(colors.day, colors.night, night);
        if (colors.towerNight) colors.towerNight.value = night;
      }
      FAR.lamp.value = 0.02 + night;   // (merged far LODs: the same lamp factor)
      const blinkOn = ((t / 1.5) % 1) < 0.5;
      for (const m of sink.warn) m.emissiveIntensity = m.userData.baseEmissive * (blinkOn ? 1 : 0.05);
      FAR.warn.value = blinkOn ? 1 : 0.05;
      glow.update(t, camera, ctx.renderer, night);
      const hpx = ctx.renderer ? ctx.renderer.domElement.height : 900;
      ROPE.uLmPixel.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, hpx);
    },
    /** Night factor 0..1 from the environment (src/world-sf/environment.js `night`); null: from the sun light again. */
    setNight(v) { nightOverride = v; },
    heightAt: (x, z) => collision.heightAt(x, z),
    // { bottom, top } of the obstacles at (x, z); bottom is the deck/cable underside for bridges, -Infinity for grounded
    // obstacles (see createCollision). Pass `out` to avoid allocating.
    spanAt: (x, z, out) => collision.spanAt(x, z, out),
    hitTest: (x, y, z, r) => collision.hitTest(x, y, z, r),
    query,
    replace() { for (const it of items) it.place(); buildWorldData(); },
    /** Live quality change (CONTRACTS-SF.md §8): q.landmarkLodScale scales the LOD switch distances, q.shadows
     * (false = no landmark shadows; otherwise only the nearest LOD casts), traffic density 35 % / 70 % / 100 %. */
    setQuality(q) {
      readQuality(q);
      for (const it of items) { it.applyQuality(); it.shown = -2; }    // force the LOD re-selection on next update
      if (midBatch) for (const b of midBatch.batches()) b.receiveShadow = qs.shadows && b.userData.receives;
      if (traffic) traffic.setDensity(qs.traffic);
    },
    // debug / tooling
    items, get collision() { return collision; }, get farSaved() { return FAR.saved; }, get farMs() { return FAR.ms; },
  };
}
