// The sun's shadow economy on the node path (docs/perf/webgpu-port.md; the WebGL version and its measurements are in
// src/world-sf/environment-shadows.js). Node-only. Same interface as the WebGL economy; installed by
// createShadowEconomy through renderer.nodeEnv.shadowEconomy (set in ports.js).
//
// three's SunShadowNode draws both cascades into one 2×1 atlas render target with an RGBA8 colour texture nobody reads
// (the 2×1 atlas: 128 MB at 4096² per cascade on high / ultra, 32 MB at 2048²), and it clears the whole atlas before every pass (a
// WebGPU clear is a load op over the whole attachment: no scissor), so a cascade cannot be kept. EcoSunShadowNode
// instead gives every cascade its own depth-only render target (count: 0) of the cascade's size:
//   1. no colour attachment (?shadowcolor=1 keeps one, for A/B);
//   2. on 2-cascade presets the far cascade is re-rendered every second frame (?shadowfar=1: every frame); in between
//      its target, matrix and depth range stay those of the frame it was drawn, as on WebGL;
//   3. setCascades(1) (no preset uses it): only the near cascade is drawn, the far one is never selected.
// The sampling is SunShadowNode's, per target: the atlas matrix of cascade i is mapped onto its own target
// (u_tile = 2·u_atlas − i), so the cascade cameras, the texel snapping and the tile insets stay three's.
// Refresh: SunShadowNode sets observer.hasNode on every receiving material, i.e. a full binding refresh of every lit
// draw every frame, for its resized atlas. Here the shadow uniforms are render-group ones (three's SHARED refresh) and
// whatever can recreate or resize a target bumps the bindings epoch instead (node-ports.js invalidateBindings): every
// draw takes one full refresh afterwards. The bumps before the frame (reset(), setCascades()) are the ones that matter:
// a draw's full refresh then runs after the shadow pass in its updateBefore has resized the targets; the bumps in the
// pass itself are a fallback (a draw that only got the shared refresh catches up one frame later).
import { DepthTexture, GreaterEqualCompare, LessEqualCompare, Matrix4 } from 'three/webgpu';
import { Fn, If, float, mix, normalWorld, positionView, reference, renderGroup, shadowPositionWorld, smoothstep, texture, uniform, vec2, vec4 } from 'three/tsl';
import { SunShadowNode } from 'three/addons/lights/SunShadowNode.js';
import { invalidateBindings } from '../../core/node-ports.js';
import { grainShadows } from '../../core/smooth-shadows.js';

