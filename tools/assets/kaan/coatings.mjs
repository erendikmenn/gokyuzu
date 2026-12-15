// Repeatable material swatches for the cockpit. Use the same powder coat
// map for broad panels, small box bevels and tubes. Vary the tint per part.
import sharp from 'sharp';

async function swatch(size, value) {
  let state = 470294;
  const rand = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296) - .5;
  const pixels = Buffer.alloc(size * size);
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      pixels[y * size + x] = Math.min(255, Math.max(0, Math.round(value(x, y, rand))));
    }
  }
  return sharp(pixels, { raw: { width: size, height: size, channels: 1 } }).png().toBuffer();
}

export async function coatings(a) {
  // Fine stipple, orange-peel paint and a few shallow worn streaks. Short,
  // low-contrast marks soften into a flat surface in the lower mip levels.
  const enamel = await swatch(512, (x, y, random) => {
    const mottling = Math.sin(x * .037 + 2 * Math.sin(y * .073)) + Math.cos(y * .039 + Math.sin(x * .16));
    const grain = random() + random() + .46 * random();
    const wear = random() > .496 ? 25 : 0;
    return 223 + grain * 41 + 7 * mottling + wear;
  });
  const weave = await swatch(256, (x, y, random) => {
    const thread = ((x + (y >> 2) * 3) & 7) < 4 ? x : y;
    return 186 + 32 * Math.sin(thread * Math.PI / 2 + 2.2) + 29 * random() + 5 * Math.cos((x + y) * .32);
  });
  a.paint('coat', { texture: enamel, rough: .81, metal: .065 });
  a.paint('webbing', { texture: weave, rough: .93, metal: .015 });
  a.paint('alloy', { rough: .42, metal: .64 });
  a.paint('ready', { rough: .47, emissive: '#448e68' });
}

// Use a consistent world-space grain size, even across small folded edges.
// An edge drawn with a full 512×512 UV island would sample a flat last mip.
export function projectCoatings(a) {
  for (const node of a.nodes.values()) {
    for (const name of ['coat', 'webbing']) {
      const group = node.groups.get(name);
      if (!group) continue;
      const scale = name === 'coat' ? 1.45 : 5.2;
      const { p, uv } = group;
      for (let j = 0, k = 0; j < p.length; j += 3, k += 2) {
        const x = p[j], y = p[j + 1], z = p[j + 2];
        uv[k] = (x - y * .24 + z * .44) * scale;
        uv[k + 1] = (y + z * .81 + x * .17) * scale;
      }
    }
  }
}
