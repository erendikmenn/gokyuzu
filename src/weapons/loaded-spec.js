// An aircraft with stores under its wings, for the flight model: heavier, draggier and with the fuel of its drop tanks. The
// model itself (src/flight/fixedwing.js, rust/gokyuzu-fdm) knows nothing of stores: it gets a copy of the aircraft's data
// (src/aircraft/<id>/spec.js) with these numbers in it. Pure, runs in Node and in the worker (src/sim/worker.js).
//
//   loadedSpec(spec, { mass, drag, fuel }) → a copy; the spec itself when there is nothing to carry
//
// A load may also bring `list`, what hangs where, for the displays; it changes nothing in the flight.
// mass: kg of stores, pylons and racks, empty tanks; drag: their drag area (m², CD × area at low speed); fuel: kg in the tanks.
// The stores' drag rises through the speed of sound in the same proportion as the aircraft's own zero-lift drag: an estimate,
// no open source gives a curve per store. Their weight is taken at the centre of gravity, and what they add to the inertia
// is what the model's own scaling with mass gives; a load on one wing only does not roll the aircraft.

export function loadedSpec(spec, load) {
  const mass = Math.max(0, load?.mass || 0), drag = Math.max(0, load?.drag || 0), fuel = Math.max(0, load?.fuel || 0);
  if (!spec || !(mass + drag + fuel > 0)) return spec;
  const m = spec.mass, aero = { ...spec.aero };
  const dCD = drag / spec.wingArea;
  if (aero.CD0Mach) {
    const { x, y } = aero.CD0Mach;
    aero.CD0Mach = { x, y: y.map((cd) => cd * (1 + dCD / y[0])) };
  } else aero.CD0 += dCD;
  return {
    ...spec, aero, load,   // (as asked for: the worker makes the same data from it; the cockpit's stores page reads its list)
    mass: { ...m, empty: m.empty + mass, typical: m.typical + mass + fuel, fuelCapacity: m.fuelCapacity + fuel, fuelTypical: m.fuelTypical + fuel,
      ...(m.mzfw ? { mzfw: m.mzfw + mass } : {}) },
    // (both are "at which mass do the numbers hold": they stay at the clean aircraft's, so speeds and inertia grow with the load)
    inertia: { ...spec.inertia, mass: spec.inertia.mass ?? m.typical },
    vSpeedMass: spec.vSpeedMass ?? m.typical,
  };
}
