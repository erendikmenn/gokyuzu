// An aircraft seen from outside at night (all types, one file). Three things light its skin, none of them a light of the scene:
//   the air    from above the moonlit sky, from below the city's lamps (nothing over the sea), at a grazing look the glow of the horizon
//   its lamps  white floodlights that stand on the aircraft and shine on it (a fin with its flag and number)
//   its flame  the afterburner on everything that looks aft
// and on its wheels two more, or the side away from the moon is as black as the runway:
//   the field  what comes back from the pale pavement around it: the moon's light, that of the runway's lamps and of the apron's masts
//   its beam   the taxi or landing light ahead of it, back from the pavement onto the nose
// From behind, where the player sees it most of the time, it stands before the city's lights: there its skin and its lights are stronger (REAR).
// A term in the fragment shader of the aircraft's own materials, of night pages only (compiled with everything else behind the loading
// screen). Without these calls no material is touched: the day's programs stay what they are, to the byte.
import * as THREE from 'three';
import { groundLight } from '../world-sf/night_ground.js';
import { detectDevice } from '../core/gpu-device.js';

const D2R = Math.PI / 180, v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;

// ------------------------------------------------------------------------------------------------ the air, one for all aircraft
/** Light on a white surface that looks up / down, and what a grazing look sees of the horizon (linear). The night's tone curve takes nearly
 *  all of a dark pixel's lowest channel away (Neutral: 0.05 is shown as 0.016), so these are more than they look, and nearly grey. */
export const AIR = {
  sky: [0.080, 0.088, 0.100],                                             // moon at 35 deg. and stars
  haze: [0.044, 0.036, 0.026],                                            // the sky's own share of the city below
  city: [0.150, 0.112, 0.074], dark: [0.012, 0.014, 0.018],               // below: built-up ground; sea and open country
  rim: [0.045, 0.049, 0.056], rimCity: [0.045, 0.034, 0.022],
};
/** What the pavement of an airfield adds from below to an aircraft that stands on it (concrete gives back a third of its light, open country a sixth), and the light of its own
 *  beam from there: of a jet's taxi light, the place some `ahead` of the lamp and `below` it, as wide as `wide` (m). In truth that is far more than the moon's; by eye. */
export const FIELD = { ground: [0.050, 0.047, 0.042], beam: 6, color: [1, 0.95, 0.86], ahead: 7, below: 1.1, wide: 5, taxi: 260 };
/** Seen from behind: the light on the skin, the horizon's sheen on what is seen at a flat angle (wings), the halo of its lights. Estimates, by eye. */
export const REAR = { skin: 1, rim: 2.0, halo: 1.7 };
/** Wheels, legs, missiles, nozzles: no more light from behind than from elsewhere, and hardly any sheen (it fell on their last row of pixels and drew them in white wire). */
export const SMALL = 0.2;
const sky = { value: new THREE.Vector3(...AIR.sky) }, ground = { value: new THREE.Vector3(...AIR.dark) }, rim = { value: new THREE.Vector3(...AIR.rim) };
/** From where the sky's light comes: overhead, leant towards the moon (environment.js: azimuth 140, elevation 35 deg.), so that a side falls off. */
const from = { value: new THREE.Vector3(Math.sin(140 * D2R) * 0.9, 1, -Math.cos(140 * D2R) * 0.9).normalize() };
/** The paint of a type: paint: how dark a paint the eye still lifts (smaller: a dark one comes up more); grey: how much of its colour the eye loses
 *  (0 … 1); metal: how much less of all this bare metal shows (its place is in the skin's own texture: nozzles, hot parts); edge: the horizon's sheen at a grazing look (a matt hull shows less); rear: the light on the skin from behind; field: that of the pavement it stands on. */
