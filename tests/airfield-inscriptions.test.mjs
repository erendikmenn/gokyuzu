import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { holdInscriptions } from '../src/world-sf/airfield-inscriptions.js';
import { readArrays } from '../src/world-sf/airports_ground.js';
import { restoreEast } from '../src/world-sf/ltfj-east.js';

// A 24L-06R panel on four reciprocal bearings. A red border and a solid
// white band stand in for the old ink. The sign is on the pilot's left.
for (const h of [0, 90, 180, 270]) {
  const p = [], c = [], idx = [];
  const a = h * Math.PI/180, dx = Math.sin(a), dz = -Math.cos(a);
  const sign = { s: 'mand', t: '24L-06R', x: -18*dz, z: 18*dx, h };
  const point = (u, v) => [dz*u + dx*(7-v), -dx*u + dz*(7-v)];
  for (const [colour, bottom, top] of [[3,-1.8,-1.3],[3,1.3,1.8],[0,-1.3,1.3]]) {
    for (let i = 0; i < 42; i++) {
      const l = 9.0592*(i/42-.5), r = 9.0592*((i+1)/42-.5), k = c.length;
      p.push(...point(l,bottom), ...point(r,bottom), ...point(r,top), ...point(l,top));
      c.push(colour, colour, colour, colour);
      idx.push(k,k+1,k+2, k,k+2,k+3);
    }
  }
  const src = Float32Array.from(p), original = src.slice();
  const build = (signs, indices = idx) => holdInscriptions(signs, src, c, Uint16Array.from(indices));
  const out = build([sign]);
  assert.deepEqual(src, original);
  assert.ok(out.idx.length < idx.length);
  function ink(u, v) {
    const [x, z] = point(u,v);
    for (let i = 0; i < out.idx.length; i += 3) {
      const tri = out.idx.subarray(i,i+3), q = out.p;
      if (tri.every((k,j) => {
        const l = 2*tri[(j+1)%3], r = 2*k;
        return (q[l+1]-q[r+1])*(x-q[r]) >= (q[l]-q[r])*(z-q[r+1]);
      })) return c[tri[0]];
    }
    return -1;
  }
  // Probe the diagonal of 2, stem and crossbar of 4, foot of L, dash,
  // open 0, lower loop of 6 and the two separate legs of R.
  for (const [x,y] of [[-3.55,0],[-2.04,1.1],[-2.48,-.53],[-.75,-1.18],
                        [0,0],[.66,0],[2.27,0],[3.17,-1],[3.86,-1]]) assert.equal(ink(x,y), 0, h+' '+x+' '+y);
  for (const [x,y] of [[-3.55,1],[-2.26,.1],[-.76,.9],[0,.5],[1.06,0],
                        [2.34,-.65],[2.72,.5],[3.46,.57],[3.54,-1]]) assert.equal(ink(x,y), 3, h+' '+x+' '+y);
  assert.equal(ink(0,1.9), -1);
  for (const rejected of [[],[sign,sign],[{ ...sign,h:h+90 }],[{ ...sign,t:'A11' }]]) {
    assert.equal(build(rejected).p, src);
  }
  assert.equal(build([sign], idx.slice(21)).p, src, 'partly clipped');
}
console.log('PASS 24L-06R ink and openings, four bearings and unmatched or clipped fallback');

function runs(idx, c) {
  const out = [];
  for (let i = 0; i < idx.length;) {
    const start = i, colour = c[idx[i]];
    do { i += 3; } while (i < idx.length && c[idx[i]] === colour);
    out.push(idx.subarray(start,i));
  }
  return out;
}
function checkPanel(p, c, red, white) {
  const edges = new Map();
  let area = 0;
  for (const [color, ids] of [[3,red],[0,white]]) {
    for (let j = 0; j < ids.length; j += 3) {
      const a = 2*ids[j], b = 2*ids[j+1], d = 2*ids[j+2];
      const tri = ((p[b+1]-p[a+1])*(p[d]-p[a]) - (p[b]-p[a])*(p[d+1]-p[a+1]))/2;
      assert.ok(tri > .001, 'positive winding and no slivers');
      area += tri;
      for (const [u,v] of [[a,b],[b,d],[d,a]]) {
        assert.equal(c[u/2], color);
        const from = p[u]+','+p[u+1], to = p[v]+','+p[v+1];
        if (!edges.delete(to+' '+from)) {
          assert.ok(!edges.has(from+' '+to));
          edges.set(from+' '+to, color);
        }
      }
    }
  }
  assert.ok(area > 15 && area < 36);
  assert.ok([...edges.values()].every(k => k === 3), 'all white edges abut red paint');
  assert.ok([12,14,16].includes(edges.size), 'only the segmented outer boundary remains');
}

for (const [region,id,count] of [['ist','ltfj',21],['ist','ltfm',72],['ist','ltba',14],
                                  ['sf','ksfo',86],['sf','koak',21],['sf','kngz',6]]) {
  const file = new URL('../assets/'+region+'/airports/'+id+'.bin', import.meta.url);
  if (!existsSync(file)) { console.log('SKIP missing pack', id); continue; }
  const bytes = readFileSync(file);
  const raw = JSON.parse(readFileSync(new URL(id+'.json',file)));
  const a = readArrays(raw, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength));
  const meta = restoreEast(raw,a), c = a['marks.c'], src = a['marks.p'], old = a['marks.i'];
  const { p, idx } = holdInscriptions(meta.signs, src, c, old.slice());
  const before = runs(old,c), after = runs(idx,c);
  assert.equal(after.length, before.length);
  let labels = 0;
  for (let i = 0; i < after.length; i++) {
    if (after[i].length !== before[i].length) {
      checkPanel(p,c,after[i],after[i+1]);
      labels++;
      i++;
    } else {
      // Every triangle outside the label (including its yellow hold and
      // all runway numbers) must reference exactly the original points.
      assert.deepEqual(after[i], before[i]);
      for (const v of after[i]) {
        assert.equal(p[2*v], src[2*v]);
        assert.equal(p[2*v+1], src[2*v+1]);
      }
    }
  }
  assert.equal(labels, count);
  assert.ok(idx.length < old.length);
  console.log('PASS', id, labels, 'inscriptions, other marks unchanged, saved', (old.length-idx.length)/3, 'triangles');
}
