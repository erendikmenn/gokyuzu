// Building sets of single countries. A set is eight cells which replace
// the San Francisco cells on ordinary buildings: six walls, one street
// floor and one roof, in this order. Only the set of the country under
// the aircraft is resident: city-regional.js copies it over the spare
// layers behind the atlas. docs/map/world-regional-sets.md says how to
// add one. No imports: the tile worker and the tools read this table too.
export const regionalLayer=42;   // the first spare layer: cells.length in city-styles.js
// What a slot shows until the country's own picture is there. The repeat
// lengths of the replacement should be close to these.
export const fallbacks=['apartment_stucco','rear_stucco','apartment_brick','modern_midrise',
  'apartment_brick','civic_stone','gf_storefront','roof_tile'];

// aTint multiplies the linear albedo. Never 255 in all three channels:
// the shared shader takes pure white on layer 43 for a flag.
const linear=v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4;
// A wall colour as seen on a photograph, for a cell whose plaster has
// the mean sRGB value `ground`.
export const paint=(colours,ground=[214,209,199])=>colours.map(c=>c.map((v,i)=>
  Math.min(250,Math.round(255*linear(v)/linear(ground[i])))));

const ochre=paint([[212,174,126],[220,188,144],[204,154,110],[196,138,104],[214,166,130],[224,202,166],[208,178,140],[186,126,98],[218,192,154]]);
const cream=paint([[224,206,172],[214,186,142],[206,168,124],[226,212,186],[212,178,150],[198,190,170]]);
const modern=paint([[222,206,176],[212,182,136],[226,216,196],[206,160,118],[216,196,160],[202,194,178]]);
const pale=[[250,250,250],[245,240,230],[238,230,216]];

// Seven colours each: a number with no common factor with the lengths of
// the wall lists, or a wall would only ever get some of its colours.
// Lutetian limestone from cream to soot, and the render of the old streets.
const lutetian=paint([[222,208,178],[212,196,162],[226,216,194],[200,186,158],[214,202,174],[190,178,154],[206,186,146]],[226,217,196]);
const render=paint([[228,222,206],[214,204,184],[222,210,180],[204,198,186],[230,226,216],[216,196,164],[196,184,166]],[230,226,217]);
const precast=paint([[222,220,212],[208,206,198],[216,204,180],[196,194,188],[226,218,200],[212,212,210],[188,184,174]],[226,221,212]);
// London stock brick: yellow, brown, sooty, and the red of the south-east.
const stock=paint([[166,144,104],[158,132,96],[136,116,94],[164,138,103],[116,102,88],[166,110,82],[168,149,113]],[168,158,138]);
const painted=paint([[238,236,228],[232,226,210],[240,238,232],[226,220,206],[236,228,204],[218,216,210],[240,234,220]],[240,238,232]);
const redBrick=[[238,226,216],[214,190,174],[190,160,146],[230,208,190],[178,168,164],[216,182,160],[202,174,162]];
const pebble=paint([[236,232,222],[222,212,190],[240,236,228],[206,196,176],[228,218,196],[214,206,196],[226,206,178]],[240,236,228]);

// Berlin and Vienna's age of stucco, the lime wash of the south, the red and
// yellow brick of the north, clay roofs from orange to soot.
const stucco=paint([[232,218,188],[222,206,170],[214,216,206],[236,228,210],[214,190,152],[206,196,178],[224,200,176]],[237,233,225]);
const limewash=paint([[236,226,200],[226,204,156],[238,234,222],[222,196,170],[214,214,196],[232,214,178],[206,204,194]],[240,236,228]);
const slabs=paint([[222,220,212],[206,208,204],[226,214,190],[196,202,206],[230,226,216],[214,204,184],[204,196,186]],[232,228,219]);
const pastel=paint([[232,214,170],[226,196,160],[216,218,196],[234,226,206],[218,180,150],[204,208,206],[228,206,186]],[240,236,228]);
const darkBrick=[[236,222,212],[206,184,170],[178,158,150],[226,196,176],[160,146,142],[214,170,150],[194,176,164]];
const clayRed=paint([[172,96,70],[150,84,66],[186,112,80],[134,80,66],[162,104,84],[120,78,68],[178,104,72]],[205,199,192]);
const clayDark=paint([[148,86,68],[106,96,92],[126,82,70],[164,98,74],[92,88,88],[136,92,76],[112,82,74]],[205,199,192]);

/* id       the folder under regions/ and the name in the statistics
 * lands    rings of [lon,lat], a rough outline of the country
 * cells    [name, width, height, storeys, tints, side]: metres per
 *          repeat, colours, and the windowless wall (default stucco)
 * old, modern, houses, commerce, civic   which walls stand where. A name
 *          may repeat to make it more common.
 * cores    [lat, lon, km]: old towns. Inside the radius nearly every
 *          building is old, at twice the radius nearly none.
 * quarters [lat, lon, metres, walls]: districts whose old houses are mostly
 *          of one kind
 * whole    cells whose middle cuts a window or a balcony. Half of one is
 *          never shown, a narrow front stays blank
 * places   [lat, lon, metres, kind]: single monuments which are no house.
 *          'stone' has the civic wall and a flat roof, 'brick' the wall
 *          named by brick, 'ruin' bare masonry
 * age      the share of old buildings everywhere else
 * brick    the wall of brick monuments
 * rear     the wall in the courtyards of the other old buildings
 * deck     a flat roof in place of black tar, where that is rare
 * tiled    share of tiled roofs: [old, modern, houses]
 * pitched  the largest [area, height] which gets an inferred hip or gable */
