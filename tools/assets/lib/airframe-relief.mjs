// Surface maps of a painted skin: a normal map from a height drawing (mid grey is the skin,
// darker is recessed) and a roughness / metal map. Both follow the panel lines of the paint
// because the liveries draw them with the same functions. Desktops only: textures.mjs leaves
// them out of the phone copy.
import sharp from 'sharp';

// Smooth value noise that repeats over the map.
function field(w, h, cell, seed) {
  const nx = Math.max(2, Math.round(w / cell)), ny = Math.max(2, Math.round(h / cell)), grid = new Float32Array(nx * ny);
  let s = seed;
  for (let i = 0; i < grid.length; i++) grid[i] = (s = s * 16807 % 2147483647) / 2147483647 - .5;
  const at = (x, y) => grid[(y % ny) * nx + x % nx], ease = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const u = (x + w) % w / w * nx, v = (y + h) % h / h * ny, i = Math.floor(u), j = Math.floor(v), p = ease(u - i), q = ease(v - j);
    return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q;
  };
}

/**
 * svg: the height drawing. depth: slope of a full black-to-grey step over one texel.
 * wave: how uneven the panels are. rough, metal: the material's own values.
 */
export async function surfaceMaps(svg, { width, height, depth = 1, wave = .5, rough, metal, seed = 77 }) {
  const { data } = await sharp(Buffer.from(svg)).resize(width, height, { fit: 'fill' }).greyscale().blur(.7).raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => data[((y + height) % height) * width + (x + width) % width] / 255 - .5;
  const broad = field(width, height, 74, seed), fine = field(width, height, 23, seed + 5), stain = field(width, height, 120, seed + 9);
  const swell = (x, y) => broad(x, y) * 1.1 + fine(x, y) * .16;
  const normal = Buffer.alloc(width * height * 3), orm = Buffer.alloc(width * height * 3);
  const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 3;
    // glTF: green points up the image.
    const nx = -depth * (at(x + 1, y) - at(x - 1, y)) - wave * (swell(x + 1, y) - swell(x - 1, y));
    const ny = depth * (at(x, y + 1) - at(x, y - 1)) + wave * (swell(x, y + 1) - swell(x, y - 1));
    const l = Math.hypot(nx, ny, 1);
    normal[i] = byte(.5 + nx / l / 2); normal[i + 1] = byte(.5 + ny / l / 2); normal[i + 2] = byte(.5 + 1 / l / 2);
    const gap = Math.max(0, -at(x, y)) * 2;
    orm[i] = 255;
    orm[i + 1] = byte(rough + .17 * stain(x, y) + .07 * fine(x, y) + .22 * gap);
    orm[i + 2] = byte(metal * (1 - .6 * gap));
  }
  const image = raw => sharp(raw, { raw: { width, height, channels: 3 } });
  // Roughness has no fine detail: half the size is enough.
  return { normal: await image(normal).png().toBuffer(), surface: await image(orm).resize(width / 2, height / 2).png().toBuffer() };
}
