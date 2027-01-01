// Where the targets stand on the World map: made-up groups of them on the open sea, those of the land on a floating platform. Data only;
// stream.js draws them. None is a real installation. How they were chosen and what tests/targets.test.mjs can and cannot check:
// docs/flight/targets.md.
//
// lat, lon: WGS84. The sea's surface is 0 m there.
// things: [kind (index.js), metres east, metres north, heading in degrees, height over the sea if it flies]. Where the first thing is a
// platform, all but those that fly stand on its deck.
const DECK = ['platform', 0, 0, 0];
const CAMP = [
  DECK, ['hangar', 0, -27, 0], ['fuel', -6, 27, 0], ['radar', -24, 54, 0],
  ['truck', 4, 53, 90], ['truck', 16, 53, 90], ['tanker', 28, 28, 0], ['drone', 400, 900, 90, 900],
];
const DEPOT = [
  DECK, ['fuel', -8, 20, 0], ['fuel', -8, -20, 180], ['radar', -22, 52, 45], ['tanker', 24, 14, 0], ['tanker', 24, 2, 180], ['truck', 8, 50, 95], ['truck', 23, 51, 80],
];
const COLUMN = [
  DECK, ['truck', -16, 2, 0], ['tanker', -16, 15, 2], ['truck', -16, 28, 0], ['truck', -4, 8, 4], ['tanker', -4, 22, 0], ['radar', 18, 44, 300], ['hangar', 0, -34, 0],
];
const SEA = [['ship', 0, 0, 60], ['drone', -700, 1200, 240, 600]];
const PAIR = [['ship', 0, 0, 15], ['ship', 620, -410, 340], ['drone', 900, 1500, 120, 900]];

export const PLACES = [
  { id: 'kuzey-pasifik', lat: 40, lon: -150, things: SEA },
  { id: 'guney-atlas', lat: -28, lon: -22, things: PAIR },
  { id: 'atlas', lat: 41.5, lon: -17, things: SEA },
  { id: 'atlas-platform', lat: 41.43, lon: -16.97, things: CAMP },
  { id: 'pasifik', lat: 23, lon: -122, things: PAIR },
  { id: 'pasifik-platform', lat: 22.93, lon: -121.97, things: DEPOT },
  { id: 'guney-pasifik', lat: -30, lon: -100, things: SEA },
  { id: 'guney-pasifik-platform', lat: -30.07, lon: -99.97, things: COLUMN },
];
