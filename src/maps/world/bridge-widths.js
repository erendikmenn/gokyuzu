// Fallback widths in metres include the edges of the slab. The transport
// class alone never indicates a crossing.
export const widths=new Map(Object.entries({
  motorway:14, trunk:12, primary:11, secondary:9.5, tertiary:8, minor:7,
  busway:7, bus_guideway:5, raceway:9, service:4.8, track:3.8,
  rail:4.8, transit:4, path:2.7, bridge:8,
}));
/** One lane up to a bridge or down from it, whatever the class of its road. */
export const ramp=5.8;
