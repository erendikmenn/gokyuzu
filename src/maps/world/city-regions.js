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

// North America. Brown sandstone; bricks from buff to oxblood; boarded walls
// in white, sage and barn red; the pastels of South Beach; asphalt shingles.
const brownstone=paint([[128,94,74],[112,82,66],[142,108,86],[158,134,110],[178,166,146],[134,78,62],[104,88,80]],[205,200,190]);
const pressed=paint([[164,104,80],[138,84,68],[182,136,104],[120,80,66],[172,120,92],[150,112,88],[194,160,126]],[194,150,124]);
const buff=paint([[196,176,140],[176,150,116],[206,196,176],[160,112,82],[148,92,72],[186,160,124],[132,104,84]],[212,198,176]);
const postwar=paint([[168,108,84],[150,92,72],[186,160,132],[206,190,168],[134,96,80],[176,128,98],[158,120,100]],[206,178,154]);
const boards=paint([[238,236,230],[206,212,214],[222,214,190],[176,188,172],[196,180,154],[160,172,184],[166,92,76]],[240,238,232]);
const shingles=paint([[96,96,98],[118,110,102],[84,86,90],[132,126,120],[110,96,84],[92,104,98],[146,144,142]],[180,179,177]);
const pastel=paint([[244,238,224],[240,186,172],[242,218,142],[160,220,202],[160,200,228],[240,182,138],[210,190,226]],[247,246,241]);
const boom=paint([[230,218,190],[226,200,164],[218,178,150],[234,228,212],[212,190,150],[222,208,178],[204,160,132]],[236,230,218]);
const seaside=paint([[240,239,234],[230,228,220],[236,226,208],[220,226,228],[240,232,222],[212,208,200],[228,214,194]],[242,241,236]);
const barrel=paint([[184,180,172],[178,104,74],[170,122,94],[150,148,144],[186,142,118],[142,92,72],[172,164,150]],[190,186,180]);
const mission=paint([[240,234,222],[232,220,196],[222,200,166],[236,228,216],[212,184,150],[226,206,186],[206,196,178]],[242,236,226]);
const tract=paint([[238,232,218],[222,206,178],[206,190,164],[232,216,190],[196,186,170],[214,192,170],[186,196,190]],[240,236,226]);
const spring=paint([[190,160,126],[170,116,88],[204,188,158],[150,98,78],[194,176,146],[178,140,104],[134,112,94]],[206,190,162]);
const clay=paint([[176,104,74],[160,92,66],[186,122,88],[142,100,80],[150,140,128],[186,136,104],[124,110,100]],[190,186,180]);
const bedford=paint([[186,180,166],[168,162,150],[196,188,168],[150,146,138],[178,160,134],[156,110,88],[202,196,180]],[208,204,194]);
const common=paint([[150,92,70],[128,80,64],[172,128,96],[182,146,112],[140,104,82],[160,84,64],[118,92,80]],[190,148,122]);
const glazed=paint([[234,226,206],[222,210,184],[240,236,226],[206,192,166],[196,204,190],[214,196,168],[186,176,160]],[240,236,226]);
const frame=paint([[222,218,208],[200,196,188],[176,172,164],[214,204,184],[230,228,222],[188,176,158],[156,154,150]],[232,229,222]);
const montreal=paint([[186,184,176],[166,164,158],[198,194,182],[148,146,142],[176,164,146],[158,108,88],[204,202,196]],[210,208,200]);
const walkUp=paint([[168,124,92],[150,98,74],[188,158,118],[136,92,74],[176,140,104],[160,110,84],[196,174,140]],[204,178,146]);
// Towers of an unknown colour.
const manhattan=[[236,222,194],[222,204,172],[206,198,184],[240,236,226],[196,170,138],[178,176,170],[214,190,156]];
const bright=[[248,247,242],[240,236,226],[226,232,234],[246,238,222],[214,224,228],[236,228,214],[232,232,228]];
const smoked=[[178,176,170],[206,200,188],[150,156,160],[222,214,198],[190,198,204],[166,158,146],[232,228,218]];

