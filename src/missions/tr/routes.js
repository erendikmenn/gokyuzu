// Scenery, routes and landings (format: src/missions/tr/catalog.js).
import { FT } from '../util.js';
import { end, from, groundKm, onFinal, SUMMITS } from './geo.js';

/** Bridges flown under: centre of the main span and deck heading as in data/tr/bridges.json, half the tower spacing, the
 *  lowest underside between the towers (used when the landmark's own collision is not loaded). */
export const BRIDGES = {
  canakkale1915: { name: '1915 Çanakkale Köprüsü', x: -196832, z: 77941, axis: 123.53, half: 1011, clear: 63 },
};
const b = BRIDGES.canakkale1915;
const { agri, nemrut } = SUMMITS;

/** Rings over the Göreme valleys and along the Kızılırmak: [x, z, y, name]. Each stands clear of the ground by more than its
 *  own radius (tests/missions-tr-rota.test.mjs). */
const KAPADOKYA = [
  [513894, 238775, 1640, 'Uçhisar Kalesi'], [515781, 237113, 1480, 'Göreme'], [516344, 233547, 1380, 'Çavuşin'],
  [516671, 228982, 1300, 'Avanos'], [507300, 229300, 1330, 'Kızılırmak'],
];
const RING = 160;

/** The Çakıt valley from Pozantı down to the Çukurova: gates [x, z, y, grid heading of the frame]. Every turn from leg to leg
 *  fits a 3 km radius that starts before the gate (340 kt, 45° of bank); the ground stays 55 m under every frame and 50 m
 *  under the straight way between them, 400 m to both sides (tests/missions-tr-rota.test.mjs). */
