// The weather's list (cloud-field.js) as three nested volumes around the camera, coarser the further out. Each voxel holds how far away the
// nearest cloud body is, so a ray crosses clear air in a few steps, and a second volume how much sun and sky reach it, so a tower shades the
// deck beside it and the inside of a storm is dark. Nothing in the field moves, so a voxel is worked out once: the volumes wrap around, and
// as the camera flies only the strips that enter at the far edge are filled, a few slices per frame.
import * as THREE from 'three';

/** Altitudes (m over the sea) the volumes span. */
export const FLOOR = 900, SLICES = 64, STEP_UP = 190;
export const LEVELS = [{ n: 256, voxel: 100, clear: 3000 }, { n: 256, voxel: 250, clear: 5000 }, { n: 256, voxel: 800, clear: 8000 }];
const SOFT = 90;                  // m: how softly bodies melt together
const SHADE = { n: 512, size: 120000 };   // the ground's shade map: texels, m
const LIGHT_DIV = 2;              // light voxels per body voxel and axis: 1 / 2

/** GLSL: the integer hash and the ground noise of cloud-field.js, bit for bit. */
const PATCH_GLSL = /* glsl */`
uniform int uSeed;
float cellHash(int i, int j, int k) {
  int h = (i * 374761393) ^ (j * 668265263) ^ (k * 1274126177) ^ (uSeed * 1103515245);
  h = (h ^ int(uint(h) >> 13u)) * 1274126177; h = (h ^ int(uint(h) >> 16u)) * int(2246822519u); h ^= int(uint(h) >> 15u);
  return float(uint(h)) / 4294967296.0;
}
float patchAt(vec2 p, float size, int k) {
  p /= size; ivec2 c = ivec2(floor(p)); vec2 f = p - vec2(c); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cellHash(c.x, c.y, k), cellHash(c.x + 1, c.y, k), f.x), mix(cellHash(c.x, c.y + 1, k), cellHash(c.x + 1, c.y + 1, k), f.x), f.y);
}
`;

