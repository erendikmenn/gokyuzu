// What hangs where: the stations of each aircraft, which stores fit them and what holds them (pylon, rack, rail), as places for
// the models and as weight and drag for the flight. Pure data and arithmetic, runs in Node; src/weapons/hang.js builds the mesh.
//
//   stationsOf('f16')                    → [{ id, label, x, y, z, side, takes, carrier, bay }], left wing first
//   PRESETS.f16                          → [{ id, name, load }]; a load is { stationId: storeId }
//   checkLoad('f16', load)               → what is wrong with it, [] when it fits: [{ station, store, problem }]
//   loadMass, loadFuel, loadDrag         → kg without the fuel, kg of fuel in full drop tanks, m² of drag area (CD × area)
//   loadList('f16', load)                → [{ station, x, name, count, bay }] for the cockpit's page of stores
//   piecesOf('f16', load)                → every model to draw: [{ model, x, y, z, roll, station, carrier? }]
//
// How many of a store a station holds, and on what, follows from the two together (countOf): an Mk 82 on the F-16's station 3 is
// two of them on a triple rack, a GBU-12 there is one on the pylon. Metres in the aircraft's own frame (x right, y up, nose −z).
// A station's x, y, z: where its pylon or rail meets the skin, z between the hooks. y was measured on the models and is
// checked again by tests/weapons-mounts.test.mjs (tools/visual/stores-fit.mjs); x and what is an estimate: at each aircraft.
import { STORES, CARRIERS } from './catalog.js';

/** Stores that are part of an aircraft's own model (F-4: `baked` below), so they have no model in stores.glb. Weight and
 *  drag: estimates; fuel: 600 US gal of JP-8. */
const OWN = [{ id: 'tank600', name: '600 gal tank', massKg: 160, dragArea: 0.06, fuelKg: 1825 }];
const BY_ID = new Map([...STORES, ...CARRIERS, ...OWN].map((s) => [s.id, s]));
export const storeOf = (id) => BY_ID.get(id) ?? null;

const D = Math.PI / 180;
const AIR = ['aim9x', 'aim120c', 'bozdogan', 'gokdogan'];
const LIGHT = ['mk82', 'gbu12', 'lgk82', 'hgk82', 'kgk82', 'teber82'], HEAVY = ['mk84', 'hgk84', 'som', 'somj'];
/** The carriers' own sizes (blender/weapons/stores.py): from the wing to the pylon's foot, the rack's ejectors, the rails. */
const PYLON = 0.42, ADAPTER = 0.20, RAIL = 0.154, TER = { foot: 0.095, arm: 0.175 }, TANK_R = 0.33;
const SINK = 0.005;      // m a hook goes into what holds it: they touch, no gap is to be seen between them

/** Both wings from the right one: the left station gets the mirrored x and its own number. */
const pair = (left, right, at) => [{ ...at, id: left, label: left, x: -at.x, side: -1 }, { ...at, id: right, label: right, side: 1 }];

// F-16C. x: 4.678 / 3.988 / 3.048 / 1.803 m, NASA drawings (blender/weapons/ref.json, `stations`); stations 1 and 9 are the
// wingtip rail of this model. z: estimates, so that the top of a pylon or adapter starts behind the hinge of the leading-edge flap, which
// droops 25° past it (National Archives photo 6643918, F-16C 92-3902: the pylon's front edge leans back to there).
const F16 = [
  ...pair('1', '9', { x: 4.678, y: 0, z: 0.73, takes: AIR, carrier: ['rail'], tip: 0.068 }),
  ...pair('2', '8', { x: 3.988, y: -0.025, z: 1.26, takes: AIR, carrier: ['adapter', 'launcher'] }),
  ...pair('3', '7', { x: 3.048, y: -0.02, z: 0.62, takes: [...AIR, ...LIGHT, ...HEAVY], carrier: ['pylon', 'ter', 'adapter', 'launcher'], ter: [0, 60] }),
  ...pair('4', '6', { x: 1.803, y: -0.03, z: 0.22, takes: ['tank370', ...LIGHT, 'mk84', 'hgk84'], carrier: ['pylon'], ahead: -0.10 }),
];

