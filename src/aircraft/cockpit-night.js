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
const g = (x) => { const s = String(+x.toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };      // (six figures: a weak lamp's product has none to lose)
const vec = (a) => `vec${a.length}( ${a.map(f).join(', ')} )`;
const inside = (r, at = 'uv') => `( all( greaterThan( ${at}, ${vec(r.slice(0, 2))} ) ) && all( lessThan( ${at}, ${vec(r.slice(2, 4))} ) ) )`;

/** The box around all of these: asked first, most pixels are done with one question. */
const around = (list) => [0, 1, 2, 3].map((i) => Math[i < 2 ? 'min' : 'max'](...list.map((r) => r[i])));

/**
 * GLSL of all lamps and of the bounce. A lamp's place is a box (a tube, a pair of lamps or a screen: light comes from the nearest point of
 * it), metres from the pilot's eye (x right, y up, z aft). `both`: its mirror image burns on the left side of `mid` (the cockpit's middle:
 * beside the eye with two seats abreast). `down`: which way its shade lets it shine. `spot`: cosines of the edge and the core of its beam.
 * `fill` is what the lit panel throws back into the cabin: weak, from all sides of its place, gone within its reach.
 *
 * Every pixel of the panel pays for it, so the sum is written short, with the same result: where the box has no width there is no clamp,
 * the way to the lamp is not brought to length 1 (its square stands in the divisor instead), lamps in a row differ in x alone, and lamps of
 * one colour share one sum.
 */
function lightCode(lamps, fill) {
  const sums = [], folds = [], rows = [];
  const sum = (color) => { const top = Math.max(...color), c = vec(color.map((x) => x / top)); if (!sums.includes(c)) sums.push(c); return [`ckS${sums.indexOf(c)}`, top]; };
  const axis = (q, lo, hi) => (lo === hi ? `${g(lo)} - ${q}` : `clamp( ${q}, ${g(lo)}, ${g(hi)} ) - ${q}`), dot = (list) => list.filter(([, k]) => k).map(([x, k]) => `${x} * ${g(k)}`).join(' + ');
  for (const { from, to = from, down = [0, -1, 0], color, power, size = .1, both = false, mid = 0, spot = null } of lamps) {
    const lo = from.map((x, i) => Math.min(x, to[i])), hi = from.map((x, i) => Math.max(x, to[i])), len = Math.hypot(...down), aim = down.map((x) => -x / len);
    const key = both || spot || down[0] ? null : JSON.stringify([lo[1], hi[1], lo[2], hi[2], down, color, power, size]), row = key && rows.find((r) => r.key === key);
    if (row) row.xs.push([lo[0], hi[0]]); else rows.push({ key, xs: [[lo[0], hi[0]]], lo, hi, aim, color, power, size, fold: both ? mid : null, spot });
  }
  const code = rows.map(({ xs, lo, hi, aim, color, power, size, fold, spot }) => {
    if (fold !== null && !folds.includes(fold)) folds.push(fold);
    const [into, top] = sum(color), k = fold === null ? '' : folds.indexOf(fold), px = fold === null ? 'ckP.x' : `ckX${k}`, nx = fold === null ? 'ckM.x' : `ckN${k}`, p = power * top;
    const beam = dot([['x', aim[0]], ['y', aim[1]], ['z', aim[2]]].map(([q, c]) => [q, spot ? c : c * p]));
    return `{ float y = ${axis('ckP.y', lo[1], hi[1])}, z = ${axis('ckP.z', lo[2], hi[2])}, s = y * y + z * z + 1e-5, n = ckM.y * y + ckM.z * z, e = 0.0, x, r;
    ${xs.map(([a, b]) => `x = ${axis(px, a, b)}; r = s + x * x; e += max( n + ${nx} * x, 0.0 ) / ( ${spot ? '' : 'r * '}( r + ${g(size * size)} ) );`).join('\n    ')}
    ${into} += e * ${spot ? `( ${g(p)} * inversesqrt( r ) * smoothstep( ${g(spot[0])}, ${g(spot[1])}, ( ${beam} ) * inversesqrt( r ) ) )` : `max( ${beam}, 0.0 )`}; }`;
  });
  if (fill) {
    const [into, top] = sum(fill.color);
    code.push(`{ vec3 l = ${vec(fill.at)} - ckP; float r = dot( l, l ), w = max( 1.0 - r * ${g(1 / (fill.reach * fill.reach))}, 0.0 );
    ${into} += w * w * ( ${g(.55 * fill.power * top)} + ${g(.45 * fill.power * top)} * dot( ckM, l ) * inversesqrt( r + 1e-5 ) ) / ( r + 0.06 ); }`);
  }
  if (!code.length) return 'vec3 ckLight = vec3( 0.0 );';
  return `float ${sums.map((_, i) => `ckS${i} = 0.0`).join(', ')};
  ${folds.map((mid, i) => (mid ? `float ckX${i} = ${g(mid)} + abs( ckP.x - ${g(mid)} ), ckN${i} = ckP.x < ${g(mid)} ? - ckM.x : ckM.x;` : `float ckX${i} = abs( ckP.x ), ckN${i} = ckP.x < 0.0 ? - ckM.x : ckM.x;`)).join('\n  ')}
  ${code.join('\n  ')}
  vec3 ckLight = ${sums.map((c, i) => `ckS${i} * ${c}`).join(' + ')};`;
}

/** The shader's additions for the material `name`: { pars, vertex, tone, light }. */
export function nightCode({ lamps = [], fill = null, ink = null, dark = [], quiet = [], own = {} }, printed, name = '') {
  const plates = printed && ink ? ink.plates ?? [] : [], sheets = printed && ink ? ink.sheets ?? [] : [], captions = printed && ink ? ink.captions ?? [] : [], signals = printed && ink ? ink.signals ?? [] : [], mirrors = printed ? dark : [];
  const any = (list, at) => list.map((r) => inside(r, at)).join(' || ');
  // (a box may carry a fifth number, how bright its lettering is beside the rest: an eighth of the difference rides on the kind)
  const byGain = (list, k) => [...new Set(list.map((r) => r[4] ?? 1))].map((g) => [list.filter((r) => (r[4] ?? 1) === g), f(k + (g - 1) / 8)]);
  const kinds = [...byGain(plates, 1), ...byGain(sheets, 2), [signals, '3.0'], [captions, '- 1.22'], ...mirrors.map((r) => [[r], f(-1 - (r[4] ?? .04))])].filter(([l]) => l.length).map(([l, k]) => `if ( ${any(l)} ) vCkInk = ${k};`);
  const gain = [...plates, ...sheets].some((r) => (r[4] ?? 1) !== 1) ? '( 1.0 + 8.0 * ( vCkInk - floor( vCkInk + 0.5 ) ) ) * ' : '';
  const [black, grey] = [ink?.black ?? [.07, .30], ink?.grey ?? [.2, .45]].map(([a, b]) => `vec2( ${g(a)}, ${g(1 / (b - a))} )`);
  const has = kinds.length > 0, dials = has && sheets.length ? ink.dials ?? [] : [], columns = [...new Set(dials.map(([u]) => f(u)))].map((u) => [u, dials.filter((d) => f(d[0]) === u).map((d) => d.map((x) => +f(x)))]);
  return {
    vertexPars: `uniform mat4 uCkView;\nvarying vec3 vCkP;\n${has ? 'varying float vCkInk;\n' : ''}`,
    // (the uv islands of the atlas hardly ever cross a plate's edge: one answer for the whole triangle)
    vertex: `vCkP = ( uCkView * mvPosition ).xyz;\n${has ? `vCkInk = 0.0; ${kinds.join(' ')}\n` : ''}`,
    pars: `uniform float uCkNight; uniform mat4 uCkView;\nvarying vec3 vCkP;\n${has ? 'varying float vCkInk;\n' : ''}`,
    tone: mirrors.length || captions.length ? 'if ( vCkInk < - 0.5 ) diffuseColor.rgb *= - 1.0 - vCkInk;      // (a caption that is out; a mirror with a painted day)\n' : '',
    light: `{
  ${own[name] ? `totalEmissiveRadiance = mix( totalEmissiveRadiance, ${vec(own[name])}, uCkNight );` : ''}
  ${printed && ink?.keys ? `totalEmissiveRadiance *= mix( 1.0, smoothstep( ${f(ink.keys[0])}, ${f(ink.keys[1])}, min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) ) ), uCkNight );` : ''}
  ${printed && quiet.length ? `if ( ${inside(around(quiet), 'vMapUv')} ) { if ( ${any(quiet, 'vMapUv')} ) totalEmissiveRadiance *= 1.0 - 0.9 * uCkNight; }` : ''}
  ${printed && ink?.share ? 'vec2 ckU = dFdx( vEmissiveMapUv ), ckV = dFdy( vEmissiveMapUv );' : ''}
  vec3 ckP = vCkP, ckM = mat3( uCkView ) * normal;
  ${lightCode(lamps, fill)}
  ${signals.length ? `if ( vCkInk > 2.5 ) totalEmissiveRadiance += diffuseColor.rgb * ( ${f(ink.signal ?? .6)} * uCkNight );
  else ` : ''}${plates.length || sheets.length ? `if ( vCkInk > 0.5 ) {
    float ckInk = min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) );
    vec2 ckRim = vCkInk < 1.5 ? ${black} : ${grey};      // (both, whatever the aircraft has: a few triangles of the 737 do cross a box's edge)
    float ckBack = clamp( ( ckInk - ckRim.x ) * ckRim.y, 0.0, 1.0 ); ckBack *= ckBack * ( 3.0 - 2.0 * ckBack );
    ${ink.share ? `{ vec3 a = textureGrad( emissiveMap, vEmissiveMapUv + 0.25 * ( ckU + ckV ), 0.3 * ckU, 0.3 * ckV ).rgb, b = textureGrad( emissiveMap, vEmissiveMapUv + 0.25 * ( ckU - ckV ), 0.3 * ckU, 0.3 * ckV ).rgb,
      c = textureGrad( emissiveMap, vEmissiveMapUv - 0.25 * ( ckU + ckV ), 0.3 * ckU, 0.3 * ckV ).rgb, d = textureGrad( emissiveMap, vEmissiveMapUv - 0.25 * ( ckU - ckV ), 0.3 * ckU, 0.3 * ckV ).rgb;
      vec4 e = min( vec4( min( a.r, min( a.g, a.b ) ), min( b.r, min( b.g, b.b ) ), min( c.r, min( c.g, c.b ) ), min( d.r, min( d.g, d.b ) ) ) / ${f(ink.share)}, 1.0 );
      ckBack *= dot( e, vec4( 0.25 ) ); }      // (lettering alone, no screws, and as much of it as lies under the pixel; it is too faint for the map's smaller levels: four looks at the large one)` : ''}
    ${ink.rim ? `if ( ${inside(ink.rim.region, 'vMapUv')} && ! ( ${any(ink.rim.inner, 'vMapUv')} ) ) ckBack = 0.0;` : ''}
    ${ink.digits ? `float ckRed = diffuseColor.r - 2.5 * diffuseColor.g;
    if ( vCkInk > 1.5 && diffuseColor.r > 1.7 * diffuseColor.g ) ckBack = max( ckBack, clamp( min( 2.6 * diffuseColor.r - 5.2 * diffuseColor.b, 12.0 * diffuseColor.g ), 0.0, 1.0 ) );      // (figures in a window: on a sheet they burn like its lettering, as much as there is of them under the pixel: an edge would make blots; a warning stripe has no green in its red, the window's frame some blue)
    ` : ''}totalEmissiveRadiance += ${vec(ink.color.map((c) => c * ink.power))} * ( ckBack * ${gain}uCkNight );
    ${ink.digits ? `if ( vCkInk < 1.5 ) totalEmissiveRadiance += ${vec(ink.digits)} * ( smoothstep( 0.18, 0.4, ckRed ) * uCkNight );` : ''}
    ${dials.length ? `if ( vCkInk > 1.5 ) { float e = 1.0, x;      // (the circles by columns: only the one the pixel stands in is looked at)
      ${columns.map(([u, list]) => `x = vMapUv.x - ${u}; if ( abs( x ) < ${g(Math.max(...list.map((d) => d[2])))} ) e = min( e, x * x + ${list.map(([, v, r]) => `( vMapUv.y - ${f(v)} ) * ( vMapUv.y - ${f(v)} ) - ${+(r * r).toPrecision(9)}`).reduce((a, b) => `min( ${a}, ${b} )`)} );`).join('\n      ')}
      if ( e < 0.0 ) ckLight += ${vec(ink.color.map((c) => c * (ink.within ?? 1)))}${ink.arcs ? ` * mix( ${f(ink.arcs)}, 1.0, ckInk / ( max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ) + 1e-4 ) )` : ''}; }` : ''}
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
 * @param look   { id, print, lamps, fill, ink, dark, quiet, own }: `print` the material with the lettering; lamps as lampCode() wants
 *               them, fill as bounceCode(); ink: what is lit in its atlas (boxes u0, v0, u1, v1 and, if need be, how bright beside the rest:
 *               `plates` with light print on black, `sheets` with light print on grey paint, `signals` lamps that burn in their own colour,
 *               `captions` warning lights that are out, `dials` u, v, radius with their coloured `arcs` held back; `digits`: the colour red figures in a window burn in, on a sheet that of its lettering; `share`: what the emissive
 *               map reads in the middle of a letter, `keys`: dark letters on lit keys, `rim`: in its region only the inner
 *               boxes have lettering, around them is bare metal); dark: boxes with a painted reflection, or with how much of the paint is left; quiet: boxes the
 *               emissive map lights and the real panel does not; own: by the name of a material, the colour its light has at night
 * @returns {(k: number) => void} how much of it burns, every frame
 */
