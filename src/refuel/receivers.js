// Receiver side of a boom contact: where the receptacle sits on each jet of the
// game and the small detail drawn there while it refuels. Positions are in the
// aircraft model frame (metres, nose -Z, up +Y), on the skin of the shipped GLBs.
const PORTS = {
  f16: { port: [0, .86, .35], normal: [0, .98, -.17] },
  f22: { port: [0, 1.05, -1.6], normal: [0, 1, 0] },
  f35: { port: [0, 1.1, -.6], normal: [0, 1, 0] },
  kaan: { port: [0, 1.2, -3.4], normal: [0, 1, 0] },
};

/** null for aircraft without a boom receptacle (NF-5, airliners, helicopters). */
export function receiverFor(aircraftId) {
  const p = PORTS[aircraftId];
  if (!p) return null;
  return { kind: 'boom', port: [...p.port], normal: [...p.normal], openDoor() {} };
}
