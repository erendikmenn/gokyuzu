// A cockpit at night, each light by itself: lettering lit from behind, dial faces lit from within, the shaded lamps under the glare
// shield and over the consoles, the glow of a display on the hand and the panel beside it. The aircraft says which it has and of what
// colour (night.js in its folder, with the source).
//
// No lights of the scene: a term in the shader of the cockpit's own materials, on night pages only (src/app/main.js attachCockpit; the
// program is compiled with the rest of the cockpit). By day nothing here runs and no material is touched.
import * as THREE from 'three';

/**
 * "NVIS Green A", the colour of lettering and lamps in a cockpit for night vision goggles: MIL-STD-3009, table II and figure 2, primary
 * and secondary lighting, u' .088, v' .543. No screen shows it: here the same hue with just enough white (linear sRGB).
 */
export const NVIS_GREEN = [.01, 1, .38];

const f = (x) => { const s = String(+x.toFixed(5)); return /[.e]/.test(s) ? s : s + '.0'; };
const vec = (a) => `vec${a.length}( ${a.map(f).join(', ')} )`;
const inside = (r) => `( all( greaterThan( uv, ${vec(r.slice(0, 2))} ) ) && all( lessThan( uv, ${vec(r.slice(2))} ) ) )`;

/**
 * GLSL of one lamp. Its place is a box (a tube, a pair of lamps or a screen: light comes from the nearest point of it), metres from the
 * pilot's eye (x right, y up, z aft). `both`: its mirror image burns on the left side of `mid` (the cockpit's middle: beside the eye with
 * two seats abreast). `down`: which way its shade lets it shine. `spot`: cosines of the edge and the core of its beam.
 */
function lampCode({ from, to = from, down = [0, -1, 0], color, power, size = .1, both = false, mid = 0, spot = null }) {
  const q = !both ? 'ckP' : mid ? `vec3( ${f(mid)} + abs( ckP.x - ${f(mid)} ), ckP.yz )` : 'vec3( abs( ckP.x ), ckP.yz )', n = both ? `vec3( ckP.x < ${f(mid)} ? - ckM.x : ckM.x, ckM.yz )` : 'ckM';
  const lo = from.map((x, i) => Math.min(x, to[i])), hi = from.map((x, i) => Math.max(x, to[i])), len = Math.hypot(...down);
  return `{ vec3 q = ${q}, l = clamp( q, ${vec(lo)}, ${vec(hi)} ) - q; float r = dot( l, l ) + 1e-5; l *= inversesqrt( r );
    ckLight += ${vec(color.map((c) => c * power))} * ( max( dot( ${n}, l ), 0.0 ) * ${spot ? `smoothstep( ${f(spot[0])}, ${f(spot[1])}, - dot( l, ${vec(down.map((x) => x / len))} ) )` : `max( - dot( l, ${vec(down.map((x) => x / len))} ), 0.0 )`} / ( r + ${f(size * size)} ) ); }`;
}

/** What the lit panel throws back into the cabin: weak, from all sides of its place, gone within its reach. */
const bounceCode = ({ at, color, power, reach }) => `{ vec3 l = ${vec(at)} - ckP; float r = dot( l, l ), w = max( 1.0 - r / ${f(reach * reach)}, 0.0 );
    ckLight += ${vec(color.map((c) => c * power))} * ( w * w * ( 0.55 + 0.45 * dot( ckM, l * inversesqrt( r + 1e-5 ) ) ) / ( r + 0.06 ) ); }`;

