// The lights, once per program and picture.
// All materials of a program share its uniforms, and the lights are the same for every draw of a render() call. three hands them over again each time another
// program is bound, and the shadow matrices and cascades with every change of material: matrix by matrix it flattens them, compares them with what the
// program has and finds nothing new. With some hundred materials a picture that was a tenth of the processor's time on a laptop.
// Here the second and every later handover to a program within one render() call returns at once. And a lamp that is off is handed over once, not in every
// picture: where it stands relative to the camera changes all the time, but black light is black from everywhere (dark-lights.js: the shader skips it).
const LIGHTS = new Set(['ambientLightColor', 'lightProbe', 'sunLights', 'sunLightShadows', 'sunShadowMatrix', 'sunShadowCascade', 'directionalLights',
  'directionalLightShadows', 'directionalShadowMatrix', 'pointLights', 'pointLightShadows', 'pointShadowMatrix', 'spotLights', 'spotLightShadows', 'spotLightMatrix',
  'rectAreaLights', 'hemisphereLights']);
const LAMPS = new Set(['pointLights', 'spotLights']);   // (the cockpit's light, flares and landing lights: in the scene all day at intensity 0)
const black = (l) => l.color.r === 0 && l.color.g === 0 && l.color.b === 0;

/** Wraps renderer.render. Returns { on: false hands everything over again, as three does; check(): notices the programs that are new (every render() does it) }. */
export function sendLightsOnce(renderer) {
  const taken = new WeakSet(), picture = () => renderer.info.render.frame;   // (counted up by every render(), nested ones too)
  let known = 0, last = null;
  const self = { on: true, check };
  function once(u) {
    const send = u.setValue;
    let value, frame = -1;
    u.setValue = function (gl, v, textures) {
      if (v === value && frame === picture() && self.on) return;   // (the arrays are filled anew once per render() and belong to its scene and depth)
      value = v; frame = picture();
      send.call(u, gl, v, textures);
    };
  }
  function lampOnce(u) {
    const send = u.setValue;
    let dark = false;
    u.setValue = function (gl, lamp, textures) {
      const off = black(lamp);
      if (off && dark && self.on) return;
      dark = off;
      send.call(u, gl, lamp, textures);
    };
  }
  /** A program's lights are wrapped when somebody asks it for its uniforms, three at a draw or warm-queue.js. Not before: who asks waits for the link. */
  function watch(p) {
    const get = p.getUniforms;
    let done = false;
    const mine = p.getUniforms = function () {
      const uniforms = get.call(this);
      if (done) return uniforms;
      done = true; if (p.getUniforms === mine) p.getUniforms = get;
      for (const u of uniforms.seq) if (LIGHTS.has(u.id)) { if (LAMPS.has(u.id)) for (const lamp of u.seq || []) lampOnce(lamp); once(u); }
      return uniforms;
    };
  }
  function check() {
    const programs = renderer.info.programs;
    if (!programs || (programs.length === known && programs[known - 1] === last)) return;
    known = programs.length; last = programs[known - 1];
    for (const p of programs) if (!taken.has(p)) { taken.add(p); watch(p); }
  }
  const render = renderer.render;
  renderer.render = function (...a) { check(); return render.apply(this, a); };
  return self;
}
