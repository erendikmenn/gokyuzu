// Receiver side of a boom contact: where the receptacle sits on each jet of the
// game and the small detail drawn there while it refuels. Positions are in the
// aircraft model frame (metres, nose -Z, up +Y), on the skin of the shipped GLBs.
// Height and slope were read off the decoded meshes at x = 0; the F-16 and F-22
// stations are those of the receptacle already painted on their skins.
const PORTS = {
  f16: { port: [0, .795, -1.72], normal: [0, .993, .116] },
  f22: { port: [0, .65, -.22], normal: [0, 1, .005] },
  f35: { port: [0, 1.04, -.92], normal: [0, .998, .07] },
  kaan: { port: [0, 1.55, -3.0], normal: [0, .994, .1] },
};

/** null for aircraft without a boom receptacle (NF-5, airliners, helicopters). */
export function receiverFor(aircraftId) {
  const p = PORTS[aircraftId];
  if (!p) return null;
  return { kind: 'boom', port: [...p.port], normal: [...p.normal], openDoor() {} };
}
