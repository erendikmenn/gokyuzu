// A trial owns only the local exercise. The model owns trim, gear, contact,
// flare, autobrake and motion. Never feed chart time or chart height to it.
import { Vector3 } from 'three';
import { approachGeometry, runwayEnds } from '../../flight/fixedwing-autopilot.js';
import { $t } from '../../i18n/index.js';
import { crashText } from '../../i18n/crash.js';

export function createTrial(strip, flight, contacts, final) {
  const { world, heading, elevation, length } = strip;
  const approach = runwayEnds(world.runways)[0];
  const start = { ...strip.at(final ? -1800 : 55), heading };
  if (final) start.altitude = approachGeometry(approach, start.x, start.z).gsAlt;
  const wheel = new Vector3();
  let result, touchdown, liftoff;

  flight.on('touchdown', event => {
    const { x, z } = flight.position;
    touchdown = { ...event, offsetM: Math.abs(strip.offset(x, z)), stationM: strip.station(x, z) };
  });
  flight.on('takeoff', event => { liftoff = event; });

  function reset() {
    result = touchdown = liftoff = null;
    flight.reset(start, world, { approach: final });
    if (final) flight.command('autopilot');
  }

  function offStrip() {
    if (touchdown && !touchdown.onRunway) return true;
    if (!flight.onGround) return false;
    const { gearCompression } = flight.getVisualState();
    for (let i = 0; i < contacts.length; i++) {
      if (gearCompression[i] <= 0) continue;
      wheel.copy(contacts[i].position).applyQuaternion(flight.quaternion).add(flight.position);
      if (!world.isOnRunway(wheel.x, wheel.z)) return true;
    }
    return false;
  }

  function step(dt, input) {
    if (result) return;
    flight.step(dt, input, world);
    const { x, y, z } = flight.position, along = strip.station(x, z);
    if (flight.crashed) result = crashText(flight.crashReason) || $t('Kaza');
    else if (offStrip()) result = $t('Pist dışına çıktın');
    else if ((!strip.inside(x, z) && y <= elevation + flight.gearHeight) ||
        Math.abs(strip.offset(x, z)) > 450 || along < -2100 || along > length + 300) {
      result = $t('Yerel deneme alanı bitti');
    } else if (!final && liftoff && !flight.onGround && y >= elevation + 35) {
      result = $t('Kalkış tamamlandı');
    } else if (final && touchdown && flight.onGround && flight.groundSpeed < .25) {
      result = $t('İniş tamamlandı');
    }
  }

  reset();
  return { reset, step, get result() { return result; }, get touchdown() { return touchdown; },
    get liftoff() { return liftoff; } };
}
