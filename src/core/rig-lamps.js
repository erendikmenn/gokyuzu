// The glows of an aircraft's lamps in one draw: navigation lights, strobes, beacons and landing lights are 6 to 10 THREE.Sprites, each with a material of
// its own, so each a draw call and a change of material (0.3 to 0.6 ms of the main thread on a slow laptop). They add light and write no depth, so their
// order among themselves does not matter: here they are the instances of one square, with place, size, colour and strength written when they change.
// Only on low and medium: against see-through glass the order does matter, and a lamp behind the canopy may shine a little stronger or weaker.
// ?lamps=0: a draw per lamp, as before.
import * as THREE from 'three';
import { detectDevice } from './gpu-device.js';
import { switchedOff } from './switches.js';

const _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), N = 9;   // (x y z, width height, r g b, strength)
const PATCH = {
  vertex: [
    ['uniform vec2 center;', 'attribute vec3 lampAt;\nattribute vec2 lampSize;\nattribute vec4 lampHue;\nvarying vec4 vLamp;'],
    ['vec4 mvPosition = modelViewMatrix[ 3 ];', 'vLamp = lampHue;\n\tvec4 mvPosition = modelViewMatrix * vec4( lampAt, 1.0 );'],
    ['vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );', 'vec2 scale = lampSize;'],
    ['( position.xy - ( center - vec2( 0.5 ) ) ) * scale', 'position.xy * scale'],
  ],
  fragment: [['uniform vec3 diffuse;', 'varying vec4 vLamp;'], ['uniform float opacity;', ''], ['vec4( diffuse, opacity )', 'vLamp']],
};
/** three's sprite shader with the numbers of each lamp; null if three's text is not what it was. */
export function patchSprite(vertex, fragment) {
  for (const [a, b] of PATCH.vertex) { if (!vertex.includes(a)) return null; vertex = vertex.replace(a, b); }
  for (const [a, b] of PATCH.fragment) { if (!fragment.includes(a)) return null; fragment = fragment.replace(a, b); }
  return { vertex, fragment };
}
const plainPatch = THREE.Material.prototype.onBeforeCompile, plainHook = THREE.Object3D.prototype.onBeforeRender;
const isLamp = (o) => {
  const m = o.material;
  return o.isSprite && m.isSpriteMaterial && m.blending === THREE.AdditiveBlending && m.transparent && !m.depthWrite && m.map && !m.alphaMap && !(m.alphaTest > 0) && m.sizeAttenuation && !m.rotation
    && !m.premultipliedAlpha && o.center.x === 0.5 && o.center.y === 0.5 && m.onBeforeCompile === plainPatch && o.onBeforeRender === plainHook;
};
function shownUnder(root, o) { for (let p = o; p !== root; p = p.parent) if (!p || !p.visible) return false; return true; }

/** Draw the lamps under `root` together while `wanted()`; returns the draws (children of root). */
export function batchLamps(root, renderer, wanted = () => true, search = typeof location === 'undefined' ? '' : location.search) {
  if (new URLSearchParams(search).get('lamps') === '0' || switchedOff('lamps', detectDevice(), { search }) || !renderer || renderer.isWebGPURenderer || !wanted() || !patchSprite(THREE.ShaderLib.sprite.vertexShader, THREE.ShaderLib.sprite.fragmentShader)) return [];
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isSprite || !isLamp(o)) return;
    const m = o.material, k = [m.map.uuid, m.fog, m.toneMapped, m.depthTest, o.renderOrder, o.layers.mask].join();
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o);
  });
  return [...groups.values()].filter((l) => l.length > 1).map((lamps) => {
    const first = lamps[0], mat = first.material.clone(), geo = new THREE.InstancedBufferGeometry(), data = new THREE.InstancedInterleavedBuffer(new Float32Array(lamps.length * N), N);
    data.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('lampAt', new THREE.InterleavedBufferAttribute(data, 3, 0)); geo.setAttribute('lampSize', new THREE.InterleavedBufferAttribute(data, 2, 3)); geo.setAttribute('lampHue', new THREE.InterleavedBufferAttribute(data, 4, 5));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60); geo.instanceCount = 0;
    mat.name = 'rig_lamps'; mat.color.set(0xffffff); mat.opacity = 1;
    mat.onBeforeCompile = (sh) => { const p = patchSprite(sh.vertexShader, sh.fragmentShader); sh.vertexShader = p.vertex; sh.fragmentShader = p.fragment; };
    mat.customProgramCacheKey = () => 'rig-lamps';
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'rig_lamps'; mesh.renderOrder = first.renderOrder; mesh.layers.mask = first.layers.mask; mesh.matrixAutoUpdate = false; mesh.raycast = () => {}; mesh.userData.ownGeometry = true; mesh.off = false;
    Object.defineProperty(mesh, 'castShadow', { get: () => false, set() {} });
    const mats = lamps.map((o) => o.material), test = lamps.map((o) => o.intersectsFrustum), T = data.array;
    let seen = -1, on = true;
    const look = () => {
      const frame = renderer.info.render.frame;
      if (seen === frame) return;
      seen = frame; on = !mesh.off && wanted();
      if (!on) return;
      _inv.copy(root.matrixWorld).invert();
      let n = 0, moved = false;
      const put = (i, v) => { v = Math.fround(v); if (T[i] !== v) { T[i] = v; moved = true; } };
      lamps.forEach((o, k) => {
        const m = mats[k];
        if (o.material !== m || !m.visible || !(m.opacity > 0) || !shownUnder(root, o)) return;
        const e = o.matrixWorld.elements, i = n++ * N;
        _v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(_inv);
        // (to a tenth of a millimetre: the aircraft's place in the world leaves noise behind that is not a movement)
        put(i, Math.round(_v.x * 1e4) / 1e4); put(i + 1, Math.round(_v.y * 1e4) / 1e4); put(i + 2, Math.round(_v.z * 1e4) / 1e4);
        put(i + 3, Math.round(Math.hypot(e[0], e[1], e[2]) * 1e5) / 1e5); put(i + 4, Math.round(Math.hypot(e[4], e[5], e[6]) * 1e5) / 1e5);
        put(i + 5, m.color.r); put(i + 6, m.color.g); put(i + 7, m.color.b); put(i + 8, m.opacity);
      });
      if (moved) data.needsUpdate = true;
      geo.instanceCount = n;
    };
    mesh.intersectsFrustum = (frustum) => { look(); return on && geo.instanceCount > 0 && frustum.intersectsObject(mesh); };
    lamps.forEach((o, k) => { o.intersectsFrustum = function (frustum) { look(); return on && o.material === mats[k] ? false : test[k].call(this, frustum); }; });
    root.add(mesh);
    mesh.updateMatrixWorld(true);
    return mesh;
  });
}
