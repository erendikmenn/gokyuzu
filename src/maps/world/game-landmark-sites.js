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
  // Packed OpenStreetMap footprints. Satellite pyramids use local east, south,
  // width, surviving height and a plateau offset. See egymonuments.gov.eg
  // /monuments/the-great-pyramid/ and /monuments/pyramid-complex-of-khafre-khefren/
  { id: 'khufu', lon: 31.134211, lat: 29.979170, bearing: 0, bounds: [117,117],
    width:230.3, original:146.5, top:138.5, queens:[[193,34,46,26,-6],[193,92,47,26,-6],[192,144,46,25,-6]] },
  { id: 'khafre', lon: 31.130734, lat: 29.975989, bearing: 0, bounds: [110,110],
    width:215.3, original:143.5, top:136.4 },
  { id: 'menkaure', lon: 31.128261, lat: 29.972509, bearing: 0, bounds: [55,55],
    width:104.6, original:66.45, top:61, queens:[[4,98,35,20,-4],[-43,98,32,15,-4],[-89,99,29,12,-4]] },
  // Centre line from the north/south pylon footprints. Transport for NSW
  // https://www.transport.nsw.gov.au/system/files/media/documents/2023/harbour-bridge-history.pdf
  { id: 'sydney-harbour', lon:151.210675, lat:-33.852282, bearing:27.56, bounds:[31,310],
    span:503, ends:[-574.5,574.5], tower:89, halfWidth:24.5 },
  // 183 m by 120 m podium. Concert Hall centreline and the Theatre's
  // eastward turn are measured from the individual OSM roof footprints.
  { id:'sydney-opera', lon:151.215158, lat:-33.857119, bearing:0, bounds:[74,94] },
];
