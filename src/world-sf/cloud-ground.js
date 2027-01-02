// What the clouds do to the world below them: their shade on the ground (a map cloud-volume.js works out, read by the terrain's shader), what
// their rain makes wet, and the sunlight that is left where the aircraft is. The scene has one sun: while a frame is drawn it is as strong as
// it is at the own aircraft, and the terrain and what stands on it take that back and put the shade of their own place there. The terrain knows only a hook (terrain-material.js: terrainMaterialState.clouds).
import * as THREE from 'three';
import { terrainMaterialState } from './terrain-material.js';
import { FLOOR } from './cloud-volume.js';
import { RAIN_MAP_GLSL } from './cloud-rain-map.js';
import { STORM_GLSL } from './cloud-storm.js';

const PARS = /* glsl */`
uniform sampler2D uCloudShade; uniform vec4 uCloudAt; uniform vec4 uCloudSun;   // x0, z0, 1 / size, on; metres sideways per metre up to the sun, 1 / the light left at the aircraft, the light left beyond the map
uniform float uCloudOver;   // how much of the sky a sheet of cloud covers
float sfCloudOpen(vec3 w) {   // the share of the sun's light that gets through
  if (uCloudAt.w <= 0.0) return 1.0;   // (clouds off: nothing to look up)
  vec2 uv = (w.xz + uCloudSun.xy * (${FLOOR.toFixed(1)} - w.y) - uCloudAt.xy) * uCloudAt.z, e = min(uv, 1.0 - uv);
  return mix(1.0, mix(uCloudSun.w, texture2D(uCloudShade, uv).r, smoothstep(0.0, 0.08, min(e.x, e.y))), uCloudAt.w);
}
/** The same for the sun's mirror image: a cloud that hides its disc leaves light all around (0.36 at least, cloud-volume.js), but no glint. */
float sfCloudBeam(float open) { float b = clamp((open - 0.4) / 0.6, 0.0, 1.0); return b * b; }
/** What comes from the sky, seen from under a cloud: grey. */
vec3 sfUnderCloud(vec3 c, float open) { float k = uCloudOver * uCloudAt.w * (1.0 - smoothstep(0.4, 0.95, open)); return mix(c, vec3(dot(c, vec3(0.25, 0.5, 0.25))) * vec3(0.97, 1.0, 1.04), 0.85 * k); }
`;
/** The place of a fragment in the scene, whatever frame its mesh stands in. (vSfWorld of a surveyed region is in the survey's metres, vWxz of an airport's pavement in those of its pattern, which starts again every 15 km.) */
const SCENE_AT = '( ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition )';
/** Darker ground: three's lights read diffuseContribution, the lamps of an airfield at night (airfield-night.js, airfield-ramp.js) diffuseColor. */
const darker = (by) => `{ float dry = 1.0 - ${by}; material.diffuseColor *= dry; material.diffuseContribution *= dry; }`;
const SUN = 'directLight.color *= mix( 1.0, vSunVis, uSunVisOn );', END = '#include <lights_fragment_end>', LAND = 'material.specularF90 = mix(1.0, uLandSpec, sfLandA);';
/** How wet the ground is at xz, 0 .. 1: rain leans with the wind, so what falls here left the cloud a little upwind (a few hundred metres: left out). */
const WET = `${RAIN_MAP_GLSL}\nfloat sfWetAt(vec2 xz) { vec3 m = rainMap(xz, 0.0); return smoothstep(0.02, 0.22, rainMap(rainFrom(vec3(xz.x, m.z, xz.y), m), 0.0).x); }\n`;

/** The way from the ground to its shade in the map: along the sun the map was made with. */
export function aimShade({ uCloudSun }, sunDir) {
  const up = Math.max(sunDir.y, 0.08);
  uCloudSun.value.x = sunDir.x / up; uCloudSun.value.y = sunDir.z / up;
}

const NO_SHADE = new THREE.Vector4(0, 0, 0, 0);   // (w: on; it is 1 if not said, and the ground would stay under a cloud outside the map)
/** The full sun for the ground while the clouds are off. Is it news? */
export function clearShade({ uCloudAt, uCloudSun }) {
  if (uCloudAt.value === NO_SHADE) return false;
  uCloudAt.value = NO_SHADE; uCloudSun.value.z = 1; return true;
}

