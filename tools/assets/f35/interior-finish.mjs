// Deterministic, tileable fabric and dry enamel. Keep the text atlas separate
// so the existing night lighting can illuminate the lettering independently.
import sharp from 'sharp';

async function swatch(size, paint) {
  const pixels = Buffer.alloc(size * size);
  let state = 72305;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296 - .5;
  };
  for (let y = 0; y < size; ++y) for (let x = 0; x < size; ++x) {
    pixels[y * size + x] = Math.max(0, Math.min(255, Math.round(paint(x, y, random))));
  }
  return sharp(pixels, { raw: { width: size, height: size, channels: 1 } }).png().toBuffer();
}

// Cuts what lies across x = 0 there. Used where the weave is mirrored: a triangle from one half to the other had the same u
// at both ends, so a single column of the weave was drawn out over the whole width of a cushion.
function cutAtCentre(group) {
  const { p, n, c } = group, made = new Map();
  const side = k => (Math.abs(p[3 * k]) < 1e-6 ? 0 : Math.sign(p[3 * k]));
  const middle = (a, b) => {
    const key = Math.min(a, b) + ' ' + Math.max(a, b);
    if (!made.has(key)) {
      const t = p[3 * a] / (p[3 * a] - p[3 * b]);
      const at = from => [0, 1, 2].map(q => from[3 * a + q] + t * (from[3 * b + q] - from[3 * a + q]));
      const [, y, z] = at(p), normal = at(n), l = Math.hypot(...normal);
      made.set(key, p.length / 3);
      p.push(0, y, z); n.push(...normal.map(v => v / l)); c.push(...at(c));
    }
    return made.get(key);
  };
  const across = t => { const s = group.i.slice(t, t + 3).map(side); return s.includes(1) && s.includes(-1); };
  const wide = t => { const x = group.i.slice(t, t + 3).map(k => p[3 * k]); return Math.max(...x) - Math.min(...x) > .05; };
  if (!group.i.some((k, t) => t % 3 === 0 && across(t) && wide(t))) return;      // (folds of a sleeve: nothing to see there)
  const cut = [];
  for (let t = 0; t < group.i.length; t += 3) {
    let [x, y, z] = group.i.slice(t, t + 3);
    if (!across(t)) { cut.push(x, y, z); continue; }
    const sides = [x, y, z].map(side);
    // turn it until x is the corner on the centre line, or else the one alone on its half
    while (sides.includes(0) ? side(x) : side(y) !== side(z)) [x, y, z] = [y, z, x];
    if (!side(x)) { const m = middle(y, z); cut.push(x, y, m, x, m, z); continue; }
    const a = middle(x, y), b = middle(x, z);
    cut.push(x, a, b, a, y, z, a, z, b);
  }
  group.i = cut;
}

// A constant grain scale keeps long ribs, boxes and bevels continuous. Each
// rigid group is projected in its rest pose, so even the glove texture moves
// with the pilot. No per-pixel projection or extra material passes in flight.
// `mirror` turns the slant around on the right half, where the pilot sees the
// cloth from the other side and an even slant would draw the weave into streaks.
function project(a, name, image, density, mirror = false) {
  a.materials.get(name).texture = image;
  for (const node of a.nodes.values()) {
    const group = node.groups.get(name);
    if (!group) continue;
    const right = node.name.endsWith('_R') ? () => true : node.name.startsWith('sleeve_') ? () => false : x => x > 0;
    if (mirror && right(1) && !right(-1)) cutAtCentre(group);
    const { p, uv } = group;
    for (let i = 0, j = 0; i < p.length; i += 3) {
      const [x, y, z] = [mirror && right(p[i]) ? -p[i] : p[i], p[i + 1], p[i + 2]];
      uv[j++] = density * (x + .37 * z - .2 * y);
      uv[j++] = density * (y + .87 * z + .108 * x);
    }
  }
}

// The arms come from the shared kit in a material of their own ('crew'). Here they are cut from the same cloth as the rest.
function sameCloth(a) {
  for (const node of a.nodes.values()) {
    const from = node.groups.get('crew');
    if (!from) continue;
    if (!node.groups.has('cloth')) node.groups.set('cloth', { p: [], n: [], c: [], uv: [], i: [] });
    const to = node.groups.get('cloth'), start = to.p.length / 3;
    for (const k of ['p', 'n', 'c']) for (const v of from[k]) to[k].push(v);
    for (const v of from.i) to.i.push(start + v);
    node.groups.delete('crew');
  }
  a.materials.delete('crew');
}

export async function finishInterior(a) {
  sameCloth(a);
  const period = Math.PI / 128;
  const enamel = await swatch(256, (x, y, rnd) => {
    const fleck = 34 * (rnd() + rnd() + rnd());
    const mottling = 5 * Math.sin(x * period * 9) * Math.sin((x + y) * period * 3);
    return 237 + fleck + mottling;
  });
  project(a, 'shell', enamel, 3.1);
  project(a, 'soft', enamel, 4.7);
  if (!a.materials.has('cloth')) return;
  const twill = await swatch(256, (x, y, rnd) => {
    const diagonal = (x + ((y >> 1) & 3) * 2) & 7;
    const yarn = Math.sin((diagonal < 4 ? y : x) * Math.PI / 2);
    const lattice = ((x & 31) < 2 || (y & 31) < 2) ? -12 : 0;
    return 214 + 31 * yarn + 19 * rnd() + lattice;
  });
  project(a, 'cloth', twill, 6.5, true);
}
