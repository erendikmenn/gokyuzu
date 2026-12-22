import { createAirshowRig } from '../airshow-rig.js';
import spec from './spec.js';

const asset = name => new URL(`../../../assets/aircraft/f35/${name}.glb`, import.meta.url).href;

export const model = {
  url: asset('f35'),
  lodUrl: asset('f35_lod'),
  cockpitUrl: asset('f35_cockpit'),
  displays: { screen_wide: 'airshow.wide' },
  thumbnail: 'renders/aircraft/f35/thumb.jpg',
};

const { length, span, height } = spec;
export function createRig(scene) {
  return createAirshowRig(scene, {
    id: spec.id,
    bounds: { length, span, height, radius: 8.22 },
    mainRadius: .393, noseRadius: .277,
    gear: { nose: 1.545, main: 1.744, noseDoor: 1.75, mainDoor: 1.85 },
    nozzle: { radius: .46, throat: .52, depth: .62 },
    // A force-sensing side stick: it only leans a little.
    stickTravel: [.15, .16],
    axes: {
      // The belly rises towards the nose, and the door hinges with it.
      gear_door_nose_L: [0, .075, -1], gear_door_nose_R: [0, -.075, 1],
      ctl_lef_L: [1, 0, -.54], ctl_lef_R: [1, 0, .54],
      ctl_aileron_L: [1, 0, .02], ctl_aileron_R: [1, 0, -.02],
      ctl_flaperon_L: [1, 0, .02], ctl_flaperon_R: [1, 0, -.02],
      ctl_rudder_L: [-.38, 1, .62], ctl_rudder_R: [.38, 1, .62],
    },
  });
}