// The border of Canada from the Pacific to Lake Erie and on to the Bay of
// Fundy. Both sides use these points: an outline that reached far into a
// neighbour would keep its set over the neighbour's cities (leftRegion).
// Thinned from Natural Earth 1:10m, moved to the middle of the river where
// a city stands on both banks.
const lakes=[
  [-124.76,48.49],[-123.585,48.213],[-123.273,48.267],[-123.119,48.415],[-123.26,48.683],[-123.003,48.785],[-123.313,49],[-123.093,49],[-122.873,49],[-95.177,49],[-95.161,49.369],
  [-94.839,49.309],[-94.711,48.808],[-94.593,48.726],[-93.6,48.526],[-93.492,48.542],[-93.46,48.557],[-93.451,48.597],[-93.386,48.615],[-93.258,48.63],[-93.132,48.625],[-92.649,48.536],
  [-92.719,48.46],[-92.491,48.433],[-92.372,48.223],[-92.07,48.347],[-91.428,48.036],[-90.874,48.234],[-90.75,48.084],[-90.12,48.115],[-89.92,47.987],[-89.364,47.98],[-88.347,48.299],
  [-84.879,46.898],[-84.694,46.565],[-84.567,46.461],[-84.492,46.457],[-84.423,46.512],[-84.352,46.523],[-84.305,46.502],[-84.197,46.546],[-84.11,46.526],[-84.159,46.433],[-84.105,46.348],
  [-84.119,46.314],[-83.965,46.063],[-83.614,46.116],[-83.474,46.023],[-83.637,45.774],[-82.548,45.335],[-82.145,43.601],[-82.411,43.051],[-82.415,42.983],[-82.465,42.884],[-82.483,42.719],
  [-82.526,42.62],[-82.576,42.572],[-82.644,42.558],[-82.8,42.418],[-82.924,42.352],[-82.959,42.339],[-83.019,42.329],[-83.052,42.321],[-83.079,42.309],[-83.129,42.24],[-83.14,42.116],[-83.159,42.046],[-83.157,42],
  [-83.097,41.876],[-82.711,41.68],[-82.425,41.677],[-81.277,42.209],[-80.247,42.365]],
  seaway=[
  [-78.963,42.84],[-78.904,42.889],[-78.909,42.93],[-78.915,42.948],[-78.984,42.976],[-79.032,43.013],[-79.023,43.062],[-79.045,43.069],[-79.0755,43.0765],[-79.0677,43.0902],[-79.0583,43.109],[-79.066,43.119],[-79.046,43.155],[-79.049,43.171],[-79.092,43.343],[-79.174,43.465],
  [-78.688,43.632],[-76.842,43.626],[-76.455,44.084],[-76.317,44.185],[-76.186,44.226],[-76.169,44.242],[-76.179,44.279],[-76.15,44.305],[-75.87,44.409],[-75.74,44.525],[-75.67,44.578],
  [-75.56,44.655],[-75.015,44.966],[-74.868,45.01],[-74.696,44.998],[-72.003,45.011],[-71.803,45.012],[-71.504,45.014],[-71.334,45.289],[-71.16,45.246],[-70.993,45.348],[-70.892,45.235],
  [-70.813,45.423],[-70.654,45.395],[-70.73,45.508],[-70.263,45.923],[-70.281,46.212],[-70.074,46.42],[-70.008,46.704],[-69.251,47.453],[-69.07,47.432],[-69.057,47.269],[-68.906,47.19],
  [-68.626,47.255],[-68.467,47.306],[-68.435,47.291],[-68.386,47.302],[-68.382,47.328],[-68.348,47.359],[-68.3,47.368],[-68.246,47.361],[-68.184,47.333],[-68.039,47.245],[-67.809,47.075],
  [-67.807,45.713],[-67.431,45.598],[-67.429,45.387],[-67.475,45.282],[-67.428,45.237],[-67.356,45.166],[-67.319,45.154],[-67.3,45.187],[-67.277,45.19],[-67.25,45.187],[-67.176,45.179],
  [-66.95,44.85]],
  // From the Beaufort Sea to the Dixon Entrance.
  alaska=[
  [-141,70],[-141.01,69.65],[-140.995,60.304],[-140.016,60.187],[-139.68,60.327],[-139.079,60.341],[-139.182,60.073],
  [-137.611,59.239],[-137.487,58.9],[-136.569,59.172],[-136.468,59.462],[-136.275,59.486],[-136.35,59.592],[-136.258,59.622],[-135.483,59.792],[-135.088,59.607],[-135.016,59.543],
  [-135.096,59.419],[-134.958,59.281],[-134.692,59.235],[-134.222,58.843],[-133.831,58.718],[-133.392,58.404],[-132.231,57.197],[-132.341,57.08],[-132.032,57.028],[-132.107,56.859],
  [-131.872,56.793],[-131.826,56.593],[-131.56,56.594],[-130.76,56.345],[-130.404,56.122],[-130.072,56.084],[-130.017,55.919],[-130.144,55.724],[-129.978,55.273],[-130.621,54.708],
  [-131.5,54.65],[-133.6,54.45]];