/**
 * Ask the terrain's materials for the shade. `terrain`: the layer's object, whose materials are there already; beyond: the mean light outside
 * the map; over: how much of the sky is covered by a sheet; rain: the map's uniforms (cloud-rain.js), or null where it never rains; storm: those of cloud-storm.js.
 */
export function shadeGround(terrain, shade, sunDir, { beyond = 1, over = 0, rain = null, storm = null, uniforms = null, late = false } = {}) {   // uniforms: those of a plan (cloud-plan.js), whose hook is there already; late: but the terrain's materials were there before it
  const planned = !!uniforms;
  uniforms ??= groundUniforms({ rain, storm });
  uniforms.uCloudShade.value = shade.texture; uniforms.uCloudAt.value = shade.at; uniforms.uCloudSun.value.set(0, 0, 1, beyond); uniforms.uCloudOver.value = over;
  aimShade(uniforms, sunDir);
  if (planned && !late) return uniforms;
  if (!planned) hookGround(uniforms, { rain: !!rain, storm: !!storm });
  const seen = new Set();
  terrain.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.name === 'sf-terrain' && !seen.has(m)) { seen.add(m); m.needsUpdate = true; } });
  return uniforms;
}

/** What the materials of the ground and of all that stands on it ask: no cloud yet. */
export const groundUniforms = ({ rain = null, storm = null } = {}) => ({ uCloudShade: { value: null }, uCloudAt: { value: NO_SHADE }, uCloudSun: { value: new THREE.Vector4(0, 0, 1, 1) }, uCloudOver: { value: 0 }, ...rain, ...storm });

/** The terrain's part of it: for every material of the ground whose program is made from now on. */
export function hookGround(uniforms, { rain = false, storm = false } = {}) {
  terrainMaterialState.clouds = (sh) => {
    if (!sh.fragmentShader.includes(SUN)) return;
    Object.assign(sh.uniforms, uniforms);
    // (a surveyed region of World has vSfWorld in the survey's own metres; the clouds are where the scene is)
    const here = sh.uniforms.uRegionView ? SCENE_AT : 'vSfWorld';
    sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vSfWorld;', 'varying vec3 vSfWorld;' + PARS + (rain ? WET : '') + (storm ? STORM_GLSL : '')).replaceAll(SUN, `${SUN} directLight.color *= sfCloudOpen( ${here} ) * uCloudSun.z;`)
      .replace(END, `{ float open = sfCloudOpen( ${here} ); reflectedLight.directSpecular *= sfCloudBeam( open ); radiance = sfUnderCloud( radiance, open ) * mix( 1.0, 0.75 + 0.25 * open, uCloudOver ); iblIrradiance = sfUnderCloud( iblIrradiance, open ); ${storm ? `reflectedLight.directDiffuse += material.diffuseColor * stormLight( ${here}, 3.0e6) * 0.4;` : ''} }\n${END}`);
    // wet land: darker, and with a sheen of the grey sky at a low angle (snow stays as it is: up there it falls as snow)
    if (rain) sh.fragmentShader = sh.fragmentShader.replace(LAND, `${LAND}\n{ float wet = sfWetAt( ${here}.xz ) * sfLandA * ( 1.0 - sfSnow ); ${darker( '0.34 * wet' )} material.specularF90 = mix( material.specularF90, 0.55, wet ); material.roughness = mix( material.roughness, 0.42, wet ); }`);
  };
}

/** Put a change behind whatever else a material does to its shader; `tag` keeps its program apart from the unchanged one's. */
export function after(m, tag, change) {
  const before = m.onBeforeCompile, own = m.customProgramCacheKey, plain = own === THREE.Material.prototype.customProgramCacheKey ? before.toString() : null;   // (three's own key is the text of the function that is replaced here)
  m.onBeforeCompile = (sh, r) => { before.call(m, sh, r); change(sh); };
  m.customProgramCacheKey = () => (plain ?? own.call(m)) + tag;
  m.needsUpdate = true;
}

