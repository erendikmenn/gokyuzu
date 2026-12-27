// WGS84. Bearings clockwise from geographic north. Bounds are local half-width,
// half-length and optional south offset, in metres. Layouts are approximate.
// Istanbul and SF: data/{ist,sf}/landmarks.json, blender/landmarks{,_ist}/layout.json
// (OpenStreetMap contributors). Bridge bearings converted from UTM grid north.
// NYC: https://www.loc.gov/pictures/item/ny1251/
// https://www.latlong.net/place/one-world-trade-center-ny-usa-22785.html
export const landmarkSites = [
  { id: 'galata-tower', lon: 28.974213, lat: 41.025634, bearing: 0, bounds: [12, 12] },
  { id: 'galata-bridge', lon: 28.973185, lat: 41.020037, bearing: 31.03, bounds: [20, 232] },
  { id: 'suleymaniye', lon: 28.964033, lat: 41.01604, bearing: 137.76, bounds: [42, 61, 26] },
  { id: 'ayasofya', lon: 28.980048, lat: 41.008527, bearing: 123, bounds: [46, 59] },
  { id: 'bosphorus', lon: 29.03424, lat: 41.045626, bearing: 141.84, bounds: [23, 781, -20],
    span: 1074, ends: [-758, 797], tower: 165, halfWidth: 16.7 },
  // https://www.goldengate.org/bridge/history-research/statistics-data/design-construction-stats/
  { id: 'golden-gate', lon: -122.478562, lat: 37.819759, bearing: 354.7, bounds: [25, 1362, -45],
    span: 1280, sideSpan: 343, ends: [-1316, 1406], tower: 227, halfWidth: 13.72 },
  { id: 'transamerica', lon: -122.40279, lat: 37.79518, bearing: 351, bounds: [32, 29] },
  { id: 'liberty', lon: -74.0445, lat: 40.689247, bearing: 315, bounds: [32, 32] },
  { id: 'one-wtc', lon: -74.013382, lat: 40.712742, bearing: 331, bounds: [40, 40] },
  // https://www.toureiffel.paris/fr/le-monument/chiffres-cle
  // https://www.imcce.fr/newsletter/medias/2020/07/docs/Arc_de_triomphe_aout2020.pdf
  // https://www.parliament.uk/about/living-heritage/building/palace/big-ben/facts-figures/
  { id: 'eiffel', lon: 2.2945, lat: 48.85837, bearing: 307, bounds: [69, 69] },
  { id: 'arc-de-triomphe', lon: 2.295019, lat: 48.873797, bearing: 116, bounds: [26, 15] },
  { id: 'elizabeth-tower', lon: -.1246, lat: 51.5007, bearing: 350, bounds: [10, 10] },
];
