// See-through things that fly (display smoke, flares, a tanker's glass): they are drawn after the clouds and write no depth, so a cloud in front
// of them would not hide them. Each of their pixels looks up how far away the cloud stands there and how much of it lets through.
import { after } from './cloud-ground.js';

const PARS = /* glsl */`
uniform sampler2D tLight, tFront; uniform vec4 uScreen;
float cloudHides(float w) {   // the share of a thing at w metres along the view axis that the clouds before it take away
  vec2 uv = gl_FragCoord.xy * uScreen.zw; float f = textureLod(tFront, uv, 0.0).r, e = 60.0 + 0.02 * f;
  return f > 0.0 ? textureLod(tLight, uv, 0.0).a * smoothstep(f - e, f + e, w) : 0.0;
}
`;

/**
 * Returns look(): call it before a frame, for what came in. `composite`: the uniforms of cloud-march.js's composite; skip(root): not the own
 * aircraft, the ground's layers and the clouds' own; compile(root): so that no frame has to wait for the changed programs.
 */
export function hideBehind(scene, composite, { skip, compile }) {
  const roots = new WeakSet(), seen = new WeakSet(), shared = { tLight: composite.tLight, tFront: composite.tFront, uScreen: composite.uScreen };
  const change = (sh) => {
    const f = sh.fragmentShader, end = f.lastIndexOf('}');
    if (!f.includes('#include <logdepthbuf_fragment>') || !f.includes('void main() {')) return;   // (without the logarithmic depth it does not know how far away it is)
    Object.assign(sh.uniforms, shared);
    sh.fragmentShader = (f.slice(0, end) + '  #ifdef USE_LOGARITHMIC_DEPTH_BUFFER\n    gl_FragColor.a *= 1.0 - cloudHides( vFragDepth - 1.0 );\n  #endif\n' + f.slice(end)).replace('void main() {', PARS + 'void main() {');
  };
  return () => {
    for (const root of scene.children) {
      if (roots.has(root) || skip(root)) continue;
      roots.add(root); let any = false;
      root.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) if (m.transparent && !seen.has(m)) { seen.add(m); after(m, 'behind', change); any = true; } });
      if (any) compile(root);
    }
  };
}
