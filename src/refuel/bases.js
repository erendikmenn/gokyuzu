// Where the tanker lands and parks: the military fields of the maps (and, on the Türkiye map, the big airports next to
// İstanbul and Ankara, which are far from both military ones). Taxi ways and stands are given in
// the runway's own frame: s metres along the runway from its centre in the direction of `ident`, o metres to the right of
// it. Every line lies on the pavement of assets/<map>/airports/<icao>.bin and clear of its buildings by more than half a
// KC-135 span (tests/refuel-base.test.mjs checks both against the data).
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { $t } from '../i18n/index.js';

const FAR = 150000;   // a military field farther away than this gives way to the nearest surveyed airport

export const BASES = {
  // Alameda: the pads beside both runway ends (the fighters fill the main apron)
  KNGZ: {
    name: $t('Alameda Hava Üssü'), military: true, ident: '06',
    nodes: {
      a0: [-1345, 0], a1: [-1345, 120], sw: [-1235, 120], e0: [1345, 0], e1: [1345, 120], ne: [1235, 120],
    },
    ways: ['a0 a1 sw', 'e0 e1 ne'],
    stands: ['sw', 'ne'],
  },
  // Çiğli: the empty apron beside the middle exit, nose to the west
  LTBL: {
    name: $t('Çiğli 2. Ana Jet Üssü'), military: true, ident: '17',
    nodes: {
      a0: [-1470, 0], a1: [-1408, -130], b0: [0, 0], b1: [0, -130], c0: [1475, 0], c1: [1340, -130], t: [-150, -130], p: [-150, -205],
    },
    ways: ['a0 a1 t b1 c1 c0', 'b0 b1', 't p'],
    stands: ['p'],
  },
  // İncirlik, home of the 10th Tanker Base: the long apron south of 05/23, nose away from the runway
  LTAG: {
    name: $t('İncirlik 10. Tanker Üssü'), military: true, ident: '05',
    nodes: {
      a0: [-1523, 0], a1: [-1523, 239], m0: [-615, 0], m1: [-615, 239], b0: [917, 0], b1: [917, 239], c0: [1520, 0], c1: [1520, 239],
      t: [500, 239], p: [500, 300],
    },
    ways: ['a0 a1 m1 t b1 c1 c0', 'm0 m1', 'b0 b1', 't p'],
    stands: ['p'],
  },
  // Atatürk: the empty apron south of 05/23, the airport's military side
  LTBA: {
    name: $t('Atatürk Havalimanı askerî apronu'), military: true, ident: '05',
    nodes: {
      a0: [-1281, 0], a1: [-1284, 60], a2: [-1275, 95], a3: [-1192, 162], a4: [-1140, 183],
      b0: [690, 0], b1: [722, 66], b2: [768, 107], b3: [786, 131], b4: [787, 152], b5: [752, 183],
      c0: [1277, 0], c1: [1277, 45], c2: [1240, 90], c3: [1194, 114], c4: [1100, 168], c5: [1040, 183],
      t: [100, 183], u: [100, 320], p: [225, 320],
    },
    ways: ['a0 a1 a2 a3 a4 t b5 c5 c4 c3 c2 c1 c0', 'b0 b1 b2 b3 b4 b5', 't u p'],
    stands: ['p'],
  },
  // Esenboğa: the hangar apron on the west side
  LTAC: {
    name: $t('Ankara Esenboğa batı apronu'), military: false, ident: '03L',
    nodes: {
      a0: [-433, 0], a1: [-433, -189], b0: [850, 0], b1: [850, -188], c0: [1685, 0], c1: [1686, -140],
      c2: [1655, -188], r: [-433, -325], p: [-560, -325],
    },
    ways: ['a0 a1 r p', 'c0 c1 c2 b1 a1', 'b0 b1'],
    stands: ['p'],
  },
};