export const regions=[{
  id:'italy',
  lands:[
    [[7.53,43.78],[7.7,44.12],[7.0,44.25],[6.62,45.08],[6.9,45.17],[6.8,45.85],[7.9,45.98],[8.4,46.45],[8.75,46.05],[8.93,45.84],[9.06,45.81],[9.3,46.45],[9.7,46.33],[10.1,46.25],[10.08,46.6],
      [10.5,46.87],[12.1,47.09],[12.4,46.75],[13.7,46.53],[13.4,46.2],[13.62,45.95],[13.92,45.62],[13.6,45.55],[12.9,45.3],[12.7,44.6],[13.9,43.6],[14.5,42.5],
      [16.3,42.0],[18.6,40.5],[18.6,39.7],[17.3,40.1],[17.4,38.7],[16.0,37.8],[15.55,37.95],[15.6,39.8],[14.0,40.5],[12.8,40.7],[12.1,41.6],[10.9,42.2],[9.9,42.5],[10.2,43.8],[8.9,44.2],[8.3,43.8],[7.6,43.7]],
    [[12.2,38.2],[13.0,38.8],[13.4,38.8],[14.4,38.7],[15.3,38.9],[15.7,38.35],[15.3,36.5],[12.3,37.5]],
    [[8.0,40.9],[9.15,41.28],[9.5,41.32],[9.9,41.0],[9.8,39.0],[8.3,38.7]],
    [[11.8,36.9],[12.1,36.9],[12.1,36.7],[11.8,36.7]],
    [[12.3,35.9],[12.95,35.9],[12.95,35.45],[12.3,35.45]],
  ],
  cells:[
    ['italy_palazzo',7.2,7.6,2,ochre],
    ['italy_old_flats',7.6,6.6,2,ochre],
    ['italy_umbertino',7.6,8,2,cream],
    ['italy_balcony_flats',8,6.2,2,modern],
    ['italy_brick_flats',8,6.2,2,pale,'blank_brick'],
    ['italy_travertine',8,9,2,pale],
    ['italy_shops',8,4.4,1],
    ['italy_coppi',5,5,0,[[250,250,250],[238,226,214],[250,236,212],[226,206,196],[214,204,200]]],
  ],
  whole:['italy_old_flats','italy_balcony_flats'],
  old:['italy_palazzo','italy_old_flats','italy_old_flats','italy_umbertino','italy_palazzo'],
  modern:['italy_balcony_flats','italy_balcony_flats','italy_brick_flats','italy_umbertino','italy_balcony_flats'],
  houses:['italy_old_flats','italy_old_flats','italy_balcony_flats'],
  commerce:['italy_umbertino','italy_travertine','italy_balcony_flats'],
  civic:['italy_travertine'],
  rear:'italy_old_flats',
  cores:[[41.8986,12.4768,2.4],[45.4642,9.19,1.7],[40.8505,14.2585,1.9],[45.0703,7.6869,1.6],[43.7712,11.2542,1.5],
    [45.4371,12.3326,2.6],[44.4939,11.3428,1.4],[44.4093,8.9317,1.5],[38.1157,13.3613,1.5],[45.4386,10.9928,1.3]],
  places:[[41.8946,12.4831,95,'stone'],[41.9031,12.4663,115,'stone'],   // Vittoriano, Castel Sant'Angelo
    [41.8976,12.4985,55,'stone'],[41.893,12.4835,10,'stone'],             // Santa Maria Maggiore, the Capitol's tower
    [41.8912,12.489,8,'stone'],[41.8923,12.4868,10,'stone'],              // Santa Francesca Romana, San Lorenzo in Miranda
    [41.8922,12.4862,300,'ruin'],[41.8886,12.4873,290,'ruin'],            // the Forums, the Palatine
    [41.879,12.4925,190,'ruin'],[41.8899,12.4945,60,'ruin'],              // Caracalla, Ludus Magnus
    [41.8898,12.4907,12,'arch'],[41.8906,12.4909,48,'ruin'],             // Arch of Constantine, Meta Sudans and the base of the Colossus
    [41.8793,12.5007,12,'ruin'],[41.8825,12.4944,40,'ruin'],              // the Aurelian Walls, the greenhouses of San Sisto
    [41.8744,12.4939,12,'ruin'],[41.8734,12.4992,12,'ruin'],[41.8737,12.5022,10,'ruin'],[41.875,12.5028,12,'ruin'],     // the walls from Porta Ardeatina to Porta Latina,
    [41.8824,12.4992,10,'ruin'],[41.8883,12.5172,10,'ruin'],[41.8895,12.5181,10,'ruin'],[41.8902,12.5163,10,'ruin'],    // by Porta Metronia, around Santa Croce
    [41.8951,12.5127,10,'ruin'],[41.897,12.5107,10,'ruin']],              // and up to Porta Tiburtina
  age:.22,
  tiled:[.86,.24,.93],
  pitched:[650,21],
},{
  // Land borders of the next four: Natural Earth 1:10m (public domain),
  // simplified to 2 km. The coasts are drawn some way out at sea.
  // They stand before France, whose outline crosses the Rhine at Kehl.
  id:'germany',
  lands:[[[13.82,48.77],[13.79,48.72],[13.8,48.61],[13.72,48.52],[13.62,48.57],[13.45,48.57],[13.41,48.38],[13.27,48.31],[13.03,48.26],[12.86,48.2],[12.74,48.11],[12.99,47.85],[12.89,47.72],[13.02,47.71],
      [13.07,47.66],[13,47.47],[12.78,47.55],[12.81,47.61],[12.76,47.67],[12.65,47.68],[12.5,47.63],[12.42,47.69],[12.24,47.68],[12.24,47.73],[12.18,47.71],[12.21,47.65],[12.17,47.61],[11.94,47.61],
      [11.82,47.58],[11.62,47.59],[11.55,47.51],[11.41,47.51],[11.37,47.47],[11.38,47.44],[11.24,47.39],[11.19,47.43],[11.08,47.39],[10.98,47.39],[10.86,47.49],[10.89,47.51],[10.86,47.53],[10.76,47.51],
      [10.58,47.56],[10.48,47.53],[10.43,47.58],[10.43,47.4],[10.31,47.3],[10.16,47.27],[10.21,47.37],[10.08,47.36],[10.07,47.44],[10.02,47.49],[9.98,47.48],[9.95,47.54],[9.83,47.53],[9.78,47.59],[9.68,47.52],
      [9.55,47.53],[9.27,47.65],[9.02,47.68],[8.88,47.66],[8.8,47.72],[8.72,47.69],[8.71,47.76],[8.64,47.79],[8.62,47.76],[8.56,47.8],[8.46,47.76],[8.39,47.67],[8.46,47.64],[8.61,47.66],[8.56,47.59],
      [8.52,47.62],[8.45,47.58],[8.35,47.58],[8.23,47.62],[8.04,47.56],[7.91,47.56],[7.9,47.59],[7.82,47.6],[7.68,47.54],[7.61,47.56],[7.64,47.59],[7.59,47.58],[7.59,47.59],[7.51,47.71],[7.62,47.97],
      [7.59,48.13],[7.75,48.34],[7.81,48.62],[7.97,48.76],[8.09,48.81],[8.2,48.96],[7.93,49.03],[7.63,49.04],[7.41,49.17],[7.27,49.11],[7.08,49.14],[7.04,49.11],[7.01,49.18],[6.91,49.21],[6.83,49.21],
      [6.82,49.15],[6.73,49.16],[6.7,49.21],[6.56,49.33],[6.58,49.36],[6.51,49.42],[6.4,49.47],[6.35,49.45],[6.35,49.46],[6.35,49.57],[6.4,49.66],[6.5,49.71],[6.5,49.8],[6.3,49.83],[6.22,49.89],[6.12,50],
      [6.11,50.11],[6.12,50.12],[6.13,50.13],[6.16,50.22],[6.27,50.27],[6.29,50.3],[6.37,50.32],[6.35,50.43],[6.34,50.48],[6.21,50.49],[6.17,50.52],[6.25,50.61],[6.16,50.62],[6.1,50.7],[6.01,50.71],
      [5.99,50.75],[6,50.76],[5.97,50.79],[6.06,50.85],[6.06,50.91],[6,50.93],[6,50.97],[5.87,50.97],[5.85,51.04],[5.94,51.03],[6.15,51.15],[6.13,51.18],[6.06,51.17],[6.06,51.21],[6.19,51.34],[6.21,51.46],
      [6.09,51.6],[6.1,51.64],[6.01,51.68],[6.01,51.72],[5.94,51.73],[5.96,51.78],[5.93,51.82],[6.08,51.85],[6.16,51.84],[6.09,51.89],[6.13,51.9],[6.34,51.82],[6.38,51.86],[6.46,51.85],[6.72,51.9],[6.81,51.96],
      [6.67,52.05],[7.03,52.23],[7.05,52.37],[6.97,52.45],[6.9,52.43],[6.71,52.46],[6.67,52.54],[6.74,52.56],[6.7,52.58],[6.74,52.63],[7.02,52.63],[7.04,52.65],[7.06,52.82],[7.19,53],[7.19,53.25],[7.02,53.33],
      [6.9,53.46],[6.6,53.56],[6.6,53.68],[7.6,54.35],[8.15,55.1],[8.5,54.95],[8.66,54.9],[8.9,54.9],[9.19,54.85],[9.24,54.8],[9.44,54.81],[9.9,54.85],[10.3,54.75],[10.9,54.62],[11.3,54.57],[11.8,54.42],
      [12.5,54.62],[13.2,54.8],[13.8,54.65],[14.25,54.1],[14.21,53.92],[14.26,53.7],[14.3,53.51],[14.44,53.25],[14.38,53.19],[14.34,53.05],[14.14,52.96],[14.16,52.9],[14.12,52.85],[14.64,52.58],[14.55,52.38],
      [14.58,52.29],[14.71,52.24],[14.69,52.12],[14.76,52.08],[14.69,51.91],[14.59,51.8],[14.73,51.66],[14.71,51.53],[14.95,51.45],[14.96,51.33],[15.02,51.27],[14.96,51.06],[14.81,50.88],[14.81,50.86],
      [14.79,50.83],[14.74,50.81],[14.61,50.85],[14.63,50.92],[14.55,50.91],[14.57,50.98],[14.48,51.04],[14.4,51.01],[14.29,51.04],[14.24,50.98],[14.38,50.92],[14.35,50.88],[14.23,50.88],[14.03,50.8],
      [13.96,50.8],[13.83,50.72],[13.56,50.71],[13.45,50.6],[13.37,50.63],[13.31,50.58],[13.23,50.58],[13.16,50.5],[13.01,50.49],[12.95,50.4],[12.82,50.44],[12.69,50.39],[12.51,50.39],[12.34,50.26],
      [12.3,50.16],[12.24,50.26],[12.18,50.27],[12.15,50.31],[12.08,50.32],[12.11,50.28],[12.08,50.24],[12.18,50.18],[12.25,50.04],[12.45,49.98],[12.46,49.93],[12.52,49.9],[12.45,49.78],[12.38,49.74],
      [12.5,49.67],[12.64,49.43],[12.78,49.33],[12.88,49.34],[13,49.29],[13.18,49.12],[13.3,49.09],[13.46,48.95],[13.52,48.97],[13.61,48.95],[13.8,48.78]]],
  cells:[
    ['germany_altbau',8.6,7.6,2,stucco],
    ['germany_plain',8.2,5.8,2,limewash],
    ['germany_klinker',8,5.8,2,redBrick,'blank_brick'],
    ['germany_platte',8.4,5.7,2,slabs],
    ['germany_fachwerk',7.8,5.6,2,[[250,250,250],[248,240,222],[242,226,196],[246,246,242],[236,222,204],[240,236,220],[232,228,222]]],
    ['germany_sandstone',8,9,2,[[250,250,250],[240,232,216],[226,218,206],[244,238,228],[214,206,196],[236,222,200],[228,226,220]]],
    ['germany_shops',8,4.4,1],
    ['germany_tiles',5,5,0,clayRed],
  ],
  old:['germany_altbau','germany_altbau','germany_plain','germany_altbau','germany_plain','germany_altbau'],
  modern:['germany_plain','germany_platte','germany_plain','germany_klinker','germany_platte'],
  houses:['germany_plain','germany_plain','germany_klinker','germany_plain'],
  commerce:['germany_sandstone','germany_altbau','germany_platte','germany_sandstone'],
  civic:['germany_sandstone'],
  brick:'germany_klinker',
  rear:'germany_plain',
  cores:[[52.5165,13.392,4.8],[53.5535,9.985,2.4],[48.1385,11.576,2.5],[50.938,6.953,1.7],[50.112,8.682,1.2],[51.341,12.375,2.4],[51.056,13.745,2.1],[48.776,9.176,1.4],[49.453,11.077,1.2],[53.078,8.808,1.5],
    [49.411,8.706,1.1],[49.0185,12.097,.9],[53.867,10.685,1.1],[52.4,13.055,1.3],[51.2265,6.781,1.6],[52.3745,9.738,1.3],[47.9955,7.8525,1.1],[51.155,14.987,.9],[50.978,11.03,1.1],[49.892,10.888,.9],[49.756,6.641,1.1],[50.776,6.084,1.2],
    [49.377,10.179,.7],[51.789,11.144,1],[51.906,10.428,1],[52.6245,10.081,.8]],
  // Half timber in the small old towns, brick on the coast, stone along
  // Unter den Linden, lime wash in Munich.
  quarters:[...[[49.377,10.179,600],[51.789,11.144,900],[51.906,10.428,900],[52.6245,10.081,700],[49.4555,11.076,420],[50.98,11.0305,260]]
    .map(at=>[...at,['germany_fachwerk','germany_fachwerk','germany_plain','germany_fachwerk','germany_fachwerk']]),
    ...[[53.5475,9.995,1500],[53.867,10.685,1300],[53.078,8.808,900]].map(at=>[...at,['germany_klinker','germany_klinker','germany_altbau','germany_klinker','germany_plain']]),
    [52.5172,13.393,620,['germany_sandstone','germany_altbau','germany_sandstone','germany_altbau','germany_sandstone']],
    [48.1385,11.576,1500,['germany_plain','germany_altbau','germany_plain','germany_plain','germany_sandstone']]],
  places:[[52.5209,13.3965,50,'stone'],[52.5194,13.3986,32,'stone'],[52.5219,13.3948,32,'stone'],[52.5203,13.3977,32,'stone'],[52.5208,13.3984,24,'stone'],   // Museum Island
    [52.5172,13.4016,60,'stone'],[52.518,13.3969,45,'palace'],[52.5186,13.4083,50,'brick'],[52.5137,13.3921,34,'stone'],                // City palace, Zeughaus, Red Town Hall, Konzerthaus
    [52.5167,13.3947,36,'stone'],[52.5158,13.3947,22,'stone'],[52.5128,13.3925,20,'stone'],[52.5147,13.3923,20,'stone'],                  // Opera, St Hedwig's, the two domes of Gendarmenmarkt
    [52.5202,13.375,90,'glass'],[52.525,13.3694,90,'glass'],[52.507,13.3676,60,'steel'],[52.505,13.335,26,'stone'],                       // Parliament offices, central station, New National Gallery, Memorial Church
    [52.5176,13.3532,50,'palace'],[52.5209,13.2957,120,'palace'],[48.1386,11.5735,40,'brick'],[50.9413,6.9583,60,'stone']],            // Bellevue, Charlottenburg, Munich and Cologne cathedrals
  age:.24,
  tiled:[.7,.2,.94],
  deck:'roof_gravel',
  pitched:[620,19],
},{
  id:'netherlands',
  lands:[[[7.19,53.25],[7.19,53],[7.06,52.82],[7.04,52.65],[7.02,52.63],[6.74,52.63],[6.7,52.58],[6.74,52.56],[6.67,52.54],[6.71,52.46],[6.9,52.43],[6.97,52.45],[7.05,52.37],[7.03,52.23],[6.67,52.05],[6.81,51.96],
      [6.72,51.9],[6.46,51.85],[6.38,51.86],[6.34,51.82],[6.13,51.9],[6.09,51.89],[6.16,51.84],[6.08,51.85],[5.93,51.82],[5.96,51.78],[5.94,51.73],[6.01,51.72],[6.01,51.68],[6.1,51.64],[6.09,51.6],[6.21,51.46],
      [6.19,51.34],[6.06,51.21],[6.06,51.17],[6.13,51.18],[6.15,51.15],[5.94,51.03],[5.85,51.04],[5.87,50.97],[6,50.97],[6,50.93],[6.06,50.91],[6.06,50.85],[5.97,50.79],[6,50.76],[5.99,50.75],[5.97,50.75],
      [5.75,50.77],[5.71,50.75],[5.7,50.8],[5.62,50.83],[5.76,50.96],[5.72,50.96],[5.77,51.06],[5.85,51.1],[5.83,51.16],[5.57,51.21],[5.49,51.29],[5.22,51.26],[5.2,51.31],[5.12,51.31],[5.07,51.37],[5.08,51.44],
      [5.03,51.48],[4.91,51.39],[4.76,51.41],[4.82,51.41],[4.82,51.48],[4.78,51.5],[4.63,51.42],[4.54,51.42],[4.53,51.48],[4.48,51.47],[4.38,51.44],[4.41,51.36],[4.26,51.37],[4.24,51.35],[4.05,51.25],
      [3.9,51.21],[3.79,51.21],[3.59,51.3],[3.52,51.25],[3.4,51.27],[3.36,51.3],[3.36,51.37],[3.2,51.55],[4.2,52.4],[4.55,53.2],[5.4,53.55],[6.5,53.63],[6.6,53.56],[6.9,53.46],[7.02,53.33]]],
  cells:[
    ['netherlands_canal',9.2,7,2,darkBrick,'blank_brick'],
    ['netherlands_painted',8.4,6.4,2,[[250,250,250],[240,234,218],[226,228,224],[234,222,196],[212,206,196],[222,200,176],[204,212,214]]],
    ['netherlands_school',8,5.8,2,redBrick,'blank_brick'],
    ['netherlands_gallery',8.4,5.7,2,slabs],
    ['netherlands_terrace',8.4,5.5,2,redBrick,'blank_brick'],
    ['netherlands_civic',8,9,2,[[250,250,250],[240,226,216],[222,206,196],[246,238,228],[206,188,178],[232,214,196],[226,220,212]]],
    ['netherlands_shops',8,4.4,1],
    ['netherlands_pantiles',5,5,0,clayDark],
  ],
  old:['netherlands_canal','netherlands_painted','netherlands_canal','netherlands_terrace','netherlands_canal','netherlands_school'],
  modern:['netherlands_gallery','netherlands_school','netherlands_terrace','netherlands_gallery','netherlands_terrace'],
  houses:['netherlands_terrace','netherlands_terrace','netherlands_painted','netherlands_terrace'],
  commerce:['netherlands_civic','netherlands_canal','netherlands_school','netherlands_civic'],
  civic:['netherlands_civic'],
  brick:'netherlands_school',
  rear:'netherlands_terrace',
  cores:[[52.3685,4.892,3.1],[52.0905,5.1215,1.3],[52.079,4.309,1.7],[52.159,4.493,1.1],[52.3812,4.6365,1.2],[52.0116,4.359,1],[50.849,5.69,1.1],[53.2175,6.5665,1.2],[51.6885,5.304,1],[51.4995,3.614,.8],[51.8135,4.668,1]],
  // The ring of canals, then the brick of the Amsterdam School around it.
  quarters:[[52.3715,4.8915,1450,['netherlands_canal','netherlands_canal','netherlands_painted','netherlands_canal','netherlands_canal']],
    ...[[52.3465,4.884,1500],[52.3675,4.8545,1250],[52.3545,4.92,900]].map(at=>[...at,['netherlands_school','netherlands_school','netherlands_terrace','netherlands_school','netherlands_canal']])],
  places:[[52.375,4.8963,50,'brick'],[52.3579,4.8798,46,'brick'],[52.3562,4.879,34,'stone'],[52.3738,4.8913,34,'brick'],[52.3743,4.8981,26,'brick'],   // Exchange, Stedelijk, Concertgebouw, New and Old Church
    [52.3644,4.8819,34,'brick'],[52.3742,4.9123,55,'steel'],[52.3844,4.9009,50,'steel'],[52.3681,4.901,70,'brick'],                    // Theatre, NEMO, Eye, town hall and opera
    [52.0799,4.3132,60,'brick'],[52.0907,5.1213,30,'brick']],                                                                          // Binnenhof, the Dom of Utrecht
  age:.26,
  tiled:[.74,.2,.95],
  deck:'roof_gravel',
  pitched:[420,18],
},{
  // Belgium and Luxembourg.
  id:'belgium',
  lands:[[[2.45,51.15],[3.2,51.42],[3.36,51.37],[3.36,51.3],[3.4,51.27],[3.52,51.25],[3.59,51.3],[3.79,51.21],[3.9,51.21],[4.05,51.25],[4.24,51.35],[4.26,51.37],[4.41,51.36],[4.38,51.44],[4.48,51.47],[4.53,51.48],
      [4.54,51.42],[4.63,51.42],[4.78,51.5],[4.82,51.48],[4.82,51.41],[4.76,51.41],[4.91,51.39],[5.03,51.48],[5.08,51.44],[5.07,51.37],[5.12,51.31],[5.2,51.31],[5.22,51.26],[5.49,51.29],[5.57,51.21],
      [5.83,51.16],[5.85,51.1],[5.77,51.06],[5.72,50.96],[5.76,50.96],[5.62,50.83],[5.7,50.8],[5.71,50.75],[5.75,50.77],[5.97,50.75],[5.99,50.75],[6.01,50.71],[6.1,50.7],[6.16,50.62],[6.25,50.61],[6.17,50.52],
      [6.21,50.49],[6.34,50.48],[6.35,50.43],[6.37,50.32],[6.29,50.3],[6.27,50.27],[6.16,50.22],[6.13,50.13],[6.12,50.12],[6.1,50.12],[6.08,50.16],[5.96,50.17],[5.72,49.89],[5.76,49.86],[5.73,49.8],
      [5.85,49.71],[5.89,49.64],[5.81,49.55],[5.79,49.54],[5.78,49.54],[5.64,49.54],[5.6,49.51],[5.46,49.5],[5.4,49.6],[5.3,49.61],[5.26,49.69],[5.17,49.69],[4.97,49.8],[4.86,49.79],[4.86,49.91],[4.78,49.96],
      [4.87,50.12],[4.82,50.16],[4.68,50.08],[4.65,49.98],[4.44,49.93],[4.13,49.97],[4.14,50.03],[4.21,50.06],[4.18,50.13],[4.13,50.13],[4.2,50.26],[4.13,50.26],[4,50.34],[3.9,50.33],[3.76,50.35],[3.7,50.3],
      [3.61,50.48],[3.5,50.49],[3.48,50.52],[3.36,50.49],[3.27,50.53],[3.23,50.7],[3.13,50.78],[2.97,50.76],[2.89,50.7],[2.79,50.72],[2.69,50.81],[2.59,50.85],[2.61,50.96],[2.52,51.09]],
    [[6.12,50.12],[6.11,50.11],[6.12,50],[6.22,49.89],[6.3,49.83],[6.5,49.8],[6.5,49.71],[6.4,49.66],[6.35,49.57],[6.35,49.46],[6.33,49.46],[6.19,49.5],[5.96,49.44],[5.93,49.48],[5.82,49.51],[5.79,49.54],
      [5.81,49.55],[5.89,49.64],[5.85,49.71],[5.73,49.8],[5.76,49.86],[5.72,49.89],[5.96,50.17],[6.08,50.16],[6.1,50.12]]],
  cells:[
    ['belgium_maitre',8.8,7.4,2,[[250,250,250],[240,228,210],[222,206,188],[246,238,224],[206,192,178],[232,212,190],[226,222,214]]],
    ['belgium_rendered',8.4,6,2,limewash],
    ['belgium_eclectic',8.4,6.8,2,redBrick,'blank_brick'],
    ['belgium_sixties',8.4,5.7,2,slabs],
    ['belgium_interwar',8.2,5.8,2,darkBrick,'blank_brick'],
    ['belgium_civic',8,9,2,[[250,250,250],[240,232,218],[226,218,206],[244,238,228],[212,204,194],[236,224,204],[230,226,220]]],
    ['belgium_shops',8,4.4,1],
    ['belgium_tiles',5,5,0,clayDark],
  ],
  old:['belgium_maitre','belgium_eclectic','belgium_maitre','belgium_rendered','belgium_maitre','belgium_eclectic','belgium_maitre','belgium_rendered'],
  modern:['belgium_sixties','belgium_interwar','belgium_sixties','belgium_rendered','belgium_interwar'],
  houses:['belgium_interwar','belgium_rendered','belgium_interwar','belgium_eclectic'],
  commerce:['belgium_civic','belgium_maitre','belgium_sixties','belgium_eclectic'],
  civic:['belgium_civic'],
  brick:'belgium_interwar',
  rear:'belgium_rendered',
  cores:[[50.8445,4.36,3.6],[51.2185,4.409,2.6],[51.0535,3.724,1.8],[51.2085,3.2255,1.4],[50.643,5.572,1.6],[50.879,4.7005,1.1],[51.028,4.4795,1],[50.4635,4.866,1],[50.454,3.952,.9],[50.605,3.388,.9],[49.6105,6.131,1.1]],
  // The guild houses around the Grand-Place, the brick of Bruges and Ghent.
  quarters:[[50.8467,4.3524,170,['belgium_civic','belgium_eclectic','belgium_maitre','belgium_civic','belgium_eclectic']],
    ...[[51.2085,3.2255,1300],[51.0535,3.724,900]].map(at=>[...at,['belgium_eclectic','belgium_rendered','belgium_eclectic','belgium_interwar','belgium_eclectic']])],
  places:[[50.8419,4.3624,80,'palace'],[50.8478,4.3601,36,'stone'],[50.8437,4.3597,40,'stone'],[50.8434,4.3561,50,'concrete'],         // Royal Palace, cathedral, Bozar, royal library
    [50.8417,4.3578,34,'stone'],[50.8473,4.362,40,'palace'],[50.8424,4.3569,36,'palace'],[50.8413,4.3588,40,'palace'],                  // Museums, parliament, palaces around the Sablon
    [50.8388,4.3749,110,'glass'],[50.8436,4.3824,70,'glass'],[51.2203,4.4015,40,'stone'],[49.6107,6.1331,36,'palace']],                  // European quarter, Antwerp cathedral, Grand Ducal palace
  age:.36,
  tiled:[.8,.2,.95],
  deck:'roof_gravel',
  pitched:[480,18],
},{
  id:'czechia',
  lands:[[[14.81,50.86],[14.83,50.86],[14.98,50.86],[15,50.96],[14.96,50.99],[15,51.02],[15.11,50.98],[15.14,51.01],[15.27,50.95],[15.26,50.9],[15.36,50.78],[15.44,50.8],[15.68,50.73],[15.79,50.74],[15.85,50.68],
      [15.97,50.68],[15.98,50.6],[16.09,50.65],[16.18,50.62],[16.23,50.66],[16.33,50.64],[16.43,50.57],[16.35,50.49],[16.21,50.45],[16.2,50.41],[16.26,50.36],[16.34,50.37],[16.57,50.14],[16.66,50.09],
      [16.82,50.19],[16.96,50.23],[17.01,50.22],[16.87,50.41],[16.89,50.43],[17.19,50.38],[17.21,50.34],[17.34,50.31],[17.34,50.26],[17.39,50.27],[17.42,50.24],[17.47,50.27],[17.63,50.26],[17.71,50.31],
      [17.75,50.22],[17.59,50.16],[17.63,50.11],[17.73,50.09],[17.84,49.97],[18.03,50],[18,50.05],[18.29,49.91],[18.37,49.93],[18.48,49.9],[18.56,49.91],[18.62,49.71],[18.79,49.67],[18.84,49.53],[18.83,49.51],
      [18.79,49.51],[18.73,49.48],[18.56,49.49],[18.44,49.4],[18.39,49.39],[18.39,49.34],[18.16,49.26],[18.1,49.07],[18.05,49.03],[17.91,49.01],[17.86,48.92],[17.8,48.92],[17.73,48.86],[17.54,48.81],
      [17.45,48.84],[17.37,48.82],[17.17,48.86],[17.05,48.77],[16.95,48.62],[16.95,48.6],[16.91,48.63],[16.87,48.72],[16.68,48.73],[16.64,48.78],[16.52,48.81],[16.44,48.79],[16.36,48.73],[16.09,48.74],
      [15.82,48.87],[15.68,48.86],[15.27,48.99],[15.24,48.95],[15.14,48.94],[15.14,48.99],[15,49.01],[14.96,48.97],[14.94,48.76],[14.8,48.78],[14.7,48.67],[14.68,48.58],[14.59,48.62],[14.53,48.61],
      [14.46,48.64],[14.33,48.56],[14.07,48.59],[14.01,48.63],[14.03,48.66],[13.99,48.7],[13.86,48.76],[13.82,48.77],[13.8,48.78],[13.61,48.95],[13.52,48.97],[13.46,48.95],[13.3,49.09],[13.18,49.12],[13,49.29],
      [12.88,49.34],[12.78,49.33],[12.64,49.43],[12.5,49.67],[12.38,49.74],[12.45,49.78],[12.52,49.9],[12.46,49.93],[12.45,49.98],[12.25,50.04],[12.18,50.18],[12.08,50.24],[12.11,50.28],[12.08,50.32],
      [12.15,50.31],[12.18,50.27],[12.24,50.26],[12.3,50.16],[12.34,50.26],[12.51,50.39],[12.69,50.39],[12.82,50.44],[12.95,50.4],[13.01,50.49],[13.16,50.5],[13.23,50.58],[13.31,50.58],[13.37,50.63],
      [13.45,50.6],[13.56,50.71],[13.83,50.72],[13.96,50.8],[14.03,50.8],[14.23,50.88],[14.35,50.88],[14.38,50.92],[14.24,50.98],[14.29,51.04],[14.4,51.01],[14.48,51.04],[14.57,50.98],[14.55,50.91],
      [14.63,50.92],[14.61,50.85],[14.74,50.81],[14.79,50.83]]],
  cells:[
    ['czechia_baroque',8.4,6.8,2,pastel],
    ['czechia_plain',8.4,5.8,2,limewash],
    ['czechia_tenement',8.4,7.6,2,stucco],
    ['czechia_panel',8.2,5.6,2,slabs],
    ['czechia_functional',8,6,2,limewash],
    ['czechia_civic',8,9,2,[[250,250,250],[238,228,210],[222,212,196],[244,236,222],[208,198,184],[232,216,192],[226,222,214]]],
    ['czechia_shops',8,4.4,1],
    ['czechia_tiles',5,5,0,clayRed],
  ],
  old:['czechia_tenement','czechia_plain','czechia_baroque','czechia_tenement','czechia_plain','czechia_tenement'],
  modern:['czechia_panel','czechia_functional','czechia_panel','czechia_plain','czechia_functional'],
  houses:['czechia_plain','czechia_plain','czechia_functional','czechia_plain'],
  commerce:['czechia_civic','czechia_tenement','czechia_functional','czechia_civic'],
  civic:['czechia_civic'],
  brick:'czechia_civic',
  rear:'czechia_plain',
  cores:[[50.083,14.425,3.4],[49.1945,16.608,1.7],[49.7475,13.3775,1.2],[49.594,17.251,1.1],[48.811,14.315,.8],[50.224,12.881,1.3],[48.9745,14.4745,.9],[50.768,15.057,1.1],[50.2095,15.832,1],[49.835,18.29,1.3]],
  // Baroque below the castle and in the Old Town, also in the small towns.
  quarters:[[50.0865,14.4185,820,['czechia_baroque','czechia_tenement','czechia_baroque','czechia_plain','czechia_baroque']],
    ...[[50.0885,14.4015,800],[48.811,14.315,700],[49.594,17.251,700]].map(at=>[...at,['czechia_baroque','czechia_plain','czechia_baroque','czechia_plain','czechia_baroque']])],
  places:[[50.0902,14.4003,150,'palace'],[50.0888,14.3899,40,'palace'],[50.0867,14.4159,50,'palace'],[50.0789,14.4309,46,'stone'],      // Castle, Černín Palace, Klementinum, National Museum
    [50.0811,14.4134,36,'stone'],[50.0899,14.4152,36,'stone'],[50.0881,14.4033,34,'stone'],[50.0646,14.4177,30,'stone']],                // National Theatre, Rudolfinum, St Nicholas, Vyšehrad
  age:.24,
  tiled:[.9,.16,.96],
  deck:'roof_gravel',
  pitched:[760,21],
},{
  // Paris and the north, down to Poitiers and Bourges. Farther south and in
  // the Rhône valley roofs are red clay and walls plaster: another set.
  id:'france',
  lands:[[[-5.3,48.7],[-5.3,47.7],[-3.2,46.9],[-2.4,46.6],[-.5,46.7],[1.5,46.4],[3,46.3],[4.6,46.5],[5.9,46.5],[6.1,46.6],[6.45,46.95],[7.04,47.33],[6.88,47.37],[6.99,47.5],[7.17,47.49],[7.2,47.435],[7.4,47.44],[7.5,47.53],[7.585,47.577],
    [7.6,47.66],[7.6,48.12],[7.79,48.55],[8.2,48.97],[7.4,49.17],[7.05,49.12],[6.94,49.21],[6.83,49.16],[6.75,49.17],[6.55,49.42],[6.37,49.46],[5.97,49.465],[5.8,49.54],[5.45,49.5],[4.86,49.79],[4.84,50.15],[4.2,49.97],[4.1,50.3],
    [3.65,50.4],[3.27,50.53],[3.2,50.74],[2.65,50.83],[2.56,51.1],[1.75,51.05],[1.45,50.85],[.6,50.2],[-.5,49.95],[-1.8,49.85],[-2,49.75],[-1.98,49.6],[-1.75,48.95],[-2.3,48.85],[-3.5,49]]],
  cells:[
    ['france_haussmann',9.6,6.8,2,lutetian],
    ['france_old_plaster',8.8,6,2,render],
    ['france_brick',8.8,6.2,2,redBrick,'blank_brick'],
    ['france_slab',8,6,2,precast],
    ['france_thirties',8,6.4,2,render],
    ['france_civic',8,9,2,lutetian],
    ['france_shops',8,4.4,1],
    ['france_zinc',5,5,0,[[224,227,231],[200,204,210],[242,243,244],[182,186,194],[214,214,211],[152,157,167],[212,170,146]]],
  ],
  old:['france_haussmann','france_haussmann','france_old_plaster','france_haussmann','france_old_plaster','france_thirties','france_haussmann','france_old_plaster'],
  modern:['france_slab','france_brick','france_thirties','france_slab','france_old_plaster'],
  houses:['france_old_plaster','france_thirties','france_old_plaster','france_brick'],
  commerce:['france_haussmann','france_haussmann','france_thirties','france_civic'],
  civic:['france_civic'],
  brick:'france_brick',
  rear:'france_old_plaster',
  cores:[[48.865,2.335,4.6],[48.803,2.128,1.4],[50.6372,3.0634,1.5],[48.5819,7.7508,1.5],[49.4414,1.0935,1.4],[49.2554,4.0325,1.4],
    [47.2158,-1.5556,1.6],[48.1115,-1.68,1.3],[47.3222,5.0415,1.3],[47.3946,.6848,1.3],[47.902,1.906,1.2],[48.6925,6.1836,1.4]],
  // Flemish brick in Lille and its neighbours.
  quarters:[[48.8556,2.3655,115,['france_brick','france_brick','france_brick','france_old_plaster']],                         // Place des Vosges, Lille
    [50.66,3.1,14000,['france_brick','france_brick','france_old_plaster','france_brick','france_haussmann']]],
  places:[[48.8462,2.3459,40,'stone'],[48.872,2.3316,40,'stone'],[48.87,2.3245,25,'stone'],   // Panthéon, Opéra, Madeleine
    [48.8511,2.3348,60,'stone'],[48.8634,2.3452,32,'stone'],[48.8661,2.3125,60,'stone'],       // Saint-Sulpice, Saint-Eustache, Grand Palais
    [48.8405,2.342,50,'stone'],[48.8762,2.3188,43,'stone'],[48.858,2.349,14,'stone'],            // Val-de-Grâce, Saint-Augustin, Tour Saint-Jacques
    [48.8564,2.3525,36,'stone'],[48.8555,2.345,102,'stone'],[48.8875,2.3418,12,'stone'],      // Hôtel de Ville, Palais de Justice, the water tower of Montmartre
    [48.8543,2.3471,80,'stone'],[48.8557,2.3468,62,'stone'],[48.861,2.3352,135,'palace'],[48.86154,2.33748,14,'palace'],[48.86173,2.33684,14,'palace'],   // the police headquarters, the Commercial Court, the Louvre
    [48.86,2.3265,22,'palace'],[48.85402,2.33385,24,'stone'],                                    // Musée d'Orsay, Saint-Germain-des-Prés
    [48.86917,2.3556,14,'arch']],                                                                // Porte Saint-Martin
  palaces:[[48.86148,2.33517,25,21]],
  age:.3,
  tiled:[.85,.22,.94],
  deck:'roof_gravel',
  pitched:[900,24],
},{
  id:'uk',
  lands:[[[-6.5,49.8],[-3,50.05],[0,50.5],[1.05,50.8],[1.5,51.1],[1.75,51.6],[2,52.5],[1.7,53.05],[.5,53.7],[-1,55.2],[-1.5,57.8],[-.5,61],[-2.5,60.6],[-8,58.6],[-7.8,56.5],[-6.5,55.55],[-5.35,55],[-5.2,54.5],[-5,53.5],[-5.6,51.9]],
    // The Irish border winds from town to town.
    [[-8.17,54.46],[-8.05,54.51],[-7.85,54.53],[-7.78,54.57],[-7.85,54.64],[-7.91,54.69],[-7.75,54.71],[-7.6,54.745],[-7.474,54.828],[-7.45,54.88],[-7.4,54.95],[-7.4,55.01],[-7.27,55.05],
      [-7.05,55.14],[-7,55.18],[-6.95,55.25],[-6.5,55.33],[-6,55.32],[-5.36,54.95],[-5.3,54.4],[-5.85,54],[-6.12,54.035],[-6.265,54.095],[-6.36,54.085],[-6.45,54.06],[-6.62,54.04],[-6.66,54.07],
      [-6.64,54.17],[-6.75,54.2],[-6.81,54.27],[-6.87,54.28],[-6.87,54.34],[-6.96,54.375],[-7.03,54.42],[-7.16,54.335],[-7.2,54.3],[-7.14,54.225],[-7.26,54.2],[-7.28,54.13],[-7.55,54.12],
      [-7.65,54.17],[-7.72,54.21],[-7.86,54.215],[-7.877,54.292],[-8.02,54.36],[-8.17,54.44]]],
  cells:[
    ['uk_georgian',9.2,6.5,2,stock,'blank_brick'],
    ['uk_stucco',9.2,7.2,2,painted],
    ['uk_victorian',9.6,6.4,2,redBrick,'blank_brick'],
    ['uk_council',8,5.8,2,redBrick,'blank_brick'],
    ['uk_semi',8.4,5.6,2,pebble],
    ['uk_portland',8,9,2,pale],
    ['uk_shops',8,4.4,1],
    ['uk_slate',5,5,0,[[206,212,222],[180,186,197],[230,231,232],[198,200,204],[208,160,136],[156,162,173],[216,212,206]]],
  ],
  old:['uk_georgian','uk_stucco','uk_georgian','uk_victorian','uk_stucco','uk_georgian'],
  modern:['uk_council','uk_council','uk_victorian','uk_georgian'],
  houses:['uk_semi','uk_semi','uk_victorian','uk_semi'],
  commerce:['uk_portland','uk_victorian','uk_stucco','uk_georgian'],
  civic:['uk_portland'],
  brick:'uk_victorian',
  rear:'uk_georgian',
  // Unmeasured blocks are raised inside a core. London's terraces are
  // lower than that from some 4 km on.
  cores:[[51.513,-.133,2.8],[55.9505,-3.1935,1.7],[55.861,-4.257,1.4],[51.3829,-2.3601,1.3],[53.4794,-2.2446,1.1],[53.4048,-2.9816,1.2],
    [52.4797,-1.9026,1],[51.4551,-2.5966,1.1],[54.9714,-1.6132,1],[53.9593,-1.0815,.9],[51.752,-1.2577,.9],[54.5968,-5.9301,1]],
  // White stucco in Belgravia and Pimlico, South Kensington, Bayswater and
  // Notting Hill, Primrose Hill. Pale stone in Bath, Edinburgh and
  // Glasgow, along Regent Street and around the Bank.
  quarters:[[51.4992,-.1535,190,['uk_stucco']],...[[51.4925,-.141,1000],[51.4985,-.153,620],[51.4945,-.178,900],[51.5135,-.187,1000],[51.539,-.156,600]]
    .map(at=>[...at,['uk_stucco','uk_stucco','uk_georgian','uk_stucco','uk_stucco']]),
    ...[[51.3829,-2.3601,3500],[55.9505,-3.1935,4500],[55.861,-4.257,5000]].map(at=>[...at,['uk_portland','uk_stucco','uk_portland','uk_portland','uk_georgian']]),
    ...[[51.5105,-.1385,210],[51.5135,-.1405,150],[51.516,-.1417,170],[51.5131,-.0905,330]].map(at=>[...at,['uk_portland','uk_portland','uk_stucco','uk_portland']])],
  places:[[51.49885,-.12801,50,'castle'],                                                       // the Deanery and Dean's Yard, low and unmeasured
    [51.5086,-.07602,12,'stone'],[51.50892,-.07717,14,'castle'],[51.50781,-.07782,22,'castle'],  // the Waterloo Block, Legge's Mount and the western gate
    [51.51315,-.15893,14,'arch'],[51.50256,-.15083,14,'arch'],                                   // Marble Arch, Wellington Arch
    [51.4993,-.1273,75,'stone'],[51.49997,-.12675,36,'stone'],[51.496,-.1397,40,'brick'],[51.508,-.0759,128,'castle'],   // Westminster Abbey and Cathedral, the Tower
    [51.4963,-.1764,45,'stone'],[51.4966,-.1719,50,'stone'],[51.5135,-.1133,86,'stone'],         // the museums of South Kensington, Law Courts
    [51.5061,-.0896,28,'stone'],[51.5009,-.1774,36,'brick'],                                     // Southwark Cathedral, Albert Hall
    [51.5025,-.1288,95,'stone'],[51.5042,-.1247,85,'stone'],[51.514,-.0885,58,'stone'],          // Whitehall, the Bank of England
    [51.511,-.1171,66,'stone'],[51.5089,-.1283,60,'stone'],[51.5193,-.1268,84,'stone'],           // Somerset House, National Gallery, British Museum
    [51.5058,-.1168,30,'stone'],[51.5064,-.1159,75,'concrete'],[51.5072,-.1139,45,'concrete'],   // Festival Hall, Hayward Gallery, National Theatre
    [51.5066,-.0813,48,'steel'],[51.5048,-.0787,20,'glass']],                                    // HMS Belfast, the former City Hall
  age:.3,
  tiled:[.62,.3,.97],
  deck:'roof_gravel',
  pitched:[520,16],
}];