// F-4E 2020. x: the model's own pylons, 2.06 and 3.34 m; the published wind-tunnel drawing of the F-4C (AEDC-TR-71-228, fig. 3,
// released to the public in 1976) has 2.07 and 3.37. The inner pylons, the wing tanks with their pylons and the centreline tank
// are part of the model (BAKED): `own` names what a station wears without anything being hung. Wells: 4 and 6 in front, 3 and 7 behind
// (cybermodeler.com, F-4E loadouts); the model's belly has no recesses, so a missile goes half into the skin (`well`), and
// the wells' places are estimates from photographs, made to clear the open doors: 3 and 7 between the auxiliary air doors and the
// main wheels'. Sidewinders: on rails at both sides of the inner pylons, 2A 2B and 8A 8B from left to right (Wikimedia Commons, F-4J
// "Showtime 100" AIM-9 pair: rail on a short standoff, the missile outboard of it; phantomphacts.blogspot.com, "The F-4 inboard
// pylons": the USAF pylon takes them beside a bomb or a triple rack). How far ahead: before the chaff boxes. Long stores hang farther forward on the inner pylons (`long`): the main wheels swing in behind them.
const FLANK = { pylon: 2.06, half: 0.063, stand: 0.10 };       // (the pylon's middle and half width; the standoff between pylon and rail)
const rails = (left, right, L, R, out) => pair(left, right, { x: FLANK.pylon + out * 0.396, y: -0.785, z: -1.85, takes: ['aim9m'], carrier: ['adapter', 'launcher'], flank: out })
  .map((s) => ({ ...s, label: s.side < 0 ? `2${L}` : `8${R}`, order: (s.side < 0 ? 2 : 8) + s.side * out * 0.1 }));
const F4 = [
  ...pair('1', '9', { x: 3.34, y: -0.47, z: 1.0, takes: ['tank370', 'mk82', 'gbu12', 'lgk82', 'hgk82', 'teber82'], carrier: ['pylon'], own: 'tank370' }),
  ...pair('2', '8', { x: 2.06, y: -0.94, z: -1.4, takes: [...LIGHT, ...HEAVY.slice(0, 3)], carrier: ['ter'], foot: 0, long: -0.3, ter: [0, 60, -60] }),
  ...rails('21', '82', 'A', 'B', 1), ...rails('22', '81', 'B', 'A', -1),
  ...pair('3', '7', { x: 0.95, y: -0.575, z: 0.3, takes: ['aim7'], carrier: ['well'], well: true }),
  ...pair('4', '6', { x: 0.49, y: -0.53, z: -3.6, takes: ['aim7'], carrier: ['well'], well: true }),
  { id: '5', label: '5', x: 0, y: -0.55, z: -0.1, side: 0, takes: ['tank600'], carrier: ['pylon'], own: 'tank600' },
];

// KAAN. Only this is public: bays inside for missiles of the size of Gökdoğan and Bozdoğan and for SOM-J, stations under the wings
// for HGK, KGK and SOM (TÜBİTAK's report for 2025, turdef.com 31 March 2026), eight inside and six outside (armyrecognition.com,
// 17 February 2026). Every place here is an ESTIMATE, made to fit the model. The model has no bays that open: what is inside is
// weighed and listed, not drawn (`bay`), and it adds no drag.
const inside = (id, label, x, z, takes) => ({ id, label, x, y: -0.45, z, side: Math.sign(x), takes, carrier: ['bay'], bay: true });
const SMALL = ['gokdogan', 'bozdogan'], BIG = [...SMALL, 'somj'];
const KAAN = [
  ...pair('1', '14', { x: 4.9, y: -0.07, z: 1.85, takes: LIGHT.slice(2), carrier: ['pylon'] }),
  ...pair('2', '13', { x: 3.9, y: -0.09, z: 1.3, takes: [...LIGHT.slice(2), 'hgk84'], carrier: ['pylon'] }),
  ...pair('3', '12', { x: 2.9, y: -0.11, z: 0.8, takes: [...LIGHT.slice(2), 'hgk84', 'som'], carrier: ['pylon'] }),
  inside('4', 'B1', -0.75, -2.6, SMALL), inside('5', 'B2', -0.25, -2.6, BIG), inside('6', 'B3', 0.25, -2.6, BIG), inside('7', 'B4', 0.75, -2.6, SMALL),
  inside('8', 'B5', -0.75, 1.6, SMALL), inside('9', 'B6', -0.25, 1.6, BIG), inside('10', 'B7', 0.25, 1.6, BIG), inside('11', 'B8', 0.75, 1.6, SMALL),
];

