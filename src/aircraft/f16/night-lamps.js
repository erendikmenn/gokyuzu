// At night the F-16's own lamps light the F-16. On the shoulders of the fuselage, at the foot of the fin, stand two white floodlights
// ("white floodlights at the base of the vertical tail", FUSELAGE switch, T.O. 1F-16A-1 fig. 1-55); others in the air keep their place by
// the lit fin (AFI 11-2F-16 vol. 3, 3.20.5). The red and the green position lights colour what is next to them: the root of the wing above
// the intake, the wing's tip.
//
// No lights of the scene: a term in the skin's own fragment shader, of night pages only (compiled with everything else behind the loading
// screen). Without this call no material is touched: the day's programs stay what they are, to the byte.
import * as THREE from 'three';

/** Where they are, in the rig's frame (m: x right, y up, z aft), on the right; the left is its mirror image. The fin (measured in f16.glb):
 *  y 1.0 … 3.3, z 1.9 … 6.3; the shoulder at z 4: y 0.6. The floodlight's place and beam are estimates from the manual's drawing. */
export const LAMPS = { flood: [0.62, 0.62, 3.9], aim: [0, 2.9, 4.7], inlet: [0.84, -0.48, -3.38], tip: [4.72, 0.16, 1.0] };
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;
const AXIS = new THREE.Vector3(...LAMPS.aim).sub(new THREE.Vector3(...LAMPS.flood)).normalize().toArray();
/** How bright (chosen by eye against the night photographs: flag and number can be read, the fin is no sign board). */
const POWER = { flood: 3.0, nav: 0.035 };

/** Beyond this (m) a position light does nothing: its light runs out there, so that the rest of the airframe costs no sum. */
const REACH = 2.2, W2 = (REACH * REACH).toFixed(4);

const VERTEX = `
  { vec4 lampAt = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
    lampAt = instanceMatrix * lampAt;
#endif
    // (the difference of the two places first: both are far from the map's origin)
    vLampAt = ( mat3( modelMatrix ) * lampAt.xyz + ( modelMatrix[ 3 ].xyz - uLampRig[ 3 ].xyz ) ) * mat3( uLampRig ); }
`;
const FRAGMENT = `
  if ( uLamp > 0.0 ) {
    vec3 lampP = vec3( abs( vLampAt.x ), vLampAt.yz );                    // (each side is lit by its own lamps: the airframe stands between)
    bool lampUp = lampP.y > ${LAMPS.flood[1].toFixed(2)} && lampP.z > 2.0;                    // (in front of and below the floodlights their beam is nothing)
#ifndef LAMPS_FIN_ONLY
    vec3 lampA = ${v3(LAMPS.inlet)} - lampP, lampT = ${v3(LAMPS.tip)} - lampP; vec2 lampD = vec2( dot( lampA, lampA ), dot( lampT, lampT ) );
    if ( lampUp || min( lampD.x, lampD.y ) < ${W2} ) {
#else
    if ( lampUp ) {
#endif
      float lampSide = vLampAt.x < 0.0 ? - 1.0 : 1.0;
      vec3 lampN = transformDirectionByInverseViewMatrix( nonPerturbedNormal, viewMatrix ) * mat3( uLampRig ), lampE = vec3( 0.0 ); lampN.x *= lampSide;
      if ( lampUp ) {
        vec3 lampL = ${v3(LAMPS.flood)} - lampP; float lampR = dot( lampL, lampL ); lampL *= inversesqrt( lampR );
        float lampB = max( - dot( lampL, ${v3(AXIS)} ), 0.0 ); lampB *= lampB; lampB *= lampB * lampB;
        lampE = vec3( 1.0, 0.96, 0.9 ) * ( ${POWER.flood.toFixed(3)} * lampB * max( dot( lampN, lampL ), 0.0 ) / ( lampR + 0.6 ) );      // (0.6: a lamp of some size, the foot of the fin does not burn out)
      }
#ifndef LAMPS_FIN_ONLY
      vec2 lampW = max( 1.0 - lampD * lampD * ${(1 / (REACH ** 4)).toFixed(6)}, 0.0 ); lampD += 0.02;
      lampW *= lampW * max( vec2( dot( lampN, lampA ), dot( lampN, lampT ) ), 0.0 ) / ( lampD * sqrt( lampD ) );
      lampE += ( lampSide < 0.0 ? vec3( 1.0, 0.13, 0.06 ) : vec3( 0.12, 0.92, 0.85 ) ) * ( ${POWER.nav.toFixed(3)} * ( lampW.x + lampW.y ) );
#endif
      totalEmissiveRadiance += diffuseColor.rgb * uLamp * lampE;
    }
  }
`;
/** A copy that keeps the notes of the livery (clone() would write them, a texture among them, out as text). */
function twin(m) { const notes = m.userData; m.userData = {}; const c = m.clone(); m.userData = c.userData = notes; return c; }
const put = (src, at, text) => { if (!src.includes(at)) throw new Error('standard shader changed'); return src.replace(at, at + text); };

/**
 * The skin of this rig answers to its lamps. finOnly: the fin alone (phones, low quality).
 * @returns {(on: boolean) => void} the lamps burn or not, every frame
 */
export function nightLamps(object, { finOnly = false } = {}) {
  const lamp = { value: 0 }, rig = { value: object.matrixWorld }, done = new Map();      // (the matrix itself: at the draw it is this frame's)
  object.traverse((o) => {
    const m = o.isMesh && !Array.isArray(o.material) ? o.material : null; if (!m || !m.isMeshStandardMaterial || !/^skin(_plain|_lod)?$/.test(m.name)) return;
    if (!done.has(m)) {
      const own = m.name === 'skin_lod' ? twin(m) : m;      // (the parked ones share the far model's)
      own.onBeforeCompile = (sh) => {
        sh.uniforms.uLamp = lamp; sh.uniforms.uLampRig = rig;
        sh.vertexShader = 'uniform mat4 uLampRig;\nvarying vec3 vLampAt;\n' + put(sh.vertexShader, '#include <project_vertex>', VERTEX);
        sh.fragmentShader = `${finOnly ? '#define LAMPS_FIN_ONLY\n' : ''}uniform float uLamp;\nuniform mat4 uLampRig;\nvarying vec3 vLampAt;\n` + put(sh.fragmentShader, '#include <emissivemap_fragment>', FRAGMENT);
      };
      own.customProgramCacheKey = () => `f16-lamps${finOnly ? '-fin' : ''}`; own.needsUpdate = true; done.set(m, own);
    }
    o.material = done.get(m);
  });
  return (on) => { lamp.value = on ? 1 : 0; };
}
