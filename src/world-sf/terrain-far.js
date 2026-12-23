// Ground far from the map's origin. The GPU counts in 32-bit floats: 1,300 km out their step is 12 cm, so a pattern read
// at its world position (the grain of the ground, the waves) stands still and then jumps while the aircraft rolls. On a map
// that large the patterns are read from a position near the camera instead (metres from uSfAnchor, a corner of an 8 km
// raster) plus the anchor's own phase, which is the same number for every pixel. The picture is the same; only its steps go.
const RASTER = 8192;

/** Does a map's region (region.json, its `local` box) reach so far that the step is more than 1.6 cm? */
export const isFar = (region) => { const r = region?.local; return !!r && Math.max(-r.minX, r.maxX, -r.minZ, r.maxZ) > 262144; };

export function setAnchor(anchor, x, z) {
  if (!Number.isFinite(x + z)) return;   // (a frame without a camera keeps the last corner)
  anchor.set(Math.round(x / RASTER) * RASTER, Math.round(z / RASTER) * RASTER);
}

const VERTEX = (batch) => `
vSfNear = transformed.xz + (${batch ? 'instanceMatrix[3].xz + ' : ''}(modelMatrix[3].xz - uSfAnchor));
`;
/** pattern coordinates: [SF_Rn * ] position / period, the form every texture of the ground is read in; the period is a number, a name or a bracket */
const phase = (code, position, near) => code.replace(new RegExp(`(SF_R\\d \\* |^|[^\\w.])${position} / (\\d+\\.\\d+|[A-Za-z_]\\w*(?![\\w.(])|\\([^()]*\\))`, 'g'),
  (_, before, period) => {
    const turn = before.startsWith('SF_R') ? before : '';   // (else the character before the position: written back)
    return `${turn ? '' : before}(${turn}${near} / ${period} + fract(${turn}uSfAnchor / ${period}))`;
  });

/** The ground's shaders (terrain-material.js, already put together) with their patterns read near the camera. */
export function farGround(sh, batch) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uSfAnchor;\nvarying vec2 vSfNear;')
    .replace('#include <project_vertex>', '#include <project_vertex>' + VERTEX(batch));
  const f = sh.fragmentShader, from = f.indexOf('vec2 sfWaveSlope('), to = f.indexOf('\n}', from);
  if (from < 0) throw new Error('far ground: no sfWaveSlope');
  const rest = (code) => phase(code, 'vSfWorld\\.xz', 'vSfNear').replaceAll('sfWaveSlope(vSfWorld.xz', 'sfWaveSlope(vSfNear')
    .replaceAll('dFdx(vSfWorld.xz)', 'dFdx(vSfNear)').replaceAll('dFdy(vSfWorld.xz)', 'dFdy(vSfNear)');
  sh.fragmentShader = rest(f.slice(0, from)).replace('#include <common>', '#include <common>\nuniform vec2 uSfAnchor;\nvarying vec2 vSfNear;')
    + phase(f.slice(from, to), 'p', 'p') + rest(f.slice(to));
}