const LOOK = { paint: 0.45, grey: 0, metal: 0, edge: 1, rear: REAR.skin, field: 1 };
// uNightView: light on the skin, sheen added from behind, sheen. Most of what is added goes through the paint: two paints stay two paints.
// nightN: how much of it all. What stands within arm's reach of the eye is the frame around the pilot (posts, sill, mirrors): the cockpit's own lamps light it, not the
// city below. Nothing within 1.7 m, all of it from 2.65 m on: no picture from outside comes that near.
const fill = (grey) => `
  vec3 nightC;
  {
    float nightN = ( 1.0 - uNightPaint.z * metalnessFactor ) * clamp( 0.25 * dot( vViewPosition, vViewPosition ) - 0.75, 0.0, 1.0 );
    float nightG = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ); nightG *= nightG; vec3 nightR = uNightRim * ( nightG * nightG * uNightView.z * nightN );
    nightC = diffuseColor.rgb / ( diffuseColor.rgb + uNightPaint.x );      // (the eye in the dark: white is held back, dark paint comes up)
${grey ? '    nightC = mix( nightC, vec3( dot( nightC, vec3( 0.3333 ) ) ), uNightPaint.y );\n' : ''}    totalEmissiveRadiance += nightC * ( mix( uNightGround, uNightSky, 0.5 + 0.5 * dot( normal, ( viewMatrix * vec4( uNightFrom, 0.0 ) ).xyz ) ) * ( uNightView.x * nightN ) + nightR * ( 0.7 * uNightView.y ) ) + nightR * ( 1.0 + 0.4 * uNightView.y );
  }
`;

/** How much of the ground under an aircraft is lit, 0 (sea) … 1 (the middle of a large city). The points of a disc, a few of them a frame. */
let lit = -1, turn = 0;
const DISC = Array.from({ length: 24 }, (_, i) => { const r = Math.sqrt((i + 0.5) / 24), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a)]; });
export function nightAir(x, y, z, dt = 0) {
  const R = 350 + 0.7 * Math.max(y, 0), all = lit < 0, n = all ? DISC.length : 4; let s = 0;
  for (let i = 0; i < n; i++) { const p = DISC[turn = (turn + 7) % DISC.length]; s += groundLight(x + p[0] * R, z + p[1] * R); }
  const k = Math.min(1, Math.sqrt(s / n / 0.16)); if (!(k >= 0)) return;
  if (all) { if (s > 0) lit = k; } else lit += (k - lit) * Math.min(1, dt * 0.8);
  const c = all ? k : lit;
  sky.value.fromArray(AIR.sky); ground.value.fromArray(AIR.dark); rim.value.fromArray(AIR.rim);
  add(sky.value, AIR.haze, c); add(ground.value, AIR.city, c); add(rim.value, AIR.rimCity, c);
}
const _at = new THREE.Vector3();
const add = (v, a, k) => { v.x += a[0] * k; v.y += a[1] * k; v.z += a[2] * k; };

// ------------------------------------------------------------------------------------------------ the shader
const put = (src, at, text) => { if (!src.includes(at)) throw new Error('standard shader changed'); return src.replace(at, at + text); };
const HEAD = 'uniform vec3 uNightSky, uNightGround, uNightRim, uNightFrom;\nuniform vec3 uNightView;\nuniform vec3 uNightPaint;\n';
function coat(m, key, uniforms, head = '', text = '') {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNightSky: sky, uNightGround: ground, uNightRim: rim, uNightFrom: from }, uniforms);
    sh.fragmentShader = HEAD + head + put(sh.fragmentShader, '#include <emissivemap_fragment>', fill(uniforms.uNightPaint.value.y > 0) + text);
  };
  m.customProgramCacheKey = () => key; m.needsUpdate = true;
}
/** The air alone: one program for all, a second one for a paint that loses its colour. */
const airKey = (look) => (look.grey ? 'night-air-grey' : 'night-air');
const paintOf = (look) => ({ value: new THREE.Vector3(look.paint, look.grey, look.metal) }), still = (edge) => ({ value: new THREE.Vector3(1, 0, edge) });
/** The air's light alone: for an aircraft without a rig of its own (parked, in company, a tanker). The material is the caller's own.
 *  own: { key, uniforms, head, text }: a term of the caller's behind the air's, and the name of the program that makes. */
export function nightCoat(m, look, own) { const l = { ...LOOK, ...look }; if (m.isMeshStandardMaterial) coat(m, own?.key ?? airKey(l), { uNightPaint: paintOf(l), uNightView: still(l.edge), ...own?.uniforms }, own?.head, own?.text); return m; }

