// An aircraft with stores under its wings, for the flight model: heavier, draggier and with the fuel of its drop tanks. The
// flight models start with a copy of the aircraft's data (src/aircraft/<id>/spec.js) and receive live changes
// through the stores command. Runs in Node and in the worker (src/sim/worker.js).
//
//   loadedSpec(spec, { mass, drag, fuel }) → a copy; the spec itself when there is nothing to carry
//
// A load may also bring `list`, what hangs where, for the displays; it changes nothing in the flight.
// mass: kg of stores, pylons and racks, empty tanks; drag: their drag area (m², CD × area at low speed); fuel: kg in the tanks.
// Through the speed of sound the stores' drag rises more than the aircraft's own zero-lift drag does: a tank or bomb on its pylon
// is no area-ruled body and disturbs the wing beside it. By how much (RISE) is fitted to the F-4E's published top Mach with
// tanks (docs/aircraft/f4-veri.md, section 4) and used for every aircraft: no open source gives a curve per store. Their weight is taken at the centre of gravity, and what they add to the inertia
// is what the model's own scaling with mass gives; a load on one wing only does not roll the aircraft.

const RISE = { from: 0.8, to: 1.1, by: 2.0 };
const rise = (mach) => 1 + (RISE.by - 1) * Math.max(0, Math.min(1, (mach - RISE.from) / (RISE.to - RISE.from)));

// Only the per-flight copy is mutable. Rebuild from its clean airframe, never from the last adjusted drag curve.
const clean = new WeakMap();
export function loadedSpec(spec, load) {
  // The F-16 spec already counts its two tip missiles. Once they leave, the net change can be negative.
  const mass = load?.mass || 0, drag = load?.drag || 0, fuel = Math.max(0, load?.fuel || 0);
  if (!spec || !(mass || drag || fuel || load?.list)) return spec;
  const m = spec.mass, aero = { ...spec.aero };
  const dCD = drag / spec.wingArea;
  if (aero.CD0Mach) {
    const { x, y } = aero.CD0Mach;
    aero.CD0Mach = { x, y: y.map((cd, i) => cd + cd / y[0] * dCD * rise(x[i])) };
  } else aero.CD0 += dCD;
  const copy = {
    ...spec, aero, load,   // (as asked for: the worker makes the same data from it; the cockpit's stores page reads its list)
    mass: { ...m, empty: m.empty + mass, typical: m.typical + mass + fuel, fuelCapacity: m.fuelCapacity + fuel, fuelTypical: m.fuelTypical + fuel,
      ...(m.mzfw ? { mzfw: m.mzfw + mass } : {}) },
    // (both are "at which mass do the numbers hold": they stay at the clean aircraft's, so speeds and inertia grow with the load)
    inertia: { ...spec.inertia, mass: spec.inertia.mass ?? m.typical },
    vSpeedMass: spec.vSpeedMass ?? m.typical,
  };
  clean.set(copy, spec);
  return copy;
}

export const airframe = spec => clean.get(spec) ?? spec;

// Both flight models check the current simulation step, even when the HUD
// still shows the previous worker snapshot.
export function canReplaceLoad(model) {
  return model.onGround && !model.ditched && !model.crashed && model.groundSpeed <= 1;
}

/** Apply to the same spec object read by the instruments and createAero. Only a ground replacement can swap tanks. */
export function changeLoad(spec, load, apply, rearm = false) {
  const base = clean.get(spec);
  if (!base || !Array.isArray(load?.list) || !(load.fuel >= 0) || !Number.isFinite(load.fuel) ||
      (!rearm && load.fuel !== spec.load.fuel) || !Number.isFinite(load.mass + load.drag)) return false;
  const next = loadedSpec(base, load);
  const curve = next.aero.CD0Mach?.y;
  if (!(next.mass.empty > 0) || !curve?.every(cd => cd > 0 && Number.isFinite(cd))) return false;
  if (apply && !apply(next.mass.empty - spec.mass.empty, curve, next.mass.fuelCapacity - spec.mass.fuelCapacity)) return false;
  Object.assign(spec.mass, next.mass);
  Object.assign(spec.aero, next.aero);
  spec.load = load;
  return true;
}
