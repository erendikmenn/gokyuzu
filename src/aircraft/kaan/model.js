// Original KAAN display aircraft. Both GLBs use the same aircraft frame.
import { createAirshowRig } from '../airshow-rig.js';
import { NIGHT } from './night.js';
import spec from './spec.js';

const asset = name => new URL(`../../../assets/aircraft/kaan/${name}.glb`, import.meta.url).href;

export const model = {
  url: asset('kaan'),
  lodUrl: asset('kaan_lod'),
  cockpitUrl: asset('kaan_cockpit'),
  displays: { screen_wide: 'airshow.wide', screen_hud: 'airshow.hud' },
  thumbnail: 'renders/aircraft/kaan/thumb.jpg',
};

const { length, span, height } = spec;
export function createRig(scene) {
  // Chase and wing cameras see the markings at a grazing angle. Set filtering
  // before the first upload, leaving phone atlases and the 1K stand-in alone.
  scene?.traverse(({ material }) => {
    const map = material?.name === 'skin' && material.map;
    if (map?.image?.width >= 2048) {
      map.anisotropy = Math.max(map.anisotropy, map.image.width >= 4096 ? 4 : 2);
    }
  });
  return createAirshowRig(scene, {
    id: spec.id,
    bounds: { length, span, height, radius: 12 },
    mainRadius: .408, noseRadius: .304,
    night: NIGHT,
    gear: { nose: 1.52, main: 1.75, noseDoor: 1.75, mainDoor: 1.85, shut: true },
    // Exit radius .39 m at full dry thrust, .52 m with afterburner (estimate from the F110 family).
    nozzle: { radius: .522, open: .135, flap: .769, throat: .418, depth: .589 },
    axes: {
      ctl_lef_L: [1, 0, -.856], ctl_lef_R: [1, 0, .856],
      ctl_flaperon_L: [1, 0, .203], ctl_flaperon_R: [1, 0, -.203],
      ctl_aileron_L: [1, 0, .18], ctl_aileron_R: [1, 0, -.18],
      ctl_rudder_L: [-.449, 1, .41], ctl_rudder_R: [.449, 1, .41],
    },
  });
}