/** The skin's normal in the rig's frame, on the side of the lamp; read only where a lamp or the flame reaches. */
const LAMP_N = 'lampN = ( mat3( uLampView ) * nonPerturbedNormal ) * vec3( lampS, 1.0, 1.0 )';
/** Two white lamps, one on each side ({ at, aim } on the right, m in the rig's frame: x right, y up, z aft); `floor`, `front`: below and ahead of
 *  these the beam is nothing, with `soft` it comes up over that many metres behind `front` (where the beam is still strong there, the plane would
 *  cut the skin in two). Each side is lit by its own: the fin stands between. */
function flood({ at, aim, power = 3, color = [1, 0.96, 0.9], floor = at[1], front = -99, soft = 0 }) {
  const axis = new THREE.Vector3(...aim).sub(new THREE.Vector3(...at)).normalize().toArray();
  return `
    if ( uLamp > 0.0 && lampP.y > ${floor.toFixed(2)} && lampP.z > ${front.toFixed(2)} ) {
      vec3 lampL = ${v3(at)} - lampP, ${LAMP_N}; float lampR = dot( lampL, lampL ); lampL *= inversesqrt( lampR );
      float lampB = max( - dot( lampL, ${v3(axis)} ), 0.0 ); lampB *= lampB; lampB *= lampB * lampB;
      totalEmissiveRadiance += diffuseColor.rgb * ${v3(color)} * ( uLamp * ${power.toFixed(3)} * lampB * max( dot( lampN, lampL ), 0.0 )${soft ? ` * smoothstep( ${front.toFixed(2)}, ${(front + soft).toFixed(2)}, lampP.z )` : ''} / ( lampR + 0.6 ) );      // (0.6: a lamp of some size, the foot of the fin does not burn out)
    }`;
}
/** The flame: a long body of light behind the nozzle(s) at x = +-at[0], so its light wraps around what it passes. */
const flame = ({ at, reach = 5 }) => `
    if ( uFlame > 0.0 && lampP.z > ${(at[2] - reach).toFixed(2)} ) {
      vec3 lampL = ${v3(at)} - lampP, ${LAMP_N}; float lampR = dot( lampL, lampL );
      totalEmissiveRadiance += nightC * vec3( 1.0, 0.56, 0.28 ) * ( uFlame * max( 0.65 * dot( lampN, lampL ) * inversesqrt( lampR ) + 0.35, 0.0 ) / ( lampR + 0.8 ) * smoothstep( ${(at[2] - reach).toFixed(2)}, ${(at[2] - reach * 0.6).toFixed(2)}, lampP.z ) );
    }`;

/** Its own beam, back from the pavement: a wide patch of light ahead of the nose wheel. Its place comes in the picture's space, so no pixel is turned into the rig's
 *  for it. (Not on the frame around the pilot: nightN above.) */
const back = `
  if ( uBeam.w > 0.0 ) {
    vec3 beamL = uBeam.xyz + vViewPosition; float beamR = dot( beamL, beamL );
    totalEmissiveRadiance += nightC * ${v3(FIELD.color)} * ( uBeam.w * max( 0.6 * dot( nonPerturbedNormal, beamL ) * inversesqrt( beamR ) + 0.4, 0.0 ) * clamp( 0.25 * dot( vViewPosition, vViewPosition ) - 0.75, 0.0, 1.0 ) / ( beamR + ${(FIELD.wide ** 2).toFixed(1)} ) );
  }
`;

/** A disc of light that is added to the picture: the halo of a small lamp (a bright middle), or `soft`, a dull glow. */
const discs = [];
export function halo(color, size, soft = false) {
  if (!discs[+soft]) {
    const n = 48, data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { const r = 4 * (((i % n + 0.5) / n - 0.5) ** 2 + ((Math.floor(i / n) + 0.5) / n - 0.5) ** 2); data.set([255, 255, 255, 255 * Math.max(0, Math.min(1, soft ? (1 - r) * (1 - r) * (r < 1) : Math.exp(-34 * r) + 0.3 * Math.exp(-5 * r) - 0.003))], 4 * i); }
    const map = discs[+soft] = new THREE.DataTexture(data, n, n); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: discs[+soft], color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  s.scale.setScalar(size); s.renderOrder = 10; return s;
}

/** Strips of light in one material: green ones, and red the one at the left wing tip (x < at in the rig's frame). */
function redTip(m, at, view) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLampView = view;
    sh.fragmentShader = 'uniform mat4 uLampView;\n' + put(sh.fragmentShader, '#include <emissivemap_fragment>', `
  if ( ( uLampView * vec4( - vViewPosition, 1.0 ) ).x < ${at.toFixed(2)} ) totalEmissiveRadiance = totalEmissiveRadiance.g * vec3( 1.0, 0.10, 0.06 );
`);
  };
  m.customProgramCacheKey = () => 'night-strips'; m.needsUpdate = true;
}

