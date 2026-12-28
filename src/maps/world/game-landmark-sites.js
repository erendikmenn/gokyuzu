// WGS84. Bearings clockwise from geographic north. Bounds are local half-width,
// half-length and optional south offset, in metres. Separate parts are local
// [x,z,halfWidth,halfLength] masks for building anchors only. detailM is the
// near-model approach range. See docs/map/world-landmarks.md for surveys.
// NYC: https://www.loc.gov/pictures/item/ny1251/
// https://www.latlong.net/place/one-world-trade-center-ny-usa-22785.html
export const landmarkSites = [
  { id: 'liberty', lon: -74.0445, lat: 40.689247, bearing: 315, bounds: [32, 32] },
  { id: 'one-wtc', lon: -74.013382, lat: 40.712742, bearing: 331, bounds: [40, 40] },
  // https://www.toureiffel.paris/fr/le-monument/chiffres-cle
  // https://www.imcce.fr/newsletter/medias/2020/07/docs/Arc_de_triomphe_aout2020.pdf
  // https://www.parliament.uk/about/living-heritage/building/palace/big-ben/facts-figures/
  { id: 'eiffel', lon: 2.2945, lat: 48.85837, bearing: 307, bounds: [69, 69] },
  { id: 'arc-de-triomphe', lon: 2.295019, lat: 48.873797, bearing: 116, bounds: [26, 15] },
  { id: 'notre-dame', lon: 2.349912, lat: 48.853004, bearing: 114.65, bounds: [25, 67], detailM: 1750 },
  { id: 'louvre-pyramid', lon: 2.3358551, lat: 48.8610129, bearing: 20.55, bounds: [19, 19], detailM: 1100,
    parts: [[.4,-45.4,6,6],[.1,45.6,6,6],[46,.2,6,6]] },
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
