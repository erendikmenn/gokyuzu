// WGS84. Bearings clockwise from geographic north. Bounds are local half-width,
// half-length and optional south offset, in metres. Separate parts are local
// [x,z,halfWidth,halfLength] masks for building anchors only. detailM is the
// near-model approach range. See docs/map/world-landmarks.md for surveys.
// NYC: https://www.loc.gov/pictures/item/ny1251/
// https://www.latlong.net/place/one-world-trade-center-ny-usa-22785.html
export const landmarkSites = [
  { id: 'liberty', lon: -74.0445, lat: 40.689247, bearing: 315, bounds: [32, 32] },
  { id: 'one-wtc', lon: -74.013382, lat: 40.712742, bearing: 331, bounds: [40, 40] },
  { id: 'empire-state', lon: -73.9856699, lat: 40.7484193, bearing: 29.1, bounds: [64.15,29.6,-2.9], detailM: 3600 },
  { id: 'chrysler', lon: -73.9753327, lat: 40.7516013, bearing: 29, bounds: [16,24.5], detailM: 3100,
    parts: [[-23.1,.7,8.6,12.6],[19.1,.6,3.1,12.5]] },
  { id: 'us-bank-tower', lon: -118.2544246, lat: 34.0510683, bearing: 37.5, bounds: [21,22], detailM: 3200 },
  { id: 'wilshire-grand', lon: -118.259937, lat: 34.050113, bearing: 37.5, bounds: [29,17], detailM: 3450,
    parts: [[-56.2,32.2,28,39]] },
  { id: 'crypto-arena', lon: -118.2671624, lat: 34.0430698, bearing: 66.5, bounds: [67.4,67.4], detailM: 2400,
    parts: [[9,-87,16,17],[4,-114,15,14],[0,-136,6,10],[8,78,25,8]] },
  // https://www.toureiffel.paris/fr/le-monument/chiffres-cle
  // https://www.imcce.fr/newsletter/medias/2020/07/docs/Arc_de_triomphe_aout2020.pdf
  // https://www.parliament.uk/about/living-heritage/building/palace/big-ben/facts-figures/
  { id: 'eiffel', lon: 2.2945, lat: 48.85837, bearing: 307, bounds: [69, 69] },
  { id: 'arc-de-triomphe', lon: 2.295019, lat: 48.873797, bearing: 116, bounds: [26, 15] },
  { id: 'notre-dame', lon: 2.349912, lat: 48.853004, bearing: 114.65, bounds: [25, 67], detailM: 1750 },
  { id: 'louvre-pyramid', lon: 2.3358551, lat: 48.8610129, bearing: 20.55, bounds: [19, 19], detailM: 1100,
    parts: [[.4,-45.4,6,6],[.1,45.6,6,6],[46,.2,6,6]] },
  { id: 'catedral-da-se', lon: -46.634364, lat: -23.551256, bearing: 203.7, bounds: [23,56,-3], detailM: 1700 },
  { id: 'masp', lon: -46.6559635, lat: -23.5614993, bearing: 44, bounds: [39,15], detailM: 1250 },
  { id: 'copan', lon: -46.6444673, lat: -23.5465969, bearing: 0, bounds: [14,14], detailM: 1950,
    parts: [[-26,-4,13,9],[-43,11,10,12],[-48,30,8,9],[30,-5,18,12],[48,-25,8,10],[40,11,20,11]] },
  { id: 'altino-arantes', lon: -46.6341119, lat: -23.5458002, bearing: 42, bounds: [8.7,20,-2], detailM: 1900,
    parts: [[-5,21,4,3]] },
  { id: 'edificio-italia', lon: -46.6435714, lat: -23.5455273, bearing: 15, bounds: [13,14], detailM: 1650 },
  { id: 'martinelli', lon: -46.6352222, lat: -23.5455273, bearing: 30, bounds: [25,15], detailM: 1350,
    parts: [[-31,-5,6,9],[29,0,4,14]] },
  { id: 'elizabeth-tower', lon: -.1246, lat: 51.5007, bearing: 350, bounds: [10, 10] },
  { id: 'london-eye', lon: -.1196748, lat: 51.50334, bearing: 277.3, bounds: [67,7], detailM: 2350,
    parts: [[0,10,32,4],[-12.6,36,2,4],[12.6,36,2,4],[0,52,10,6]] },
  { id: 'the-shard', lon: -.0865085, lat: 51.5044653, bearing: 0, bounds: [24,26], detailM: 3050 },
  { id: 'gherkin', lon: -.0803321, lat: 51.514475, bearing: 0, bounds: [25,25], detailM: 2400 },
  { id: 'st-pauls', lon: -.098311, lat: 51.5137871, bearing: 84, bounds: [27,78,8], detailM: 2000,
    parts: [[-32,0,10,18],[32,0,10,18]] },
  // Rome. The Colosseum's axes and the dome of St Peter's are fitted to the
  // OpenStreetMap footprints. The square turns about the Vatican obelisk.
  { id: 'colosseum', lon: 12.4923191, lat: 41.8901877, bearing: 21, bounds: [95,80], detailM: 2200 },
  { id: 'pantheon', lon: 12.4768342, lat: 41.898555, bearing: 356.5, bounds: [29.5,43,-8], detailM: 1500 },
  { id: 'st-peters', lon: 12.4533726, lat: 41.9021555, bearing: 0, bounds: [81,79],
    parts: [[127,0,10,60]], detailM: 2400 },
  { id: 'st-peters-square', lon: 12.4572597, lat: 41.9022292, bearing: 0, bounds: [84,74],
    parts: [[0,-88,67,14],[0,88,67,14],[0,-105,35,8],[0,105,35,8],[-142,-55,60,8],[-141,65.5,60,8],
      [-149,3,6,6]], detailM: 1900 },
  { id: 'burj-khalifa', lon: 55.2741614, lat: 25.197209, bearing: 6.8, bounds: [33,31], detailM: 4600,
    parts: [[0,45,15,16],[-44,-24,12,12],[44,-24,12,12]] },
  { id: 'burj-al-arab', lon: 55.185316, lat: 25.1413242, bearing: 306.9, bounds: [31,43,-8], detailM: 2850 },
  { id: 'dubai-frame', lon: 55.3003666, lat: 25.235456, bearing: 21.55, bounds: [46.5,10], detailM: 1650 },
  { id: 'tokyo-tower', lon: 139.745444, lat: 35.65859, bearing: 33.55, bounds: [38,27], detailM: 3350,
    parts: [[-40.6,39.6,4,4],[-40.9,-40.5,4,4],[40.7,40.9,4,4],[43,-43.2,4,4]] },
  { id: 'tokyo-skytree', lon: 139.810716, lat: 35.710046, bearing: 353.1, bounds: [24,25], detailM: 3850 },
  { id: 'zojo-ji', lon: 139.7482941, lat: 35.6574275, bearing: 276.4, bounds: [25.9,27.35], detailM: 1450,
    parts: [[-1.1,155.3,14.2,8.55]] },
  { id: 'anitkabir', lon: 32.8380141, lat: 39.9256365, bearing: 52.15, bounds: [26,31.1], detailM: 2350,
    parts: [[-43.2,67.2,13,22],[40.7,65.8,13,22],[45.1,115,2,3],[.3,158.1,55,29.9],
      [-307.9,97.3,7,6.4],[-307.6,137.2,7,6.4]] },
  { id: 'atakule', lon: 32.8561377, lat: 39.8861358, bearing: 0, bounds: [11.5,11.5], detailM: 1650 },
  { id: 'kocatepe', lon: 32.860778, lat: 39.91655, bearing: 159.55, bounds: [27,24.5,1.6], detailM: 1950,
    parts: [[-28.7,-23.2,3.5,3.3],[32.9,-22.1,3.4,3.3],[-30.5,28.2,3.1,3.1],[32.7,30.3,3.3,3.2]] },
  { id: 'izmir-clock', lon: 27.1287176, lat: 38.4188848, bearing: 329.05, bounds: [6.25,6.65], detailM: 1050 },
  { id: 'konak-yali', lon: 27.1293184, lat: 38.4190613, bearing: 138, bounds: [5.8,5.8], detailM: 850 },
  { id: 'konak-pier', lon: 27.1292623, lat: 38.4231046, bearing: 307.85, bounds: [16.5,102.2], detailM: 2050 },
  { id: 'izmir-hilton', lon: 27.1372515, lat: 38.4258386, bearing: 39, bounds: [17.5,18.6], detailM: 1950 },
  { id: 'folkart', lon: 27.1766407, lat: 38.4543008, bearing: 334.2, bounds: [14,28.7],
    parts: [[-19,-.4,4,4],[-3.5,110.9,14,28.5],[-24.4,110.7,4,4]], detailM: 2900 },
  { id: 'yivli-minare', lon: 30.7044751, lat: 36.8866103, bearing: 26.6, bounds: [13.3,7.3],
    parts: [[20.89,2.85,2.69,2.64]], detailM: 1350 },
  { id: 'antalya-clock', lon: 30.705851, lat: 36.8868377, bearing: 336, bounds: [5.1,3.6], detailM: 850 },
  { id: 'hadrian-gate', lon: 30.7085466, lat: 36.8852653, bearing: 48.4, bounds: [9.5,5.1],
    parts: [[-13.7,2.6,4.3,7.35],[13.7,2.3,4.3,7.1]], detailM: 1200 },
  { id: 'hidirlik', lon: 30.7036519, lat: 36.8812536, bearing: 222, bounds: [8.7,8.7], detailM: 1100 },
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