for(const r of regions) {
  r.named={};
  r.age??=.2;
  r.places??=[];
  r.palaces??=[];
  r.quarters??=[];
  r.pitched??=[450,16];
  r.cells=r.cells.map(([name,width,height,floors,tints=pale,side='blank_stucco'],slot)=>
    r.named[name]={name,width,height,floors,index:regionalLayer+slot,tints,side,regional:true,whole:!!r.whole?.includes(name)});
  for(const use of ['old','modern','houses','commerce','civic'])r[use]=r[use].map(name=>r.named[name]);
  r.quarters=r.quarters.map(([lat,lon,d,walls])=>[lat,lon,d,walls.map(name=>r.named[name])]);
  r.rear=r.named[r.rear];
  r.brick=r.named[r.brick];
  [r.ground,r.roof]=r.cells.slice(6);
  r.boxes=r.lands.map(ring=>[0,1].map(i=>ring.map(p=>p[i])).map(a=>[Math.min(...a),Math.max(...a)]));
}

function inside(ring,lon,lat) {
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [x,y]=ring[i],[X,Y]=ring[j];
    if(y>lat!==Y>lat&&lon<(X-x)*(lat-y)/(Y-y)+x)hit=!hit;
  }
  return hit;
}
// Every building of a z14 cell asks with the same centre.
let lastLat=NaN,lastLon=NaN,last=null,share=0;
const covers=(r,lat,lon)=>r.boxes.some(([[w,e],[s,n]],i)=>
  lon>=w&&lon<=e&&lat>=s&&lat<=n&&inside(r.lands[i],lon,lat));
