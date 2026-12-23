// Scenery, routes and landings (format: src/missions/tr/catalog.js).
import { FT } from '../util.js';
import { from } from './geo.js';

/** Bridges flown under: centre of the main span and deck heading as in data/tr/bridges.json, half the tower spacing, the
 *  lowest underside between the towers (used when the landmark's own collision is not loaded). */
export const BRIDGES = {
  canakkale1915: { name: '1915 Çanakkale Köprüsü', x: -196832, z: 77941, axis: 123.53, half: 1011, clear: 63 },
};
const b = BRIDGES.canakkale1915;

export const MISSIONS = [
  {
    id: 'tr-1915-kopru', title: '1915 Köprüsü\'nün altından geç', aircraft: 'f16', minutes: 2, level: 1, teaches: 'Alçak irtifada düz uçuş',
    brief: 'Köprü {dist} km önünde. Ayakların arası 2.023 m: Cumhuriyet\'in 100. yılının simgesi. Ortadan, denizden 30–45 m yukarıdan geç.',
    goal: 'Tabliyenin altından geç, sonra 1.500 ft\'e tırman.',
    params: { south: true, dist: 6000, alt: 130, kt: 300 },
    build: (p) => {
      const hdg = b.axis + (p.south ? 90 : -90), s = from(b, hdg + 180, p.dist);
      return {
        start: { x: s.x, z: s.z, hdg, alt: p.alt, kt: p.kt },
        objectives: [
          { type: 'bridge', bridge: 'canakkale1915', label: 'Köprünün altından geç' },
          { type: 'altitude', min: 1500 * FT, label: '1.500 ft\'e tırman' },
        ],
        limit: 150, manual: true,
        score: { base: 1000, par: 90, perSec: 10 },
        stars: [1000, 1700, 2100],
      };
    },
    daily: (r) => ({ south: r() < 0.5, dist: 5500 + Math.round(r() * 1500), alt: 110 + Math.round(r() * 60), kt: 280 + Math.round(r() * 60) }),
    dailyNote: (p) => (p.south ? 'Marmara\'dan Ege\'ye doğru' : 'Ege\'den Marmara\'ya doğru'),
  },
];
