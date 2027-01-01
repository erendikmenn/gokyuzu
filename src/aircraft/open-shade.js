// The shade a part threw on the skin goes with the part. The F-4's occlusion map was baked with its drop tanks on: with a tank cut out
// (cut-parts.js) a black stripe stays where it hung. The files stay as they are: the skin's shader lifts the map there, only in a
// flight that has such a cut. The far stand-in has the shade in its colour, so there it stays.
//
//   openShade(object, /^skin$/, [{ x, half, z: [front, rear], y }])   an empty list: as built
//
// x: middle of the part; half: how far to the side its shade reaches; y: only skin below this (what is inside the wells stays dark). Metres in
// the rig's frame. A night coat (night-skin.js) replaces the patch: the light it adds does not ask the occlusion map.
import * as THREE from 'three';

const AT = 'float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;';
const OPEN = 0.9;        // the map's value on skin with nothing near it
const plain = THREE.Material.prototype.onBeforeCompile, plainKey = THREE.Material.prototype.customProgramCacheKey, n = (x) => x.toFixed(3);

/** How much of a part's shade lies at openP, 0 … 1: full under the part, gone at `half` and half a metre past its ends. */
const share = ({ x, half, z, y }) => `( 1.0 - smoothstep( ${n(half * 0.6)}, ${n(half)}, abs( openP.x - ${n(x)} ) ) ) * smoothstep( ${n(z[0] - 0.5)}, ${n(z[0])}, openP.z ) * ( 1.0 - smoothstep( ${n(z[1])}, ${n(z[1] + 0.5)}, openP.z ) ) * step( openP.y, ${n(y)} )`;

export function openShade(object, skin, parts) {
  const key = parts.length ? 'open-shade ' + JSON.stringify(parts) : '', done = new Set();
  object.traverse((o) => {
    for (const m of o.isMesh ? [].concat(o.material) : []) {
      if (!m || done.has(m) || !skin.test(m.name) || !m.aoMap || !m.isMeshStandardMaterial) continue;
      done.add(m);
      const mine = m.userData.openShade;
      if (key === (mine ?? '') || (mine === undefined && m.onBeforeCompile !== plain)) continue;
      m.needsUpdate = true;
      if (!key) {
        delete m.userData.openShade; delete m.userData.batchable;
        m.onBeforeCompile = plain; m.customProgramCacheKey = plainKey; m.onBeforeRender = THREE.Material.prototype.onBeforeRender;
        continue;
      }
      // (from the picture's space into the rig's by one matrix, multiplied here: the map's coordinates are too large for the shader's floats)
      const view = { value: new THREE.Matrix4() };
      m.onBeforeRender = (renderer, scene, camera) => { view.value.copy(object.matrixWorld).invert().multiply(camera.matrixWorld); };
      m.onBeforeCompile = (sh) => {
        const chunk = THREE.ShaderChunk.aomap_fragment;
        if (!chunk.includes(AT)) throw new Error('standard shader changed');
        sh.uniforms.uOpenView = view;
        sh.fragmentShader = 'uniform mat4 uOpenView;\n' + sh.fragmentShader.replace('#include <aomap_fragment>', chunk.replace(AT, `${AT}
  { vec3 openP = ( uOpenView * vec4( - vViewPosition, 1.0 ) ).xyz; ambientOcclusion = mix( ambientOcclusion, max( ambientOcclusion, ${n(OPEN)} ), clamp( ${parts.map(share).join(' + ')}, 0.0, 1.0 ) ); }`));
      };
      m.customProgramCacheKey = () => key;
      m.userData.openShade = key;
      m.userData.batchable = true;      // (no modelMatrix: ../core/rig-draw-batch.js)
    }
  });
}
