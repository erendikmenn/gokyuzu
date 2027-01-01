// Where the targets could stand on the World map: made-up groups of them in an empty part of the Sahara and on the open sea. Data only;
// no flight reads it yet. None is a real installation. How they were chosen and what tests/targets.test.mjs can and cannot check:
// docs/flight/targets.md.
//
// lat, lon: WGS84. ground: metres above the sea there, and `rise` how much the land goes up and down within 4 km, both read by hand from
// the World map's own relief (relief42, 1.2 km apart, here in steps of 12 m: a rise of one step is level land). Whoever draws them
// asks the terrain for the height under each thing.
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
  { id: 'sahra', lat: 25.5, lon: -1.5, ground: 268, rise: 0, things: CAMP },
  { id: 'sahra-kuzey', lat: 25.7, lon: -1.5, ground: 280, rise: 12, things: DEPOT },
  { id: 'sahra-dogu', lat: 25.5, lon: -1.2, ground: 256, rise: 12, things: COLUMN },
  { id: 'iyon', lat: 37.2, lon: 17.7, sea: true, things: PAIR },
  { id: 'umman', lat: 15, lon: 64, sea: true, things: SEA },
  { id: 'atlas', lat: 45.5, lon: -9.5, sea: true, things: PAIR },
  { id: 'atlas-bati', lat: 41.5, lon: -17, sea: true, things: SEA },
  { id: 'pasifik', lat: 34.5, lon: -124.5, sea: true, things: PAIR },
];