/** Layers of things that stand on the ground, and the stand-ins that compile their materials early (index.js). */
const STANDING = ['airports', 'city', 'landmarks', 'sf-ships', 'prewarm', 'ground-ops', 'world-terrain'];   // (World has all of it in one: its own cities and fields, those of a surveyed region, and the stand-ins of the vehicles in ground-ops)
/** World's landmarks are painted with the light of a clear day (maps/world/game-landmarks.js). What is left of that where the sun does not reach: about as much as on the ground beside them. */
export const PAINTED = 'world-painted', SKY_SHARE = 0.35;
const LIGHTS = '#include <lights_fragment_begin>';
/** three's lights, each sun with the shade of the place. The game's sun is a SunLight, which has a loop of its own there; plain directional lights have another. */
const SHADED = ['getSunLightInfo( sunLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );'].reduce((t, sun) => t.replaceAll(sun, sun + ' directLight.color *= cloudOpen * uCloudSun.z;'), THREE.ShaderChunk.lights_fragment_begin);

/**
 * The ground's shade for the houses, trees, airports and ships on it. Returns look(): call it before a frame, for the materials that came in; with an
 * object, for those of that object alone (before its programs are linked: one that was linked without the shade would be linked again when it is drawn).
 */
export function shadeStanding(scene, uniforms, { storm = false, night = false } = {}) {
  const seen = new WeakSet();
  const change = (sh) => {
    if (!sh.fragmentShader.includes(LIGHTS) || !sh.fragmentShader.includes('void main() {')) return;
    Object.assign(sh.uniforms, uniforms);
    if (!sh.fragmentShader.includes('float sfCloudOpen(')) sh.fragmentShader = sh.fragmentShader.replace('void main() {', PARS + 'void main() {');
    if (storm && !sh.fragmentShader.includes('vec3 stormLight(')) sh.fragmentShader = sh.fragmentShader.replace('void main() {', STORM_GLSL + 'void main() {');
    // (World's houses get what the street throws back, worked out from the sun after the lights: city-daylight.js)
    sh.fragmentShader = sh.fragmentShader.replaceAll('sunLights[0].color', '( sunLights[0].color * cloudOpen * uCloudSun.z )').replace(LIGHTS, `vec3 cloudAt = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz + cameraPosition; float cloudOpen = sfCloudOpen( cloudAt );\n${SHADED}`)
      .replace(END, `reflectedLight.directSpecular *= sfCloudBeam( cloudOpen );
#if defined( RE_IndirectSpecular )
  radiance = sfUnderCloud( radiance, cloudOpen ) * mix( 1.0, 0.75 + 0.25 * cloudOpen, uCloudOver );
#endif
#if defined( RE_IndirectDiffuse )
  iblIrradiance = sfUnderCloud( iblIrradiance, cloudOpen );
#endif
${storm ? 'reflectedLight.directDiffuse += material.diffuseColor * stormLight( cloudAt, 3.0e6 ) * 0.4;\n' : ''}${END}`);
  };
  const painted = (sh) => {
    if (sh.fragmentShader.includes('vCloudView')) return;
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vCloudView;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n vCloudView = mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vCloudView;\n${PARS}void main() {`)
      .replace('#include <opaque_fragment>', `outgoingLight *= mix( ${SKY_SHARE}, 1.0, sfCloudOpen( ( vec4( vCloudView, 0.0 ) * viewMatrix ).xyz + cameraPosition ) );\n#include <opaque_fragment>`);
  };
  const visit = (o) => {
    if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!seen.has(m)) {
      seen.add(m);
      if (m.name === 'sf-terrain') continue;   // (shadeGround)
      if (m.lights || m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) after(m, 'shade', change);
      else if (m.name === PAINTED && !night) after(m, 'shade', painted);
    }
  };
  const look = (part) => { if (part) part.traverse(visit); else for (const layer of scene.children) if (STANDING.includes(layer.name)) layer.traverse(visit); };
  /** The land beyond the terrain's tiles and San Francisco's fog bank: once, when they are there. */
  look.edges = () => {
    const ring = scene.getObjectByName('sf-horizon-ring'); if (ring) visit(ring);
    const bank = scene.getObjectByName('sf-fogbank'); if (bank && !seen.has(bank.material)) { seen.add(bank.material); shadeBank(bank.material, uniforms); }
  };
  look.edges();
  return look;
}

