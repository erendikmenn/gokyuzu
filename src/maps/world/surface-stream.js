// A fixed 3 x 3 neighbourhood at each resolution. Coordinates count east and south.
// A modulo slot is valid only when both absolute indices match (including after jumps).
export const levels = [1, 4, 20];
const mod = (x, n) => ((x % n) + n) % n;
export function planTiles({ lon, lat }, height, east = 0, south = 0) {
  const result = [];
  for (const [level, n] of levels.entries()) {
    if (n === 20 && height > 7200 || n === 4 && height > 16000) continue;
    const u = (lon + 180) * n, v = (90 - lat) * n;
    const x = Math.floor(u), y = Math.min(180 * n - 1, Math.floor(v));
    const sx = Math.sign(east), sy = Math.sign(south);
    for (let j = y - 1; j <= y + 1; j++) {
      if (j < 0 || j >= 180 * n) continue;
      for (let i = x - 1; i <= x + 1; i++) {
        const a = mod(i, 360*n), slot = 9*level + 3*(j%3) + a%3;
        const ahead = (i-x)*sx + (j-y)*sy;
        const center = i === x && j === y;
        const score = center ? [2, 1, 0][level] :
          4 + Math.hypot(i+.5-u, j+.5-v) - .31*ahead + [2, .5, 0][level];
        result.push({ x:a, y:j, n, slot, score, key:n+'/'+a+'/'+j });
      }
    }
  }
  return result.sort((a, b) => a.score-b.score);
}

export function streamTiles(read, install, progress, local=null) {
  const jobs = new Map(), loaded = new Map(), retry = new Map(), ready = [];
  const stats = { loaded:0, skipped:0, cancelled:0, pending:0, resident:0, uploaded:0, center:'', crossings:0, misses:0 };
  let queue = [], wanted = [], stopped = false, time = 0;
  function pump() {
    if (stopped) return;
    for (const t of queue) {
      if (jobs.size + ready.length >= 3) break;
      if (loaded.get(t.slot) === t.key || jobs.has(t.key) || ready.some(r => r.tile.key === t.key) ||
          retry.get(t.key) > time) continue;
      // Reserve one of the three jobs for an immediate local read even
      // after replanning into a new area during a network timeout.
      if (local && !local(t) && jobs.size>=2 && ![...jobs.values()].some(job=>job.cached)) continue;
      const ctrl = new AbortController();
      ctrl.cached=!!local?.(t);
      jobs.set(t.key, ctrl);
      read(t, ctrl.signal).then(image => {
        if (ctrl.signal.aborted) image?.close();
        else if (image) ready.push({ tile:t, image });
        else { retry.set(t.key, time + 120); stats.skipped++; }
      }).catch(() => {
        if (!ctrl.signal.aborted) { retry.set(t.key, time + 8); stats.skipped++; }
      }).finally(() => {
        if (jobs.get(t.key) === ctrl) jobs.delete(t.key);
        pump();
      });
    }
  }
  function plan(list) {
    if (stopped) return;
    wanted = list;
    queue = local ? list.filter(local).concat(list.filter(t=>!local(t))) : list;
    const active = new Set(list.map(t => t.key));
    const center = list[0]?.key || '';
    if (stats.center && stats.center !== center) {
      stats.crossings++;
      if (loaded.get(list[0]?.slot) !== center) stats.misses++;
    }
    stats.center = center;
    for (const [key, ctrl] of jobs) if (!active.has(key)) {
      ctrl.abort(); jobs.delete(key); stats.cancelled++;
    }
    for (let i = ready.length - 1; i >= 0; i--) {
      if (!active.has(ready[i].tile.key)) ready.splice(i, 1)[0].image.close();
    }
    for (const [key, until] of retry) if (!active.has(key) || until <= time) retry.delete(key);
    pump();
  }
  function tick(dt) {
    if (stopped) return;
    time += dt;
    if (ready.length) {
      const { tile, image } = ready.shift();
      try {
        install(tile, image);
        loaded.set(tile.slot, tile.key);
        stats.uploaded++;
      } finally { image.close(); }
      pump();
    }
    progress(dt);
    stats.pending = jobs.size + ready.length;
    stats.resident = loaded.size;
    stats.fallback = 0;
    stats.neighbours = 0;
    for (const t of wanted) {
      if (loaded.get(t.slot) !== t.key) continue;
      if (t.n === wanted[0].n) stats.neighbours++;
      if (t.score < 3 && t.n < wanted[0].n) stats.fallback = Math.max(stats.fallback,t.n);
    }
    stats.loaded = wanted.length && loaded.get(wanted[0].slot) === stats.center ? wanted[0].n : 0;
  }
  function dispose() {
    stopped = true;
    for (const ctrl of jobs.values()) ctrl.abort();
    for (const r of ready) r.image.close();
    jobs.clear(); loaded.clear(); ready.length = 0;
  }
  function reset() {
    // Invalidate in-flight results, including a request for the very same key.
    stats.center = '';
    plan([]);
    loaded.clear();
    stats.loaded = stats.resident = stats.pending = stats.neighbours = 0;
  }
  return { plan, tick, reset, dispose, stats };
}

// Four extra slices of the existing array cover the nearest 2x2 *pages*.
// The closest 3x3 one-degree cells are always a subset of these four pages.
export function planDistant({lon,lat}) {
  const u=(lon+180)/5,v=(90-lat)/5;
  const left=Math.floor(u-.5),north=Math.floor(v-.5);
  const pages=[];
  for(let i=left;i<=left+1;i++) for(let y=north;y<=north+1;y++) {
    if(y<0 || y>=36)continue;
    const x=mod(i,72);
    pages.push({x,y,key:'horizon/'+x+'/'+y,wide:true,slot:27+x%2+2*(y%2),
      score:3+Math.hypot(i+.5-u,y+.5-v)});
  }
  return pages;
}