export function nightCockpit(cabin, rig, look) {
  let on = known.get(cabin);
  if (!on) {
    const night = { value: 0 }, view = { value: new THREE.Matrix4() }, eye = new THREE.Matrix4();
    on = { night, rig, id: look.id, frame: -1, camera: null };
    known.set(cabin, on);
    // from the picture's space to metres from the pilot's eye, by one matrix (both places are too far from the map's origin for floats); it is
    // asked for by every part drawn and made once in a picture
    const place = (renderer, scene, camera) => {
      const frame = renderer ? renderer.info.render.frame : -1; if (frame >= 0 && frame === on.frame && camera === on.camera) return;
      const e = on.rig.eye.pilot; on.frame = frame; on.camera = camera;
      view.value.copy(on.rig.object.matrixWorld).invert().multiply(camera.matrixWorld).premultiply(eye.makeTranslation(-e.x, -e.y, -e.z));
    };
    const done = new Set();
    cabin.traverse((o) => {
      const m = o.isMesh && !Array.isArray(o.material) ? o.material : null;
      if (!m?.isMeshStandardMaterial || m.transparent || done.has(m)) return;
      done.add(m);
      const printed = !!m.map && m.name === (look.print ?? 'ck_baked'), code = nightCode(look, printed, m.name), special = look.own?.[m.name] ? '-' + m.name : '';
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uCkNight = night; sh.uniforms.uCkView = view;
        sh.vertexShader = code.vertexPars + put(sh.vertexShader, '#include <project_vertex>', code.vertex);
        sh.fragmentShader = code.pars + put(put(sh.fragmentShader, '#include <color_fragment>', code.tone), '#include <emissivemap_fragment>', code.light);
      };
      m.customProgramCacheKey = () => `night-${look.id}-${printed ? 'panel' : 'body'}${special}`;
      m.onBeforeRender = place; m.needsUpdate = true;
    });
  }
  on.rig = rig; on.frame = -1;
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
