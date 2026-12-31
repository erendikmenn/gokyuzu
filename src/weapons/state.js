// What live fire is made of: the records the rules write and everybody else reads (displays, sounds, effects, the network).
// Alone, the rules run here; online, the server runs the same ones and sends them. No three.js, no DOM: Node runs this file.
//
//   const S = createState()          S.t seconds of the fight; every time below is on this clock, so whoever hears of something
//                                    late goes on where it is instead of from its beginning
//   S.contacts   { id, kind: 'air' | 'ground', source: 'radar' | 'ir' | 'eye', x y z vx vy vz, seen }
//   S.locks      { by, target, sensor: 'radar' | 'heat', phase: 'search' | 'track' | 'guide' (radar), 'search' | 'lock' (heat),
//                  quality 0..1, from: 'air' | 'ground', radar: which set ('apg68', …), since }
//                what a contact's radar does to me: the lock with by: contact.id, target: me ('guide': it steers a missile)
//   S.missiles   { id, by, target, type, guide: 'heat' | 'semi' | 'active', phase, x y z vx vy vz, since }
//                phase 'launched' → 'guided' → 'active' (its own radar on) → 'lost' | 'hit' | 'miss'; since: of this phase
//   S.bombs      { id, by, type, target, phase: 'falling' | 'hit', x y z vx vy vz, since }
//   S.bursts     { by, on, since, left }                  one gun: is it firing, since when, rounds left
//   S.warnings   { owner, kind: WARNINGS, from: 'air' | 'ground', source, bearing (deg, grid), radar,
//                  emitter: 'fighter' | 'sam-search' | 'sam-track' | 'missile' | '' (not told: go by from), priority, since }
//                a missile on its way to me: 'launch' | 'missile-radar' (radar guided ones only) | 'flame' (its smoke was seen) |
//                'help' (told to a beginner); a heat seeker makes only the last two
//   S.counters   { owner, kind: 'flare' | 'chaff', at, left }
//   S.arms       { id, type, stores: { <weapon>: left }, selected, seeker: 'off' | 'search' | 'lock', quality 0..1, flares, chaff,
//                  damage 0..1, hits, alive }             one aircraft's or target's own; seeker: of its selected heat missile
//   S.events     what happened, for whoever shows or plays it once: S.tell(type, { … }), read with S.since(seq, fn)
//
// A heat seeker sends nothing out: a lock with sensor 'heat' makes no warning, and lockSeenBy() keeps it from its target.
// Each list is a pool: `for (const m of S.missiles.all) if (m.live) …`. Nothing is allocated once it is made.

/** Most urgent first; its place is the record's priority. */
export const WARNINGS = ['missile-radar', 'launch', 'flame', 'help', 'track', 'search'];
export const FLYING = new Set(['launched', 'guided', 'active', 'lost']);

function pool(n, make) {
  const all = Array.from({ length: n }, () => ({ live: false, ...make() }));
  return {
    all,
    /** A free record, or null when all are in use: the rules decide what does not happen then. */
    take() { for (const r of all) if (!r.live) { r.live = true; return r; } return null; },
    find(test) { for (const r of all) if (r.live && test(r)) return r; return null; },
    get count() { let k = 0; for (const r of all) if (r.live) k++; return k; },
    clear() { for (const r of all) r.live = false; },
  };
}
const moving = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });

export function createState({ fighters = 8, targets = 16, missiles = 16, bombs = 16, warnings = 24, counters = 24, events = 64 } = {}) {
  const ring = Array.from({ length: events }, () => ({ seq: 0, t: 0, type: '', id: 0, by: '', target: '', what: '', x: 0, y: 0, z: 0, size: 0 }));
  let seq = 0, made = 0;
  const S = {
    t: 0,
    contacts: pool(fighters + targets, () => ({ id: '', kind: 'air', source: 'radar', ...moving(), seen: 0 })),
    locks: pool(fighters * 2, () => ({ by: '', target: '', sensor: 'radar', phase: 'search', quality: 0, from: 'air', radar: '', since: 0 })),
    missiles: pool(missiles, () => ({ id: 0, by: '', target: '', type: '', guide: 'heat', phase: 'launched', ...moving(), since: 0 })),
    bombs: pool(bombs, () => ({ id: 0, by: '', type: '', target: '', phase: 'falling', ...moving(), since: 0 })),
    bursts: pool(fighters, () => ({ by: '', on: false, since: 0, left: 0 })),
    warnings: pool(warnings, () => ({ owner: '', kind: 'search', from: 'air', source: '', bearing: 0, radar: '', emitter: '', priority: 0, since: 0 })),
    counters: pool(counters, () => ({ owner: '', kind: 'flare', at: 0, left: 0 })),
    arms: pool(fighters + targets, () => ({ id: '', type: '', stores: {}, selected: '', seeker: 'off', quality: 0, flares: 0, chaff: 0, damage: 0, hits: 0, alive: true })),
    get seq() { return seq; },
    nextId: () => ++made,
    tell(type, o) {
      const e = ring[seq % ring.length];
      e.id = 0; e.by = e.target = e.what = ''; e.x = e.y = e.z = e.size = 0;
      Object.assign(e, o); e.type = type; e.t = S.t; e.seq = ++seq;
      return e;
    },
    /** Every event after `last`, oldest first → the number to ask with next time. (Whoever was away too long misses the oldest.) */
    since(last, fn) {
      for (let k = Math.max(last, seq - ring.length); k < seq; k++) fn(ring[k % ring.length]);
      return seq;
    },
    warn(owner, kind, source, from, bearing, radar = '', emitter = '') {
      let w = S.warnings.find((r) => r.owner === owner && r.kind === kind && r.source === source);
      if (!w) {
        w = S.warnings.take(); if (!w) return null;
        w.owner = owner; w.kind = kind; w.source = source; w.from = from; w.radar = radar; w.emitter = emitter; w.priority = WARNINGS.indexOf(kind); w.since = S.t;
      }
      w.bearing = bearing;
      return w;
    },
    calm(owner, kind, source) { const w = S.warnings.find((r) => r.owner === owner && r.kind === kind && r.source === source); if (w) w.live = false; },
    clear() {
      for (const k of ['contacts', 'locks', 'missiles', 'bombs', 'bursts', 'warnings', 'counters', 'arms']) S[k].clear();
      S.t = 0; made = 0;      // (seq goes on: a reader's last number stays true)
    },
  };
  return S;
}

/** What one player may know of a missile: whose it is and where it goes to is its shooter's business (online: not sent at all). */
export function missileFor(m, id) {
  const own = m.by === id;
  return { id: m.id, by: own ? m.by : '', target: own ? m.target : '', guide: own ? m.guide : '', type: own ? m.type : '', phase: own || !FLYING.has(m.phase) ? m.phase : 'guided',
    x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz };
}
/** Is this lock known to `id`? The shooter sees his own; the target hears a radar that tracks it, never a heat seeker. */
export const lockSeenBy = (l, id) => l.by === id || (l.target === id && l.sensor === 'radar' && l.phase !== 'search');
