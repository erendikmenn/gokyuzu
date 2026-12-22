// The façade layer of the Turkish airfields: what makes a terminal block of airfields_buildings.py read as a terminal.
// Every hall gets eaves, fins and glazing from the shared kit; the land side gets its canopy, doors and the name of the
// field, the air side its gate level. The well-known terminals are modelled one by one (terminal/recipes.mjs), LOOK gives
// a field one of four styles, the rest take theirs from their code.
// Coordinates: the kit's hall frame, u along the longest side, v across, origin at the terrain anchor, metres.
import { Part } from '../airport-detail.mjs';
import { bays, canopy, distance, edges, frontage, hall, mix, ribbon, roof, section, sky } from './terminal/kit.mjs';
import { letters } from './terminal/letters.mjs';
import { RECIPES } from './terminal/recipes.mjs';
import { TOWERS } from './terminal/towers.mjs';
import { planHangars } from './hangars/plan.mjs';
import { facade as hangarFront } from './hangars/facade.mjs';
import { roof as hangarRoof } from './hangars/roof.mjs';

// style: modern (white eaves, fins), vault (metal barrel roofs), stone (piers and arcade), portal (a white frame round the glass)
export const LOOK = {
  LTCR: { style: 'stone' }, LTCS: { style: 'stone' }, LTDA: { style: 'stone' }, LTCP: { style: 'stone' },
};
/** Plain blocks that may carry a pitched roof (kinds of blender/airports/build_buildings.py). */
const PLAIN = ['service', 'block', 'bureau'];
const STYLES = ['modern', 'vault', 'portal', 'vault', 'modern'];
const hash = s => [...s].reduce((n, c) => (n*31+c.charCodeAt(0)) >>> 0, 7);
const lookOf = meta => ({ style: STYLES[hash(meta.icao)%STYLES.length], ...LOOK[meta.icao] });

/** The name for the lettering: Turkish capitals, only letters the stroke font has. */
export function sign(name) {
  return name.toLocaleUpperCase('tr').replace(/[ÂÎÛ]/g, c => ({ Â: 'A', Î: 'İ', Û: 'U' })[c]).replace(/[^A-ZÇĞİÖŞÜ-]+/g, ' ')
    .replace(/[QWX]/g, '').trim();
}

const inside = (poly, x, z) => { let odd = false; for (let i = 0, j = poly.length-1; i < poly.length; j = i++) { const [a, b] = poly[i], [c, d] = poly[j]; if (b > z !== d > z && x < (c-a)*(z-b)/(d-b)+a) odd = !odd; } return odd; };

/** Where the aircraft are, seen from a building: the stands around it, else the nearest runway end's side of the field. */
function airward(meta, [x, z]) {
  let u = 0, v = 0;
  for (const s of meta.stands) { const d = Math.hypot(s.x-x, s.z-z); if (d < 420) { const w = 1/(d+20)**2; u += (s.x-x)*w; v += (s.z-z)*w; } }
  if (!u && !v) [u, v] = [-x, -z];
  const l = Math.hypot(u, v) || 1;
  return [u/l, v/l];
}

/** Sides of a hall: which walls look to the aircraft, which to the car park, and whether something stands close in front. */
function sides(meta, b) {
  const [ax, az] = airward(meta, b.anchor), cars = meta.props.filter(p => p.t === 'car' && Math.hypot(p.x-b.anchor[0], p.z-b.anchor[1]) < 380);
  let cu = 0, cv = 0;
  for (const p of cars) { const d = Math.hypot(p.x-b.anchor[0], p.z-b.anchor[1])+20; cu += (p.x-b.anchor[0])/d; cv += (p.z-b.anchor[1])/d; }
  const cl = Math.hypot(cu, cv), land = cl > 2 ? [mix(-ax, cu/cl, .5), mix(-az, cv/cl, .5)] : [-ax, -az];
  const solid = meta.buildings.filter(o => o.id !== b.id && o.poly.length > 2);
  const at = k => b.poly[(k+b.poly.length)%b.poly.length];
  const turn = Math.sign(b.poly.reduce((s, [x, z], i) => s+at(i+1)[0]*z-x*at(i+1)[1], 0));
  return b.poly.map((p, i) => {
    const q = at(i+1), length = distance(p, q), n = [-(q[1]-p[1])/length*turn, (q[0]-p[0])/length*turn];
    const free = d => [.15, .5, .85].every(t => { const x = mix(p[0], q[0], t)+n[0]*d, z = mix(p[1], q[1], t)+n[1]*d; return !inside(b.poly, x, z) && !solid.some(o => inside(o.poly, x, z)); });
    const air = n[0]*ax+n[1]*az, out = n[0]*land[0]+n[1]*land[1];
    return { length, role: air > .5 && air >= out ? 'air' : out > .4 ? 'land' : 'end', reach: [14, 9, 4, 1.5].find(free) || 0 };
  });
}

