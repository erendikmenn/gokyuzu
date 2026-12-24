// The terrain on the airliners' navigation displays goes with the aircraft on a map as wide as a country. It covered 41 by 40 km around Galata there: over
// Ankara, İzmir or Trabzon "TERR" was lit and the picture empty, which reads as "no mountain ahead". On San Francisco and İstanbul it is the whole map as before.
//   node tests/terrain-display.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let canvases = 0;
globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; canvases++; }
  getContext() { const c = this; return { createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(img, x, y, sx, sy, sw, sh) { c.px ||= new Uint8ClampedArray(img.data.length); const a = sy * img.width * 4; c.px.set(img.data.subarray(a, a + sh * img.width * 4), a); } }; } };
const { terrainGrid, TerrainAlertImage, reliefFor } = await import('../src/avionics/nav.js');
const local = (map) => JSON.parse(readFileSync(new URL(`../data/${map}/region.json`, import.meta.url))).local, NM = 1852, FT = 3.28084;
/** What a picture shows at a place of the world: its last part drawn there. */
function seen(image, x, z) {
  let at = null; image.draw({ set imageSmoothingEnabled(v) {}, drawImage(c, ...a) { const [sx, sy, sw, sh, dx, dz, dw, dh] = a.length === 4 ? [0, 0, c.width, c.height, ...a] : a, u = (x - dx) / dw, v = (z - dz) / dh;
    if (u >= 0 && u < 1 && v >= 0 && v < 1) { const i = Math.floor(sx + u * sw), j = Math.floor(sy + v * sh), k = (j * c.width + i) * 4; at = [c.px[k], c.px[k + 1], c.px[k + 2], c.px[k + 3]]; } } }); return at;
}
// a wall 3,000 m high and 4 km wide, north to south, every 40 km; plain ground of 500 m between
const wall = (x) => ((x % 40000) + 40000) % 40000 < 4000, world = (region) => ({ region: { local: region }, getGroundHeight: (x) => (wall(x) ? 3000 : 500), isWater: () => false });
/** Red dots (more than 2,000 ft above) and the rest, asked all around the aircraft out to its range. */
function around(image, S, reach) {
  let right = 0, n = 0; for (let k = 0; k < 160; k++) {
    const a = k * 2.399, r = reach * Math.sqrt((k + 0.5) / 160), x = S.x + r * Math.cos(a), z = S.z + r * Math.sin(a), edge = ((x % 40000) + 40000) % 40000; if (Math.min(edge, Math.abs(edge - 4000), 40000 - edge) < 1200) continue;
    let red = false; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = seen(image, x + i * reach / 99, z + j * reach / 99); if (c && c[3] && c[0] === 255 && c[1] < 60) red = true; }
    n++; if (red === wall(x)) right++;
  } return right / n;
}
const step = (G, image, S, floor = 500 * FT + 400) => { for (let k = 0; k < 400; k++) { G.tick(50); } for (let k = 0; k < 12; k++) image.update(G, 1500 * FT, floor, false); };
{ // Türkiye: over five places far apart, at each of the three ranges
  const tr = local('tr'), w = world(tr), image = new TerrainAlertImage();
  for (const [x, z] of [[366000, 105000], [-90000, 280000], [900000, 60000], [1300000, 200000], [2000, -10000]]) for (const nm of [10, 20, 40]) {
    const S = { x, z }, G = terrainGrid(w, S, nm * NM); step(G, image, S); const ok = around(image, S, nm * NM); assert.ok(ok > 0.98, `at ${x}, ${z}, ${nm} NM: ${(ok * 100).toFixed(0)} % of the places as they are`);
  }
  // on the way: 150 s at 250 m/s, 12 drawings a second, with the little time a display gives to it; the picture never stands beside the ground
  const S = { x: 366000, z: 105000 }, reach = 20 * NM; let G = terrainGrid(w, S, reach), worst = 1, moves = G.box; step(G, image, S);
  for (let k = 0; k < 150 * 12; k++) { S.x += 250 / 12; S.z += 60 / 12; G = terrainGrid(w, S, reach); G.tick(3); image.update(G, 1500 * FT, 500 * FT + 400, false); if (k % 7 === 0) worst = Math.min(worst, around(image, S, reach * 0.9)); }
  moves = G.box - moves; assert.ok(moves >= 2 && moves < 8, `${moves} moves of the box`); assert.ok(worst > 0.93, `on the way at worst ${(worst * 100).toFixed(0)} % as they are`);
  const two = G.box; for (let k = 0; k < 20; k++) { terrainGrid(w, S, reach); terrainGrid(w, S, reach / 2); } assert.equal(G.box, two, 'two displays a range apart do not pull it to and fro');
  const relief = reliefFor(G, 'dark'); for (let k = 0; k < 12; k++) reliefFor(G, 'dark'); const at = (Math.floor(S.x / 40000)) * 40000; assert.notDeepEqual(seen(relief, at + 2000, S.z), seen(relief, at + 12000, S.z), "the F-22's and the UH-60's relief too");
}
for (const map of ['sf', 'ist']) { // the whole map, as before, wherever the aircraft is
  const b = local(map), w = world(b), G = terrainGrid(w, { x: b.minX, z: b.maxZ }, 40 * NM), want = [b.minX - 2000, b.minZ - 2000, b.maxX - b.minX + 4000, b.maxZ - b.minZ + 4000];
  terrainGrid(w, { x: b.maxX, z: b.minZ }, 10 * NM); assert.deepEqual([G.x0, G.z0, G.w, G.h, G.box], [...want, 0], map);
}
console.log(`PASS the terrain picture lies on the ground around the aircraft all over Türkiye, San Francisco and İstanbul as before (${canvases} canvases)`);