export function regionAt(lat,lon) {
  if(lat===lastLat&&lon===lastLon)return last;
  lastLat=lat;lastLon=lon;
  last=regions.find(r=>covers(r,lat,lon))||null;
  share=last?oldShare(last,lat,lon):0;
  return last;
}
/** Some 15 km past the border of a country. A flight along the border does
 * not exchange the sets at every turn. */
export function leftRegion(id,lat,lon) {
  const r=regions.find(r=>r.id===id),x=.14/Math.cos(lat*Math.PI/180);
  return !r||[-1,0,1].every(i=>[-1,0,1].every(j=>!covers(r,lat+.14*i,lon+x*j)));
}
function oldShare(r,lat,lon) {
  let share=r.age;
  for(const [y,x,km] of r.cores) {
    const d=Math.hypot(lat-y,(lon-x)*Math.cos(lat*Math.PI/180))*111.195/km;
    share=Math.max(share,Math.min(.96,1.94-.98*d));
  }
  return share;
}

// The entry of a list around a point cx, cz metres east and south of the
// centre of a cell.
function around(list,lat,lon,{cx=0,cz=0},fits) {
  if(!list.length)return;
  const north=lat*111195-cz,k=Math.cos(lat*Math.PI/180)*111195,east=lon*k+cx;
  return list.find(e=>Math.hypot(e[0]*111195-north,e[1]*k-east)<e[2]&&(!fits||fits(e[3])))?.[3];
}
/** The kind of a monument, a key of `finishes`. A church among ruins is none. */
const placeAt=(r,lat,lon,plan)=>r&&around(r.places,lat,lon,plan,kind=>kind!=='ruin'||plan.height<12);
// Inside an old town, and not only on its outskirts.
const core=r=>r&&share>.35;