/** One field ready to use on this map: { icao, name, ends: runwayEnds() of its runway, x, z (middle), at(s, o) → world … }. */
function open(icao, runways) {
  const B = BASES[icao], ends = runwayEnds(runways), ref = ends.find((e) => e.airport === icao && e.ident === B.ident);
  if (!ref) return null;
  const far = ends.find((e) => e.airport === icao && e !== ref && Math.abs(Math.cos(e.course - ref.course) + 1) < 0.02
    && Math.abs((e.px - ref.px) * -ref.dz + (e.pz - ref.pz) * ref.dx) < 40);
  if (!far) return null;
  const x = (ref.px + far.px) / 2, z = (ref.pz + far.pz) / 2, L = ref.length / 2;
  const at = (s, o) => ({ x: x + s * ref.dx - o * ref.dz, z: z + s * ref.dz + o * ref.dx });
  return {
    icao, name: B.name, military: B.military, x, z, ref, far, ends: [ref, far].filter((e) => e.landing), nodes: B.nodes, stands: B.stands,
    ways: B.ways.map((w) => w.split(' ')), at,
    /** World → runway frame. */
    local: (px, pz) => ({ s: (px - x) * ref.dx + (pz - z) * ref.dz, o: (px - x) * -ref.dz + (pz - z) * ref.dx }),
    /** Pavement height along the runway line: between the two ends' elevations (level beyond them). */
    level(px, pz) {
      const s = (px - x) * ref.dx + (pz - z) * ref.dz, t = Math.min(1, Math.max(0, (s + L) / (2 * L)));
      return ref.elevation + (far.elevation - ref.elevation) * t;
    },
  };
}

/** Every field of this map the tanker can park at. */
export function openBases(runways) { return Object.keys(BASES).map((k) => open(k, runways)).filter(Boolean); }

/** The nearest military field, or (when that is out of any sensible reach) the nearest field there is. */
export function chooseBase(runways, x, z) {
  const list = openBases(runways).map((b) => ({ b, d: Math.hypot(b.x - x, b.z - z) })).sort((p, q) => p.d - q.d);
  return (list.find((e) => e.b.military && e.d < FAR) || list[0])?.b || null;
}

/**
 * Taxi route from the landing roll to a stand: the runway point at `s` moving in direction `dir` (+1: along `ident`) →
 * { ids, stand, points }: world points through the exit ahead (at least `ahead` metres away) with the shortest way in.
 * Past the last exit it turns round on the runway first.
 */
export function taxiRoute(base, s, dir, ahead) {
  const N = base.nodes, next = {};
  const len = (a, b) => Math.hypot(N[a][0] - N[b][0], N[a][1] - N[b][1]);
  for (const w of base.ways) for (let i = 1; i < w.length; i++) {
    (next[w[i - 1]] ||= []).push(w[i]); (next[w[i]] ||= []).push(w[i - 1]);
  }
  // distances to the nearest stand (Dijkstra over a dozen nodes)
  const cost = {}, via = {}, open = new Set(base.stands);
  for (const p of base.stands) cost[p] = 0;
  while (open.size) {
    const k = [...open].reduce((a, b) => (cost[a] <= cost[b] ? a : b));
    open.delete(k);
    for (const j of next[k]) {
      const c = cost[k] + len(j, k);
      if (!(c >= cost[j])) { cost[j] = c; via[j] = k; open.add(j); }
    }
  }
  let best = null, least = Infinity;
  for (const k in N) {
    if (N[k][1] !== 0 || !(k in via)) continue;
    const d = (N[k][0] - s) * dir;
    if (d >= ahead && d + cost[k] < least) { least = d + cost[k]; best = k; }
  }
  if (!best) {
    const at = (a, o) => base.at(s + a * dir, o), back = taxiRoute(base, s - 20 * dir, -dir, ahead);
    return { ...back, points: [at(25, -13), at(60, -13), at(60, 13), at(20, 13), at(-20, 0), ...back.points] };
  }
  const ids = [best];
  while (via[ids[ids.length - 1]]) ids.push(via[ids[ids.length - 1]]);
  return { ids, stand: ids[ids.length - 1], points: ids.map((k) => base.at(...N[k])) };
}
