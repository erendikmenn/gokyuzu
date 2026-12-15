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
  return createAirshowRig(scene, {
    id: spec.id,
    bounds: { length, span, height, radius: 12.44 },
    mainRadius: .455, noseRadius: .314, plumeRadius: .635,
    axes: {
      ctl_lef_L: [1, 0, -1.03], ctl_lef_R: [1, 0, 1.03],
      ctl_rudder_L: [-.46, 1, .38], ctl_rudder_R: [.46, 1, .38],
    },
  });
}
