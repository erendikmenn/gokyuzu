// At night the F-16's own lamps light the F-16. On the shoulders of the fuselage, at the foot of the fin, stand two white floodlights
// ("white floodlights at the base of the vertical tail", FUSELAGE switch, T.O. 1F-16A-1 fig. 1-55); others in the air keep their place by
// the lit fin (AFI 11-2F-16 vol. 3, 3.20.5). The position lights' glow on the skin is left out: with the
// fuselage filling the picture it made 0.11 ms of 0.04, for a patch at the intake and one at the wing's tip.
//
// No lights of the scene: a term in the skin's own fragment shader, of night pages only (compiled with everything else behind the loading
// screen). Without this call no material is touched: the day's programs stay what they are, to the byte.
import * as THREE from 'three';

/** Where they are, in the rig's frame (m: x right, y up, z aft), on the right; the left is its mirror image. The fin (measured in f16.glb):
 *  y 1.0 … 3.3, z 1.9 … 6.3; the shoulder at z 4: y 0.6. The floodlight's place and beam are estimates from the manual's drawing. */
export const LAMPS = { flood: [0.62, 0.62, 3.9], aim: [0, 2.9, 4.7] };
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;
const AXIS = new THREE.Vector3(...LAMPS.aim).sub(new THREE.Vector3(...LAMPS.flood)).normalize().toArray();
/** How bright (chosen by eye against the night photographs: flag and number can be read, the fin is no sign board). */
const POWER = 3;

const FRAGMENT = `
  if ( uLamp > 0.0 ) {
    vec3 lampP = ( uLampView * vec4( - vViewPosition, 1.0 ) ).xyz; float lampSide = lampP.x < 0.0 ? - 1.0 : 1.0; lampP.x *= lampSide;      // (each side is lit by its own lamp: the fin stands between)
    if ( lampP.y > ${LAMPS.flood[1].toFixed(2)} && lampP.z > 2.0 ) {      // (in front of and below the floodlights their beam is nothing)
      vec3 lampN = mat3( uLampView ) * nonPerturbedNormal, lampL = ${v3(LAMPS.flood)} - lampP; lampN.x *= lampSide;
      float lampR = dot( lampL, lampL ); lampL *= inversesqrt( lampR );
      float lampB = max( - dot( lampL, ${v3(AXIS)} ), 0.0 ); lampB *= lampB; lampB *= lampB * lampB;
      totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.96, 0.9 ) * ( uLamp * ${POWER.toFixed(3)} * lampB * max( dot( lampN, lampL ), 0.0 ) / ( lampR + 0.6 ) );      // (0.6: a lamp of some size, the foot of the fin does not burn out)
    }
  }
`;
/** A copy that keeps the notes of the livery (clone() would write them, a texture among them, out as text). */
function twin(m) { const notes = m.userData; m.userData = {}; const c = m.clone(); m.userData = c.userData = notes; return c; }
const put = (src, at, text) => { if (!src.includes(at)) throw new Error('standard shader changed'); return src.replace(at, at + text); };

/**
 * The skin of this rig answers to its lamps.
 * @returns {(on: boolean) => void} the lamps burn or not, every frame
 */
export function nightLamps(object) {
  const lamp = { value: 0 }, view = { value: new THREE.Matrix4() }, done = new Map();
  // from the picture's space into the rig's, by the one matrix (multiplied here: both places are far from the map's origin, too far for the shader's floats)
  const look = (renderer, scene, camera) => { view.value.copy(object.matrixWorld).invert().multiply(camera.matrixWorld); };
  object.traverse((o) => {
    const m = o.isMesh && !Array.isArray(o.material) ? o.material : null; if (!m || !m.isMeshStandardMaterial || !/^skin(_plain|_lod)?$/.test(m.name)) return;
    if (!done.has(m)) {
      const own = m.name === 'skin_lod' ? twin(m) : m;      // (the parked ones share the far model's)
      own.onBeforeCompile = (sh) => {
        sh.uniforms.uLamp = lamp; sh.uniforms.uLampView = view;
        sh.fragmentShader = 'uniform float uLamp;\nuniform mat4 uLampView;\n' + put(sh.fragmentShader, '#include <emissivemap_fragment>', FRAGMENT);
      };
      own.customProgramCacheKey = () => 'f16-lamps'; own.onBeforeRender = look; own.needsUpdate = true; done.set(m, own);
    }
    o.material = done.get(m);
  });
  return (on) => { lamp.value = on ? 1 : 0; };
}