const inOrder = (list) => list.map((s) => ({ order: Number(s.id), ...s })).sort((a, b) => a.order - b.order);
const STATIONS = { f16: inOrder(F16), f4: inOrder(F4), kaan: inOrder(KAAN) };

/** What the flight model's numbers for the clean aircraft already hold (src/aircraft/<id>/spec.js): a load takes its place.
 *  F-16: two AIM-9X at the wingtips, gone with any load; F-4: a pod in the left front well (0.001 of its CD0), gone when that well has a missile. */
const COUNTED = { f16: { mass: 170, drag: 0.018 }, f4: { mass: 0, drag: 0.049, when: (load) => load['4'] === 'aim7' } };
const counted = (aircraftId, load, what) => { const c = COUNTED[aircraftId]; return c && (!c.when || c.when(load)) ? c[what] : 0; };

/** Stores that are part of an aircraft's model: hang.js takes out those the load does not have. node: the mesh by its name; the box
 *  (../aircraft/cut-parts.js) finds the part in a mesh shared with others, also in the stand-in for afar, which has tanks and airframe
 *  in one. unless: the part goes when the station carries this store, not when it is without `store`. */
const TANK = (s) => ({ box: [[s > 0 ? 2.98 : -3.72, -1.4, -2.75], [s > 0 ? 3.72 : -2.98, -0.4, 3.45]], below: -0.7 });
export const BAKED = {
  f4: [
    { station: '1', store: 'tank370', nodes: ['stores', 'f4_lod'], cut: TANK(-1) },
    { station: '9', store: 'tank370', nodes: ['stores', 'f4_lod'], cut: TANK(1) },
    { station: '5', store: 'tank600', nodes: ['centre_tank'], cut: { box: null } },
    { station: '4', unless: 'aim7', nodes: ['pod'], cut: { box: null } },
  ],
};

const NONE = [];
export const stationsOf = (aircraftId) => STATIONS[aircraftId] ?? NONE;
export const stationOf = (aircraftId, id) => stationsOf(aircraftId).find((s) => s.id === id) ?? null;

/** The rack's arms an Mk 82 hangs on at this station (degrees from straight down, outward), or null: one store, no rack. */
const armsOf = (station, storeId) => (storeId === 'mk82' && station.ter ? station.ter : null);
/** How many of a store this station holds. */
export const countOf = (station, storeId) => armsOf(station, storeId)?.length ?? 1;