/** Formation strips that a model has no panels for: thin plates on its skin, on both sides, one mesh that glows by itself. They are made for the
 *  pilot of the next aircraft: from the own cockpit, two metres away, a quarter of it (it was a hard green line at the edge of the glass). */
function plates(list, color) {
  const at = [], index = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3();
  for (const [from, to, normal, width = 0.05] of list) for (const k of [1, -1]) {
    n.set(...normal).normalize(); a.set(...from).addScaledVector(n, 0.015); b.set(...to).addScaledVector(n, 0.015); w.subVectors(b, a).cross(n).setLength(width / 2);
    const i = at.length / 3; for (const [p, d] of [[a, 1], [a, -1], [b, -1], [b, 1]]) at.push(k * (p.x + d * w.x), p.y + d * w.y, p.z + d * w.z); index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index);
  const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: 'night_strips', color: new THREE.Color(...color), side: THREE.DoubleSide })); o.name = 'night_strips';
  const full = o.material.color.clone(), eye = new THREE.Vector3(), mid = list.flatMap(([from, to]) => [1, -1].map((k) => new THREE.Vector3(k * (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2)));
  o.material.onBeforeRender = (renderer, scene, camera) => {
    let d = Infinity; o.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld)); for (const m of mid) d = Math.min(d, eye.distanceTo(m));
    o.material.color.copy(full).multiplyScalar(0.25 + 0.75 * THREE.MathUtils.smoothstep(d, 3, 5));
  };
  return o;
}

/**
 * The skin of this rig at night. The materials are the rig's own: the far model's are copied for it (graftLod), the parked aircraft keep
 * theirs. Once per rig: a program is compiled with the switches of the first call.
 * type    a name for the programs (its lamps are written into them)
 * skin    the names of the painted materials: lamps and flame reach them (RegExp); every other opaque one is a small part and gets the air alone
 * leave   names that stay as they are: lenses, the cockpit
 * look    its paint, where the usual one does not fit (LOOK above)
 * lamps   as flood() wants them; `on`: the names of the materials it reaches, where a type has more than one (RegExp)
 * burner  { at, power, exit }: the middle of the flame (its twin at -x); the nozzle's end and radius [x, y, z, r]: there, deep inside, the
 *         turbine glows a dull red at high power without the afterburner
 * strips  { name, red }: the material of the formation strips, whose left wing tip's is red
 * plates  { on: [[from, to, the skin's normal, width], …], color, node }: strips where the model has none (the right side's, m in the rig's frame or in that of a node that moves)
 * phone   its halos on a phone's small picture, as a factor
 * halos   the sprites of its position lights
 * @returns {(on: boolean, burn: number, dt: number, power: number, down: boolean) => void} its lamps burn or not, how far the afterburner is lit, the engine's speed (0 … 1), it stands or rolls on its wheels: every frame
 */
