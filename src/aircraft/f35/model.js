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
    nozzle: { radius: .51, throat: .58, depth: .72 },
    axes: {
      // The belly rises towards the nose, and the door hinges with it.
      gear_door_nose_L: [0, .134, -1], gear_door_nose_R: [0, -.134, 1],
      ctl_lef_L: [1, 0, -.73], ctl_lef_R: [1, 0, .73],
      ctl_aileron_L: [1, 0, -.15], ctl_aileron_R: [1, 0, .15],
      ctl_flaperon_L: [1, 0, -.15], ctl_flaperon_R: [1, 0, .15],
      ctl_rudder_L: [-.46, 1, .55], ctl_rudder_R: [.46, 1, .55],
    },
  });
}