/** The models of one station with its store. Order: from the wing down. */
function hung(s, storeId) {
  const store = storeOf(storeId), out = [], side = s.side || 1;
  const put = (model, y, z, extra) => out.push({ model, x: s.x, y, z, roll: 0, station: s.id, ...extra });
  if (s.bay || !store || s.own === storeId) return out;
  const hooked = (y, z) => put(storeId, y - store.hookY + SINK, z - store.hookZ + (HEAVY.includes(storeId) ? s.long ?? 0 : 0));
  if (s.tip != null) {                                                  // beside the wingtip rail, its hangers towards the wing
    put(storeId, s.y, s.z, { x: s.x + side * (s.tip + store.hookY - SINK), roll: 90 * side });
  } else if (s.flank) {                                                 // the same at the side of a pylon, on a rail
    const d = s.flank * side, at = (m) => side * FLANK.pylon + d * (FLANK.half + m), roll = 90 * d;
    put('adapter', s.y, s.z, { x: at(FLANK.stand), roll, carrier: true });
    put('launcher', s.y, s.z, { x: at(FLANK.stand + RAIL), roll, carrier: true });
    put(storeId, s.y, s.z, { x: at(FLANK.stand + RAIL + store.hookY - SINK), roll });
  } else if (s.well) {
    put(storeId, s.y, s.z - store.hookZ);
  } else if (AIR.includes(storeId)) {
    put('adapter', s.y - ADAPTER, s.z, { carrier: true });
    put('launcher', s.y - ADAPTER - RAIL, s.z, { carrier: true });
    hooked(s.y - ADAPTER - RAIL, s.z + store.hookZ);
  } else {
    let foot = s.y;
    if (s.foot === undefined) { foot -= PYLON; put('pylon', foot, s.z, { carrier: true }); }
    const arms = armsOf(s, storeId);
    if (storeId === 'tank370') put(storeId, foot - TANK_R, s.z + (s.ahead ?? 0));
    else if (!arms) hooked(foot, s.z);
    else {
      put('ter', foot, s.z, { carrier: true });
      const r = TER.arm + store.hookY - SINK;
      for (const a of arms) put(storeId, foot - TER.foot - Math.cos(a * D) * r, s.z - store.hookZ, { x: s.x + side * Math.sin(a * D) * r, roll: a * side });
    }
  }
  return out;
}

const entries = (aircraftId, load) => stationsOf(aircraftId).filter((s) => load?.[s.id]).map((s) => [s, load[s.id]]);

/** Every model of a load and its place: hang.js draws them, tools/visual/stores-fit.mjs measures them. roll: degrees about the
 *  store's own axis as three.js turns about z (its hooks lean left for a plus). */
export const piecesOf = (aircraftId, load) => entries(aircraftId, load).flatMap(([s, id]) => hung(s, id));

/** What is wrong with a load: 'no such station', 'no such store', 'does not fit here' */
export function checkLoad(aircraftId, load) {
  const out = [];
  for (const [id, store] of Object.entries(load ?? {})) {
    if (!store) continue;
    const s = stationOf(aircraftId, id);
    if (!s) out.push({ station: id, store, problem: 'no such station' });
    else if (!storeOf(store)) out.push({ station: id, store, problem: 'no such store' });
    else if (!s.takes.includes(store)) out.push({ station: id, store, problem: 'does not fit here' });
  }
  return out;
}

const carriersOf = (s, id) => hung(s, id).filter((p) => p.carrier);
function sum(aircraftId, load, of) {
  let total = 0;
  for (const [s, id] of entries(aircraftId, load)) total += of(s, storeOf(id), countOf(s, id), carriersOf(s, id));
  return total;
}
const any = (aircraftId, load) => entries(aircraftId, load).length > 0;

/** kg of stores, racks, rails, pylons and empty tanks, less what the clean aircraft's own weight already holds. */
export const loadMass = (aircraftId, load) => (any(aircraftId, load) ? Math.max(0, sum(aircraftId, load, (s, e, n, c) => (e?.massKg ?? 0) * n + c.reduce((m, p) => m + storeOf(p.model).massKg, 0)) - counted(aircraftId, load, 'mass')) : 0);
/** kg of fuel in the drop tanks, full. */
export const loadFuel = (aircraftId, load) => sum(aircraftId, load, (s, e, n) => (e?.fuelKg ?? 0) * n);
/** m² of drag area; what is inside a bay adds none. */
export const loadDrag = (aircraftId, load) => (any(aircraftId, load) ? Math.max(0, sum(aircraftId, load, (s, e, n, c) => (s.bay ? 0 : (e?.dragArea ?? 0) * n + c.reduce((m, p) => m + storeOf(p.model).dragArea, 0))) - counted(aircraftId, load, 'drag')) : 0);
/** For the displays: what hangs where, left to right. */
export const loadList = (aircraftId, load) => entries(aircraftId, load).map(([s, id]) => ({ station: s.label, x: s.x, name: storeOf(id)?.name ?? id, count: countOf(s, id), bay: !!s.bay }));

