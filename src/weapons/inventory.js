// A flight owns the counts. The menu's load stays intact, including empty racks, launchers and tanks.
// A save adds :spent to a station only after a release. Never accept those suffixes from the menu or a link.
import { flightLoad, readLoad, writeLoad } from './carry.js';
import { countOf, piecesOf, stationsOf, storeOf } from './mounts.js';

// The internal gun has its own magazine. Only saved flights carry its spent count.
const MAGAZINE = 480;

export function inventory(aircraft, text, restoring = false, ammo = 'limited') {
  const spent = {};
  let gun = MAGAZINE;
  if (restoring && typeof text === 'string' && text.includes(':')) {
    if (text.length > 200) return null;
    const magazine = /,gun:([1-9][0-9]{0,2})$/.exec(text);
    if (magazine) {
      gun -= Number(magazine[1]);
      if (gun < 0 || gun % 3) return null;
      text = text.slice(0,magazine.index);
    }
    const parts = [], seen = new Set();
    for (const part of text.split(',')) {
      const m = /^(\d{1,2}):([a-z0-9]{2,12})(?::([1-3]))?$/.exec(part);
      if (!m || seen.has(m[1])) return null;
      seen.add(m[1]);
      if (m[3]) spent[m[1]] = Number(m[3]);
      parts.push(m[1] + ':' + m[2]);
    }
    text = parts.join(',');
  }
  const load = readLoad(aircraft, text);
  if (!load) return null;
  const full = flightLoad(aircraft, load), pieces = piecesOf(aircraft, load);
  const stations = stationsOf(aircraft).filter(s => load[s.id]);
  const slots = stations.map((s, i) => {
    const id = load[s.id], store = storeOf(id);
    const rounds = s.bay ? [{ model: id, station: s.id, x: s.x, y: s.y, z: s.z, pitch: 0, roll: 0, bay: true }]
      : pieces.filter(p => p.station === s.id && p.model === id);
    return { s, id, store, row: full.list[i], capacity: store.fuelKg ? 0 : countOf(s, id), rounds };
  });
  if (slots.some(a => (spent[a.s.id] || 0) > a.capacity)) return null;
  const types = [...new Set(slots.filter(a => a.capacity).map(a => a.id))];
  // Practice repeats a full salvo of each type. Keep its station rotation
  // separate from real expenditure, including in saved flights and the HUD.
  const unlimited = ammo === 'unlimited' && types.length > 0 && gun === MAGAZINE && !Object.keys(spent).length;
  const fired = unlimited ? {} : spent;
  const shots = a => fired[a.s.id] || 0;
  const used = a => spent[a.s.id] || 0;
  const remaining = id => slots.reduce((n, a) => n + (a.id === id ? a.capacity - used(a) : 0), 0);
  let selected, flight;
  const first = Math.max(0, types.indexOf(text));   // a named bomb / SOM preset starts on that store
  function choose(start) {
    selected = null;
    for (let i = 0; i < types.length; i++) {
      const id = types[(start + i) % types.length], count = remaining(id);
      if (count) { selected = { id, name: storeOf(id).name, count }; break; }
    }
    return selected;
  }
  function refresh() {
    let mass = full.mass, drag = full.drag;
    const list = [];
    for (const a of slots) {
      const n = used(a);
      mass -= n * a.store.massKg;
      if (!a.s.bay && !a.s.well) drag -= n * a.store.dragArea;
      if (n < a.row.count) list.push(n ? { ...a.row, count: a.row.count - n } : a.row);
    }
    flight = { mass, drag, fuel: full.fuel, list };
    if (unlimited) flight.unlimited = true;
    choose(selected ? types.indexOf(selected.id) : first);
  }
  refresh();
  return {
    aircraft, load, spent, armed: types.length > 0, unlimited,
    get text() { return writeLoad(load).split(',').map(part => {
      const n = spent[part.split(':')[0]];
      return n ? part + ':' + n : part;
    }).join(',') + (gun < MAGAZINE ? ',gun:' + (MAGAZINE-gun) : ''); },
    get gun() { return gun; },
    get canRearm() { return !selected || gun === 0; },
    findType(test) { return types.findIndex(id => remaining(id) && test(id)); },
    selectType(index) { if (index >= 0 && index < types.length) choose(index); },
    get lastType() {
      // Named presets can start in the middle of the station list.
      for (let i = 1; i <= types.length; i++) {
        const id = types[(first+types.length-i)%types.length];
        if (remaining(id)) return selected?.id === id;
      }
      return false;
    },
    fireGun() {
      if (!gun) return false;
      if (!unlimited) gun -= 3; // a single trigger pulse is a three-round burst
      return true;
    },
    get flight() { return flight; },
    get selected() { return selected; },
    get typesLeft() { return types.filter(remaining).length; },
    next() { return choose(selected ? types.indexOf(selected.id) + 1 : 0); },
    take() {
      if (!selected) return null;
      // Empty a pair from the outside in, one round per press, alternating the two wings.
      const ready = a => a.id === selected.id && shots(a) < a.capacity;
      const a = slots.filter(ready)
        .sort((a, b) => shots(a) - shots(b) || Math.abs(b.s.x) - Math.abs(a.s.x))[0];
      const round = a.rounds[shots(a)];
      fired[a.s.id] = shots(a) + 1;
      if (!unlimited) refresh();
      else if (!slots.some(ready)) {
        for (const slot of slots) if (slot.id === selected.id) delete fired[slot.s.id];
      }
      return round;
    },
    reset() {
      gun = MAGAZINE;
      for (const id in fired) delete fired[id];
      selected = null;
      refresh();
    },
  };
}
