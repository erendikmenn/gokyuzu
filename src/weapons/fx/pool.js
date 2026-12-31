// What the weapon effects share: an instanced draw of fixed size whose rows live in ONE interleaved buffer (one upload), the
// day's light, and the anchor. Rows are kept relative to the mesh, which stands near the player: a card counts in 32 bits, 3 to
// 12 cm a step far from a map's origin. Nothing here allocates once it is made; the update ranges are objects made in advance.
import * as THREE from 'three';
import { aerialParams } from '../../world-sf/environment-atmosphere.js';

const AWAY = 2048;      // m from the anchor before everything is moved to a new one (a 32-bit step of 0.25 mm)

/** The day's light, one set of uniforms for all effects. */
export function createLight() {
  const U = { uSun: { value: new THREE.Vector3(2.6, 2.4, 2.1) }, uAmb: { value: new THREE.Vector3(0.32, 0.36, 0.42) }, uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.4).normalize() } };
  let own = false;
  return {
    U,
    /** From the scene's air (patchAerialPerspective), unless set() has said something else. */
    read() {
      const p = aerialParams; if (own || !p.sunColor) return;
      U.uSun.value.fromArray(p.sunColor); U.uAmb.value.fromArray(p.ambient); if (p.sunDir) U.uSunDir.value.copy(p.sunDir);
    },
    set({ sunColor, sunDir, ambient } = {}) { own = true; if (sunColor) U.uSun.value.fromArray(sunColor); if (ambient) U.uAmb.value.fromArray(ambient); if (sunDir) U.uSunDir.value.copy(sunDir).normalize(); },
  };
}

/** Premultiplied: a piece may cover (smoke), only add light (a flash), or anything between. */
export const PREMULTIPLIED = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

/** Head and tail every vertex shader here has. fxEye(): the eye in the mesh's own frame, from the matrix that was multiplied in
 *  64 bits (cameraPosition itself is rounded to centimetres far out). uView: height of the picture in pixels. */
export const VS_HEAD = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  uniform float uTime, uView;
  vec3 fxEye() { return -(modelViewMatrix[3].xyz * mat3(modelViewMatrix)); }
  float fxPixel(float d) { return 2.0 * d / (projectionMatrix[1][1] * uView); }     // metres one pixel covers at d metres
`;
export const VS_TAIL = /* glsl */`
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
`;
/** How many bursts the other effects know of (as many as stay lit at once), and in GLSL how much p lies behind one of them, seen from e
 *  (0 .. 1); more: metres added round each. uVeil: where, how wide (0: none). What lies between two bursts goes under both: it is drawn before all or after all. */
export const VEILS = 12;
export const VS_VEIL = /* glsl */`
  uniform vec4 uVeil[${VEILS}];
  float fxVeil(vec4 v, vec3 e, vec3 ray, float d, float more) {
    vec3 to = v.xyz - e; float D = length(to), off = length(cross(to, ray));
    return step(1e-3, v.w) * step(0.0, dot(to, ray)) * smoothstep(v.w * 1.25, v.w, off - more) * smoothstep(-0.25, 0.25, (d - D + more) / max(v.w, 1.0));
  }
  float fxBehind(vec3 p, vec3 e, float more) {
    vec3 ray = p - e; float d = max(length(ray), 1e-3), w = 0.0; ray /= d;
    ${Array.from({ length: VEILS }, (_, i) => `w = max(w, fxVeil(uVeil[${i}], e, ray, d, more));`).join(' ')}
    return w;
  }
