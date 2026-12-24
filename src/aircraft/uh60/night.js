// The UH-60M at night: which lamp burns where. Outside: the air's light (../night-skin.js) and, on top of it, what its own lamps throw
// on the skin around them. Inside: the lamps of the cockpit (../cockpit-night.js).
//
// TM 1-1520-237-10, 2.73: position lights "outboard of the left and right landing gear support and top tail pylon", red, green and
// white; two anticollision lights, "one beneath the aft fuselage and one on top of the aft pylon section", red at night, which
// "alternately flash". 2.72: "NVG blue-green lighting"; "six lights installed in the instrument panel glare shield"; two blue-green
// floodlights on the upper console; a utility light "at the right rear of the copilot's seat" for the lower console. The manual gives no
// brightness: every power here is chosen by eye against night photographs (public domain, U.S. Army: the red lamp paints gear, belly and
// ground; the floodlights turn the crew blue-green).
import * as THREE from 'three';

const f = (x) => x.toFixed(4), v3 = (a) => `vec3( ${a.map(f).join(', ')} )`;

/** For nightSkin(): every opaque material of the airframe gets the air's light; lenses, panes and the cabin keep their own. */
export const NIGHT_SKIN = { type: 'uh60', skin: /^(hull|parts)$/, leave: /^(light_|int_|glass|blur|ck_|crew|screen)/,
  look: { paint: 0.16, grey: 0.6, edge: 0.2, rear: 1.7, field: 1.7 },      // (a dark, matt paint: with the jets' values it stayed black, and its flat flanks shone in hard white stripes)
  // The model has the green strips of the pylon and the fuselage in its paint. The manual names the horizontal stabilator too; where on it is an estimate.
  plates: { node: 'ctl_stabilator', color: [0.10, 0.30, 0.07], on: [[[1.10, 0.056, 0.05], [1.60, 0.056, 0.05], [0, 1, 0], 0.05]] } };
/** The two red lamps: seconds from one flash of the same lamp to the next (TM 1-1520-237-10: 30 to 40 a minute when they flash by turns). */
export const FLASH = 1.7;

/** Lamps on the skin, in the rig's frame (m: x right, y up, z aft): a hand's breadth outside their lenses, where the light leaves the housing. */
export const LAMPS = {
  nav: { at: [1.50, -0.97, -2.53], left: [1, 0.055, 0.03], right: [0.03, 1, 0.42], power: 0.55, reach: 3.2 },
  top: { at: [-0.115, 2.44, 9.27], color: [1, 0.05, 0.025], power: 2.6, reach: 4.5 },
  bottom: { at: [0, -1.30, 4.6], color: [1, 0.05, 0.025], power: 1.6, reach: 4.0 },
  disc: [0.09, 0.005, 0.0025],      // the tail rotor turns beside the upper flash
};
const point = (at, color, power, reach) => `{ vec3 l = ${at} + vViewPosition; float r = dot( l, l ), w = max( 1.0 - r / ${f(reach * reach)}, 0.0 );
      gLight += ${color} * ( ${power} * w * w * max( dot( normal, l ), 0.0 ) * inversesqrt( r + 1e-4 ) / ( r + 0.05 ) ); }`;
// (in the camera's frame: the lamps are brought there once a frame, a pixel far from all of them costs next to nothing)
const seen = (at) => `( uGlowRig * vec4( ${at.map(f).join(', ')}, 1.0 ) ).xyz`;
const GLOW = `
  if ( uGlow.x + uGlow.y + uGlow.z > 0.0 ) {
    vec3 gLight = vec3( 0.0 ), gP = - vViewPosition - uGlowRig[ 3 ].xyz;
    if ( uGlow.x > 0.0 && dot( gP, uGlowRig[ 2 ].xyz ) < ${f(LAMPS.nav.at[2] + LAMPS.nav.reach)} ) {      // (each side by its own lamp: the fuselage stands between)
      bool gLeft = dot( gP, uGlowRig[ 0 ].xyz ) < 0.0;
      ${point(`( gLeft ? ${seen([-LAMPS.nav.at[0], LAMPS.nav.at[1], LAMPS.nav.at[2]])} : ${seen(LAMPS.nav.at)} )`, `( gLeft ? ${v3(LAMPS.nav.left)} : ${v3(LAMPS.nav.right)} )`, `uGlow.x * ${f(LAMPS.nav.power)}`, LAMPS.nav.reach)}
    }
    if ( uGlow.y > 0.0 ) ${point(seen(LAMPS.top.at), v3(LAMPS.top.color), `uGlow.y * ${f(LAMPS.top.power)}`, LAMPS.top.reach)}
    if ( uGlow.z > 0.0 ) ${point(seen(LAMPS.bottom.at), v3(LAMPS.bottom.color), `uGlow.z * ${f(LAMPS.bottom.power)}`, LAMPS.bottom.reach)}
    totalEmissiveRadiance += diffuseColor.rgb / ( diffuseColor.rgb + 0.45 ) * gLight;
  }
`;