/** The shader's additions: { pars, vertex, tone, light }. */
export function nightCode({ lamps = [], fill = null, ink = null, dark = [] }, printed) {
  const plates = printed && ink ? ink.plates ?? [] : [], sheets = printed && ink ? ink.sheets ?? [] : [], captions = printed && ink ? ink.captions ?? [] : [], signals = printed && ink ? ink.signals ?? [] : [], mirrors = printed ? dark : [];
  const any = (list) => list.map(inside).join(' || ');
  const kinds = [[plates, '1.0'], [sheets, '2.0'], [signals, '3.0'], [captions, '- 2.0'], [mirrors, '- 1.0']].filter(([l]) => l.length).map(([l, k]) => `if ( ${any(l)} ) vCkInk = ${k};`);
  const has = kinds.length > 0, dials = has && sheets.length ? ink.dials ?? [] : [];
  return {
    vertexPars: `uniform mat4 uCkView;\nvarying vec3 vCkP;\n${has ? 'varying float vCkInk;\n' : ''}`,
    // (the uv islands of the atlas never cross a plate's edge: one answer for the whole triangle)
    vertex: `vCkP = ( uCkView * mvPosition ).xyz;\n${has ? `vCkInk = 0.0; ${kinds.join(' ')}\n` : ''}`,
    pars: `uniform float uCkNight; uniform mat4 uCkView;\nvarying vec3 vCkP;\n${has ? 'varying float vCkInk;\n' : ''}`,
    tone: mirrors.length || captions.length ? 'if ( vCkInk < - 0.5 ) diffuseColor.rgb *= vCkInk < - 1.5 ? 0.22 : 0.04;      // (a caption that is out; a mirror with a painted day)\n' : '',
    light: `{
  vec3 ckP = vCkP, ckM = normalize( mat3( uCkView ) * normal ), ckLight = vec3( 0.0 );
  ${lamps.map(lampCode).join('\n  ')}
  ${fill ? bounceCode(fill) : ''}
  ${signals.length ? `if ( vCkInk > 2.5 ) totalEmissiveRadiance += diffuseColor.rgb * ( ${f(ink.signal ?? .6)} * uCkNight );
  else ` : ''}${plates.length || sheets.length ? `if ( vCkInk > 0.5 ) {
    float ckInk = min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) );
    float ckBack = vCkInk < 1.5 ? smoothstep( ${f((ink.black ?? [.07, .30])[0])}, ${f((ink.black ?? [.07, .30])[1])}, ckInk ) : smoothstep( ${f((ink.grey ?? [.2, .45])[0])}, ${f((ink.grey ?? [.2, .45])[1])}, ckInk );
    ${ink.mask ? `ckBack *= smoothstep( ${f(ink.mask[0])}, ${f(ink.mask[1])}, min( emissiveColor.r, min( emissiveColor.g, emissiveColor.b ) ) );      // (lettering alone, no screws: the atlas of the lit legends has it)` : ''}
    totalEmissiveRadiance += ${vec(ink.color.map((c) => c * ink.power))} * ( ckBack * uCkNight );
    ${ink.digits ? `if ( vCkInk < 1.5 ) totalEmissiveRadiance += ${vec(ink.digits)} * ( smoothstep( 0.18, 0.4, diffuseColor.r - 2.5 * diffuseColor.g ) * uCkNight );` : ''}
    ${dials.length ? `if ( vCkInk > 1.5 ) { const vec3 ckDial[ ${dials.length} ] = vec3[]( ${dials.map(vec).join(', ')} );
      for ( int i = 0; i < ${dials.length}; i ++ ) { vec2 d = vMapUv - ckDial[ i ].xy; if ( dot( d, d ) < ckDial[ i ].z * ckDial[ i ].z ) { ckLight += ${vec(ink.color.map((c) => c * (ink.within ?? 1)))}; break; } } }` : ''}
  }` : ''}
  totalEmissiveRadiance += diffuseColor.rgb * ckLight * uCkNight;
}
`,
  };
}

const put = (src, at, text) => { if (!src.includes(at)) throw new Error('standard shader changed: ' + at); return src.replace(at, at + '\n' + text); };
const known = new WeakMap();      // a cockpit that came with the stand-in moves over to the full model with its materials

/**
 * Ties the cockpit's materials to its lamps. Call it before the moving parts are joined (cockpit-parts.js copies the shader).
 * @param cabin  root of the cockpit's file
 * @param rig    { object, eye } of the rig that carries it now
 * @param look   { id, print, lamps, fill, ink, dark }: `print` the material with the lettering; lamps as lampCode() wants them, fill as
 *               bounceCode(); ink: what is lit in its atlas (boxes u0, v0, u1, v1: `plates` with light print on black, `sheets` with light
 *               print on grey paint, `mask` only where the emissive map has it too, `signals` lamps that burn in their own colour, `captions` warning lights that are out, `dials` u, v,
 *               radius); dark: boxes with a painted reflection
 * @returns {(k: number) => void} how much of it burns, every frame
 */
export function nightCockpit(cabin, rig, look) {
  let on = known.get(cabin);
  if (!on) {
    const night = { value: 0 }, view = { value: new THREE.Matrix4() }, eye = new THREE.Matrix4();
    on = { night, rig, id: look.id };
    known.set(cabin, on);
    // from the picture's space to metres from the pilot's eye, by one matrix (both places are too far from the map's origin for floats)
    const place = (renderer, scene, camera) => {
      const e = on.rig.eye.pilot;
      view.value.copy(on.rig.object.matrixWorld).invert().multiply(camera.matrixWorld).premultiply(eye.makeTranslation(-e.x, -e.y, -e.z));
    };
    const done = new Set();
    cabin.traverse((o) => {
      const m = o.isMesh && !Array.isArray(o.material) ? o.material : null;
      if (!m?.isMeshStandardMaterial || m.transparent || done.has(m)) return;
      done.add(m);
      const printed = !!m.map && m.name === (look.print ?? 'ck_baked'), code = nightCode(look, printed);
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uCkNight = night; sh.uniforms.uCkView = view;
        sh.vertexShader = code.vertexPars + put(sh.vertexShader, '#include <project_vertex>', code.vertex);
        sh.fragmentShader = code.pars + put(put(sh.fragmentShader, '#include <color_fragment>', code.tone), '#include <emissivemap_fragment>', code.light);
      };
      m.customProgramCacheKey = () => `night-${look.id}-${printed ? 'panel' : 'body'}`;
      m.onBeforeRender = place; m.needsUpdate = true;
    });
  }
  on.rig = rig;
  return (k) => { on.night.value = k; };
}

/**
 * The host's one cabin light (src/app/main.js). By day as it stands there. At night it is out where the materials carry the lamps
 * (`own`): it would leave a glint and a veil on the canopy, in front of the night outside. Without them (WebGPU) it is the bounce alone.
 */
export function cabinLight(light, night, inside, eye, fill, own) {
  light.intensity = inside ? 2.5 + ((own ? 0 : fill.power * Math.PI) - 2.5) * night : 0;
  if (!inside || !night || own) return;      // (outside, the light may be on loan: src/refuel/runtime.js)
  light.color.setRGB(...fill.color); light.distance = fill.reach;
  light.position.set(eye.pilot.x + fill.at[0], eye.pilot.y + fill.at[1], eye.pilot.z + fill.at[2]);
}
