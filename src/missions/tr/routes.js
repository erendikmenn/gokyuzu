// Scenery, routes and landings (format: src/missions/tr/catalog.js).
import { FT, hashString } from '../util.js';
import { end, from, groundKm, onFinal, SUMMITS } from './geo.js';
import { $t } from '../../i18n/index.js';

/** Bridges flown under: centre of the main span and deck heading as in data/tr/bridges.json, half the tower spacing, the
 *  lowest underside between the towers (used when the landmark's own collision is not loaded). */
export const BRIDGES = {
  canakkale1915: { name: $t('1915 Çanakkale Köprüsü'), x: -196832, z: 77941, axis: 123.53, half: 1011, clear: 63 },
};
const b = BRIDGES.canakkale1915;
const { agri, nemrut } = SUMMITS;

/** Rings over the Göreme valleys and along the Kızılırmak: [x, z, y, name]. Each stands clear of the ground by more than its
 *  own radius, and the straight way from ring to ring passes 100 m clear of the 46 balloons of Göreme (data/tr/city-scenes.json;
 *  they have no collision, one would fly through them): tests/missions-tr-rota.test.mjs. */
const KAPADOKYA = [
  [513894, 238775, 1660, $t('Uçhisar Kalesi')], [515781, 237113, 1620, 'Göreme'], [516344, 233547, 1500, 'Çavuşin'],
  [516671, 228982, 1400, 'Avanos'], [507300, 229300, 1430, $t('Kızılırmak'), 300],   // (a wide one: it comes out of a long turn)
];
const RING = 200;   // (and 120 m beside it still counts: the second ring comes 16 s after the first)

/** The Çakıt valley from Pozantı down to the Çukurova: gates [x, z, y, grid heading of the frame]. Every turn from leg to leg
 *  fits a 3 km radius that starts before the gate (340 kt, 45° of bank); the ground stays 55 m under every frame and 50 m
 *  under the straight way between them, 400 m to both sides (tests/missions-tr-rota.test.mjs). */
const TOROS = [
  [535336, 378574, 1050, 180], [535045, 381644, 1340, 186], [535637, 383874, 1230, 150], [538092, 385690, 1110, 118],
  [540185, 387008, 1080, 127], [541774, 388435, 1040, 132], [544128, 390501, 750, 138], [545600, 392750, 560, 147],
];
const GATE = { hw: 260, hh: 120 };
const torosGates = (up) => (up ? TOROS.slice().reverse() : TOROS).map(([x, z, y, h]) => { const f = from({ x, z }, h + (up ? 0 : 180), 1000); return { x, z, y, ...GATE, from: [f.x, f.z] }; });

/** Nemrut's east terrace (data/tr/city-scenes.json "Nemrut Dağı tümülüsü ve heykeller"): five gods who look to 72° by the grid. One
 *  comes from IN, the way round from Adıyaman with the sun behind the shoulder, and passes them on the left: the second ring stands
 *  350 m before them and 90 m to the side, 115 m over the summit (the ground: tests/missions-tr-rota.test.mjs). The first, a wide one,
 *  is where the turn begins: 5 km of radius (the assisted flight banks 35° at most, 330 kt), then 3 km straight. */
const IN = 105;
const TERRACE = (() => {
  const c = from(from({ x: 866914.5, z: 274137.8 }, IN, 350), IN - 90, 90), y = 2290, f = from(c, IN, 3000), m = from(f, IN + 90, 5000), g = from(m, 140, 5000), o = from(g, 230, 1000);
  return { rings: [{ ...g, y: y - 90, r: 350, from: [o.x, o.z], say: $t('Şimdi sola, zirveye dön') }, { ...c, y, r: 100, from: [f.x, f.z] }], way: [g, from(m, 80, 5000), f, c].map((q, i) => ({ ...q, alt: i ? y : y - 90 })) };
})();

/** Wind across runway end `name`: from 80° off the landing course on side −1 (left) / +1 (right), so a little of it comes from
 *  ahead and never from behind; it blows `gust` kt harder at times. */
const across = (name, side, kt, gust) => ({
  windFromDeg: (Math.round(end(name).course * 180 / Math.PI + side * 80) + 360) % 360, windKt: kt, gustKt: kt + gust, turbulence: 0.2, seed: hashString(`${name}-${side}-${kt}`),
});