// The far layer stores the top 8 bits of a building's key. Near and far
// draw every choice from these alone, so that a block keeps its colours
// while the detailed building replaces it.
const draw=(seed,n)=>(Math.imul(seed+1,0x9e3779b1)^Math.imul(seed+7,0x5bd1e995+2*n)>>>5)>>>(24-n)&255;
export const regionalTint=(cell,seed)=>cell.tints[draw(seed,cell.floors?4:7)%cell.tints.length];

/** The tiles say 5 m where nobody has measured a building: four of five
 * in Rome. A block of an old town gets the usual height instead. The
 * skyline archive is packed from source heights and has nothing below 7 m.
 * The low parts of a monument rise too. A ruin stays as it is, and so does
 * anything long and thin: a city wall, a greenhouse. */
export function regionalHeight({area,perimeter=0,height,base,seed,zone,cx,cz},lat,lon) {
  if(height!==5||base||area<60||area>430&&2*area<4.5*perimeter||/^(industrial|railway|parking)$/.test(zone))return height;
  const r=regionAt(lat,lon);
  if(!core(r)||draw(seed,1)/256>=share||/^(ruin|castle|steel|glass)$/.test(placeAt(r,lat,lon,{cx,cz,height})))return height;
  return area<140?8+draw(seed,8)/51:12+draw(seed,8)/28;
}
// Wall and roof of each kind of place. 'civic', 'brick' and 'roof' are the
// region's own.
const finishes={
  stone:['civic','roof_membrane'],brick:['brick','roof_membrane'],palace:['civic','roof'],
  arch:['blank_stucco','roof_membrane'],ruin:['blank_brick','roof_gravel'],castle:['blank_stucco','roof_gravel'],
  concrete:['industrial_concrete','roof_concrete'],steel:['industrial_metal','roof_metal'],glass:['glass_blue','roof_membrane'],
};
/** A monument, or a wide low block of an old town, which is no factory. */
export function regionalPlace(r,plan,lat,lon) {
  let kind=placeAt(r,lat,lon,plan);
  // The keep has windows, the walls around it have none.
  if(kind==='castle'&&plan.height>21)kind='stone';
  if(!kind)return null;
  const own={civic:r.civic[0],brick:r.brick||'blank_brick',roof:r.roof},[wall,roof]=finishes[kind];
  return {wall:own[wall]||wall,roof:own[roof]||roof};
}
/** The height of a palace whose outline is drawn although the map hides it. */
export const wholePalace=(plan,lat,lon)=>{
  const r=regionAt(lat,lon);
  return r&&around(r.palaces,lat,lon,plan);
};
export const noFactory=core;