/** GLSL: read the volumes. bodyAt(p): p = (x, altitude, z) in the world -> (distance to the body, clear distance, wisp, size). */
export const VOLUME_GLSL = /* glsl */`
uniform highp sampler3D tBody0, tBody1, tBody2, tLight0, tLight1, tLight2;
uniform vec4 uDeckAt;     // the sheets' lowest and highest places (m)
uniform vec4 uBox[3];     // the part of each volume that is filled: x0, z0, x1, z1
const vec3 BOX = vec3(${LEVELS.map((l) => (l.n * l.voxel).toFixed(1)).join(', ')});
const float CLEAR[3] = float[3](${LEVELS.map((l) => l.clear.toFixed(1)).join(', ')});
vec3 boxCoord(vec3 p, float size) { return vec3(p.xz / size, (p.y - ${FLOOR.toFixed(1)}) / ${(SLICES * STEP_UP).toFixed(1)}); }
/** How deep inside a level's filled part a place lies, 1 = well inside, 0 = at its edge. */
float inBox(vec3 p, int l, float size) { vec4 b = uBox[l]; vec2 e = min(p.xz - b.xy, b.zw - p.xz) / (size * 0.09); return min(e.x, e.y); }
int levelAt(vec3 p, float dither) { return inBox(p, 0, BOX.x) > dither ? 0 : inBox(p, 1, BOX.y) > dither ? 1 : 2; }
// (8 bits a channel: distance -660 .. 540 m, clear distance 0 .. LEVELS[].clear; the depth towards the sun as sqrt(depth / 66). Each voxel
// is rounded up or down by chance (grain): rounded alike, a slow change would show as lines across the whole inside of a cloud)
vec4 bodyOf(vec3 p, int l) {
  vec4 m;
  if (l == 0) m = textureLod(tBody0, boxCoord(p, BOX.x), 0.0);
  else if (l == 1) m = textureLod(tBody1, boxCoord(p, BOX.y), 0.0);
  else if (inBox(p, 2, BOX.z) > 0.0) m = textureLod(tBody2, boxCoord(p, BOX.z), 0.0);
  else return vec4(540.0, 3000.0, 0.0, 1.0);
  return vec4(m.x * 1200.0 - 660.0, m.y * CLEAR[l], m.zw);
}
/** The same without a seam: where a level ends, its distances run over into the next one's. */
vec4 bodyAt(vec3 p) {
  float e = inBox(p, 0, BOX.x); int l = 0;
  if (e <= 0.0) { e = inBox(p, 1, BOX.y); l = 1; if (e <= 0.0) { l = 2; e = 1.0; } }
  vec4 m = bodyOf(p, l);
  if (e < 1.0) m = mix(bodyOf(p, l + 1), m, e);
  return m;
}
/** How far a ray at the altitude h, climbing "up" per metre, stays clear of the sheets' heights (m); far when it is between them. */
float toDeck(float h, float up) {
  vec4 d = (uDeckAt - h) / (abs(up) < 1e-4 ? 1e-4 : up);   // (the way to each sheet's lower and upper side; the one it nears counts)
  float a = h < uDeckAt.x ? d.x : h > uDeckAt.y ? d.y : 1e6, b = h < uDeckAt.z ? d.z : h > uDeckAt.w ? d.w : 1e6;
  return min(a < 0.0 ? 1e6 : a, b < 0.0 ? 1e6 : b) + 40.0;
}
vec4 lightOf(vec3 p, int l) {
  vec4 m = l == 0 ? textureLod(tLight0, boxCoord(p, BOX.x), 0.0) : l == 1 ? textureLod(tLight1, boxCoord(p, BOX.y), 0.0) : textureLod(tLight2, boxCoord(p, BOX.z), 0.0);
  return vec4(m.x * m.x * 66.0, m.yzw);
}
vec4 lightAt(vec3 p) {
  float e = inBox(p, 0, BOX.x); int l = 0;
  if (e <= 0.0) { e = inBox(p, 1, BOX.y); l = 1; if (e <= 0.0) { l = 2; e = 1.0; } }
  vec4 m = lightOf(p, l);
  if (e < 1.0) m = mix(lightOf(p, l + 1), m, e);
  return m;
}
`;