/** San Francisco's fog bank (environment-fogbank.js) lights itself with the sun of a clear day: under a cloud it is grey too. */
function shadeBank(m, uniforms) {
  after(m, 'shade', (sh) => {
    const [head, body] = sh.fragmentShader.split('void main() {'); if (!body || !body.includes('uSunE') || !body.includes('vWorld')) return;
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = `${head}${PARS}void main() {
        float bankOpen = sfCloudOpen(vWorld); vec3 bankSun = uSunE * bankOpen * bankOpen, bankSky = sfUnderCloud(uAmb, bankOpen) * mix(1.0, 0.3 + 0.7 * bankOpen, uCloudOver * uCloudAt.w);` + body.replaceAll('uSunE', 'bankSun').replaceAll('uAmb', 'bankSky');
  });
}

/**
 * Wet runways, taxiways and aprons (airports_ground.js: the materials called apt-*, which come and go with the airports). They darken and
 * mirror the sky, in the puddles most, and the lamps on them (airports_lights.js) draw streaks towards the eye. `airports`: what their layer is in (World puts one there with every region it reaches). Returns look(): call it now and then for the ones that came in, or with an object for its own.
 */
export function wetPavements(airports, uniforms) {
  const seen = new WeakSet();
  const wet = (m) => after(m, 'wet', (sh) => {
      if (!sh.fragmentShader.includes('varying vec2 vWxz;') || sh.fragmentShader.includes('float sfWetAt(')) return;
      Object.assign(sh.uniforms, uniforms);
      sh.fragmentShader = sh.fragmentShader.replace('varying vec2 vWxz;', 'varying vec2 vWxz;' + WET)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
{ float wet = sfWetAt( ${SCENE_AT}.xz ), a = texture2D( tMacro, vWxz / 31.0 ).r, b = texture2D( tMacro, vWxz / 190.0 + 0.4 ).r, pool = smoothstep( 0.44, 0.60, a * 0.55 + b * 0.45 );
  ${darker( '0.5 * wet' )} material.roughness = mix( material.roughness, mix( 0.20, 0.03, pool ), wet ); material.specularColor = mix( material.specularColor, vec3( 0.03 + 0.03 * pool ), wet ); material.specularColorBlended = material.specularColor; }`);
  });
  // a lamp's streak: the same instances and uniforms as the lamps, laid on the ground from the lamp towards the eye
  const SPRITE = 'gl_Position.xy += corner * px / uViewport * 2.0 * gl_Position.w;';
  const streaks = (o) => {
    const m = o.material; seen.add(o);
    if (!m.vertexShader.includes(SPRITE) || !m.vertexShader.includes('void main() {')) return;
    const mirror = new THREE.ShaderMaterial({
      name: 'apt-lights-wet', uniforms: { ...m.uniforms, ...uniforms }, defines: { ...m.defines }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: m.vertexShader.replace('void main() {', `${WET}void main() {`).replace(SPRITE, `
  float wet = kind < 1.5 ? sfWetAt( (modelMatrix * vec4(iPos, 1.0)).xz ) : 0.0; I *= wet;
  vec3 off = toCam * min(1.5 + 0.012 * dist0, dist0 * 0.5); off.xz += normalize(toCam.xz + 1e-5) * dist0 * (corner.y < 0.0 ? 0.42 * (1.0 - abs(toCam.y)) : -0.01);
#ifdef APT_REGION
  off = inverse(mat3(uRegionView)) * off;   // (toCam is in the survey's axes there, and its metres are not quite the scene's)
#else
  off = mat3(viewMatrix) * off;
#endif
  gl_Position = projectionMatrix * vec4(eye + off, 1.0);   // (from the lamp as the eye sees it: a place in the world is too coarse in a float far from the map's middle)
  gl_Position.x += corner.x * px * 0.62 / uViewport.x * 2.0 * gl_Position.w; vCol *= 0.42 * wet;`),
      fragmentShader: m.fragmentShader.replace(/float r2 = [\s\S]*?vec3 c = [^;]*;/, `float along = 0.5 + 0.5 * vQ.y;   // 1 at the lamp, 0 towards the eye
  vec3 c = vCol * exp(-vQ.x * vQ.x * 7.0) * (1.0 - vQ.x * vQ.x) * along * along * smoothstep(1.0, 0.94, along) * (0.76 + 0.14 * sin(along * 37.0 + vCol.r * 9.0) + 0.10 * sin(along * along * 71.0));`),
    });
    const s = new THREE.Mesh(o.geometry, mirror); s.name = 'apt-lights-wet'; s.renderOrder = o.renderOrder - 1; s.frustumCulled = o.frustumCulled; o.add(s);
    m.addEventListener('dispose', () => mirror.dispose());
  };
  return (part = airports) => part.traverse((o) => { if (o.isMesh && o.material && o.material.name === 'apt-lights' && !seen.has(o)) streaks(o); if (o.isMesh) for (const m of [].concat(o.material)) if (m && /^apt-/.test(m.name) && !seen.has(m)) { seen.add(m); if (/^apt-(runway|taxiway|apron|pad|blast|shoulder|paint)$/.test(m.name)) wet(m); } });
}

/** How far a point is inside a cloud, 0 .. 1 (its lobes left out). */
export function insideAt(field, p) {
  let most = 0;
  for (const c of field.cells(p.x - 1, p.z - 1, p.x + 1, p.z + 1)) if (p.y > c.base - 100 && p.y < c.top + 400) for (const q of c.puffs) {
    const dx = p.x - q.x, dz = p.z - q.z, a = (dx * q.c + dz * q.s) / q.rx, b = (p.y - q.y) / q.ry, c2 = (-dx * q.s + dz * q.c) / q.rz, r = Math.sqrt(a * a + b * b + c2 * c2);
    if (p.y > q.base - 100) most = Math.max(most, Math.min(1, Math.max(0, (1.12 - r) / 0.24)));
  }
  return most;
}

/**
 * How much of the sunlight reaches a point, 0.02 .. 1, from the list of clouds: the way to the sun through each puff, no texture and no
 * reading back. Good to a tenth or so, which is all the light on one aircraft needs.
 */
export function sunAt(field, p, sunDir) {
  const up = Math.max(sunDir.y, 0.08), reach = Math.min(16000, Math.max(0, 11500 - p.y) / up), x1 = p.x + sunDir.x * reach, z1 = p.z + sunDir.z * reach; let through = 0;
  for (const c of field.cells(Math.min(p.x, x1) - 200, Math.min(p.z, z1) - 200, Math.max(p.x, x1) + 200, Math.max(p.z, z1) + 200)) for (const q of c.puffs) {
    // the ray in the puff's own frame, scaled to a unit ball
    const dx = p.x - q.x, dz = p.z - q.z, k = 0.86;   // (lobes cut into the body: the cloud one sees is a little smaller)
    const ox = (dx * q.c + dz * q.s) / (q.rx * k), oz = (-dx * q.s + dz * q.c) / (q.rz * k), oy = (p.y - q.y) / (q.ry * k);
    const vx = (sunDir.x * q.c + sunDir.z * q.s) / (q.rx * k), vz = (-sunDir.x * q.s + sunDir.z * q.c) / (q.rz * k), vy = sunDir.y / (q.ry * k);
    const a = vx * vx + vy * vy + vz * vz, b = ox * vx + oy * vy + oz * vz, e = b * b - a * (ox * ox + oy * oy + oz * oz - 1);
    if (e <= 0) continue;
    const s = Math.sqrt(e), t1 = (-b + s) / a; let t0 = Math.max(0, (-b - s) / a);
    if (p.y + sunDir.y * t1 < q.base) continue;
    if (p.y < q.base) t0 = Math.max(t0, (q.base - p.y) / up);
    if (t1 > t0) through += (t1 - t0) * (q.wisp > 0.5 ? 0.0012 : 0.02);
  }
  // the sheets: what one lets through on the whole, as far as it lies above
  let sheets = 1;
  for (const d of field.recipe.decks) sheets *= 1 - 0.9 * Math.min(1, Math.max(0, (d.cover - 0.3) * 1.45)) * Math.min(1, Math.max(0, (d.base + d.thick - p.y) / d.thick));
  return (0.2 + 0.8 * Math.exp(-0.5 * through)) * Math.max(0.12, sheets);
}
