// Single, always present proxy for the forward lights. It lights scenery
// outside the field too. Keep the source under the flight deck at night:
// a shadowless wing-mounted spot would shine straight through the panel.
export function bindForwardLights(spot, fixedLanding = false) {
  const { angle, penumbra } = spot;
  const day = spot.target.position.clone().sub(spot.position);
  const lamps = spot.userData.forwardLights = { taxi: false, landing: false, steer: 0 };
  // Read the extended gear and wing sockets before the first animation.
  // Airport surfaces resolve them separately instead of using the proxy.
  const mount = name => {
    const socket = spot.parent.getObjectByName(name);
    return socket && spot.parent.worldToLocal(socket.getWorldPosition(day.clone()));
  };
  lamps.nose = mount('light_taxi');
  lamps.wing = mount('light_landing_R');
  return (v, legs = v.gear ?? 1) => {
    let root = spot.parent;
    while (root.parent) root = root.parent;
    const night = root.userData.nightK > 0;
    lamps.landing = !!v.lights?.landing && (fixedLanding || legs > .5);
    lamps.taxi = !!v.lights?.taxi && legs > .98;
    // The broad turn-off lights are fixed. Only part of the light follows
    // the tiller. The landing pair stays parallel to the fuselage.
    lamps.steer = lamps.taxi ? Math.max(-.32, Math.min(.32, (v.steer || 0) * .65)) : 0;
    const landing = lamps.landing;
    const yaw = landing ? 0 : lamps.steer;
    spot.angle = night ? (landing ? .215 : .34) : angle;
    spot.penumbra = night ? .68 : penumbra;
    spot.decay = night ? 2 : 1.6;
    spot.intensity = landing ? (night ? 30000 : 380) : (night && lamps.taxi ? 6000 : 0);
    const aim = spot.target.position;
    if (night) aim.set(60 * yaw, landing ? -4.2 : -5.4, -60);
    else aim.copy(day);
    aim.add(spot.position);
  };
}
