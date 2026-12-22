// Original KAAN display aircraft. Both GLBs use the same aircraft frame.
import { createAirshowRig } from '../airshow-rig.js';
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
    bounds: { length, span, height, radius: 12.44 },
    mainRadius: .455, noseRadius: .314,
    gear: { nose: 1.524, main: 1.815, noseDoor: 1.75, mainDoor: 1.85, wells: true },
    nozzle: { radius: .585, throat: .5, depth: .66 },
    axes: {
      ctl_lef_L: [1, 0, -1.03], ctl_lef_R: [1, 0, 1.03],
      ctl_rudder_L: [-.46, 1, .38], ctl_rudder_R: [.46, 1, .38],
    },
  });
}