const TOROS = [
  [535336, 378574, 1050, 180], [535045, 381644, 1340, 186], [535637, 383874, 1230, 150], [538092, 385690, 1110, 118],
  [540185, 387008, 1080, 127], [541774, 388435, 1040, 132], [544128, 390501, 750, 138], [545600, 392750, 560, 147],
];
const GATE = { hw: 260, hh: 120 };
const torosGates = (up) => (up ? TOROS.slice().reverse() : TOROS).map(([x, z, y, h]) => { const f = from({ x, z }, h + (up ? 0 : 180), 1000); return { x, z, y, ...GATE, from: [f.x, f.z] }; });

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
  {
    id: 'tr-agri', title: 'Ağrı Dağı\'nın zirvesi', aircraft: 'kaan', minutes: 4, level: 1, teaches: 'Art yakıcıyla kalkış ve tırmanış',
    brief: 'Türkiye\'nin en yüksek dağı, 5.137 m. Iğdır\'dan kalk: zirve {km} km ötede, güneydoğuda. Art yakıcıyla tırman ve zirvenin hemen üstündeki halkadan geç.',
    goal: 'Ağrı Dağı\'nın zirvesindeki halkadan geç.',
    params: { rw: '12' },
    build: (p) => ({
      start: { runway: `LTCT ${p.rw}` },
      text: { km: groundKm(end(`LTCT ${p.rw}`), agri) },
      objectives: [{ type: 'gates', shape: 'ring', tol: 30, gates: [{ x: agri.x, z: agri.z, y: agri.y + 330, r: 250, name: 'Ağrı Dağı', from: [end('LTCT 12').x, end('LTCT 12').z] }], label: 'Zirvedeki halkadan geç' }],
      limit: p.rw === '12' ? 480 : 600, manual: true,
      score: { base: 1000, par: p.rw === '12' ? 300 : 380, perSec: 10 },
      stars: [1000, 1500, 1900],
    }),
    daily: (r) => ({ rw: r() < 0.6 ? '12' : '30' }),
    dailyNote: (p) => (p.rw === '12' ? 'Pist 12: burnun dağa dönük' : 'Pist 30: kalkıştan sonra dağa dön'),
  },
  {
    id: 'tr-nemrut', title: 'Nemrut\'ta gün doğumu', aircraft: 'f16', minutes: 5, level: 1, teaches: 'Dağ çevresinde sabit yarıçaplı tur',
    brief: 'Kommagene Kralı I. Antiokhos\'un tümülüsü ve dev heykelleri Nemrut\'un zirvesinde. Adıyaman\'dan güneş doğarken kalk, {km} km ötedeki zirveye tırman ve çevresinde {yon} bir tam tur at: zirveden 1–5 km uzakta, 7.500–12.000 ft arasında.',
    goal: 'Nemrut\'un zirvesi çevresinde 360° tur.',
    params: { dir: 'left', az: 62 },
    build: (p) => {
      const s = end('LTCP 04');
      return {
        start: { runway: 'LTCP 04' },
        text: { km: groundKm(s, nemrut), yon: p.dir === 'left' ? 'sola' : 'sağa' },
        sun: { el: 3, az: p.az }, sky: 'Gün doğumu',
        objectives: [{ type: 'orbit', shape: 'ring', x: nemrut.x, z: nemrut.z, rmin: 1000, rmax: 5000, rIdeal: 2800, ymin: 7500 * FT, ymax: 12000 * FT, dir: p.dir, grace: 15, near: 'zirveye yaklaş', label: `Zirvenin çevresinde tur (${p.dir === 'left' ? 'sola' : 'sağa'})` }],
        route: [{ x: nemrut.x + (p.dir === 'left' ? 2800 : -2800) * 0.8, z: nemrut.z + (p.dir === 'left' ? 2800 : -2800) * 0.6, alt: 9500 * FT }], routeKt: 350,
        limit: 600,
        score: { base: 1000, par: 360, perSec: 3 },
        stars: [1000, 1550, 1800],
      };
    },
    // (sunrise over the summit from midsummer to the equinox: 59° … 90° true, less the grid's 7° there)
    daily: (r) => ({ dir: r() < 0.5 ? 'left' : 'right', az: [52, 62, 82][Math.floor(r() * 3)] }),
    dailyNote: (p) => `${p.dir === 'left' ? 'Sola' : 'Sağa'} tur · ${{ 52: 'haziran', 62: 'ağustos', 82: 'eylül' }[p.az]} güneşi`,
  },
  {
    id: 'tr-kapadokya', title: 'Kapadokya', aircraft: 'nf5', minutes: 5, level: 2, teaches: 'Halkalardan yaklaşmaya geçiş ve iniş',
    brief: 'Peribacalarının üstünde sabah uçuşu: Uçhisar Kalesi, Göreme, Çavuşin ve Avanos\'un üstündeki halkalardan geç, sonra Kızılırmak boyunca batıya dön ve Kapadokya Havalimanı\'na in.',
    goal: 'Beş halkadan geç, 29 pistine in.',
    params: { az: 100, el: 14 },
    build: (p) => {
      const f = onFinal('LTAZ 29', 9000);
      return {
        start: { x: 510900, z: 241400, hdg: 48.7, alt: 1720, kt: 320 },
        sun: { el: p.el, az: p.az }, sky: p.az < 180 ? 'Sabah' : 'Akşamüstü',
        objectives: [
          { type: 'gates', shape: 'ring', tol: 20, gates: KAPADOKYA.map(([x, z, y, name]) => ({ x, z, y, name, r: RING })), label: 'Beş halkadan geç' },
          { type: 'land', runways: ['LTAZ 29'], minStars: 1, target: 'LTAZ 29', label: '29 pistine in' },
        ],
        route: [...KAPADOKYA.map(([x, z, y]) => ({ x, z, alt: y })), { x: f.x, z: f.z, alt: f.y }], routeKt: 320,
        limit: 600,
        score: { base: 500, gate: 100, gateAcc: 100, landing: 15 },
        stars: 'landing',
      };
    },
    daily: (r) => (r() < 0.5 ? { az: 95 + Math.round(r() * 20), el: 11 + Math.round(r() * 8) } : { az: 248 + Math.round(r() * 14), el: 10 + Math.round(r() * 6) }),
    dailyNote: (p) => (p.az < 180 ? 'Sabah güneşi' : 'Akşam güneşi'),
  },
  {
    id: 'tr-toros', title: 'Toros geçidi', aircraft: 'f4', minutes: 3, level: 2, teaches: 'Vadi içinde alçak uçuş',
    brief: '{yon} Dağların arasında kal, geniş kapılardan geç: vadi kıvrılıyor, dönüşe erken başla ve 350 kt civarında uç.',
    goal: 'Sekiz kapıdan sırayla geç.',
    params: { up: false, kt: 340 },
    build: (p) => ({
      start: p.up ? { x: 547400, z: 395500, hdg: 327, alt: 720, kt: p.kt } : { x: 535228, z: 375876, hdg: 178, alt: 1130, kt: p.kt },
      text: { yon: p.up ? 'Çukurova\'dan Pozantı\'ya: Çakıt Vadisi Toroslar\'ı boydan boya yarıyor.' : 'Pozantı\'dan Çukurova\'ya: Çakıt Vadisi Toroslar\'ı boydan boya yarıyor.' },
      objectives: [{ type: 'gates', shape: 'frame', tol: 30, gates: torosGates(p.up), label: 'Sekiz kapıdan geç' }],
      limit: 300, manual: true,
      score: { base: 1000, gate: 100, gateAcc: 100, par: 180, perSec: 10 },
      stars: [1000, 2400, 2950],
    }),
    daily: (r) => ({ up: r() < 0.5, kt: 320 + Math.round(r() * 6) * 10 }),
    dailyNote: (p) => (p.up ? 'Çukurova\'dan kuzeye, yukarı' : 'Pozantı\'dan güneye, aşağı'),
  },
];
