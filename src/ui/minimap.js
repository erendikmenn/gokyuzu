// Minimap: a dark, stylised relief map sampled lazily from world.getGroundHeight / isWater (time-sliced so the
// frame rate never hitches), with runways, airports, a few landmarks and the aircraft arrow. North-up.
import { REGION } from '../geo.js';
import { clamp, DEG, KT } from './util.js';
import { AIRPORTS, LANDMARK_NAMES } from './data.js';
import { shared } from './shared.js';
import { loadBayMap, BRIDGES } from './baymap.js';
import { createDetailTiles } from './map-tiles.js';
import { createChartFrame } from './chart-frame.js';
import { chartAirports, chartAirportCenter } from './chart-symbols.js';
import { activeMap } from '../maps/index.js';
import { $t, tr } from '../i18n/index.js';

const N_X = 512;                      // samples across the map (x); z count follows the aspect ratio
const SHOW_LANDMARKS = ['golden_gate_bridge', 'bay_bridge_west', 'alcatraz', 'salesforce_tower', 'sutro_tower', 'coit_tower'];
const DASH_TRACK = [3, 4], NO_DASH = [];
const SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif';

export function createMinimap() {
  let img = null;                     // offscreen canvas with the relief (replaced atomically after a rebuild)
  let building = false, builtFor = null, flatRetry = 0, nextBuild = 0;
  const builtAt = { x: 0, z: 0 };
  let bounds = null;
  let span = 9000;                    // meters shown across (smoothed)
  let lastT = 0, settling = false;    // settling: the zoom still eases toward its target (the HUD keeps redrawing)
  let version = 0;                    // base image changes (the HUD redraws a frozen minimap when it arrives)
  let detail = null;
  const BUDGET = 3;                   // ms of work per time slice (never hitches the frame)
  // Preferred base layer: the baked aerial map (full detail from the first frame, no sampling at all).
  // Sampling the streamed terrain remains as the fallback when the bake is missing.
  let baked = false, bakeName = '';
  const bakeOf = () => activeMap().mapImage || 'bay-map';   // maps hook: the flight's map (src/maps/index.js)
  let drawnChart = null;
  const frame = createChartFrame();
  function bake(name, chart) {
    bakeName = name;
    loadBayMap(name).then((m) => { if (m && bakeName === name) { drawnChart = chart; img = m.img; bounds = { minX: m.meta.minX, maxX: m.meta.maxX, minZ: m.meta.minZ, maxZ: m.meta.maxZ }; baked = true; version++; } });
  }   // (asked for by the first draw: before that the flight's map is not known, and San Francisco's picture came for nothing)

  function regionBounds(world) {
    const r = (world && world.region && world.region.local) || REGION.bounds;
    return { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ };
  }

  // Terrain is streamed (heights come from whatever LOD is loaded), so the map is rebuilt in the background
  // after the first streaming burst and whenever the aircraft has moved far from where it was last sampled.
  function build(world, cx0, cz0, delay = 120) {
    if (building || typeof world.getGroundHeight !== 'function') return;
    building = true;
    builtFor = world;
    builtAt.x = cx0; builtAt.z = cz0;
    const B = regionBounds(world);
    const W = B.maxX - B.minX, D = B.maxZ - B.minZ;
    const NX = N_X, NZ = Math.round(N_X * D / W);
    const cx = W / NX, cz = D / NZ;
    const hts = new Float32Array(NX * NZ);
    const wat = new Uint8Array(NX * NZ);
    const hasWater = typeof world.isWater === 'function';
    let row = 0, hmin = Infinity, hmax = -Infinity;
    const sample = () => {
      if (baked) { building = false; return; }   // (the picture came meanwhile)
      const t0 = performance.now();
      while (row < NZ && performance.now() - t0 < BUDGET) {
        const z = B.minZ + (row + 0.5) * cz;
        for (let i = 0; i < NX; i++) {
          const x = B.minX + (i + 0.5) * cx;
          let h = 0, w = false;
          try {
            h = world.getGroundHeight(x, z);
            w = hasWater ? !!world.isWater(x, z) : false;
          } catch { /* keep defaults */ }
          if (!Number.isFinite(h)) h = 0;
          hts[row * NX + i] = h;
          wat[row * NX + i] = w ? 1 : 0;
          if (h < hmin) hmin = h;
          if (h > hmax) hmax = h;
        }
        row++;
      }
      if (row < NZ) { setTimeout(sample, 16); return; }
      const dist = shoreDistance(wat, NX, NZ);
      paint(hts, wat, dist, NX, NZ, cx, cz, (canvas) => {
        if (!baked) { img = canvas; bounds = B; version++; }
      building = false;
        // a flat stub terrain (no relief, no water) is probably a placeholder: re-sample later
        flatRetry = hmax - hmin < 0.5 && !wat.some((v) => v) ? performance.now() + 30000 : 0;
      });
    };
    setTimeout(sample, delay);
  }

  // two-pass chamfer distance (in pixels, capped) from every water pixel to the nearest land pixel
  function shoreDistance(wat, NX, NZ) {
    const d = new Uint8Array(NX * NZ);
    const CAP = 6;
    for (let k = 0; k < d.length; k++) d[k] = wat[k] ? CAP : 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!d[k]) continue;
      let v = d[k];
      if (i > 0 && d[k - 1] + 1 < v) v = d[k - 1] + 1;
      if (j > 0 && d[k - NX] + 1 < v) v = d[k - NX] + 1;
      d[k] = v;
    }
    for (let j = NZ - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) {
      const k = j * NX + i;
      if (!d[k]) continue;
      let v = d[k];
      if (i < NX - 1 && d[k + 1] + 1 < v) v = d[k + 1] + 1;
      if (j < NZ - 1 && d[k + NX] + 1 < v) v = d[k + NX] + 1;
      d[k] = v;
    }
    return d;
  }

  function paint(hts, wat, dist, NX, NZ, cx, cz, done) {
    const c = document.createElement('canvas');
    c.width = NX; c.height = NZ;
    const g = c.getContext('2d');
    const im = g.createImageData(NX, NZ);
    const d = im.data;
    const stops = [[0, 58, 68, 74], [40, 62, 72, 76], [150, 74, 82, 80], [300, 92, 96, 90], [550, 118, 118, 110], [900, 156, 154, 146]];
    const ramp = (h, out) => {
      if (h <= stops[0][0]) { out[0] = stops[0][1]; out[1] = stops[0][2]; out[2] = stops[0][3]; return; }
      for (let k = 1; k < stops.length; k++) {
        if (h <= stops[k][0] || k === stops.length - 1) {
          const a = stops[k - 1], b = stops[k];
          const t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
          out[0] = a[1] + (b[1] - a[1]) * t; out[1] = a[2] + (b[2] - a[2]) * t; out[2] = a[3] + (b[3] - a[3]) * t;
          return;
        }
      }
    };
    const rgb = [0, 0, 0];
    const L = [-0.55, 0.62, -0.55];      // light from the north-west
    const Ln = Math.hypot(...L);
    let j = 0;
    const slice = () => {
      if (baked) { building = false; return; }
      const t0 = performance.now();
      while (j < NZ && performance.now() - t0 < BUDGET) {
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i, p = k * 4;
          if (wat[k]) {
            const shore = clamp(1 - (dist[k] - 1) / 5, 0, 1);
            d[p] = 10 + 16 * shore; d[p + 1] = 26 + 30 * shore; d[p + 2] = 46 + 40 * shore; d[p + 3] = 255;
            continue;
          }
          const h = hts[k];
          const hx = (hts[j * NX + Math.min(NX - 1, i + 1)] - hts[j * NX + Math.max(0, i - 1)]) / (2 * cx);
          const hz = (hts[Math.min(NZ - 1, j + 1) * NX + i] - hts[Math.max(0, j - 1) * NX + i]) / (2 * cz);
          const nx = -hx * 2.5, nz = -hz * 2.5, inv = 1 / Math.hypot(nx, 1, nz);
          const shade = clamp(0.35 + 0.65 * ((nx * L[0] + L[1] + nz * L[2]) * inv) / (L[1] / Ln) / Ln, 0.55, 1.4);
          let coast = false;
          if (i > 0 && i < NX - 1 && j > 0 && j < NZ - 1) coast = wat[k - 1] || wat[k + 1] || wat[k - NX] || wat[k + NX];
          if (coast) { d[p] = 120; d[p + 1] = 160; d[p + 2] = 186; d[p + 3] = 255; continue; }
          ramp(h, rgb);
          d[p] = clamp(rgb[0] * shade, 0, 255);
          d[p + 1] = clamp(rgb[1] * shade, 0, 255);
          d[p + 2] = clamp(rgb[2] * shade, 0, 255);
          d[p + 3] = 255;
        }
        j++;
      }
      if (j < NZ) { setTimeout(slice, 16); return; }
      g.putImageData(im, 0, 0);
      done(c);
    };
    slice();
  }

  function maybeRebuild(world, f) {
    if (baked || !world || building) return;
    const now = performance.now();
    const px = f.position.x, pz = f.position.z;
    // first build a moment after the flight starts (nearby terrain LODs settle), refresh once streaming has caught up
    if (!img || builtFor !== world) { build(world, px, pz, builtFor ? 120 : 2500); nextBuild = now + 22000; return; }
    if (flatRetry && now > flatRetry) { flatRetry = 0; build(world, px, pz); return; }
    const moved = Math.hypot(px - builtAt.x, pz - builtAt.z);
    if ((nextBuild && now > nextBuild) || moved > 7000) { nextBuild = 0; build(world, px, pz); }
  }

  function runwaysOf(world) {
    const rw = (world && world.runways) || shared.runways;
    if (rw?.nearby?.length) return rw.airports.concat(rw.nearby);
    return rw && Array.isArray(rw.airports) ? rw.airports : [];
  }
  function landmarksOf(world) {
    const lm = world && world.landmarks;
    return lm && Array.isArray(lm.landmarks) ? lm.landmarks : [];
  }

  /**
   * Draw into ctx (already scaled to CSS px) a M×M map centred on the aircraft.
   * f: flight state (position, heading deg, velocity); hdg: heading in degrees.
   * overlay(ctx, X, Y, scale, size): optional, drawn under the aircraft arrow (navigation hook: the route, src/ui/map.js).
   */
  function draw(ctx, M, f, world, hdg, pulse, overlay) {
    const chart = world?.terrain?.chartAt?.(f.position);
    const image = chart?.image || bakeOf();
    if (bakeName !== image || (chart && baked && drawnChart !== chart && drawnChart?.image === image)) {
      if (!chart || !drawnChart) { img = null; baked = false; }
      version++;
      bake(image, chart);
    }
    if (!chart) maybeRebuild(world, f);
    const now = performance.now();
    const dt = clamp((now - lastT) / 1000, 0, 0.2);
    lastT = now;
    const gs = f.velocity ? Math.hypot(f.velocity.x, f.velocity.z) : (f.airspeed || 0);
    const target = clamp(5200 + gs * KT * 24, 5200, 24000);
    span += (target - span) * (1 - Math.exp(-dt * 0.8));
    settling = Math.abs(target - span) > 2;   // (m of 5–24 km shown: a fraction of a pixel, so a frozen map matches a converged one)

    const px = f.position.x, pz = f.position.z;
    const sc = M / span;
    // Match J even when the aircraft has arrived on a rotated route.
    // A chart still loading keeps its predecessor's axes and artwork.
    frame.set(drawnChart,world?.runways,px,pz);
    const X = (x,z=pz) => M/2 + frame.dx(x-px,z-pz)*sc;
    const Y = (z,x=px) => M/2 + frame.dz(x-px,z-pz)*sc;
    X.heading = frame.heading;

    ctx.fillStyle = '#0c1d31';
    ctx.fillRect(0, 0, M, M);
    if (img && bounds) {
      ctx.imageSmoothingEnabled = true;
      if (drawnChart) {
        const [a,b,c,d,x,z] = drawnChart.axes;
        ctx.save();
        frame.apply(ctx,M/2,M/2);
        ctx.transform(a,b,c,d,M/2+(x-px)*sc,M/2+(z-pz)*sc);
        ctx.drawImage(img, bounds.minX*sc, bounds.minZ*sc, (bounds.maxX-bounds.minX)*sc, (bounds.maxZ-bounds.minZ)*sc);
        ctx.restore();
      } else ctx.drawImage(img, X(bounds.minX), Y(bounds.minZ), (bounds.maxX - bounds.minX) * sc, (bounds.maxZ - bounds.minZ) * sc);
    } else {
      ctx.font = `600 10px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(200,216,236,0.45)'; ctx.fillText($t('Harita hazırlanıyor…'), M / 2, M / 2 + 26);
    }
    // The whole-country chart is too coarse at 5–12 km. Reuse the streamed
    // terrain's colour tiles and keep a small, single-request canvas cache.
    const country = drawnChart?.country ? drawnChart : null;
    if (country || (world?.terrain?.nodes && activeMap().cities)) {
      if (!detail) detail = createDetailTiles({ compact: true, changed: () => { version++; } });
      detail.setWorld(country || world);
      const half = span / 2;
      // The loaded chart can lag a survey handoff. Project into its own
      // coordinates just like its bake, never the next flight's route grid.
      const cx = country ? frame.gridX(px,pz) : px, cz = country ? frame.gridZ(px,pz) : pz;
      const projX = x => M/2 + (x-cx)*sc, projY = z => M/2 + (z-cz)*sc;
      detail.draw(ctx, cx-half, cz-half, cx+half, cz+half, projX, projY, sc, 1/sc, span < 9000 ? 7 : 6);
    }
    // 2 km grid
    const grid = span > 14000 ? 5000 : 2000;
    ctx.beginPath();
    const gx=frame.gridX(px,pz), gz=frame.gridZ(px,pz);
    for (let x = Math.ceil((gx-span/2)/grid)*grid; x < gx+span/2; x += grid) {
      const sx=M/2+(x-gx)*sc; ctx.moveTo(sx,0); ctx.lineTo(sx,M);
    }
    for (let z = Math.ceil((gz-span/2)/grid)*grid; z < gz+span/2; z += grid) {
      const sy=M/2+(z-gz)*sc; ctx.moveTo(0,sy); ctx.lineTo(M,sy);
    }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.045)'; ctx.stroke();

    // bridges
    ctx.lineCap = 'round';
    const bridgePoint = ([x,z]) => {
      if (!drawnChart) return [X(x),Y(z)];
      const [a,b,c,d,u,v] = drawnChart.axes;
      const i=u+a*x+c*z, j=v+b*x+d*z;
      return [X(i,j),Y(j,i)];
    };
    for (const br of (drawnChart ? drawnChart.bridges || [] : BRIDGES)) {
      ctx.beginPath(); ctx.moveTo(...bridgePoint(br.a)); ctx.lineTo(...bridgePoint(br.b));
      ctx.lineWidth = Math.max(2, 27 * sc); ctx.strokeStyle = 'rgba(255,122,74,0.85)'; ctx.stroke();
    }
    // runways
    const apts = chartAirports(runwaysOf(world), drawnChart);
    ctx.lineCap = 'butt';
    for (const a of apts) for (const r of a.runways || []) {
      const [e0, e1] = r.ends || [];
      if (!e0 || !e1) continue;
      ctx.beginPath(); ctx.moveTo(X(e0.x,e0.z), Y(e0.z,e0.x)); ctx.lineTo(X(e1.x,e1.z), Y(e1.z,e1.x));
      const w = Math.max(2.2, r.width * sc);
      ctx.lineWidth = w + 2; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.stroke();
      ctx.lineWidth = w; ctx.strokeStyle = a.military ? '#cfe3ff' : '#e9eef5'; ctx.stroke();
    }
    // landmark + airport labels: kept fully inside the map (flipped / nudged inward, dropped when they don't fit),
    // clear of the north marker (top centre) and the scale bar (bottom right)
    const PAD = 4;
    const reserved = [[M / 2 - 10, 0, M / 2 + 10, 18], [M - 64, M - 30, M, M]];
    const placed = [];
    const hits = (x0, y0, x1, y1) => reserved.some((r) => x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1])
      || placed.some((r) => x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]);
    const label = (str, ax, ay, prefer, color, halo) => {
      const w = ctx.measureText(str).width, h = 11;
      const cands = prefer === 'center'
        ? [[clamp(ax - w / 2, PAD, M - PAD - w), ay]]
        : [[ax + 5, ay], [ax - 5 - w, ay]];                       // right of the dot, else flipped to the left
      for (const [x0, cy] of cands) {
        const y0 = cy - h / 2;
        if (x0 < PAD || x0 + w > M - PAD || y0 < PAD || y0 + h > M - PAD) continue;
        if (hits(x0, y0, x0 + w, y0 + h)) continue;
        placed.push([x0, y0, x0 + w, y0 + h]);
        ctx.textAlign = 'left';
        ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = halo; ctx.strokeText(str, x0, cy);
        ctx.fillStyle = color; ctx.fillText(str, x0, cy);
        return;
      }
    };
    ctx.textBaseline = 'middle';
    // airports first (they win the space)
    ctx.font = `700 10.5px ${SANS}`;
    for (const a of apts) {
      const c = chartAirportCenter(a,drawnChart) || (a.runways && a.runways[0] && a.runways[0].center);
      if (!c) continue;
      const x = X(c.x,c.z), y = Y(c.z,c.x);
      if (x < -20 || x > M + 20 || y < -20 || y > M + 20) continue;
      const code = drawnChart?.airportNames?.[a.icao]?.code || AIRPORTS[a.icao]?.code || a.icao;
      label(code, x, y - 16 * Math.min(1, 9000 / span) - 6, 'center', '#5cf2c8', 'rgba(6,12,22,0.75)');
    }
    ctx.font = `600 9.5px ${SANS}`;
    for (const l of drawnChart?.landmarks || landmarksOf(world)) {
      if (!SHOW_LANDMARKS.includes(l.id) && !l.major) continue;
      const [x,y] = bridgePoint([l.x,l.z]);
      if (x < 2 || x > M - 2 || y < 2 || y > M - 2) continue;
      ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,190,150,0.85)'; ctx.fill();
      if (span < 12500) label(tr(LANDMARK_NAMES[l.id] || l.name), x, y, 'side', 'rgba(255,214,190,0.8)', 'rgba(6,12,22,0.7)');
    }

    if(span<16000)for(const l of drawnChart?.labels||[]){
      const [x,y]=bridgePoint([l.x,l.z]);
      if(x>2 && x<M-2 && y>2 && y<M-2)label(tr(l.t),x,y,'center','#dce8f8ba','rgba(6,12,22,.8)');
    }
    const places = drawnChart?.drawPlaces || activeMap().drawPlaces;   // maps hook: another map's place names (src/maps/<id>.js)
    if (places) places(ctx, X, Y, (t, x, y, color, font) => { ctx.font = font; if (x > 2 && x < M - 2 && y > 2 && y < M - 2) label(t, x, y, 'center', color, 'rgba(6,12,22,0.7)'); }, span < 16000 ? 1 : 0);
    // navigation hook: the planned route (src/ui/map.js drawMinimapOverlay)
    if (overlay) overlay(ctx, X, Y, sc, M);
    // track line (where the velocity vector points)
    if (f.velocity && gs > 3) {
      const vx = frame.dx(f.velocity.x,f.velocity.z)/gs, vz = frame.dz(f.velocity.x,f.velocity.z)/gs;
      ctx.beginPath(); ctx.moveTo(M / 2, M / 2); ctx.lineTo(M / 2 + vx * M * 0.7, M / 2 + vz * M * 0.7);
      ctx.setLineDash(DASH_TRACK); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(92,242,200,0.55)'; ctx.stroke(); ctx.setLineDash(NO_DASH);
    }
    // aircraft arrow
    ctx.save();
    ctx.translate(M / 2, M / 2);
    ctx.rotate(frame.heading(hdg * DEG));
    ctx.beginPath();
    ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();

    // north + scale bar
    ctx.font = `800 10.5px ${SANS}`;
    ctx.textAlign = 'center';
    const north = frame.heading(-(world?.runways?.headingOffset?.(px,pz) || 0) * DEG);
    const nx = M/2+(M/2-10)*Math.sin(north), ny = M/2-(M/2-10)*Math.cos(north);
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.strokeText($t('K', 'north'), nx, ny);
    ctx.fillStyle = '#ff9a6a'; ctx.fillText($t('K', 'north'), nx, ny);
    const bar = span > 15000 ? 5000 : span > 7000 ? 2000 : 1000;
    const bw = bar * sc;
    ctx.beginPath();
    ctx.moveTo(M - 10 - bw, M - 10); ctx.lineTo(M - 10, M - 10);
    ctx.moveTo(M - 10 - bw, M - 13); ctx.lineTo(M - 10 - bw, M - 7);
    ctx.moveTo(M - 10, M - 13); ctx.lineTo(M - 10, M - 7);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.stroke();
    ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ctx.font = `700 9.5px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(6,12,22,0.75)'; ctx.strokeText(`${bar / 1000} km`, M - 10, M - 21);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillText(`${bar / 1000} km`, M - 10, M - 21);
    return pulse;
  }

  return { draw, get ready() { return !!img; }, get settling() { return settling; }, get version() { return version; } };
}