/** Wall, street floor and roof of an ordinary building in region r, which
 * regionAt() has just found for this place. roof undefined: a flat deck. */
export function regionalStyle(r,{area,height,key,cx,cz},{civic,commercial}) {
  const seed=key>>>24;
  const district=around(r.quarters,lastLat,lastLon,{cx,cz});
  const old=draw(seed,1)/256<(district?Math.max(share,.88):share);
  const house=!civic&&!commercial&&area<380&&height<9;
  const list=civic?r.civic:commercial?r.commerce:old?district||r.old:house?r.houses:r.modern;
  const wall=list[draw(seed,3)%list.length];
  // Tall post-war blocks end in a terrace.
  const tiled=!old&&height>22?0:r.tiled[house?2:old?0:1];
  return {wall,
    ground:civic||house&&key%4?undefined:r.ground,
    roof:draw(seed,6)/256<tiled?r.roof:undefined};
}

/** The far layer stores only cells of the base atlas. Give its ordinary
 * walls and roofs the same set as the buildings that replace them. */
const plain=/^(apartment_|house_siding|sunset_house|victorian|edwardian|rear_stucco|modern_midrise)/;
const office=/^(glass_|office_|piers_light|grid_precast|ribbon_light)/;
const factory=/^(brick_warehouse|industrial_|pier_shed)/;
const deck=/^roof_(gravel|tar|membrane|shingle|tile)$/;
export function regionalSkyline(style,lat,lon,{area,height,seed,cx,cz},named) {
  const r=regionAt(lat,lon),place=regionalPlace(r,{cx,cz,height},lat,lon);
  if(place) {
    style.wall=style.side=named[place.wall]||place.wall;style.roof=named[place.roof]||place.roof;
    if(style.wall.regional)style.tint=regionalTint(style.wall,seed);
    if(style.roof.regional)style.roofTint=regionalTint(style.roof,seed);
    return style;
  }
  if(!r||height>=38)return style;
  const civic=style.wall.name==='civic_stone',commercial=style.wall.name==='deco_stone'||height>23&&office.test(style.wall.name);
  // The archive took a wide block of unknown height for a factory.
  const hall=core(r)&&area>1700&&factory.test(style.wall.name);
  if(civic||commercial||hall||plain.test(style.wall.name)) {
    const {wall,roof}=regionalStyle(r,{area,height,key:seed<<24,cx,cz},{civic,commercial});
    style.wall=style.side=wall;style.tint=regionalTint(wall,seed);
    if(roof&&(hall||deck.test(style.roof.name)))style.roof=roof;
  }
  if(style.roof.name==='roof_tile')style.roof=r.roof;
  if(style.roof.name==='roof_tar'&&r.deck)style.roof=named[r.deck];
  if(style.roof===r.roof)style.roofTint=regionalTint(r.roof,seed);
  return style;
}
