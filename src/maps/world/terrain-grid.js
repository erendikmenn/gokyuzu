// The same 65x65 tile, half grid, diagonals and skirt as the native renderer.
// The moving quadtree has a fixed upper bound. Replace four parents by
// sixteen children at each refinement, no allocation or uploads of heights
// when a tile changes level. Vertices sample the resident elevation atlas.
import * as T from 'three';
import { Q, NV, perimeter } from '../../world-sf/terrain-grid.js';
import { halfGridIndex } from '../../world-sf/terrain-batch.js';
import { metres } from './precision.js';

const levels = 12, maxTiles = 16 + (levels - 1) * 12;
const DEG = Math.PI / 180;
export function visibilityRange(height) {
  return Math.min(320000, Math.max(80000, 1.06 * Math.sqrt(3185500 * Math.max(0, height))));
}

export function writeTiles(target, lon, lat, floor, range, clip = true) {
  const cos = Math.max(.25, Math.cos(lat * DEG));
  // Work in small angular cells. Subtract in doubles before writing floats.
  // 360 degrees is an integer multiple of every near tile, even at 180°.
  let prevX, prevY, count = 0;
  for (let level = floor; level < levels; level++) {
    const n = 128 / (1 << level);
    const x = (lon + 180) * n, y = (90 - lat) * n;
    const left = 2 * Math.round(x * .5) - 2, top = 2 * Math.round(y * .5) - 2;
    const span = metres / n, width = span * cos;
    // Children always cover an aligned 2x2 square of this level, even
    // during diagonal movement and when coordinates are negative.
    for (let j = top; j < top + 4; j++) for (let i = left; i < left + 4; i++) {
      if (level > floor && i >= prevX && i < prevX + 2 && j >= prevY && j < prevY + 2) continue;
      const east = (i - x) * width, south = (j - y) * span;
      if (clip) {
        const dx = Math.max(0, east, -east - width), dz = Math.max(0, south, -south - span);
        if (dx * dx + dz * dz > range * range) continue;
      }
      const at = count++ * 4;
      target[at] = east;
      target[at + 1] = south;
      target[at + 2] = width;
      target[at + 3] = span;
    }
    if (width >= range) break;
    prevX = left / 2;
    prevY = top / 2;
  }
  return count;
}

export function createFlightGrid() {
  const geometry = new T.InstancedBufferGeometry();
  const edge = perimeter(), length = NV * NV;
  const pos = new Float32Array((length + edge.length) * 3);
  const normals = new Float32Array(pos.length);
  for (let k = 0; k < pos.length / 3; k++) {
    const v = k < length ? k : edge[k - length];
    pos[3*k] = (v % NV) / Q;
    pos[3*k+1] = k < length ? 0 : -1;
    pos[3*k+2] = Math.floor(v / NV) / Q;
    normals[3*k+1] = 1;
  }
  const cells = new T.InstancedBufferAttribute(new Float32Array(maxTiles * 4), 4);
  cells.setUsage(T.DynamicDrawUsage);
  geometry.setIndex(halfGridIndex(edge));
  geometry.setAttribute('position', new T.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geometry.setAttribute('iGroundBox', cells);
  geometry.instanceCount = 0;
  // The camera is always inside the clip volume. Bounds of a unit tile
  // would not describe the shader-displaced instances.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 500000);
  let floor = -1, previousLon, previousLat, previousRange;
  function update(p, height, quality) {
    const compact = quality?.deviceClass === 'phone' || quality?.id === 'low';
    const first = compact ? 1 : 0;
    if (floor < first || floor > first + 1) floor = first;
    if (height > 7600) floor = first + 1;
    else if (height < 6600) floor = first;
    const range = Math.ceil(visibilityRange(p.altitudeM) / 10000) * 10000;
    if (p.lon === previousLon && p.lat === previousLat && range === previousRange && floor === geometry.userData.floor) return;
    previousLon = p.lon; previousLat = p.lat; previousRange = range;
    geometry.userData.floor = floor;
    geometry.instanceCount = writeTiles(cells.array, p.lon, p.lat, floor, range);
    cells.needsUpdate = true;
  }
  return { geometry, update };
}
