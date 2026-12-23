// The simple canopy of the low and medium presets (src/aircraft/inner-glass.js): only from the pilot's seat, only when wanted, and the rig always
// finds its own materials when it changes the view.
import * as THREE from 'three';
import { installInnerGlass, innerGlassMaterial, matchGlass } from '../src/aircraft/inner-glass.js';
import { QUALITY } from '../src/core/quality.js';

let bad = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`); if (!ok) bad++; };
const glass = (o = {}) => new THREE.MeshPhysicalMaterial({ name: 'canopy_glass_rt', transparent: true, opacity: 0.26, metalness: 0, roughness: 0.035, ior: 1.75, ...o });
const env = Object.assign(new THREE.CubeTexture(), { mipmaps: Array.from({ length: 9 }, () => ({})) }), light = { env, envIntensity: 1, sun: new THREE.Color(3, 3, 3), sunDir: new THREE.Vector3(0, 1, 0) };
const setup = (material, setView = () => {}) => {
  const object = new THREE.Group(), pane = new THREE.Mesh(new THREE.BufferGeometry(), material), hud = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({ name: 'hud_glass', transparent: true }));
  object.add(pane, hud);
  const rig = { object, setView };
  let on = true, around = light;
  const glassOf = installInnerGlass(rig, () => on, () => around);
  return { rig, pane, hud, glass: glassOf, want: (v) => { on = v; }, light: (l) => { around = l; } };
};
{
  const own = glass(), s = setup(own), hud = s.hud.material;
  s.rig.setView('chase'); check('from outside: the full material', s.pane.material === own);
  s.rig.setView('cockpit'); const m = s.pane.material;
  check('from the seat: the simple one, under the same name (rain on the glass finds its panes by name)', m.isShaderMaterial && m.name === own.name && m.transparent && !m.depthWrite);
  check('the HUD plate stays', s.hud.material === hud);
  own.opacity = 0.035; own.specularIntensity = 0.3; s.rig.setView('cockpit');
  check('it follows what the rig does to its own', s.pane.material === m && m.uniforms.uAlpha.value === 0.035 && Math.abs(m.uniforms.uF90.value.x - 0.3) < 1e-9);
  s.want(false); s.rig.setView('cockpit'); check('high picked in flight: the full material from the next frame', s.pane.material === own);
  s.want(true); s.rig.setView('cockpit'); s.rig.setView('chase'); check('back outside', s.pane.material === own);
  s.light({ ...light, env: new THREE.Texture() }); s.rig.setView('cockpit'); check('no filtered sky map: the full material', s.pane.material === own);
  s.light(null); s.rig.setView('cockpit'); check('no world yet: the full material', s.pane.material === own);
}
{   // (the F-22 changes the material itself)
  const outside = glass({ name: 'f22_canopy_rt' }), inside = glass({ name: 'f22_canopy_rt', opacity: 0.1, metalness: 0.48 }), found = [];
  const s = setup(outside, (v) => { found.push(s.pane.material.isShaderMaterial); s.pane.material = v === 'cockpit' ? inside : outside; });
  for (const v of ['chase', 'cockpit', 'cockpit', 'chase', 'cockpit']) s.rig.setView(v);
  check('the rig never meets the simple material', !found.some(Boolean));
  check('it is the look of the inside one', s.pane.material.uniforms.uAlpha.value === 0.1 && s.pane.material.uniforms.uMetal.value === 0.48 && s.pane.material.uniforms.uOver.value === 0.1);
  s.rig.setView('chase'); check('outside again', s.pane.material === outside);
}
{
  const own = glass(), s = setup(own), seen = [];
  s.rig.setView('chase'); s.glass.warm((o) => { seen.push(o.material.isShaderMaterial); });
  check('compiled ahead with the simple material, put back at once', seen[0] === true && s.pane.material === own);
  s.want(false); check('not where it is not used', s.glass.warm(() => 1) === null);
  for (const [name, has] of [['cockpit_glass', true], ['glass', true], ['glass_cockpit', false]]) check(`the A320's and the UH-60's windows, not the 737's: ${name}`, !!setup(glass({ name })).glass === has);
  check('no canopy: nothing to do', installInnerGlass({ object: new THREE.Group(), setView() {} }, () => true, () => light) === null);
}
{
  const own = glass({ premultipliedAlpha: true }), a = innerGlassMaterial(own), b = innerGlassMaterial(glass({ metalness: 0.5 }));
  matchGlass(a, own, light); matchGlass(b, glass({ metalness: 0.5 }), light);
  check('one program for all aircraft', a.vertexShader === b.vertexShader && a.fragmentShader === b.fragmentShader && a.side === b.side && a.premultipliedAlpha === b.premultipliedAlpha);
  check('the sky map\'s last level', a.uniforms.uLast.value === 8);
}
check('low and medium have it, high and ultra do not', QUALITY.low.plainGlass && QUALITY.medium.plainGlass && !QUALITY.high.plainGlass && !QUALITY.ultra.plainGlass);
if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log('inner-glass: ok');