/** Barrel roofs across the depth of a hall, open glass at the ends. */
function vaults(p, ring, h, { colour = 'white', metal = 'roof_metal', width = 26 } = {}) {
  const us = ring.map(r => r[0]), u0 = Math.min(...us), u1 = Math.max(...us), n = Math.max(1, Math.round((u1-u0)/width)), step = (u1-u0)/n, base = h+.9;
  for (let k = 0; k < n; k++) {
    const a = u0+k*step, c = a+step, cuts = [a+.4, (a+c)/2, c-.4].map(u => section(ring, u));
    const v0 = Math.max(...cuts.map(s => s[0]))-1.6, v1 = Math.min(...cuts.map(s => s[1]))+1.6;
    if (v1-v0 < 14) continue;
    const rise = Math.min(5.2, step*.17), S = 8, arc = t => [mix(a, c, t), base+rise*Math.sin(Math.PI*t)];
    for (let s = 0; s < S; s++) {
      const [x0, y0] = arc(s/S), [x1, y1] = arc((s+1)/S);
      roof(p, s === 3 && k%2 === 0 ? 'white' : metal, [x0, y0, v0], [x1, y1, v0], [x1, y1, v1], [x0, y0, v1]);
      for (const [v, flip] of [[v0+1.7, false], [v1-1.7, true]]) {
        const q = [[x0, h, v], [x1, h, v], [x1, y1, v], [x0, y0, v]];
        p.quad('fac_glass', ...(flip ? q : [q[1], q[0], q[3], q[2]]), [[s/4, 1], [(s+1)/4, 1], [(s+1)/4, .6], [s/4, .6]]);
        const e = flip ? v1 : v0;
        p.beam(colour, [x0, y0-.12, e], [x1, y1-.12, e], .3, .55, 'yYzZ');
      }
    }
    p.box(colour, [a, base-.1, (v0+v1)/2], [.9, .7, v1-v0], 0, 'xXYzZ');
  }
}

/** Rows of roof lights on a flat roof. */
function skylights(p, ring, h, rows) {
  const us = ring.map(r => r[0]), u0 = Math.min(...us)+7, u1 = Math.max(...us)-7, n = Math.floor((u1-u0)/11);
  for (let k = 0; k < n; k++) {
    const u = mix(u0, u1, (k+.5)/n), lo = [u-2.2, u, u+2.2].map(x => section(ring, x)), v0 = Math.max(...lo.map(s => s[0])), v1 = Math.min(...lo.map(s => s[1]));
    for (let r = 0; r < rows; r++) {
      const v = mix(v0, v1, (r+1)/(rows+1));
      if (v1-v0 < 16) continue;
      p.box('white', [u, h+.55, v], [4.4, .9, 3.2], 0, 'xXzZ');
      sky(p, [u-2.2, h+1.02, v-1.6], [u+2.2, h+1.02, v-1.6], [u+2.2, h+1.02, v+1.6], [u-2.2, h+1.02, v+1.6], (k+r)%3 === 0);
    }
  }
}

/** Stone piers with an arcade of flat arches between them. */
function arcade(w, h, { stone = 'stone', dark = 'stone_dark', depth = 1.2, pitch = 9 } = {}) {
  const n = Math.max(2, Math.round(w.length/pitch)), step = w.length/n, spring = h*.62;
  for (let i = 0; i <= n; i++) w.block(stone, Math.min(w.length-.8, Math.max(.8, i*step)), h/2-1, depth/2, 1.6, h+2, depth, 'xXzZ');
  w.plane(stone, 0, w.length, h-2.2, h+.5, depth+.05);
  ribbon(w, h+.4, .35, depth+.35, stone);
  w.plane(dark, 0, w.length, h-2.35, h-2.1, depth+.09);
  for (let i = 0; i < n; i++) {
    const a = i*step+.8, b = (i+1)*step-.8, S = 6, P = t => [mix(a, b, t), spring+(h-2.6-spring)*Math.sin(Math.PI*t)**.6];
    for (let s = 0; s < S; s++) {
      const [x0, y0] = P(s/S), [x1, y1] = P((s+1)/S), l = w.side < 0;
      const q = [w.point(x0, y0, depth), w.point(x1, y1, depth), w.point(x1, h-2.2, depth), w.point(x0, h-2.2, depth)];
      w.part.quad(stone, ...(l ? [q[1], q[0], q[3], q[2]] : q));
    }
    w.plane('fac_terminal', a, b, .4, spring+1.2, .16, [[0, .57], [1, .57], [1, .1], [0, .1]]);
  }
}