export function nightSkin(object, { type, skin, leave, lamps = [], burner = null, strips = null, plates: panels = null, look: own, phone = 1 }, halos = []) {
  const lamp = { value: 0 }, fire = { value: 0 }, view = { value: new THREE.Matrix4() }, paint = { ...LOOK, ...own }, done = new Set(); let rear = 0;
  const below = { value: new THREE.Vector3() }, beam = { value: new THREE.Vector4() }, patch = new THREE.Vector3(), spot = burner && object.getObjectByProperty('isSpotLight', true); let field = -1;
  const gain = still(paint.edge), small = still(Math.min(SMALL, paint.edge)), tint = paintOf(paint);
  // from the picture's space into the rig's, by the one matrix (multiplied here: both places are far from the map's origin, too far for the shader's floats)
  const look = (renderer, scene, camera) => {
    const e = view.value.copy(object.matrixWorld).invert().multiply(camera.matrixWorld).elements, x = e[14] / Math.hypot(e[12], e[13], e[14]), k = Math.min(1, Math.max(0, (x - 0.55) / 0.35)); rear = k * k * (3 - 2 * k);
    gain.value.set(1 + (paint.rear - 1) * rear, (REAR.rim - 1) * rear, paint.edge);
    if (beam.value.w) { _at.copy(patch).applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse); beam.value.set(_at.x, _at.y, _at.z, beam.value.w); }
  };
  const hot = !burner?.exit ? [] : (burner.exit[0] ? [-1, 1] : [1]).map((k) => { const [x, y, z, r] = burner.exit, s = halo(0xd82408, r * 1.3, true); s.position.set(k * x, y, z); s.visible = false; object.add(s); return s; });
  const glow = panels && plates(panels.on, panels.color); if (glow) (panels.node ? object.getObjectByName(panels.node) : object).add(glow);
  const marks = halos.filter(Boolean).map((s) => [s, s.scale.x * (phone !== 1 && detectDevice().kind === 'phone' ? phone : 1)]);
  const beams = (own) => (own.length || burner ? `
  if ( ${[own.length && 'uLamp', burner && 'uFlame'].filter(Boolean).join(' + ')} > 0.0 ) {
    vec3 lampP = ( uLampView * vec4( - vViewPosition, 1.0 ) ).xyz; float lampS = lampP.x < 0.0 ? - 1.0 : 1.0; lampP.x *= lampS;${own.map(flood).join('')}${burner ? flame(burner) : ''}
  }
${spot ? back : ''}` : '');
  object.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (strips && m.name === strips.name && !done.has(m)) { done.add(m); redTip(m, strips.red, view); m.onBeforeRender = look; }
      if (done.has(m) || !m.isMeshStandardMaterial || m.transparent || leave.test(m.name)) continue; done.add(m);
      const lit = skin.test(m.name); if (lit) m.onBeforeRender = look;
      const air = { uNightPaint: tint, uNightView: lit ? gain : small, uNightGround: below };
      const mine = lamps.filter((l) => !l.on || l.on.test(m.name)), text = lit && beams(mine);      // (a fuselage that no lamp reaches does not pay for them)
      if (text) coat(m, 'night-' + type + (mine.length < lamps.length ? '-' + mine.map((l) => lamps.indexOf(l)).join('') : ''), { ...air, uLamp: lamp, uFlame: fire, uLampView: view, uBeam: beam }, 'uniform float uLamp, uFlame;\nuniform mat4 uLampView;\n' + (spot ? 'uniform vec4 uBeam;\n' : ''), text); else coat(m, airKey(paint), air);
    }
  });
  let t = 0;
  return (on, burn = 0, dt = 0, power = 0, down = false) => {
    lamp.value = on ? 1 : 0; t += dt; if (glow) glow.visible = on;
    fire.value = burn > 0.01 ? (0.35 + 0.65 * burn) * (burner?.power ?? 2) * (1 + 0.05 * Math.sin(t * 61) + 0.04 * Math.sin(t * 97 + 1)) : 0;
    for (const [s, size] of marks) s.scale.setScalar(size * (1 + (REAR.halo - 1) * rear));
    for (const s of hot) { s.visible = burn < 0.05 && rear > 0; s.material.opacity = rear * (0.04 + 0.26 * THREE.MathUtils.smoothstep(power, 0.80, 1)); }
    const p = object.position; nightAir(p.x, p.y, p.z, dt);
    field = field < 0 ? +down : Math.max(0, Math.min(1, field + (down ? dt : -dt) / 1.5)); below.value.copy(ground.value); add(below.value, FIELD.ground, field * paint.field);
    if (spot) {
      const w = beam.value.w = field && FIELD.beam * field * Math.sqrt(spot.intensity / FIELD.taxi);
      if (w) { object.worldToLocal(spot.getWorldPosition(patch)); patch.set(0, patch.y - FIELD.below, patch.z - FIELD.ahead); }
    }
  };
}