/* id       the folder under regions/ and the name in the statistics
 * lands    rings of [lon,lat], a rough outline of the country
 * cells    [name, width, height, storeys, tints, side]: metres per
 *          repeat, colours, and the windowless wall (default stucco)
 * old, modern, houses, commerce, civic   which walls stand where. A name
 *          may repeat to make it more common.
 * cores    [lat, lon, km]: old towns. Inside the radius nearly every
 *          building is old, at twice the radius nearly none.
 * quarters [lat, lon, metres, walls, [least, most]]: districts whose old
 *          houses are mostly of one kind. The optional last pair is the
 *          height in metres of their unmeasured houses inside a core.
 * whole    cells whose middle cuts a window or a balcony. Half of one is
 *          never shown, a narrow front stays blank
 * slim     cells whose last quarter holds one whole window, for the narrow
 *          sides of a bay
 * house    a small building below this height in metres is a house (9)
 * places   [lat, lon, metres, kind]: single monuments which are no house.
 *          'stone' has the civic wall and a flat roof, 'brick' the wall
 *          named by brick, 'ruin' bare masonry
 * age      the share of old buildings everywhere else
 * brick    the wall of brick monuments
 * rear     the wall in the courtyards of the other old buildings
 * deck     a flat roof in place of black tar, where that is rare
 * towers   {office, flats, tints}: walls above 38 m, by the use of the
 *          building, shared cells or the region's own, and the colours of
 *          the shared ones. Without it the towers are those of everywhere
 * rise     [least, most]: the same height range for the unmeasured houses
 *          of every core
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
    [41.8922,12.4862,300,'ruin'],[41.8886,12.4873,300,'ruin'],            // the Forums, the Palatine
    [41.879,12.4925,190,'ruin'],[41.8899,12.4945,60,'ruin'],              // Caracalla, Ludus Magnus
    [41.8898,12.4907,12,'arch'],[41.8906,12.4909,48,'ruin'],             // Arch of Constantine, Meta Sudans and the base of the Colossus
    [41.8793,12.5007,12,'ruin'],[41.8825,12.4944,40,'ruin'],              // the Aurelian Walls, the greenhouses of San Sisto
    [41.8914,12.4951,15,'ruin'],[41.8912,12.4966,15,'ruin'],[41.8925,12.4939,15,'ruin'],   // the Baths of Trajan
    [41.8744,12.4939,12,'ruin'],[41.8734,12.4992,12,'ruin'],[41.8737,12.5022,10,'ruin'],[41.875,12.5028,12,'ruin'],     // the walls from Porta Ardeatina to Porta Latina,
    [41.8824,12.4992,10,'ruin'],[41.8883,12.5172,10,'ruin'],[41.8895,12.5181,10,'ruin'],[41.8902,12.5163,10,'ruin'],    // by Porta Metronia, around Santa Croce
    [41.8951,12.5127,10,'ruin'],[41.897,12.5107,10,'ruin']],              // and up to Porta Tiburtina
  age:.22,
  tiled:[.86,.24,.93],
  pitched:[650,21],
},{
  // Paris and the north, down to Poitiers and Bourges. Farther south and in
  // the Rhône valley roofs are red clay and walls plaster: another set.
  id:'france',
  lands:[[[-5.3,48.7],[-5.3,47.7],[-3.2,46.9],[-2.4,46.6],[-.5,46.7],[1.5,46.4],[3,46.3],[4.6,46.5],[5.9,46.5],[6.1,46.6],[6.45,46.95],[7.04,47.33],[6.88,47.37],[6.99,47.5],[7.17,47.49],[7.2,47.435],[7.4,47.44],[7.5,47.53],[7.585,47.577],
    [7.6,47.66],[7.53,47.75],[7.545,47.85],[7.575,47.95],[7.565,48.03],[7.58,48.12],[7.79,48.55],[8.2,48.97],[7.4,49.17],[7.05,49.12],[6.94,49.21],[6.83,49.16],[6.75,49.17],[6.55,49.42],[6.37,49.46],[5.97,49.465],[5.8,49.54],[5.45,49.5],[4.86,49.79],[4.84,50.15],[4.2,49.97],[4.1,50.3],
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
    [48.86,2.3265,22,'palace'],[48.86604,2.31497,24,'palace'],[48.85402,2.33385,24,'stone'],[48.85402,2.3343,33,'stone'],                                    // Musée d'Orsay, Petit Palais, Saint-Germain-des-Prés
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
  // Belgrave Square, Eaton Square, Queen's Gate: terraces without shops.
  quiet:[[51.4985,-.1535,205,true],[51.4957,-.1508,175,true],[51.4985,-.1797,260,true]],
  places:[[51.5046,-.16955,16,'low'],[51.48525,-.13456,12,'low'],                                // the Serpentine Lido, the Westminster Boating Base
    [51.49885,-.12801,50,'castle'],[51.49926,-.12862,11,'stone'],[51.49916,-.12705,5,'arch'],                                                       // the Deanery and Dean's Yard, low and unmeasured, the west range, a turret of the chapter house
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
},{
  id:'canada',
  lands:[[...lakes,...seaway,
      [-66.85,44.45],[-66.3,43.1],[-60,44.9],[-59.4,46.2],[-59.6,47.4],[-57.4,47.35],[-56.6,47],[-56,46.88],[-55.4,46.6],[-52.4,46.4],[-52,49],[-55.3,53.5],[-60,58],[-60.5,66],[-74,76.5],
      [-74,78.5],[-61,82.4],[-65,83.5],[-95,82],[-126,76],[-126,71.5],...alaska,[-131.5,51.5],[-128.8,50.2],[-125.6,48.4]]],
  cells:[
    ['canada_bay_and_gable',8.8,6.7,2,pressed,'blank_brick'],
    ['canada_plex',8.8,6.2,2,montreal,'blank_brick'],
    ['canada_walk_up',8.2,5.9,2,walkUp,'blank_brick'],
    ['canada_slab',8,5.7,2,frame],
    ['canada_house',8.4,5.6,2,boards],
    ['canada_sandstone',8,8.8,2,pale],
    ['canada_shops',8,4.4,1],
    ['canada_shingle',5,5,0,shingles],
  ],
  old:['canada_walk_up','canada_bay_and_gable','canada_walk_up','canada_walk_up','canada_bay_and_gable'],
  modern:['canada_slab','canada_walk_up','canada_slab'],
  houses:['canada_house','canada_house','canada_walk_up','canada_house'],
  commerce:['canada_walk_up','canada_slab','canada_sandstone','canada_slab'],
  civic:['canada_sandstone'],
  brick:'canada_walk_up',
  rear:'canada_walk_up',
  cores:[[43.655,-79.395,4.4],[45.515,-73.575,5],[46.812,-71.212,1.6],[45.42,-75.695,1.8],[49.28,-123.115,1.6],[44.648,-63.575,1.2],
    [49.898,-97.139,1.3],[43.256,-79.87,1.3],[48.427,-123.365,1],[51.047,-114.07,.9],[53.543,-113.49,.9]],
  // Outside stairs in Montréal and Québec, bay windows and gables in Toronto.
  quarters:[[45.525,-73.59,7500,['canada_plex','canada_plex','canada_walk_up','canada_plex','canada_plex']],[46.812,-71.212,4000,['canada_plex','canada_sandstone','canada_plex','canada_walk_up']],
    [43.656,-79.4,6000,['canada_bay_and_gable','canada_bay_and_gable','canada_walk_up','canada_bay_and_gable']]],
  // Toronto: Old City Hall, the Legislature, Casa Loma, Union Station, the
  // Museum. Ottawa: Parliament Hill, Château Laurier. Québec and
  // Montréal: Château Frontenac, Notre-Dame, City Hall, the Oratory.
  places:[[43.6527,-79.3818,45,'stone'],[43.6626,-79.3916,60,'stone'],[43.6781,-79.4094,30,'stone'],[43.6447,-79.3804,90,'stone'],[43.6677,-79.3947,65,'stone'],
    [45.4246,-75.6995,170,'stone'],[45.4256,-75.6952,50,'stone'],[46.8118,-71.2055,60,'brick'],[45.5044,-73.556,35,'stone'],[45.5088,-73.5541,30,'stone'],[45.492,-73.6169,55,'stone']],
  towers:{office:['glass_blue','glass_dark','glass_sky','piers_light','glass_blue','grid_precast','office_concrete','glass_green'],
    flats:['glass_res','canada_slab','glass_res','canada_slab','highrise_res','glass_res'],tints:smoked},
  age:.05,
  rise:[5.5,13],
  tiled:[.3,.05,.96],
  pitched:[520,12],
},{
  id:'us_florida',
  lands:[[[-87.75,30.1],[-87.45,30.45],[-87.6,31],[-85,31],[-84.86,30.7],[-82.21,30.57],[-82.05,30.36],[-82.02,30.75],[-81.2,30.72],[-79.85,27.5],[-79.85,25.2],[-81.6,24.3],[-83.1,24.4],[-83.3,28],[-84.2,29.6],[-85.4,29.4]]],
  cells:[
    ['us_florida_deco',8.4,6.2,2,pastel],
    ['us_florida_mediterranean',8,6.4,2,boom],
    ['us_florida_gallery',8,5.8,2,pastel],
    ['us_florida_condominium',8,6.2,2,seaside],
    ['us_florida_block',8.4,5.6,2,pastel],
    ['us_florida_keystone',8,9,2,pale],
    ['us_florida_shops',8,4.5,1],
    ['us_florida_barrel',5,5,0,barrel],
  ],
  old:['us_florida_deco','us_florida_mediterranean','us_florida_deco','us_florida_gallery','us_florida_deco'],
  modern:['us_florida_gallery','us_florida_condominium','us_florida_gallery','us_florida_condominium','us_florida_block'],
  houses:['us_florida_block','us_florida_block','us_florida_mediterranean','us_florida_block'],
  commerce:['us_florida_gallery','us_florida_keystone','us_florida_condominium','us_florida_deco'],
  civic:['us_florida_keystone'],
  rear:'us_florida_block',
  cores:[[25.785,-80.134,2.4],[25.775,-80.195,1.1],[25.766,-80.22,1.6],[25.75,-80.263,1.8],[26.705,-80.038,1.4],[27.95,-82.457,1.1],[28.541,-81.379,.9],[29.894,-81.313,1],[24.556,-81.8,1.2]],
  // Española Way, Coral Gables, Palm Beach, Saint Augustine; Ocean Drive.
  quarters:[[25.787,-80.1335,150,['us_florida_mediterranean']],
    ...[[25.75,-80.263,4200],[26.705,-80.038,4000],[29.894,-81.313,2000]].map(at=>[...at,['us_florida_mediterranean','us_florida_mediterranean','us_florida_block','us_florida_mediterranean'],[4.5,7]]),
    [25.781,-80.132,1500,['us_florida_deco','us_florida_deco','us_florida_deco','us_florida_gallery']]],
  // Vizcaya, the Dade County Courthouse.
  places:[[25.7444,-80.2105,28,'stone'],[25.7746,-80.1951,24,'stone']],
  // Nobody has recorded the use of most towers: they draw from the offices,
  // but Brickell and the beach are balconies.
  towers:{office:['glass_blue','us_florida_condominium','glass_sky','us_florida_condominium','ribbon_light','glass_blue','us_florida_condominium','glass_green'],
    flats:['us_florida_condominium','us_florida_condominium','glass_res','us_florida_condominium','highrise_res'],tints:bright},
  age:.06,
  rise:[5,10.5],
  tiled:[.06,.05,.92],
  deck:'roof_gravel',
  pitched:[620,10],
},{
  // California but for San Francisco Bay, which keeps the shared cells,
  // Nevada, Arizona and New Mexico; Hawaii.
  id:'us_southwest',
  lands:[[[-124.9,42],[-114.05,42],[-114.05,37],[-103,37],[-103.06,32],[-106.62,31.99],[-106.517,31.774],[-106.53,31.783],[-108.215,31.783],[-108.215,31.327],[-109.411,31.327],[-111.006,31.327],[-111.067,31.334],[-114.822,32.5],[-114.809,32.511],
      [-114.796,32.552],[-114.803,32.594],[-114.724,32.713],[-115.353,32.665],[-117.13,32.53],[-118.9,32.6],[-121,33.7],[-122.5,36.4],[-122.6,37.1],[-121.65,37.1],[-121.65,38.2],[-122.3,38.35],[-123.4,38.3],[-124.9,40.4]],
    [[-160.6,21.6],[-159.6,22.5],[-155.8,20.8],[-154.6,19.5],[-155.7,18.7],[-158.3,20.9]]],
  cells:[
    ['us_southwest_spanish',8,6.2,2,mission],
    ['us_southwest_flats',8.2,6,2,mission],
    ['us_southwest_loft',8,7.2,2,spring,'blank_brick'],
    ['us_southwest_dingbat',8,5.6,2,tract],
    ['us_southwest_ranch',8.4,5.6,2,tract],
    ['us_southwest_moderne',8,9,2,pale],
    ['us_southwest_shops',8,4.4,1],
    ['us_southwest_clay',5,5,0,clay],
  ],
  old:['us_southwest_flats','us_southwest_spanish','us_southwest_flats','us_southwest_loft','us_southwest_spanish'],
  modern:['us_southwest_dingbat','us_southwest_flats','us_southwest_dingbat','us_southwest_dingbat'],
  houses:['us_southwest_ranch','us_southwest_ranch','us_southwest_spanish','us_southwest_ranch'],
  commerce:['us_southwest_loft','us_southwest_moderne','us_southwest_dingbat','us_southwest_loft'],
  civic:['us_southwest_moderne'],
  brick:'us_southwest_loft',
  rear:'us_southwest_flats',
  cores:[[34.055,-118.262,3],[34.1,-118.325,2.2],[32.72,-117.16,1.4],[34.146,-118.146,1.2],[34.016,-118.492,1.2],[33.77,-118.19,1.3],[34.421,-119.7,1.6],[38.581,-121.493,1.2],[35.687,-105.938,1.4],[21.309,-157.862,.9]],
  // The brick lofts of Broadway, Spring and Main Street; Santa Barbara and
  // Santa Fe in white and earth, the villas of Beverly Hills.
  quarters:[[34.0465,-118.25,950,['us_southwest_loft','us_southwest_loft','us_southwest_loft','us_southwest_flats']],
    ...[[34.421,-119.7,5000],[35.687,-105.938,5000],[34.079,-118.411,1900]].map(at=>[...at,['us_southwest_spanish','us_southwest_spanish','us_southwest_flats','us_southwest_spanish']])],
  // Los Angeles Library, the Capitol of California.
  places:[[34.0503,-118.255,60,'stone'],[38.5766,-121.4936,40,'stone']],
  towers:{office:['glass_dark','glass_blue','glass_dark','ribbon_light','office_granite','glass_sky','piers_light','glass_dark'],
    flats:['glass_res','highrise_res','modern_midrise','glass_res','us_southwest_loft'],tints:smoked},
  age:.1,
  rise:[5.5,12],
  tiled:[.15,.06,.93],
  deck:'roof_gravel',
  pitched:[620,10],
},{
  // From Maine to Virginia.
  id:'us_northeast',
  lands:[[...lakes.slice(-1),...seaway,[-66.6,44.3],[-69,43],[-69.4,41],[-73,40.2],[-75.6,36.5],[-80.5,36.5],[-80.5,42.33]]],
  cells:[
    ['us_northeast_brownstone',9.4,7,2,brownstone,'blank_brick'],
    ['us_northeast_tenement',8.9,6.2,2,pressed,'blank_brick'],
    ['us_northeast_apartments',8.4,6.2,2,buff,'blank_brick'],
    ['us_northeast_housing',8.4,5.8,2,postwar,'blank_brick'],
    ['us_northeast_frame',8.4,5.6,2,boards],
    ['us_northeast_limestone',8,9,2,pale],
    ['us_northeast_shops',8,4.5,1],
    ['us_northeast_shingle',5,5,0,shingles],
  ],
  old:['us_northeast_tenement','us_northeast_apartments','us_northeast_tenement','us_northeast_brownstone','us_northeast_apartments','us_northeast_tenement'],
  modern:['us_northeast_housing','us_northeast_apartments','us_northeast_housing'],
  houses:['us_northeast_frame','us_northeast_frame','us_northeast_housing','us_northeast_frame'],
  commerce:['us_northeast_apartments','us_northeast_limestone','us_northeast_housing','us_northeast_apartments'],
  civic:['us_northeast_limestone'],
  slim:['us_northeast_brownstone','us_northeast_tenement'],
  house:11,
  brick:'us_northeast_apartments',
  rear:'us_northeast_tenement',
  cores:[[40.76,-73.978,6],[40.683,-73.965,4.2],[40.83,-73.92,3.6],[40.738,-74.035,1.8],[42.353,-71.07,2.4],[39.95,-75.163,2.8],[39.294,-76.615,2.2],[38.91,-77.03,2.6],
    [40.441,-79.996,1.3],[41.824,-71.413,1.2],[42.652,-73.757,1.1],[42.886,-78.876,1.2],[41.308,-72.928,1],[37.541,-77.436,1.3]],
  // Rows of brownstone in Brooklyn, Harlem and Boston's Back Bay; the
  // tenements of the Lower East Side; apartment houses beside the park.
  quarters:[...[[40.692,-73.995,1000],[40.671,-73.979,1200],[40.687,-73.968,900],[40.683,-73.938,1900],[40.809,-73.946,1100],[42.352,-71.078,1000]]
    .map(at=>[...at,['us_northeast_brownstone','us_northeast_brownstone','us_northeast_tenement','us_northeast_brownstone']]),
    // The ministries of Washington between the White House and the Capitol.
    ...[[38.8935,-77.0275,700],[38.8868,-77.018,900]].map(at=>[...at,['us_northeast_limestone','us_northeast_limestone','us_northeast_housing','us_northeast_limestone']]),
    [40.721,-73.986,1400,['us_northeast_tenement','us_northeast_tenement','us_northeast_tenement','us_northeast_apartments']],
    ...[[40.774,-73.961,1300],[40.787,-73.976,1300]].map(at=>[...at,['us_northeast_apartments','us_northeast_brownstone','us_northeast_apartments','us_northeast_limestone','us_northeast_apartments']])],
  // New York: St Patrick's, the Metropolitan, Grand Central, Natural History,
  // City Hall, the Municipal Building, the Farley Post Office.
  places:[[40.7586,-73.9763,32,'stone'],[40.7794,-73.9634,130,'stone'],[40.7526,-73.9773,62,'stone'],[40.7811,-73.9742,105,'stone'],[40.7127,-74.006,30,'stone'],[40.713,-74.0038,42,'stone'],[40.7515,-73.9959,95,'stone'],
    // Washington: White House, Lincoln, Supreme Court, Library of Congress,
    // National Gallery, Natural History, Union Station, the Cathedral.
    [38.8976,-77.0366,100,'stone'],[38.8893,-77.0502,30,'stone'],[38.8906,-77.0044,45,'stone'],[38.8887,-77.0046,60,'stone'],[38.8913,-77.0199,100,'stone'],[38.8913,-77.026,110,'stone'],[38.8976,-77.0062,75,'stone'],[38.9306,-77.0708,60,'stone'],
    // Philadelphia: City Hall, the Museum of Art. Boston: the State House,
    // Trinity Church, the Library.
    [39.9524,-75.1636,65,'stone'],[39.9656,-75.1809,85,'stone'],[42.3586,-71.0637,60,'brick'],[42.3501,-71.0755,32,'stone'],[42.3493,-71.0783,60,'stone']],
  towers:{office:['deco_stone','glass_dark','office_stone','deco_stone','piers_light','glass_blue','office_granite','deco_stone','grid_precast','glass_sky','glass_dark'],
    flats:['us_northeast_apartments','us_northeast_housing','us_northeast_apartments','apartment_brick','glass_res','us_northeast_apartments'],tints:manhattan},
  age:.05,
  rise:[6,16],
  tiled:[.04,.04,.94],
  pitched:[460,11],
},{
  // The rest of the United States; Alaska.
  id:'us_central',
  lands:[[...lakes,[-80.5,42.33],[-80.5,36.5],[-75.6,36.5],[-75,35],[-80.6,31.4],[-81.2,30.72],[-82.02,30.75],[-82.05,30.36],[-82.21,30.57],[-84.86,30.7],[-85,31],[-87.6,31],[-87.45,30.45],[-87.75,30.1],[-89,28.7],[-94,29.2],[-96.9,27.5],[-97,26],[-97.139,25.966],[-97.266,25.961],[-97.351,25.918],[-97.346,25.852],
      [-97.376,25.847],[-97.39,25.866],[-97.404,25.851],[-97.425,25.855],[-97.448,25.892],[-97.502,25.902],[-97.605,25.98],[-97.66,26.031],[-97.878,26.064],[-98.065,26.042],[-98.083,26.071],[-98.103,26.075],[-98.15,26.064],
      [-98.223,26.075],[-98.3,26.111],[-98.377,26.164],[-98.369,26.194],[-98.702,26.272],[-98.701,26.299],[-98.836,26.372],[-98.851,26.364],[-98.87,26.372],[-98.893,26.368],[-98.93,26.392],[-98.945,26.378],[-98.963,26.4],
      [-99.011,26.393],[-99.028,26.406],[-99.085,26.408],[-99.106,26.423],[-99.091,26.484],[-99.165,26.54],[-99.178,26.614],[-99.462,27.057],[-99.452,27.261],[-99.521,27.311],[-99.485,27.392],[-99.473,27.427],[-99.473,27.468],
      [-99.48,27.491],[-99.51,27.5],[-99.507,27.574],[-99.515,27.589],[-99.555,27.614],[-99.706,27.663],[-100.356,28.478],[-100.323,28.51],[-100.384,28.537],[-100.401,28.602],[-100.446,28.626],[-100.445,28.644],[-100.494,28.708],
      [-100.519,28.805],[-100.624,28.925],[-100.796,29.258],[-100.864,29.291],[-100.915,29.337],[-100.998,29.372],[-101.026,29.414],[-101.038,29.46],[-101.164,29.501],[-101.405,29.778],[-102.321,29.894],[-102.406,29.777],
      [-102.691,29.737],[-102.859,29.229],[-103.123,28.996],[-103.387,29.029],[-104.517,29.654],[-104.934,30.611],[-106.275,31.563],[-106.331,31.682],[-106.358,31.718],[-106.392,31.746],[-106.429,31.758],[-106.473,31.755],
      [-106.517,31.774],[-106.62,31.99],[-103.06,32],[-103,37],[-114.05,37],[-114.05,42],[-124.9,42]],
    [...alaska,[-137,57],[-147,59],[-155,55.5],[-165,53],[-168,53],[-168.4,65.5],[-166.8,68.6],[-156.5,71.6]]],
  cells:[
    ['us_central_greystone',9.4,6.8,2,bedford,'blank_brick'],
    ['us_central_brick',8.4,6.2,2,common,'blank_brick'],
    ['us_central_loop',8,7.4,2,glazed,'blank_brick'],
    ['us_central_international',8,6,2,frame],
    ['us_central_frame',8.6,5.7,2,boards],
    ['us_central_courthouse',8,9,2,pale],
    ['us_central_shops',8,4.5,1],
    ['us_central_shingle',5,5,0,shingles],
  ],
  old:['us_central_brick','us_central_greystone','us_central_brick','us_central_loop','us_central_brick'],
  modern:['us_central_international','us_central_brick','us_central_international'],
  houses:['us_central_frame','us_central_frame','us_central_brick','us_central_frame'],
  commerce:['us_central_loop','us_central_international','us_central_loop','us_central_brick'],
  civic:['us_central_courthouse'],
  brick:'us_central_brick',
  rear:'us_central_brick',
  cores:[[41.885,-87.635,2.6],[41.94,-87.66,3],[41.912,-87.692,3],[41.8,-87.6,2],[38.627,-90.2,1.5],[42.332,-83.048,1.3],[41.499,-81.692,1.2],[39.103,-84.512,1.3],[43.04,-87.912,1.3],[44.977,-93.266,1.1],
    [29.957,-90.066,1.5],[47.604,-122.332,1.2],[45.521,-122.675,1.2],[39.75,-104.996,1.1],[33.755,-84.39,.9],[32.782,-96.8,.8],[29.761,-95.364,.8],[39.099,-94.581,1.1],[40.76,-111.89,1]],
  // The Loop in terracotta, greystones on the boulevards and in Lincoln Park.
  quarters:[[41.8815,-87.63,1200,['us_central_loop','us_central_loop','us_central_brick','us_central_loop']],
    ...[[41.92,-87.65,1300],[41.86,-87.705,1500],[41.815,-87.615,1300]].map(at=>[...at,['us_central_greystone','us_central_greystone','us_central_brick','us_central_greystone']])],
  // Chicago: Field Museum, Art Institute, Union Station, Water Tower, Science
  // and Industry. The Capitol of Colorado, the Alamo, the Old Courthouse.
  places:[[41.8662,-87.6169,105,'stone'],[41.8796,-87.6226,100,'stone'],[41.8787,-87.6404,45,'stone'],[41.8972,-87.6244,12,'stone'],[41.7908,-87.5829,140,'stone'],
    [39.7392,-104.9848,50,'stone'],[29.4257,-98.4861,14,'stone'],[38.6257,-90.1893,34,'stone']],
  towers:{office:['glass_dark','glass_blue','deco_stone','glass_dark','piers_light','us_central_loop','grid_precast','glass_green','glass_dark','ribbon_light'],
    flats:['us_central_international','glass_res','us_central_brick','us_central_international','highrise_res','glass_res'],tints:smoked},
  age:.06,
  rise:[5.5,14],
  tiled:[.05,.04,.95],
  pitched:[560,11],
}];

for(const r of regions) {
  r.named={};
  r.age??=.2;
  r.places??=[];
  r.palaces??=[];
  r.quarters??=[];
  r.pitched??=[450,16];
  r.cells=r.cells.map(([name,width,height,floors,tints=pale,side='blank_stucco'],slot)=>
    r.named[name]={name,width,height,floors,index:regionalLayer+slot,tints,side,regional:true,whole:!!r.whole?.includes(name),slim:!!r.slim?.includes(name)});
  for(const use of ['old','modern','houses','commerce','civic'])r[use]=r[use].map(name=>r.named[name]);
  r.quarters=r.quarters.map(([lat,lon,d,walls,low])=>[lat,lon,d,walls.map(name=>r.named[name]),low]);
  if(r.towers)for(const use of ['office','flats'])r.towers[use]=r.towers[use].map(name=>r.named[name]||name);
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
// centre of a cell. The far cells are built between two frames, so only what
// reaches into the cell is measured for each of its buildings.
const halfCell=1250,reaching=new WeakMap();
function around(list,lat,lon,{cx=0,cz=0},fits,field=3) {
  let cell=reaching.get(list);
  if(cell?.lat!==lat||cell.lon!==lon) {
    const k=Math.cos(lat*Math.PI/180)*111195;
    cell={lat,lon,near:list.map(e=>[(e[1]-lon)*k,(lat-e[0])*111195,e])
      .filter(([x,z,e])=>Math.max(Math.abs(x),Math.abs(z))<e[2]+halfCell)};
    reaching.set(list,cell);
  }
  return cell.near.find(([x,z,e])=>Math.hypot(x-cx,z-cz)<e[2]&&(!fits||fits(e[3])))?.[2][field];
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
  if(!core(r)||draw(seed,1)/256>=share||/^(ruin|castle|low|steel|glass)$/.test(placeAt(r,lat,lon,{cx,cz,height})))return height;
  const low=around(r.quarters,lat,lon,{cx,cz},undefined,4)||r.rise;
  if(low)return low[0]+(low[1]-low[0])*(.6*draw(seed,8)/255+(area<140?0:.4));
  return area<140?8+draw(seed,8)/51:12+draw(seed,8)/28;
}
// Wall and roof of each kind of place. 'civic', 'brick' and 'roof' are the
// region's own.
const finishes={
  stone:['civic','roof_membrane'],brick:['brick','roof_membrane'],palace:['civic','roof'],
  low:['civic','roof_membrane'],arch:['blank_stucco','roof_membrane'],ruin:['blank_brick','roof_gravel'],castle:['blank_stucco','roof_gravel'],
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
  const house=!civic&&!commercial&&area<380&&height<(r.house??9);
  const list=civic?r.civic:commercial?r.commerce:old?district||r.old:house?r.houses:r.modern;
  const wall=list[draw(seed,3)%list.length];
  // Tall post-war blocks end in a terrace. Where houses may be tall, a
  // small one in an old row has the roof of its row.
  const tiled=!old&&height>22?0:r.tiled[house&&!(old&&r.house)?2:old?0:1];
  return {wall,
    ground:civic||house&&key%4||r.quiet&&around(r.quiet,lastLat,lastLon,{cx,cz})?undefined:r.ground,
    roof:draw(seed,6)/256<tiled?r.roof:undefined};
}

const homes=/^(highrise_res|glass_res|modern_midrise|apartment_)/;
/** The wall of a tower whose colour and material nobody has recorded, in
 * place of the shared one. Null where the region has no towers of its own. */