const GRAIN_GLSL = /* glsl */`
vec4 grain(vec3 p) { uvec3 v = uvec3(p) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return (vec4(vec3(v) / 4294967295.0, 0.5) - 0.5) / 255.0; }
`;
const V = 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function createCloudVolume({ stage, field, sunDir }) {
  const renderer = stage.renderer, sheets = field.recipe.decks.slice(0, 2),
    uniforms = { uBox: { value: LEVELS.map(() => new THREE.Vector4()) }, uDeckAt: { value: new THREE.Vector4(...[0, 1].flatMap((i) => (sheets[i] ? [sheets[i].base - 130 - STEP_UP, sheets[i].base + 130 + sheets[i].thick * 1.5 + STEP_UP] : [-1e9, 1e9]))) } };
  const half = (w, h) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const cube = (n, m) => {
    const t = new THREE.WebGL3DRenderTarget(n, n, m, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.wrapR = THREE.ClampToEdgeWrapping;
    t.scissorTest = true;
    return t;
  };
  const levels = LEVELS.map((l, k) => ({ ...l, k, body: cube(l.n, SLICES), light: cube(l.n / LIGHT_DIV, SLICES / LIGHT_DIV), x: null, z: null, jobs: [] }));
  levels.forEach((l, k) => { uniforms[`tBody${k}`] = { value: l.body.texture }; uniforms[`tLight${k}`] = { value: l.light.texture }; });
  const sums = half(Math.max(...LEVELS.map((l) => l.n)), Math.max(...LEVELS.map((l) => l.n)));
  sums.scissorTest = true;

  // ---- 1. the puffs of one slice, added up: weights exp(-distance / soft), so that bodies melt into each other. In alpha
  // the nearest of them all: how far a ray may go without looking ----
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  const splat = new THREE.RawShaderMaterial({
    name: 'cloud-puffs', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    uniforms: { uRect: { value: new THREE.Vector4() }, uH: { value: 0 }, uClear: { value: 1 } },
    vertexShader: /* glsl */`
      in vec3 position; in vec4 aPlace, aSize, aShape; uniform vec4 uRect; uniform float uH, uClear;   // uRect: x0, z0, 1 / width, 1 / depth (m)
      out vec3 vP; flat out vec4 vR; flat out vec4 vS; flat out float vBase;
      void main() {
        float reach = uClear, r = max(aSize.x, aSize.z) + reach;
        vec2 at = aPlace.xz + position.xy * r;
        vP = vec3(at.x - aPlace.x, uH - aPlace.y, at.y - aPlace.z); vR = aSize; vS = aShape; vBase = uH - aPlace.w;
        gl_Position = abs(vP.y) > aSize.y + reach ? vec4(2.0, 2.0, 2.0, 1.0) : vec4((at - uRect.xy) * uRect.zw * 2.0 - 1.0, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      precision highp float; uniform float uClear; in vec3 vP; flat in vec4 vR; flat in vec4 vS; flat in float vBase; out vec4 outColor;
      void main() {
        vec3 p = vec3(dot(vP.xz, vS.xy), vP.y, dot(vP.xz, vec2(-vS.y, vS.x))), a = p / vR.xyz, b = a / vR.xyz;
        float k0 = length(a), k1 = length(b), d = k1 > 1e-7 ? k0 * (k0 - 1.0) / k1 : -min(vR.x, vR.y);
        // the flat underside: inside the body its distance runs 2.5 times as fast, so the lobes dent it less than the sides
        float under = vBase < 0.0 ? -vBase : -2.5 * vBase, e = max(60.0 - abs(d - under), 0.0);
        d = max(d, under) + e * e / 240.0;
        float w = d > 700.0 ? 0.0 : exp(-max(d, ${(-SOFT * 8).toFixed(1)}) / ${SOFT.toFixed(1)});
        outColor = vec4(w, w * vS.z, w * vS.w, max(1.0 - length(max(vec3(abs(p) - vR.xyz), 0.0)) / uClear, 0.0));   // (the box around it: never further than the body)
      }`,
  });
  const splatMesh = new THREE.Mesh(geo, splat), splatScene = new THREE.Scene();
  splatMesh.frustumCulled = false; splatScene.matrixWorldAutoUpdate = false; splatScene.add(splatMesh);

  // ---- 2. sums -> distance, and the sheets ----
  const decks = sheets;
  const bodyMat = new THREE.RawShaderMaterial({
    name: 'cloud-body', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { tSums: { value: sums.texture }, uSeed: { value: field.seed }, uH: { value: 0 }, uAt: { value: new THREE.Vector4() }, uFrom: { value: new THREE.Vector2() }, uClear: { value: 1 },
      uDeck: { value: [0, 1].map((i) => (decks[i] ? new THREE.Vector4(decks[i].base, decks[i].thick, decks[i].cover, 1) : new THREE.Vector4(0, 0, 0, 0))) }, uDeckLook: { value: [0, 1].map((i) => new THREE.Vector2(decks[i]?.wisp ?? 0, decks[i]?.size ?? 1)) } },
    vertexShader: V,
    fragmentShader: /* glsl */`
      precision highp float; precision highp int; uniform sampler2D tSums; uniform float uH, uClear; uniform vec4 uAt; uniform vec2 uFrom; uniform vec4 uDeck[2]; uniform vec2 uDeckLook[2]; out vec4 outColor;
      ${GRAIN_GLSL}
      ${PATCH_GLSL}
      void main() {
        vec2 px = gl_FragCoord.xy - uFrom, at = uAt.xy + px * uAt.z;     // the voxel's place in the world
        vec4 s = texelFetch(tSums, ivec2(px), 0);
        for (int i = 0; i < 2; i++) if (uDeck[i].w > 0.0) {
          vec4 D = uDeck[i]; int k = 20 + i * 10;
          // how much sheet there is here: over 0 = some, about 0.25 = its full thickness
          float c = 0.40 * patchAt(at, 52000.0, k) + 0.34 * patchAt(at, 14000.0, k + 1) + 0.26 * patchAt(at, 5200.0, k + 2);
          float v = (c - 0.5) * 1.35 + D.z - 0.5, full = clamp(v * 4.0, 0.0, 1.0);
          float base = D.x + 260.0 * (patchAt(at, 31000.0, k + 4) - 0.5), top = base + D.y * (0.3 + 0.7 * full) * (0.45 + 0.5 * patchAt(at, 7000.0, k + 5) + 0.55 * patchAt(at, 1900.0, k + 6));
          float under = uH < base ? base - uH : (base - uH) * 2.5, d = max(max(under, uH - top), -v * 5500.0);
          float w = exp(-max(d, ${(-SOFT * 8).toFixed(1)}) / ${SOFT.toFixed(1)});
          s.rgb += vec3(w, w * uDeckLook[i].x, w * uDeckLook[i].y); if (uH > D.x - ${(130 + 2 * STEP_UP).toFixed(1)} && uH < D.x + D.y * 1.5 + ${(130 + 2 * STEP_UP).toFixed(1)}) s.a = max(s.a, 1.0 - max(-v * 5500.0, 0.0) / uClear);   // (above and below it the ray itself finds the sheet: toDeck)
        }
        float w = max(s.x, 1e-9);
        outColor = grain(vec3(gl_FragCoord.xy, uH)) + clamp(vec4((-${SOFT.toFixed(1)} * log(s.x + 0.0028) + 660.0) / 1200.0, 1.0 - s.a, s.y / w, s.z / w), 0.0, 1.0);
      }`,
  });

  // ---- 3. how much light arrives: optical depth to the sun, share of open sky, share of open ground ----
  const lightMat = new THREE.RawShaderMaterial({
    name: 'cloud-light', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { ...uniforms, uH: { value: 0 }, uAt: { value: new THREE.Vector4() }, uFrom: { value: new THREE.Vector2() }, uFirst: { value: 60 }, uSunDir: { value: sunDir } },
    vertexShader: V,
    fragmentShader: /* glsl */`
      precision highp float; precision highp int; uniform float uH, uFirst; uniform vec4 uAt; uniform vec2 uFrom; uniform vec3 uSunDir; out vec4 outColor;
      ${GRAIN_GLSL}
      ${VOLUME_GLSL}
      /** Optical depth from p along d: clear air is crossed at once, bodies in steps that grow with the distance. */
      float along(vec3 p, vec3 d, float first, float grow, int n) {
        float t = first * 0.5, od = 0.0;
        for (int i = 0; i < n; i++) {
          vec3 q = p + d * t; if (q.y > ${(FLOOR + SLICES * STEP_UP).toFixed(1)} || q.y < ${FLOOR.toFixed(1)} || od > 66.0) break;
          vec4 m = bodyOf(q, levelAt(q, 0.0)); float s = max(first, t * grow);
          if (m.x > 0.0) { t += max(max(m.x, m.y - 150.0), s * 0.5); continue; }
          od += (1.0 - smoothstep(-190.0, -20.0, m.x + m.w * 60.0)) * mix(0.030, 0.006, m.z) * s; t += s;
        }
        return od;
      }
      void main() {
        vec2 at = uAt.xy + (gl_FragCoord.xy - uFrom) * uAt.z; vec3 p = vec3(at.x, uH, at.y);
        float sky = exp(-0.55 * along(p, vec3(0.0, 1.0, 0.0), uFirst * 1.5, 0.4, 10)) * 0.36;
        for (int i = 0; i < 4; i++) { vec2 a = i == 0 ? vec2(1, 0) : i == 1 ? vec2(0, 1) : i == 2 ? vec2(-1, 0) : vec2(0, -1); sky += exp(-0.55 * along(p, normalize(vec3(a.x, 0.62, a.y)), uFirst * 1.5, 0.4, 9)) * 0.16; }
        outColor = grain(vec3(gl_FragCoord.xy, uH)) + vec4(sqrt(min(along(p, uSunDir, uFirst, 0.07, 56) / 66.0, 1.0)), sky, exp(-0.55 * along(p, vec3(0.0, -1.0, 0.0), uFirst * 1.5, 0.4, 9)), 1.0);
      }`,
  });

  // ---- 4. what the clouds leave of the sunlight on the ground: a map for the terrain's shader (terrain-material.js, SF_CLOUD_SHADE) ----
  const shades = [0, 1].map(() => new THREE.WebGLRenderTarget(SHADE.n, SHADE.n, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }));
  for (const t of shades) t.scissorTest = true;
  const shadeMat = new THREE.RawShaderMaterial({
    name: 'cloud-shade', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { ...uniforms, uAt: { value: new THREE.Vector4() }, uSunDir: { value: sunDir.clone() } }, vertexShader: V,
    fragmentShader: /* glsl */`
      precision highp float; precision highp int; uniform vec4 uAt; uniform vec3 uSunDir; out vec4 outColor;
      ${VOLUME_GLSL}
      void main() {
        vec3 p = vec3(uAt.x + gl_FragCoord.x * uAt.z, ${FLOOR.toFixed(1)}, uAt.y + gl_FragCoord.y * uAt.z), d = uSunDir / max(uSunDir.y, 0.08); float od = 0.0;
        for (int i = 0; i < 40; i++) { p += d * (i < 24 ? 100.0 : 240.0); vec4 m = bodyOf(p, levelAt(p, 0.0)); od += (1.0 - smoothstep(-260.0, -60.0, m.x + m.w * 60.0)) * mix(0.02, 0.002, m.z) * (i < 24 ? 100.0 : 240.0); p += d * (i < 24 ? 100.0 : 240.0); }
        outColor = vec4(0.36 + 0.64 * exp(-0.5 * od));   // (a thick cloud still lets some light through, spread all around)
      }`,
  });
  const shade = { texture: shades[0].texture, at: new THREE.Vector4(0, 0, 0, 0), sun: sunDir.clone(), changed: 0 };   // at: x0, z0, 1 / size (m), 0 until there is one; sun: the one it was made with (on World the sun turns with the grid, in flight)
  let shadeAt = null, shadeRow = 0, shadeGoal = null, front = 0;
  /** The map again, `rows` rows of it at a time, when the camera has moved on, the volumes have changed or the sun has turned (by half a degree). */
  function shadeStep(cam, rows) {
    if (!shadeGoal) {
      const x = Math.round(cam.x / 4000) * 4000 - SHADE.size / 2, z = Math.round(cam.z / 4000) * 4000 - SHADE.size / 2;
      if (shadeAt && shadeAt.x === x && shadeAt.z === z && shadeAt.fills === stats.fills && shade.sun.distanceToSquared(sunDir) < 1e-4) return;
      // (the volumes first; but at many times the speed they are never ready, and a map the camera is about to leave is worse than a coarse one)
      if (levels.some((l) => l.jobs.length) && !(shadeAt && Math.max(Math.abs(x - shadeAt.x), Math.abs(z - shadeAt.z)) >= SHADE.size / 5)) return;
      shadeGoal = { x, z, fills: stats.fills }; shadeRow = 0; shadeMat.uniforms.uSunDir.value.copy(sunDir);
    }
    const t = shades[1 - front], h = Math.min(rows, SHADE.n - shadeRow);
    t.viewport.set(0, 0, SHADE.n, SHADE.n); t.scissor.set(0, shadeRow, SHADE.n, h);
    shadeMat.uniforms.uAt.value.set(shadeGoal.x, shadeGoal.z, SHADE.size / SHADE.n, 0);
    stage.pass(shadeMat, t);
    if ((shadeRow += h) < SHADE.n) return;
    front = 1 - front; shadeAt = shadeGoal; shadeGoal = null;
    shade.texture = t.texture; shade.at.set(shadeAt.x, shadeAt.z, 1 / SHADE.size, 1); shade.sun.copy(shadeMat.uniforms.uSunDir.value); shade.changed++;
  }

  // ---- which strips are missing, and the work on them ----
  const wrap = (i, n) => ((i % n) + n) % n;
  /** A strip of voxels [x0, x1) x [z0, z1) cut where the volume wraps around. */
  function pieces(l, x0, z0, x1, z1) {
    const out = [], cut = (a, b) => { const r = []; while (a < b) { const e = Math.min(b, a + l.n - wrap(a, l.n)); r.push([a, e]); a = e; } return r; };
    for (const [a, b] of cut(x0, x1)) for (const [c, d] of cut(z0, z1)) out.push({ x: a, z: c, w: b - a, h: d - c, tx: wrap(a, l.n), tz: wrap(c, l.n) });
    return out;
  }
  const stats = { slices: 0, puffs: 0, fills: 0 };
  function load(l, piece) {   // the puffs that reach into this piece
    const v = l.voxel, x0 = piece.x * v, z0 = piece.z * v, x1 = x0 + piece.w * v, z1 = z0 + piece.h * v, m = l.clear, list = [];
    for (const c of field.cells(x0 - m, z0 - m, x1 + m, z1 + m)) for (const p of c.puffs) {
      const r = Math.max(p.rx, p.rz) + m;
      if (p.x + r > x0 && p.x - r < x1 && p.z + r > z0 && p.z - r < z1 && p.rx > v * 0.4) list.push(p);
    }
    const A = new Float32Array(list.length * 4), B = new Float32Array(A.length), C = new Float32Array(A.length);
    list.forEach((p, i) => { A.set([p.x - x0, p.y, p.z - z0, p.base], i * 4); B.set([p.rx, p.ry, p.rz, 0], i * 4); C.set([p.c, p.s, p.wisp, p.size], i * 4); });
    stats.puffs += list.length;
    return { count: list.length, A, B, C };
  }
  const attribute = (name, data) => { const a = new THREE.InstancedBufferAttribute(data, 4); a.setUsage(THREE.StreamDrawUsage); geo.setAttribute(name, a); };
  let loaded = null;
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  function bodySlice(l, job, y) {
    const { piece } = job, v = l.voxel, h = FLOOR + (y + 0.5) * STEP_UP;
    if (loaded !== job) {
      job.puffs ||= load(l, piece); geo.dispose();   // (three keeps the buffers of an attribute until its geometry goes)
      attribute('aPlace', job.puffs.A); attribute('aSize', job.puffs.B); attribute('aShape', job.puffs.C); geo.instanceCount = job.puffs.count; loaded = job;
    }
    sums.viewport.set(0, 0, piece.w, piece.h); sums.scissor.copy(sums.viewport);
    splat.uniforms.uRect.value.set(0, 0, 1 / (piece.w * v), 1 / (piece.h * v)); splat.uniforms.uH.value = h; splat.uniforms.uClear.value = bodyMat.uniforms.uClear.value = l.clear;
    renderer.setRenderTarget(sums); renderer.setClearColor(0, 0);
    splatMesh.visible = job.puffs.count > 0;
    stage.draw(splatScene, flat);
    l.body.viewport.set(piece.tx, piece.tz, piece.w, piece.h); l.body.scissor.copy(l.body.viewport);
    bodyMat.uniforms.uH.value = h; bodyMat.uniforms.uAt.value.set(piece.x * v, piece.z * v, v, 0); bodyMat.uniforms.uFrom.value.set(piece.tx, piece.tz);
    stage.pass(bodyMat, l.body, y);
  }
  function lightSlice(l, job, y) {
    const { piece } = job, v = l.voxel * LIGHT_DIV, D = LIGHT_DIV;
    l.light.viewport.set(piece.tx / D, piece.tz / D, piece.w / D, piece.h / D); l.light.scissor.copy(l.light.viewport);
    const u = lightMat.uniforms;
    u.uH.value = FLOOR + (y + 0.5) * STEP_UP * D; u.uAt.value.set(piece.x * l.voxel, piece.z * l.voxel, v, 0); u.uFrom.value.set(piece.tx / D, piece.tz / D); u.uFirst.value = [70, 120, 300][l.k];
    stage.pass(lightMat, l.light, y);
  }
  const SHIFT = 8;   // voxels between two moves of a level (even: the light volume has half of them)
  const show = (l, x0, z0, x1, z1) => uniforms.uBox.value[l.k].set(x0 * l.voxel, z0 * l.voxel, x1 * l.voxel, z1 * l.voxel);
  function follow(l, cam) {
    const snap = (c) => Math.round((c / l.voxel - l.n / 2) / SHIFT) * SHIFT, x = snap(cam.x), z = snap(cam.z);
    if (l.x === x && l.z === z || l.jobs.length) return;
    const dx = l.x === null ? l.n : x - l.x, dz = l.x === null ? l.n : z - l.z, n = l.n, out = [];
    if (Math.abs(dx) >= n || Math.abs(dz) >= n) { out.push(...pieces(l, x, z, x + n, z + n)); show(l, 0, 0, 0, 0); } else {
      if (dx) out.push(...pieces(l, dx > 0 ? l.x + n : x, z, dx > 0 ? x + n : l.x, z + n));
      const a = Math.max(x, l.x), b = Math.min(x, l.x) + n;   // (the columns that stay)
      if (dz) out.push(...pieces(l, a, dz > 0 ? l.z + n : z, b, dz > 0 ? z + n : l.z));
      show(l, a, Math.max(z, l.z), b, Math.min(z, l.z) + n);
    }
    l.x = x; l.z = z; stats.fills++;
    const pieceJobs = out.map((piece) => ({ piece, puffs: null }));
    for (const j of pieceJobs) for (let y = 0; y < SLICES; y++) l.jobs.push([bodySlice, j, y]);
    l.jobs.push(null);   // (from here on the new voxels may be seen: the light looks through them)
    for (const j of pieceJobs) for (let y = 0; y < SLICES / LIGHT_DIV; y++) l.jobs.push([lightSlice, j, y]);
    l.jobs.reverse();
  }
  return {
    uniforms, stats, shade, levels, bodyMat, lightMat, wind: field.wind, cirrus: field.recipe.cirrus,
    get busy() { return levels.reduce((a, l) => a + l.jobs.length, 0); },
    /** Up to `budget` slices of work for a camera at `cam`; nearest level first, the coarse ones before the first picture. */
    update(cam, budget) {
      for (const l of [levels[2], levels[1], levels[0]]) follow(l, cam);
      for (const l of l2first(levels)) while (budget > 0 && l.jobs.length) {
        const job = l.jobs.pop(); budget--; stats.slices++;
        if (!job) show(l, l.x, l.z, l.x + l.n, l.z + l.n); else job[0](l, job[1], job[2]);
      }
      shadeStep(cam, budget > 1e6 ? SHADE.n : 32);
      return budget;
    },
    /** Gives the memory back; update() starts again. */
    release() {
      for (const l of levels) { l.body.dispose(); l.light.dispose(); l.x = l.z = null; l.jobs.length = 0; show(l, 0, 0, 0, 0); }
      for (const t of shades) t.dispose(); sums.dispose(); shadeAt = shadeGoal = null; shade.at.w = 0;
    },
    dispose() { for (const l of levels) { l.body.dispose(); l.light.dispose(); } for (const t of shades) t.dispose(); shadeMat.dispose(); sums.dispose(); geo.dispose(); splat.dispose(); bodyMat.dispose(); lightMat.dispose(); },
  };
}
/** Coarse levels first while they are empty (the finer ones' light looks into them), else the finest first. */
const l2first = (levels) => (levels.some((l) => l.jobs.length > SLICES * 2) ? [...levels].reverse() : levels);
