// Derive the empty stand state from the existing dispatch. Loading restores
// its dry weight and fuel exactly, including the long-haul reserve.
export const BAG=20, BAGS=60;

// Compressed simulation seconds. Allow the first case to travel the belt
// even for a small manifest. Following cases share the same moving belt.
export const BAG_INTERVAL = .75;
export const transferSeconds=count=>count>0 ? 8+(count-1)*BAG_INTERVAL : 0;
export function gateLoad(spec,dispatch,unlimited) {
  const m=spec.mass;
  const fuel=dispatch?.fuel??m.fuelTypical;
  const zfw=(dispatch?.mass??m.typical)-fuel;
  const count=Math.max(0,Math.min(BAGS,Math.floor((zfw-m.empty)/BAG)));
  const initialFuel=unlimited?fuel:Math.min(fuel,.75*m.fuelTypical);
  return {fuel,zfw,count,shutDownAtGate,initial:{atStand:true,parkingBrake:true,fuel:initialFuel,mass:zfw-count*BAG+initialFuel}};
}

export function shutDownAtGate(view) {
  view.command('ground',{op:'engines',value:0});
  view.command('ground',{op:'starter',value:0});
}