/** The cabin seen from outside: the blue-green of its lamps (2.72.7) on crew, seats and lining, behind the panes and in the open doors. */
export const CABIN = { color: [0.42, 1, 0.92], power: 0.10 };

/**
 * Its lamps on its skin, after nightSkin(): a second term behind the air's in the same materials. No light of the scene.
 * @returns {(nav: boolean, top: boolean, bottom: boolean) => void} which of them burn, every frame
 */
export function nightGlow(object) {
  const glow = { value: new THREE.Vector3() }, view = { value: new THREE.Matrix4() }, done = new Set(), at = '#include <emissivemap_fragment>';
  const look = (renderer, scene, camera) => { view.value.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld); };      // (one matrix: see night-skin.js)
  object.traverse((o) => {
    for (const m of o.isMesh ? [].concat(o.material) : []) {
      if (done.has(m) || !m.isMeshStandardMaterial || !NIGHT_SKIN.skin.test(m.name)) continue; done.add(m);
      const air = m.onBeforeCompile, seen = m.onBeforeRender;      // (the common file looks from where it is seen)
      m.onBeforeCompile = (sh, renderer) => {
        air.call(m, sh, renderer); if (!sh.fragmentShader.includes(at)) throw new Error('standard shader changed');
        sh.uniforms.uGlow = glow; sh.uniforms.uGlowRig = view;
        sh.fragmentShader = 'uniform vec3 uGlow;\nuniform mat4 uGlowRig;\n' + sh.fragmentShader.replace(at, at + GLOW);
      };
      m.customProgramCacheKey = () => 'night-uh60'; m.onBeforeRender = (...a) => { seen.apply(m, a); look(...a); }; m.needsUpdate = true;
    }
  });
  return (nav, top, bottom) => { glow.value.set(nav ? 1 : 0, top ? 1 : 0, bottom ? 1 : 0); };
}

const BLUE_GREEN = [0.45, 1, 0.96];
/** For nightCockpit(): metres from the pilot's eye (x right, y up, z aft). Places from the model (blender/aircraft/uh60/interior.py: hood_ribs,
 *  overhead_frame, MFD_X, console_frame). */
export const NIGHT = {
  id: 'uh60',
  lamps: [
    { from: [-1.005, -0.237, -0.82], to: [-0.865, -0.237, -0.82], down: [0, -0.966, 0.259], color: BLUE_GREEN, power: 0.020, size: 0.06 },      // glare shield, three on the copilot's side
    { from: [-0.175, -0.237, -0.82], to: [-0.035, -0.237, -0.82], down: [0, -0.966, 0.259], color: BLUE_GREEN, power: 0.020, size: 0.06 },      // and three on the pilot's
    { from: [-0.64, 0.10, -0.42], to: [-0.40, 0.10, -0.42], down: [0, -1, -0.42], color: BLUE_GREEN, power: 0.075, size: 0.12 },                  // the two floodlights of the upper console
    { from: [-0.35, -0.44, -0.78], to: [0.09, -0.30, -0.78], down: [0, -0.25, 1], color: [0.95, 0.95, 1], power: 0.060, size: 0.12 },             // the pilot's two displays on hands and knees
    { from: [-1.13, -0.44, -0.78], to: [-0.69, -0.30, -0.78], down: [0, -0.25, 1], color: [0.95, 0.95, 1], power: 0.060, size: 0.12 },            // and the copilot's
  ],
  fill: { color: BLUE_GREEN, power: 0.085, reach: 1.7, at: [-0.52, -0.42, -0.50] },
  screens: 0.72,      // the displays turned down for the night
  legends: 0.85,
};

/** The master warning panels under both ends of the glare shield (interior.py, mwp_*): out until something is wrong, not lit from behind with the
 *  other print. After nightCockpit(), for the material of the printed plates. */
const CAPTIONS = `if ( vCkP.y > -0.275 && vCkP.y < -0.195 && vCkP.z > -0.77 && vCkP.z < -0.65 && abs( abs( vCkP.x + 0.52 ) - 0.655 ) < 0.095 ) totalEmissiveRadiance *= 0.06;
`;
const out = new WeakSet();
export function nightCaptions(cabin) {
  cabin.traverse((o) => {
    const m = o.isMesh && o.material; if (!m || m.name !== 'ck_labels' || out.has(m)) return; out.add(m);
    const lamps = m.onBeforeCompile, at = '#include <emissivemap_fragment>';
    m.onBeforeCompile = (sh, renderer) => { lamps.call(m, sh, renderer); if (!sh.fragmentShader.includes(at)) throw new Error('standard shader changed'); sh.fragmentShader = sh.fragmentShader.replace(at, `${at}\n${CAPTIONS}`); };
    m.customProgramCacheKey = () => 'night-uh60-print'; m.needsUpdate = true;
  });
}