`;
/** Straight colour through the scene's tone and air, then times what it covers: col, a (cover) and add (0 covers, 1 only adds light). */
export const FS_OUT = /* glsl */`
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
`;

/**
 * @param {{ name: string, n: number, layout: [string, number][], shape: { position: number[], index: number[] }, uniforms: object,
 *   vs: string, fs: string, order: number, parts?: number, places: number[], fog?: boolean }} o
 * parts: into how many equal stretches the rows are divided for uploads; places: where in a row an x y z begins that moves with the anchor
 */
export function createPool({ name, n, layout, shape, uniforms, vs, fs, order, parts = 1, places, fog = true }) {
  const stride = layout.reduce((s, [, k]) => s + k, 0), data = new Float32Array(n * stride);
  const buffer = new THREE.InstancedInterleavedBuffer(data, stride, 1); buffer.setUsage(THREE.DynamicDrawUsage);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3)); g.setIndex(shape.index);
  let at = 0; for (const [key, size] of layout) { g.setAttribute(key, new THREE.InterleavedBufferAttribute(buffer, size, at)); at += size; }
  g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  const U = { ...(fog ? THREE.UniformsUtils.clone(THREE.UniformsLib.fog) : {}), uTime: { value: 0 }, uView: { value: 1000 }, ...uniforms };
  const material = new THREE.ShaderMaterial({ name, uniforms: U, vertexShader: vs, fragmentShader: fs, fog, ...PREMULTIPLIED });
  material.customProgramCacheKey = () => name;
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = order; mesh.castShadow = mesh.receiveShadow = false; mesh.visible = false;
  const size = new THREE.Vector2();
  // what is dirty stays so until a draw has taken it: a frame may update without drawing
  const per = Math.ceil(n / parts), lo = new Int32Array(parts).fill(n), hi = new Int32Array(parts).fill(-1), ranges = Array.from({ length: parts }, () => ({ start: 0, count: 0 }));
  let drawn = false, sent = true;                         // (sent: flush() has passed on all that was written; a draw before that, as after clear() and show(), has not taken it)
  mesh.onBeforeRender = (r) => { const t = r.getRenderTarget && r.getRenderTarget(); U.uView.value = t ? t.height : r.getDrawingBufferSize(size).y; };
  mesh.onAfterRender = () => { if (sent) drawn = true; };
  return {
    mesh, material, data, stride, n, uniforms: U,
    touch(i) { const k = (i / per) | 0; if (drawn) { lo.fill(n); hi.fill(-1); drawn = false; } sent = false; if (i < lo[k]) lo[k] = i; if (i > hi[k]) hi[k] = i; },
    /** Once per frame, after the rows were written. */
    flush() {
      if (drawn) return;                                  // (nothing written since the last draw)
      sent = true; buffer.updateRanges.length = 0; let any = false;
      for (let k = 0; k < parts; k++) if (hi[k] >= lo[k]) { const R = ranges[k]; R.start = lo[k] * stride; R.count = (hi[k] - lo[k] + 1) * stride; buffer.updateRanges.push(R); any = true; }
      if (any) buffer.needsUpdate = true;
    },
    /** The mesh to a new home; what is in the air stays where it is. full: something is. */
    move(x, y, z, full = true) {
      const o = mesh.position, dx = x - o.x, dy = y - o.y, dz = z - o.z;
      if (!full) data.fill(0);
      else for (let i = 0; i < n; i++) for (let k = 0; k < places.length; k++) { const j = i * stride + places[k]; data[j] -= dx; data[j + 1] -= dy; data[j + 2] -= dz; }
      o.set(x, y, z); mesh.updateMatrixWorld();
      this.touch(0); lo.fill(0); hi.fill(-1); for (let k = 0; k < parts; k++) { lo[k] = k * per; hi[k] = Math.min(n, (k + 1) * per) - 1; }
    },
    clear() { data.fill(0); for (let i = 0; i < parts; i++) this.touch(i * per); for (let k = 0; k < parts; k++) { lo[k] = k * per; hi[k] = Math.min(n, (k + 1) * per) - 1; } mesh.visible = false; },
    dispose() { mesh.removeFromParent(); g.dispose(); material.dispose(); },
  };
}

/** Is `p` too far from where the meshes stand? */
export const tooFar = (p, o) => Math.max(Math.abs(p.x - o.x), Math.abs(p.y - o.y), Math.abs(p.z - o.z)) > AWAY;

export const QUAD = { position: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], index: [0, 1, 2, 0, 2, 3] };