// atlas uv of cascade i → uv of its own target
const TILE = [0, 1].map((i) => new Matrix4().set(2, 0, 0, -i, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
const keepFar = new Matrix4();

/** Tent over 3 × 3 texels, four bilinear compares: src/core/smooth-shadows.js in TSL. */
const tentFilter = Fn(({ depthTexture, shadowCoord, shadow }) => {
  const mapSize = reference('mapSize', 'vec2', shadow).setGroup(renderGroup);
  const texel = shadowCoord.xy.mul(mapSize).toVar(), corner = texel.add(0.5).floor().toVar(), f = texel.add(0.5).sub(corner).toVar();
  const w0 = float(3).sub(f.mul(2)).toVar(), w1 = f.mul(2).add(1).toVar();
  const a = corner.sub(1.5).add(float(2).sub(f).div(w0)).div(mapSize).toVar(), b = corner.add(0.5).add(f.div(w1)).div(mapSize).toVar();
  const lit = (x, y) => texture(depthTexture, vec2(x, y)).compare(shadowCoord.z);
  return lit(a.x, a.y).mul(w0.x.mul(w0.y)).add(lit(b.x, a.y).mul(w1.x.mul(w0.y))).add(lit(a.x, b.y).mul(w0.x.mul(w1.y))).add(lit(b.x, b.y).mul(w1.x.mul(w1.y))).div(16);
});

class EcoSunShadowNode extends SunShadowNode {
  static get type() { return 'EcoSunShadowNode'; }

  constructor(light, state) {
    super(light);
    this.eco = state;        // shared with the economy object: cascades, skipFar, farValid, colour
    this.targets = null;     // one render target per cascade
  }

  /** Both cascade targets (depth-only unless ?shadowcolor=1); the first one stands for the shadow map (shadow.map). */
  setupRenderTarget(shadow, builder) {
    if (!this.targets) {
      const w = shadow.mapSize.width, h = shadow.mapSize.height;
      invalidateBindings();
      this.targets = [0, 1].map((i) => {
        const depthTexture = new DepthTexture(w, h);
        depthTexture.name = `SunShadowDepthTexture${i}`;
        depthTexture.compareFunction = builder.renderer.reversedDepthBuffer ? GreaterEqualCompare : LessEqualCompare;
        const rt = builder.createRenderTarget(w, h, { count: this.eco.colour ? 1 : 0 });
        if (rt.texture) { rt.texture.name = `SunShadowMap${i}`; rt.texture.type = shadow.mapType; }
        rt.depthTexture = depthTexture;
        return rt;
      });
    }
    return { shadowMap: this.targets[0], depthTexture: this.targets[0].depthTexture };
  }

  /** SunShadowNode._setupCascades with one depth texture per cascade. */
  _setupCascades(builder, filterFn) {
    const { shadow, targets } = this;
    // (setupShadow set the filtering of the first depth texture only)
    targets[1].depthTexture.minFilter = targets[0].depthTexture.minFilter;
    targets[1].depthTexture.magFilter = targets[0].depthTexture.magFilter;
    const shadowIntensity = reference('intensity', 'float', shadow).setGroup(renderGroup);
    const normalBias = reference('normalBias', 'float', shadow).setGroup(renderGroup);
    const shadowPosition = vec4(shadowPositionWorld.add(normalWorld.mul(normalBias)), 1).toVar();
    const viewDepth = positionView.z.negate().toVar();
    const shadowValue = float(1).toVar('shadowValue');
    for (let i = shadow.getViewportCount() - 1; i >= 0; i--) {
      const m = new Matrix4();
      const shadowMatrix = uniform('mat4').setGroup(renderGroup).onRenderUpdate(() => m.copy(shadow.getMatrix(i)).premultiply(TILE[i]));
      const cascade = uniform('vec4').setGroup(renderGroup).onRenderUpdate(() => shadow._cascadeData[i]);
      If(viewDepth.greaterThanEqual(cascade.x).and(viewDepth.lessThan(cascade.y)), () => {
        const shadowCoord = this.setupShadowCoord(builder, shadowMatrix.mul(shadowPosition));
        const cascadeShadow = this.setupShadowFilter(builder, {
          filterFn, shadowTexture: targets[i].texture, depthTexture: targets[i].depthTexture, shadowCoord,
          shadow: this._filterShadow, depthLayer: this.depthLayer,
        });
        shadowValue.assign(mix(cascadeShadow, shadowValue, smoothstep(cascade.z, cascade.y, viewDepth)));
      });
    }
    return mix(1, shadowValue, shadowIntensity);
  }

  /** The cascades of this pass, each into its own target (SunShadowNode.renderShadow for a 2×1 atlas otherwise). */
  renderShadow(frame) {
    const { shadow, light, targets, eco } = this;
    const { renderer, scene, camera } = frame;
    const one = eco.cascades === 1;
    const w = shadow.mapSize.width, h = shadow.mapSize.height;
    const skip = !one && eco.skipFar && eco.farValid && targets[1].width === w && targets[1].height === h;
    if (skip) keepFar.copy(shadow._matrices[1]);
    shadow.updateMatrices(light, camera);
    if (one) shadow._cascadeData[1].set(1e30, 1e30, 1e30, 0);   // (the shader never selects it)
    else if (skip) shadow._matrices[1].copy(keepFar);
    this._atlasSize.set(w, h);   // (the filter's texel size: one target's)
    const sceneName = scene.name;
    scene.name = `Shadow Map [ ${light.name || 'ID: ' + light.id} ]`;
    renderer.autoClear = false;
    const n = one || skip ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const rt = targets[i], d = rt.depthTexture.image;
      if (d.width !== w || d.height !== h) { d.width = w; d.height = h; }   // (a count-0 target is sized by its depth texture)
      if (rt.width !== w || rt.height !== h) invalidateBindings();
      rt.setSize(w, h);
      renderer.setRenderTarget(rt);
      renderer.clear();
      // the cascade viewport without its atlas column (inset kept), rows measured from the top as in SunShadowNode
      const vp = shadow.getViewport(i);
      rt.viewport.set(w * (vp.x - i), h - h * (vp.y + vp.w), w * vp.z, h * vp.w);
      renderer.render(scene, shadow.getCamera(i));
    }
    scene.name = sceneName;
    if (n === 2) eco.farValid = true;
  }

  _reset() {
    invalidateBindings();
    if (this.targets) this.targets[1].dispose();
    this.targets = null;
    this.eco.farValid = false;
    super._reset();   // (disposes this.shadowMap = targets[0])
  }
}

/** The node path's shadow economy: same interface as environment-shadows.js createShadowEconomy. */
export function createNodeShadowEconomy(renderer, sun) {
  const q = new URLSearchParams(location.search);
  const state = { cascades: 2, skipFar: false, farValid: false, colour: q.get('shadowcolor') === '1' };
  if (!grainShadows) sun.shadow.filterNode = tentFilter;
  sun.shadow.shadowNode = new EcoSunShadowNode(sun, state);   // (read by three when it first builds a lit material)
  let alternate = q.get('shadowfar') !== '1', frame = 0;
  return {
    setCascades(n) {
      const c = n >= 2 ? 2 : 1;
      if (c === state.cascades) return;
      state.cascades = c;
      state.farValid = false;
      invalidateBindings();   // (the far target may be resized by the next pass)
      sun.shadow.needsUpdate = true;
    },
    beforeRender() {
      // (only while the map is re-rendered every frame: a paced refresh draws every cascade)
      state.skipFar = state.cascades === 2 && alternate && state.farValid && sun.shadow.autoUpdate !== false && (frame++ & 1) === 1;
    },
    setAlternate(on) { alternate = !!on && q.get('shadowfar') !== '1'; if (!alternate) state.skipFar = false; },
    get skipFar() { return state.skipFar; },
    get cascades() { return state.cascades; },
    /** A new map size / quality: the targets are resized by the next pass, which must draw every cascade. */
    reset() { state.farValid = false; sun.shadow.needsUpdate = true; invalidateBindings(); },
    invalidate() { state.farValid = false; },
  };
}