/** The same on both wings: { 3: 'mk82' } → stations 3 and 7. */
function both(aircraftId, half, middle = {}) {
  const load = {}, all = stationsOf(aircraftId);
  for (const [id, store] of Object.entries(half)) {
    const s = all.find((k) => k.id === id), t = all.find((k) => k.side === -s.side && Math.abs(k.x + s.x) < 1e-6 && k.z === s.z);
    load[s.id] = store; load[t.id] = store;
  }
  return { ...load, ...middle };
}
const f16 = (half) => both('f16', half), f4 = (half, middle) => both('f4', half, middle), kaan = (half) => both('kaan', half);

/** Loads to choose from; name: the menu's text (Turkish, translated where it is shown). */
export const PRESETS = {
  f16: [
    { id: 'hava', name: 'Hava-hava', load: f16({ 1: 'aim120c', 2: 'aim9x', 3: 'aim120c' }) },
    { id: 'yerli', name: 'Gökdoğan ve Bozdoğan', load: f16({ 1: 'gokdogan', 2: 'bozdogan', 3: 'gokdogan', 4: 'tank370' }) },
    { id: 'mk82', name: 'Mk 82', load: f16({ 1: 'aim120c', 2: 'aim9x', 3: 'mk82', 4: 'tank370' }) },
    { id: 'gbu12', name: 'GBU-12', load: f16({ 1: 'aim120c', 2: 'aim9x', 3: 'gbu12', 4: 'tank370' }) },
    { id: 'hgk84', name: 'HGK-84', load: f16({ 1: 'aim120c', 2: 'aim9x', 3: 'hgk84', 4: 'tank370' }) },
    { id: 'kgk82', name: 'KGK-82', load: f16({ 1: 'aim120c', 2: 'aim9x', 3: 'kgk82', 4: 'tank370' }) },
    { id: 'som', name: 'SOM', load: f16({ 1: 'aim120c', 2: 'aim9x', 3: 'som', 4: 'tank370' }) },
  ],
  f4: [
    { id: 'hava', name: 'Hava-hava', load: f4({ 1: 'tank370', 21: 'aim9m', 22: 'aim9m', 3: 'aim7', 4: 'aim7' }, { 5: 'tank600' }) },
    { id: 'mk82', name: 'Mk 82', load: f4({ 1: 'tank370', 2: 'mk82' }, { 5: 'tank600' }) },
    { id: 'hgk84', name: 'HGK-84', load: f4({ 1: 'tank370', 2: 'hgk84' }, { 5: 'tank600' }) },
    { id: 'lgk82', name: 'LGK-82', load: f4({ 1: 'tank370', 2: 'lgk82' }, { 5: 'tank600' }) },
    { id: 'som', name: 'SOM', load: f4({ 1: 'tank370', 2: 'som' }, { 5: 'tank600' }) },
  ],
  kaan: [
    { id: 'ic', name: 'İç yuvalar', load: kaan({ 4: 'gokdogan', 5: 'gokdogan', 8: 'bozdogan', 9: 'bozdogan' }) },
    { id: 'hgk84', name: 'HGK-84', load: kaan({ 2: 'hgk84', 3: 'hgk84', 5: 'gokdogan', 8: 'bozdogan' }) },
    { id: 'kgk82', name: 'KGK-82', load: kaan({ 1: 'kgk82', 2: 'kgk82', 3: 'kgk82', 5: 'gokdogan', 8: 'bozdogan' }) },
    { id: 'som', name: 'SOM', load: kaan({ 3: 'som', 5: 'gokdogan', 8: 'bozdogan' }) },
  ],
};

export const presetOf = (aircraftId, id) => PRESETS[aircraftId]?.find((p) => p.id === id) ?? null;
