// W4 airports: incremental re-draping. ctx.terrain.getHeight samples the terrain LOD that is currently rendered, so an
// airport built while the camera was far away sits on coarse heights (errors of 1-2 m measured). While the camera is
// near an airport, its heights are re-sampled a few thousand per frame and every draped thing is re-grounded:
// pavement + paint vertices, light sprites, light fixtures, signs, props and whole buildings. A pass runs only while
// the terrain under the airport is getting finer (the caller compares levelSignature() before and after) or the last
// pass still moved something; sample() returns a shared [x, z] pair (no allocation per sample).
import * as THREE from 'three';

/** A drape job walks `n` items: sample(i) -> [worldX, worldZ]; apply(i, h) -> true if something moved. */
export class Draper {
  constructor(terrain) {
    this.terrain = terrain;
    this.jobs = [];
    this.cursor = 0;       // job index
    this.item = 0;         // item index inside the job
    this.changed = false;
    this.maxDelta = 0;
    this.passes = 0;
  }
  add(job) { this.jobs.push(job); }
  get busy() { return this.jobs.length > 0 && (this.cursor > 0 || this.item > 0); }
  /** Before it is given up for another one (new parts have come): what its unfinished job has moved so far still goes to the card. */
  leave() { for (const job of this.jobs) if (job.dirty) { job.done?.(); job.dirty = false; } }
  /** Process up to `budget` samples; returns true when a full pass has completed. */
  step(budget) {
    if (!this.jobs.length) return true;
    const t = this.terrain;
    while (budget > 0) {
      const job = this.jobs[this.cursor];
      const end = Math.min(job.n, this.item + budget);
      let changed = false;
      for (let i = this.item; i < end; i++) {
        const s = job.sample(i);   // (no destructuring: an iterator per sample was 10-18 MB/s of garbage at an airport)
        if (job.apply(i, t.getHeight(s[0], s[1]))) changed = true;
      }
      budget -= end - this.item;
      this.item = end;
      if (changed) job.dirty = true;
      if (this.item >= job.n) {
        if (job.dirty && job.done) job.done();
        if (job.dirty) this.changed = true;
        job.dirty = false;
        this.item = 0;
        this.cursor++;
        if (this.cursor >= this.jobs.length) {
          this.cursor = 0;
          this.passes++;
          return true;
        }
      }
    }
    return false;
  }
}

const EPS = 0.03;
const CLOSE = 0.004;   // m; pavement and paint: the paint lies 2 cm above the runway (airports_ground.js LAYERS)

/** Room for levelSignature's maxima: grid points at most 400 m apart, so that none of the finest tiles (512 m) lies between
 *  them (with 6×6 points one that came last went unseen, and paint and runway kept its old heights). */
export const levelsSeen = (r) => new Int8Array(Math.max(6, Math.ceil((2 * r) / 400)) ** 2).fill(-1);

/** Finest terrain height level seen so far on a grid over a square (centre cx, cz, half size r), as a string that
 *  changes only when finer heights than ever before arrive under a grid point (`seen`: levelsSeen(r), updated);
 *  '' when the terrain cannot tell (then the caller re-drapes on its timer as before). */
export function levelSignature(terrain, cx, cz, r, seen) {
  if (!terrain || !terrain.exactLevelAt) return '';
  const n = Math.sqrt(seen.length);
  let sig = '';
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
    const lv = terrain.exactLevelAt(cx - r + (2 * r * (i + 0.5)) / n, cz - r + (2 * r * (j + 0.5)) / n);
    if (lv > seen[k]) seen[k] = lv;
    sig += String.fromCharCode(66 + seen[k]);
  }
  return sig;
}

/** The airport whose pavement gets this frame's height samples: the nearest one in range with something to do. A quiet one
 *  passes its turn on: at two runway ends (LTBJ 16L, LTFC 05) the middle of the neighbouring field is the nearer one. */
export function nextToDrape(airports, x, z, dt, terrain) {
  const near = [];
  for (const apt of airports) {
    if (!apt.draper) continue;
    const r = apt.meta.radius || 3000, d = Math.hypot(x - apt.meta.origin[0], z - apt.meta.origin[1]);
    if (d < r + 7000) { near.push([d, apt, r]); apt.drapeDue -= dt; }
  }
  if (near.length > 1) near.sort((a, b) => a[0] - b[0]);
  for (const [, apt, r] of near) {
    if (apt.draper.busy) return apt;
    if (apt.drapeDue > 0) continue;
    // a new pass only when the terrain under the airport changed level since the last quiet pass (it used to re-drape every
    // 6 s forever), or the last pass still moved something
    const sig = levelSignature(terrain, apt.meta.origin[0], apt.meta.origin[1], r, apt.drapeSeen ||= levelsSeen(r));
    if (!sig || sig !== apt.drapeSig || apt.drapeMoved) { apt.drapeSigNext = sig; return apt; }
    apt.drapeDue = 1.0;
  }
  return null;
}

