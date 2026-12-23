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
    const { p, uv } = group;
    const right = node.name.endsWith('_R') ? () => true : node.name.startsWith('sleeve_') ? () => false : x => x > 0;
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