export function regionalTower(r,wall,seed) {
  if(!r?.towers||wall.regional)return null;
  const {tints,...uses}=r.towers,list=uses[homes.test(wall.name)?'flats':'office'];
  const cell=list[draw(seed,9)%list.length];
  return {wall:cell,tint:cell.regional?regionalTint(cell,seed):tints[draw(seed,10)%tints.length],home:!!cell.regional};
}
// The archive keeps 16 bits of a colour. A tower which has one of its own
// in the source is none of these, nor is a chimney or a hall.
const packed=(v,i)=>Math.round(v*(i===1?63:31)/255);
const sameColour=(a,b)=>a.every((v,i)=>packed(v,i)===packed(b[i],i));

/** The far layer stores only cells of the base atlas. Give its ordinary
 * walls and roofs the same set as the buildings that replace them. */
const plain=/^(apartment_|house_siding|sunset_house|victorian|edwardian|rear_stucco|modern_midrise)/;
const office=/^(glass_|office_|piers_light|grid_precast|ribbon_light)/;
const factory=/^(brick_warehouse|industrial_|pier_shed)/;
const deck=/^roof_(gravel|tar|membrane|concrete|shingle|tile)$/;
export function regionalSkyline(style,lat,lon,{area,height,seed,cx,cz},named,plainTints=[]) {
  const r=regionAt(lat,lon),place=regionalPlace(r,{cx,cz,height},lat,lon);
  if(place) {
    style.wall=style.side=named[place.wall]||place.wall;style.roof=named[place.roof]||place.roof;
    if(style.wall.regional)style.tint=regionalTint(style.wall,seed);
    if(style.roof.regional)style.roofTint=regionalTint(style.roof,seed);
    return style;
  }
  if(r?.towers&&height>=38&&plainTints.some(t=>sameColour(style.tint,t))) {
    const {wall,tint,home}=regionalTower(r,style.wall,seed);
    style.wall=style.side=named[wall]||wall;style.tint=tint;style.tower={home};
  }
  if(!r||height>=38)return style;
  const civic=style.wall.name==='civic_stone',commercial=style.wall.name==='deco_stone'||height>23&&office.test(style.wall.name);
  // The archive took a wide low block for a factory. A higher one is a
  // station or a works by its land use, near and far.
  const hall=core(r)&&area>1700&&height<=12&&factory.test(style.wall.name);
  if(civic||commercial||hall||plain.test(style.wall.name)) {
    const {wall,roof}=regionalStyle(r,{area,height,key:seed<<24,cx,cz},{civic,commercial});
    style.wall=style.side=wall;style.tint=regionalTint(wall,seed);
    if(roof&&(hall||deck.test(style.roof.name)))style.roof=roof;
    else if(!roof&&/^roof_(shingle|tile)$/.test(style.roof.name))style.roof=named.roof_gravel;
  }
  if(style.roof.name==='roof_tile')style.roof=r.roof;
  if(style.roof.name==='roof_tar'&&r.deck)style.roof=named[r.deck];
  if(style.roof===r.roof)style.roofTint=regionalTint(r.roof,seed);
  return style;
}