/** A white frame standing in front of the glass. */
function portal(w, h, { colour = 'white', depth = 3.2, from = 0, to = w.length, up = 1.7 } = {}) {
  const m = (from+to)/2, l = to-from;
  w.block(colour, m, h+up-.7, depth/2, l, 1.4, depth, 'xXyYzZ');
  for (const s of [from+.7, to-.7]) w.block(colour, s, (h+up-1.4)/2-1, depth/2, 1.4, h+up+.6, depth, 'xXzZ');
  w.plane('lamp', from+1.6, to-1.6, h+up-1.62, h+up-1.45, depth-.4);
  w.plane('fac_glass', from+1.4, to-1.4, 4.6, h+up-1.4, .3, [[0, 2], [l/9, 2], [l/9, 0], [0, 0]]);
}

function doors(w, middle, count) {
  for (let i = 0; i < count; i++) {
    const s = middle+(i-(count-1)/2)*7.4;
    if (s < 3 || s > w.length-3) continue;
    w.block('white', s, 1.75, .7, 4.4, 3.5, 1.4, 'xXYzZ');
    w.plane('glass', s-1.9, s+1.9, .1, 3.1, 1.44);
    w.plane('fac_terminal', s-1.7, s+1.7, 2, 2.95, 1.48, [[0, .5], [.4, .5], [.4, .2], [0, .2]]);
  }
}

function terminal(ctx, b, look, name) {
  const { meta } = ctx, h = b.h, wall = sides(meta, b), site = hall(ctx, b.id, b.obb[4]-90), { part: p, ring } = site;
  const sill = Math.min(7.8, Math.max(4.7, h*.42)), us = ring.map(r => r[0]), vs = ring.map(r => r[1]);
  const wide = Math.max(...us)-Math.min(...us), deep = Math.max(...vs)-Math.min(...vs);
  const area = Math.abs(ring.reduce((s, [x, z], i) => { const [u, v] = ring[(i+1)%ring.length]; return s+x*v-u*z; }, 0))/2;
  const plain = area > .8*wide*deep, colour = look.colour || 'white';
  const best = role => wall.reduce((k, s, i) => s.role === role && s.reach >= 4 && (k < 0 || s.length > wall[k].length) ? i : k, -1);
  const front = best('land'), gate = best('air');
  let framed = false;
  edges(ring, 9, (a, c, side, length, i) => {
    const w = frontage(p, a, c, side), { reach, role } = wall[i];
    if (!reach) return;
    if (length < 20 || h < 6.5) { ribbon(w, h-.4, .5, Math.min(1, reach*.6), colour); return; }
    if (look.style === 'stone') { if (role === 'land') arcade(w, h, look); else { bays(w, { top: h, sill, spacing: 11, depth: .7, colour: 'stone' }); w.plane('stone', 0, length, h-1.9, h-.5, .75); } }
    else if (look.style === 'portal' && i === front && length > 40) { framed = true; portal(w, h, { colour, depth: Math.min(3.2, reach*.7) }); }
    else bays(w, { top: h, sill, spacing: look.style === 'modern' ? 9 : 13, depth: Math.min(1.1, reach*.5), colour, slim: look.style === 'portal' });
    if (i === front && reach >= 9) {
      const l = Math.min(length*.8, 130), s = (length-l)/2;
      canopy(w, s, s+l, Math.min(5.4, h-2.4), Math.min(9.5, reach-1), Math.max(3, Math.round(l/13)));
      doors(w, length/2, Math.max(1, Math.min(7, Math.round(l/22))));
    }
    if (i === gate) for (let s = 14; s < length-8; s += 27) w.block('dark', s, 1.6, .35, 3.2, 3.2, .7, 'xXYzZ');
    if (name && (i === front || i === gate) && length > 24) {
      const size = Math.min(3.2, h*.24), above = framed && i === front, y = above ? h+1.7-size*1.75 : h-size*1.75;
      letters(w, name, y, size, { out: above ? Math.min(3.2, reach*.7)+.25 : 2, span: length*.72, face: 'lamp_sign' });
    }
  });
  if (look.style === 'vault' && plain && deep > 18 && deep < 95) vaults(p, ring, h, look);
  else if (plain || wide > 60) skylights(p, ring, h, deep > 60 ? 3 : deep > 34 ? 2 : 1);
  if (p.faces.length) site.mount();
}

/** A terminal with a recipe of its own. */
function known(ctx, b, recipe, name) {
  const { meta } = ctx, site = hall(ctx, b.id, b.obb[4]-90), { part: p, ring } = site, at = i => ring[(i+1)%ring.length];
  const side = Math.sign(ring.reduce((s, [x, v], i) => s+at(i)[0]*v-x*at(i)[1], 0));
  recipe.build({ p, ring, b, h: b.h, name, wall: sides(meta, b), W: i => frontage(p, ring[i], at(i), side) });
  site.mount();
}