export const MISSIONS = [
  {
    id: 'tr-1915-kopru', title: $t('1915 Köprüsü\'nün altından geç'), short: $t('1915 Köprüsü'), aircraft: 'f16', minutes: 2, level: 1, teaches: $t('Alçak irtifada düz uçuş'),
    brief: $t('Köprü {dist} km önünde. Kulelerin arası 2.023 m: Cumhuriyet\'in 100. yılının simgesi. Ortadan, denizden 110–140 ft yukarıdan geç.'),
    goal: $t('Tabliyenin altından geç, sonra 1.500 ft\'e tırman.'),
    params: { south: true, dist: 6000, alt: 130, kt: 300 },
    build: (p) => {
      const hdg = b.axis + (p.south ? 90 : -90), s = from(b, hdg + 180, p.dist);
      return {
        start: { x: s.x, z: s.z, hdg, alt: p.alt, kt: p.kt },
        objectives: [
          // (two frames over the water, 3 and 1.5 km before the deck: whoever misses one flies on, only the points are gone, as far out as the towers)
          { type: 'gates', shape: 'frame', tol: 950, gates: [3000, 1500].map((d) => { const q = from(b, hdg + 180, d); return { x: q.x, z: q.z, y: 38, hw: 60, hh: 22 }; }), label: $t('Alçal, iki kapıdan geç') },
          { type: 'bridge', bridge: 'canakkale1915', label: $t('Köprünün altından geç') },
          { type: 'altitude', min: 1500 * FT, label: $t('1.500 ft\'e tırman') },
        ],
        systems: ['sound'], sounds: [],
        limit: 150, manual: true,
        score: { base: 1000, gate: 0, gateAcc: 400 },
        stars: [1000, 2150, 2400],
      };
    },
    daily: (r) => ({ south: r() < 0.5, dist: 5500 + Math.round(r() * 1500), alt: 110 + Math.round(r() * 60), kt: 280 + Math.round(r() * 60) }),
    dailyNote: (p) => (p.south ? $t('Marmara\'dan Ege\'ye doğru') : $t('Ege\'den Marmara\'ya doğru')),
  },
  {
    id: 'tr-agri', title: $t('Ağrı Dağı\'nın zirvesi'), aircraft: 'kaan', minutes: 4, level: 1, teaches: $t('Art yakıcıyla kalkış ve tırmanış'),
    brief: $t('Türkiye\'nin en yüksek dağı, 5.137 m. Iğdır\'dan kalk: zirve {km} km ötede, güneydoğuda. Art yakıcıyla tırman ve zirvenin hemen üstündeki halkadan geç.'),
    goal: $t('Ağrı Dağı\'nın zirvesindeki halkadan geç.'),
    params: { rw: '12' },
    build: (p) => ({
      start: { runway: `LTCT ${p.rw}` },
      text: { km: groundKm(end(`LTCT ${p.rw}`), agri) },
      objectives: [{ type: 'gates', shape: 'ring', tol: 30, gates: [{ x: agri.x, z: agri.z, y: agri.y + 330, r: 250, name: $t('Ağrı Dağı'), from: [end('LTCT 12').x, end('LTCT 12').z] }], label: $t('Zirvedeki halkadan geç') }],
      systems: ['border', 'sound'], sounds: [],
      limit: p.rw === '12' ? 480 : 600, manual: true,
      score: { base: 1000, gateAcc: 800, par: p.rw === '12' ? 270 : 300, perSec: 7 },   // (next to nothing for the clock without the afterburner, 250 to 500 with it: that is what is learnt here)
      stars: [1000, 1800, 2100],
    }),
    daily: (r) => ({ rw: r() < 0.6 ? '12' : '30' }),
    dailyNote: (p) => (p.rw === '12' ? $t('Pist 12: burnun dağa dönük') : $t('Pist 30: kalkıştan sonra sola, dağa dön')),
  },
  {
    id: 'tr-nemrut', title: $t('Nemrut\'ta gün doğumu'), short: 'Nemrut', aircraft: 'f16', minutes: 8, level: 1, teaches: $t('Alçak geçiş ve dağ çevresinde sabit yarıçaplı tur'),
    brief: $t('Kommagene Kralı I. Antiokhos\'un tümülüsü ve dev heykelleri kuzeydoğuda, Nemrut\'un zirvesinde. Doğu terasına güneşi arkana alıp yaklaş: halkada heykeller solunda. Sonra {yon} yarım tur at: 6,5 km uzakta, 9.500 ft\'te, 250 kt ile.'),
    goal: $t('Heykellerin önünden geç, zirvenin çevresinde yarım tur at.'),
    params: { dir: 'left', az: 62 },
    build: (p) => {
      const s = end('LTCP 04'), { rings, way } = TERRACE, sg = p.dir === 'left' ? -1 : 1;
      return {
        start: { runway: 'LTCP 04' },
        text: { km: groundKm(s, nemrut), yon: p.dir === 'left' ? $t('sola') : $t('sağa') },
        sun: { el: 3, az: p.az }, sky: $t('Gün doğumu'),
        objectives: [
          { type: 'gates', shape: 'ring', tol: 60, gates: rings, label: $t('Heykellerin önünden geç') },
          { type: 'orbit', shape: 'ring', x: nemrut.x, z: nemrut.z, rmin: 1500, rmax: 10000, rIdeal: 6500, rTol: 2000, settle: true, ymin: 7500 * FT, ymax: 11500 * FT, dir: p.dir, deg: 180, n: 5, kt: 250, grace: 15, near: $t('zirveye yaklaş'), early: true, label: $t`Zirvenin çevresinde tur (${p.dir === 'left' ? $t('sola') : $t('sağa')})` },
        ],
        // (round to the east side, past the terrace, out to the circle in one turn of 3 km radius and half round it: the player's hands fly it)
        route: [...way, ...[[15, 1550], [40, 3860], [65, 5440], [90, 6400], [120, 6500], [150, 6500], [180, 6500], [205, 6500]].map(([a, r]) => ({ ...from(nemrut, IN + 180 + sg * a, r), alt: 9500 * FT }))], routeKt: 250, autopilot: false,
        systems: ['sound'], sounds: [],
        limit: 720,   // (time for one ring flown again)
        score: { base: 1000, gate: 100, gateAcc: 300 },
        stars: [1000, 2280, 2400],
      };
    },
    // (sunrise over the summit from midsummer to the equinox: 59° … 90° true, less the grid's 7° there)
    daily: (r) => ({ dir: r() < 0.5 ? 'left' : 'right', az: [52, 62, 82][Math.floor(r() * 3)] }),
    dailyNote: (p) => $t`${p.dir === 'left' ? $t('Sola') : $t('Sağa')} tur · ${{ 52: $t('haziran'), 62: $t('ağustos'), 82: $t('eylül') }[p.az]} güneşi`,
  },
  {
    id: 'tr-kapadokya', title: $t('Kapadokya'), aircraft: 'nf5', minutes: 6, level: 2, teaches: $t('Halkalardan yaklaşmaya geçiş ve iniş'),
    brief: $t('Peribacalarının ve balonların üstünde sabah uçuşu: Uçhisar Kalesi, Göreme, Çavuşin ve Avanos\'un üstündeki halkalardan geç, sonra Kızılırmak üstündeki son halkadan batıya dön ve Kapadokya Havalimanı\'na in.'),
    goal: $t('Beş halkadan geç, 29 pistine in.'),
    params: { az: 100, el: 14 },
    build: (p) => {
      const f = onFinal('LTAZ 29', 9000);
      return {
        start: { x: 510900, z: 241400, hdg: 48.7, alt: 1720, kt: 260 },
        sun: { el: p.el, az: p.az }, sky: $t('Sabah'),
        objectives: [
          { type: 'gates', shape: 'ring', tol: 120, gates: KAPADOKYA.map(([x, z, y, name, r = RING]) => ({ x, z, y, name, r })), label: $t('Beş halkadan geç') },
          { type: 'land', runways: ['LTAZ 29'], minStars: 1, target: 'LTAZ 29', label: $t('29 pistine in') },
        ],
        route: [...KAPADOKYA.slice(0, 4).map(([x, z, y]) => ({ x, z, alt: y })), { x: 516900, z: 225800, alt: 1380 }, { x: 507300, z: 229300, alt: 1430 }, { x: f.x, z: f.z, alt: f.y }], routeKt: 260,
        systems: ['sound'], sounds: [],
        limit: 720, autopilot: false,   // (one ring flown again costs a beginner three minutes; the autopilot flew the rings for three stars)
        score: { base: 500, gate: 100, gateAcc: 200, landing: 15 },
        stars: [500, 2900, 3100],
      };
    },
    daily: (r) => ({ az: 78 + Math.round(r() * 37), el: 6 + Math.round(r() * 12) }),   // (always a morning: the balloons there fly at sunrise)
    dailyNote: (p) => (p.el < 11 ? $t('Güneş yeni doğdu') : $t('Sabah güneşi')),
  },
  {
    id: 'tr-toros', title: $t('Toros geçidi'), aircraft: 'f4', minutes: 2, level: 2, teaches: $t('Vadi içinde alçak uçuş'),
    brief: $t('{yon} Dağların arasında kal, geniş kapılardan geç: vadi kıvrılıyor, dönüşe erken başla ve 350 kt civarında uç.'),
    goal: $t('Sekiz kapıdan sırayla geç.'),
    params: { up: false, kt: 340 },
    build: (p) => ({
      start: p.up ? { x: 547400, z: 395500, hdg: 327, alt: 720, kt: p.kt } : { x: 535228, z: 375876, hdg: 178, alt: 1130, kt: p.kt },
      text: { yon: p.up ? $t('Çukurova\'dan Pozantı\'ya: Çakıt Vadisi Toroslar\'ı bir yandan öbür yana yarıyor.') : $t('Pozantı\'dan Çukurova\'ya: Çakıt Vadisi Toroslar\'ı bir yandan öbür yana yarıyor.') },
      objectives: [{ type: 'gates', shape: 'frame', tol: 300, gates: torosGates(p.up), label: $t('Sekiz kapıdan geç') }],   // (beside a gate counts, without its points: nobody turns round in this valley)
      systems: ['sound'], sounds: [],
      limit: 300, manual: true,
      score: { base: 1000, gate: 0, gateAcc: 300 },   // (no points for haste: how well the bends are flown)
      stars: [1000, 3000, 3250],
    }),
    daily: (r) => ({ up: r() < 0.5, kt: 320 + Math.round(r() * 6) * 10 }),
    dailyNote: (p) => (p.up ? $t('Çukurova\'dan kuzeye, yukarı') : $t('Pozantı\'dan güneye, aşağı')),
  },
  {
    id: 'tr-rize-ruzgar', title: $t('Rize-Artvin\'e yan rüzgârda iniş'), short: $t('Rize\'de yan rüzgâr'), aircraft: 'a320neo', minutes: 3, level: 2, teaches: $t('Yengeç yaklaşma ve yan rüzgârda iniş'),
    brief: $t('Rize-Artvin Havalimanı denizin doldurulmasıyla yapıldı. Yan rüzgâr {taraf} esiyor. Burnu rüzgâra dönük tutup merkez çizgisinde yaklaş. Pistin üstünde burnu piste çevir, rüzgâra bakan kanadı hafifçe eğ ve in.'),
    touchBrief: $t('Rize-Artvin Havalimanı denizin doldurulmasıyla yapıldı. Yan rüzgâr {taraf} esiyor. Burnu rüzgâra dönük tutup merkez çizgisinde yaklaş ve yumuşak in. Teker değince uçak burnunu piste kendisi çevirir: sen çizgide kal.'),
    goal: $t('{rw} pistine merkez çizgisinde in.'),
    params: { rw: '24', side: 1, kt: 18, gust: 6, dist: 9000 },
    build: (p) => {
      const rw = `LTFO ${p.rw}`;
      return {
        start: { final: rw, dist: p.dist },
        weather: across(rw, p.side, p.kt, p.gust),
        text: { taraf: (p.rw === '24') === (p.side > 0) ? $t('Karadeniz\'den') : $t('dağlardan') },
        objectives: [{ type: 'land', runways: [rw], minStars: 1, target: rw, profile: 'crosswind', label: $t`${p.rw} pistine in` }],
        limit: 360, manual: true,
        score: { base: 1000, xw: { cl: 400, tdz: 300, vs: 300, crab: 200 }, xwTouch: { cl: 500, tdz: 300, vs: 400 } },
        stars: [1000, 1800, 1950],
      };
    },
    daily: (r) => ({ rw: r() < 0.5 ? '24' : '06', side: r() < 0.6 ? 1 : -1, kt: 14 + Math.floor(r() * 4) * 3, gust: 4 + Math.floor(r() * 3) * 2, dist: 8000 + Math.round(r() * 2000) }),
    dailyNote: (p) => $t`Pist ${p.rw} · yan rüzgâr ${p.kt} kt, ${p.side > 0 ? $t('sağdan') : $t('soldan')}`,
  },
  {
    id: 'tr-erzurum-kar', title: $t('Erzurum\'da kar'), aircraft: 'a320neo', minutes: 3, level: 2, teaches: $t('Kötü görüşte aletle yaklaşma, yüksek meydan'),
    brief: $t('Palandöken\'in eteğindeki ova karla kaplı, kar yağıyor. Pist 1.757 m yüksekte: hava seyrek, aynı göstergede yere göre daha hızlısın. Önce ışıkları, sonra pisti göreceksin: o ana dek turuncu işarete süzül ya da kokpitte ILS\'i izle.'),
    goal: $t('{rw} pistine in.'),
    params: { rw: '26R', windKt: 6, windFrom: 230, dist: 10000, el: 24 },
    build: (p) => ({
      start: { final: `LTCE ${p.rw}`, dist: p.dist },
      weather: { windFromDeg: p.windFrom, windKt: p.windKt, gustKt: 0, turbulence: 0.1, oatDevC: -14, seed: 38 },   // (−10 °C on the ground, a January day there)
      sun: { el: p.el, az: Math.round(257 - 2.7 * p.el) },   // (early afternoon in late December there, by the grid)
      air: { haze: 1200, snowLine: 100, cover: 0.47 }, snow: 0.6, systems: ['snow'],   // (a closed sky: no sun, no shadows, the hills melt into the cloud)
      sky: $t('Kar yağışı, görüş düşük'),
      objectives: [{ type: 'land', runways: [`LTCE ${p.rw}`], minStars: 1, target: `LTCE ${p.rw}`, label: $t`${p.rw} pistine in` }],
      limit: 360, manual: true,   // (the assisted flight would land by itself; by hand the A320's flare forgives a keyboard, the 737's broke the gear)
      score: { base: 0, landing: 20 },
      stars: [0, 1480, 1600],
    }),
    daily: (r) => { const west = r() < 0.6; return { rw: west ? '26R' : '08L', windFrom: west ? 220 + Math.floor(r() * 5) * 10 : 60 + Math.floor(r() * 5) * 10, windKt: 4 + Math.round(r() * 6), dist: 9000 + Math.round(r() * 3000), el: 20 + Math.round(r() * 5) }; },
    dailyNote: (p) => $t`Pist ${p.rw}`,
  },
  {
    id: 'tr-baskent', title: $t('Başkent seferi'), aircraft: 'a320neo', minutes: 40, level: 2, teaches: $t('Tam sefer: kalkış, otopilotla rota, yaklaşma ve iniş'),
    brief: $t('İstanbul Havalimanı\'ndan Ankara Esenboğa\'ya tam bir sefer, kuş uçuşu {km} km. Rota ve yaklaşma hazır: kalk, takımı topla, otopilotu aç. İnişi ona bırakabilir ya da son yaklaşmada elle alabilirsin. Yaklaşık 40 dakika sürer.'),
    goal: $t('İstanbul\'dan kalk, Esenboğa\'ya in.'),
    params: { rw: '16R' },
    build: (p) => ({
      start: { runway: `LTFM ${p.rw}` }, destination: 'LTAC',
      text: { km: groundKm(end(`LTFM ${p.rw}`), end('LTAC 03R')) },
      objectives: [
        { type: 'altitude', min: 10000 * FT, label: $t('Kalk ve 10.000 ft\'e tırman') },
        { type: 'land', airports: ['LTAC'], minStars: 1, label: $t('Esenboğa\'ya in') },
      ],
      limit: 4800,
      score: { base: 1000, landing: 20 },
      stars: 'landing',
    }),
    daily: (r) => ({ rw: ['16R', '34L', '35R'][Math.floor(r() * 3)] }),
    dailyNote: (p) => $t`Kalkış pisti ${p.rw}`,
  },
];
