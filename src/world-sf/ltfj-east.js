// Delta for just the clipped Istanbul pack. The original triangles and
// elevations outside the A10/A11 junction stay untouched in both maps.
import { east } from './ltfj-east-data.js';

// Keep source draw order. The generator lists removed records in order,
// so only the contiguous spans between them need to be copied.
function replace(src, stride, remove, add) {
  const result = new src.constructor(src.length - stride * remove.length + add.length);
  let from = 0, at = 0;
  for (const i of remove) {
    const to = i * stride;
    result.set(src.subarray(from, to), at);
    at += to - from;
    from = to + stride;
  }
  result.set(src.subarray(from), at);
  result.set(add, result.length - add.length);
  return result;
}

export function restoreEast(meta, A) {
  if (meta.icao !== 'LTFJ' || meta.origin[0] !== 29070 || meta.origin[1] !== 13770 ||
      A['surf.taxiway.p']?.length !== 9296 || A['surf.taxiway.i']?.length !== 15975 ||
      A['surf.shoulder.i']?.length !== 46320 || A['marks.i']?.length !== 109860 ||
      A['marks.e16']?.length !== 153392 || A['lights.type']?.length !== 4231 ||
      A.fixtures?.length !== 2598 || meta.signs?.length !== 38) return meta;
  for (const key of ['taxiway', 'shoulder', 'marks']) {
    const id = key === 'marks' ? key : 'surf.' + key;
    const { p, i, remove } = east[key], before = A[id + '.p'];
    A[id + '.p'] = replace(before, 2, [], p.map(v => v / 100));
    A[id + '.i'] = replace(A[id + '.i'], 3, remove, i.map(v => v + before.length / 2));
  }
  A['marks.c'] = replace(A['marks.c'], 1, [], east.marks.c);
  // NORUB with the original [0.01, 0.125, 0.2, 0.2] runway paint scale.
  const q = new Int16Array(east.marks.c.length * 4);
  for (let i = 0; i < q.length; i += 4) {
    q[i + 1] = -8;
    q[i + 2] = q[i + 3] = -25000;
  }
  A['marks.e16'] = replace(A['marks.e16'], 4, [], q);
  for (const [key, start, size] of [['pos', 0, 3], ['type', 3, 1], ['hdg', 4, 1], ['param', 5, 1], ['mode', 6, 1]]) {
    const id = 'lights.' + key;
    A[id] = replace(A[id], size, east.oldLights, east.lights.flatMap(v => v.slice(start, start + size)));
  }
  A.fixtures = replace(A.fixtures, 3, east.oldFixtures, east.fixtures.flat());
  return { ...meta, signs: [...meta.signs, ...east.signs] };
}