/** Tiled or metal hipped roofs with eaves on the small plain blocks around a terminal: lodgings, offices, sheds. */
function lodge(ctx, b) {
  const q = b.poly, [ax, az] = b.anchor, seed = hash(b.id), kind = seed%4;
  if (kind === 3) return;
  const part = new Part(b.id), P = q.map(([x, z]) => [x-ax, z-az]);
  if (distance(P[0], P[1]) < distance(P[1], P[2])) P.push(P.shift());          // ridge along the longer side
  const cx = P.reduce((s, p) => s+p[0], 0)/4, cz = P.reduce((s, p) => s+p[1], 0)/4, short = distance(P[1], P[2]), long = distance(P[0], P[1]);
  const grow = 1+1.4/short, E = P.map(([x, z]) => [cx+(x-cx)*(1+1.4/long)*.5+(x-cx)*grow*.5, b.h-.15, cz+(z-cz)*(1+1.4/long)*.5+(z-cz)*grow*.5]);
  const rise = Math.min(4.2, short*(kind === 1 ? .16 : .27)), run = kind === 1 ? .02 : Math.min(.46, short/2/long);
  const m0 = [(E[0][0]+E[3][0])/2, 0, (E[0][2]+E[3][2])/2], m1 = [(E[1][0]+E[2][0])/2, 0, (E[1][2]+E[2][2])/2];
  const r0 = [mix(m0[0], m1[0], run), b.h+rise, mix(m0[2], m1[2], run)], r1 = [mix(m1[0], m0[0], run), b.h+rise, mix(m1[2], m0[2], run)];
  const mat = kind === 1 ? 'roof_metal' : 'roof_tile', up = (...pts) => {
    const [a, c, d] = pts, n = (c[2]-a[2])*(d[0]-a[0])-(c[0]-a[0])*(d[2]-a[2]);
    const o = n < 0 ? [...pts].reverse() : pts, uv = mat === 'roof_metal' ? o.map(([x, , z]) => [x/18, z/18]) : undefined;
    if (o.length === 3) part.tri(mat, ...o, uv); else part.quad(mat, ...o, uv);
  };
  up(E[0], E[1], r1, r0); up(E[2], E[3], r0, r1); up(E[1], E[2], r1); up(E[3], E[0], r0);
  for (let i = 0; i < 4; i++) part.beam('white', E[i], E[(i+1)%4], .3, .3, 'yYzZ');
  ctx.add(b.kind+'_'+b.id, part);
}

export function facades(ctx) {
  const { meta, gltf, add } = ctx, look = lookOf(meta);
  const halls = meta.buildings.filter(b => b.kind === 'terminal' && b.h > 4 && gltf.nodes.some(n => n.name === 'terminal_'+b.id && !n.rotation));
  const size = b => b.obb[2]*b.obb[3]*(/kargo|cargo|vip|devlet/i.test(b.name || '') ? .1 : 1);
  const main = [...halls].sort((a, b) => size(b)-size(a))[0];
  const own = RECIPES[meta.icao], roots = new Map(gltf.scenes[0].nodes.map(i => [gltf.nodes[i].name, gltf.nodes[i]]));
  for (const b of halls) {
    if (own?.halls[b.id]) known(ctx, b, own.halls[b.id], own.title || sign(meta.name));
    else terminal(ctx, b, look, b === main ? sign(meta.name) : '');
  }
  if (own?.tower) {
    const part = new Part('tower'), { kind, ...rest } = own.tower;
    TOWERS[kind](part, meta.structures.find(s => s.kind === 'tower_generic'), rest);
    add('tower_generic', part);
  }
  for (const b of meta.buildings) if (PLAIN.includes(b.kind) && b.poly.length === 4 && b.h < 13 && b.obb[2]*b.obb[3] > 60 && b.obb[2] < 70 && b.obb[3] < 26 && roots.has(b.kind+'_'+b.id)) lodge(ctx, b);
  for (const b of planHangars(meta, true)) {
    const node = roots.get(b.anchor);
    if (!node || node.rotation || Math.hypot(node.translation[0]-b.origin[0], node.translation[2]-b.origin[1]) > .05) continue;
    const part = new Part(b.anchor);
    hangarFront(part, b);
    hangarRoof(part, b);
    if (part.faces.length) add(b.anchor, part);
  }
}
facades.wants = meta => meta.buildings.some(b => ['terminal', 'hangar', 'cargo', ...PLAIN].includes(b.kind));
