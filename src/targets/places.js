// Where the targets could stand on the World map: made-up groups of them in empty desert, on dry lakes and on the open sea. Data only;
// no flight reads it yet. None is a real installation. tests/targets.test.mjs keeps every one far from the holy places, landmarks,
// bridges, towns and airports.
//
// lat, lon: WGS84. ground: metres above the sea there, and `rise` how much the land goes up and down within 4 km, both read from the
// World map's own relief (relief42, 1.2 km apart). Whoever draws them asks the terrain for the height under each thing.
// things: [kind (index.js), metres east, metres north, heading in degrees, height over the ground or the sea if it flies]
const CAMP = [
  ['hangar', 0, 0, 180], ['fuel', 140, 40, 90], ['radar', -160, 120, 0],
  ['truck', -60, -60, 75], ['truck', -44, -64, 80], ['tanker', 95, -45, 350], ['drone', 400, 900, 90, 900],
];
const DEPOT = [
  ['fuel', 0, 0, 0], ['fuel', 70, 0, 0], ['radar', 190, -130, 45], ['tanker', -48, -12, 5], ['tanker', -48, -24, 185], ['truck', 20, -52, 95],
];
const COLUMN = [
  ['truck', 0, 0, 20], ['tanker', 9, 24, 20], ['truck', 17, 47, 20], ['truck', 26, 71, 24], ['tanker', 37, 95, 27], ['radar', -220, 60, 300], ['hangar', -240, -60, 60],
];
const SEA = [['ship', 0, 0, 60], ['drone', -700, 1200, 240, 600]];
const PAIR = [['ship', 0, 0, 15], ['ship', 620, -410, 340], ['drone', 900, 1500, 120, 900]];

export const PLACES = [
  { id: 'selima', lat: 23.2, lon: 28.2, ground: 306, rise: 13, things: CAMP },
  { id: 'ustyurt', lat: 43.6, lon: 56.9, ground: 133, rise: 1, things: DEPOT },
  { id: 'uyuni', lat: -20.3, lon: -67.4, ground: 3677, rise: 1, things: COLUMN },
  { id: 'makgadikgadi', lat: -20.85, lon: 25.7, ground: 908, rise: 1, things: DEPOT },
  { id: 'betpak', lat: 45.6, lon: 69.6, ground: 268, rise: 12, things: CAMP },
  { id: 'karadeniz', lat: 43, lon: 34.5, sea: true, things: SEA },
  { id: 'akdeniz', lat: 34, lon: 29.6, sea: true, things: PAIR },
  { id: 'umman', lat: 15, lon: 64, sea: true, things: SEA },
  { id: 'atlas', lat: 45.5, lon: -9.5, sea: true, things: PAIR },
  { id: 'pasifik', lat: 34.5, lon: -124.5, sea: true, things: PAIR },
];