/** What moved up or down by at most `by` lies in a ball that much larger. (Asking every vertex again took 6 ms for KSFO's buildings, in the frame that
 *  sends them to the card.) */
function grow(geo, by) { if (geo.boundingSphere) geo.boundingSphere.radius += by; else geo.computeBoundingSphere(); }

/** Pavement / paint mesh: positions x,z are relative to `origin`, y = ground + off. */
export function meshJob(mesh, origin, off) {
  const pos = mesh.geometry.attributes.position;
  const a = pos.array;
  const [ox, oz] = origin;
  const s = [0, 0];
  const job = {
    n: pos.count, by: 0,   // by: the most a vertex of this pass moved
    sample(i) { s[0] = a[3 * i] + ox; s[1] = a[3 * i + 2] + oz; return s; },
    apply(i, h) { return job.to(i, h + off, CLOSE); },
    to(i, y, least) { const d = Math.abs(a[3 * i + 1] - y); if (d <= least) return false; a[3 * i + 1] = y; if (d > job.by) job.by = d; return true; },
    done() { pos.needsUpdate = true; grow(mesh.geometry, job.by); job.by = 0; },
  };
  return job;
}

/** Fence strip: bottom and top vertices in turn. */
export function fenceJob(mesh, origin, height) {
  const job = meshJob(mesh, origin, 0);
  job.apply = (i, h) => job.to(i, h + (i & 1 ? height : 0), EPS);
  return job;
}

/** Instanced light sprites: iPos (x, y, z) with per-light height rule. */
export function lightsJob(mesh, origin, heights, modes, isWater) {
  const attr = mesh.geometry.attributes.iPos;
  const a = attr.array;
  const [ox, oz] = origin;
  const s = [0, 0];
  return {
    n: attr.count,
    sample(i) { s[0] = a[3 * i] + ox; s[1] = a[3 * i + 2] + oz; return s; },
    apply(i, g) {
      const mode = modes[i], h = heights[i];
      if (mode === 1) return false;
      const water = mode === 2 && isWater && isWater(s[0], s[1]);
      const y = mode === 0 ? g + h : Math.max(h, (water ? 0 : g) + 0.1);
      if (Math.abs(a[3 * i + 1] - y) > EPS) { a[3 * i + 1] = y; return true; }
      return false;
    },
    done() { attr.needsUpdate = true; },
  };
}

const _m = new THREE.Matrix4();
/** InstancedMesh whose instances sit on the ground (+dy): re-grounds the matrix translation (NearInstances: of all of them). */
export function instancedJob(im, origin, dy = 0) {
  const [ox, oz] = origin;
  const arr = im.all || im.instanceMatrix.array;
  const s = [0, 0];
  return {
    n: im.all ? im.all.length / 16 : im.count,
    sample(i) { s[0] = arr[16 * i + 12] + ox; s[1] = arr[16 * i + 14] + oz; return s; },
    apply(i, h) { const y = h + dy; if (Math.abs(arr[16 * i + 13] - y) > EPS) { arr[16 * i + 13] = y; return true; } return false; },
    done() { if (im.all) im.touched(); else { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); } },
  };
}

/** Rigid groups of vertices inside merged geometries (buildings, signs): each group moves by the change of the ground
 *  height at its anchor. groups: [{ ax, az (world), g (ground used), ranges: [[geometry, start, count], ...] }] */
export function rigidJob(groups) {
  const touched = new Map();   // geometry → the most one of its groups moved
  const s = [0, 0];
  return {
    n: groups.length,
    sample(i) { s[0] = groups[i].ax; s[1] = groups[i].az; return s; },
    apply(i, h) {
      const gr = groups[i];
      const dy = h - gr.g;
      if (Math.abs(dy) <= EPS) return false;
      gr.g = h;
      for (const [geo, start, count] of gr.ranges) {
        const a = geo.attributes.position.array;
        for (let k = start; k < start + count; k++) a[3 * k + 1] += dy;
        touched.set(geo, Math.max(touched.get(geo) || 0, Math.abs(dy)));
      }
      return true;
    },
    done() {
      for (const [geo, by] of touched) { geo.attributes.position.needsUpdate = true; grow(geo, by); }
      touched.clear();
    },
  };
}
