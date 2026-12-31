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

// Spain: ochre, straw and rose stucco over granite, brick from rose to
// brown, the whitewash of the south. Barcelona: grey-gold stone, sgraffito.
const castile=paint([[226,206,164],[218,186,136],[212,164,124],[228,216,192],[206,176,146],[216,196,174],[222,176,142]],[230,224,212]);
const oldTown=paint([[224,202,160],[214,180,132],[206,152,112],[228,218,198],[202,170,142],[218,190,168],[196,184,160]],[231,225,213]);
const caravista=[[242,236,228],[226,196,178],[206,172,156],[238,216,190],[214,186,170],[190,158,146],[232,208,196]];
const estate=paint([[228,220,204],[216,200,170],[222,206,186],[206,190,172],[230,224,214],[212,188,160],[198,192,182]],[232,228,219]);
const whitewash=paint([[240,238,231],[236,231,218],[232,230,223],[236,226,198],[238,235,226],[232,218,190],[234,226,210]],[240,238,231]);
const eixample=paint([[222,206,176],[210,190,156],[216,196,170],[196,178,150],[226,214,190],[204,172,140],[186,174,154]],[230,222,206]);
const gothic=paint([[216,198,164],[204,178,142],[196,164,132],[222,210,186],[190,176,154],[210,184,156],[212,170,136]],[229,222,208]);
const glazed=paint([[226,218,202],[214,202,180],[222,206,176],[198,186,170],[218,214,206],[206,184,156],[190,182,170]],[226,218,202]);
// Greece: white, cream and grey concrete, the ochre and rose of the age of
// King Otto, limewash with blue on the islands.
const concrete=paint([[232,228,218],[228,220,202],[220,212,196],[226,214,184],[214,208,198],[230,226,220],[222,204,176]],[234,230,221]);
const otto=paint([[226,196,140],[214,170,112],[218,164,136],[230,216,186],[206,142,112],[222,190,164],[208,196,172]],[232,225,212]);
const village=paint([[238,234,225],[236,228,206],[234,214,172],[232,200,168],[238,232,220],[220,204,178],[226,186,154]],[238,234,225]);
const lime=paint([[240,239,234],[236,235,230],[238,236,226],[234,230,218],[231,231,228],[234,226,206],[238,234,220]],[240,239,234]);
const schist=[[246,242,234],[226,218,208],[206,198,190],[236,224,206],[190,184,178],[220,206,190],[212,212,208]];

// The Gulf: cream and sand render, white villas. Najd and the Red Sea:
// beige render and Riyadh limestone, mud from straw to brown, white coral.
const khaleej=paint([[234,226,208],[226,212,186],[220,202,170],[236,230,218],[214,204,186],[230,214,192],[208,188,158]],[232,225,210]);
const coral=paint([[226,214,190],[216,198,166],[230,222,204],[206,184,150],[222,206,180],[196,178,150],[232,218,188]],[226,214,190]);
const cladding=[[250,248,242],[236,226,210],[220,214,206],[246,236,216],[206,198,186],[238,232,226],[226,208,184]];
const pearl=paint([[238,234,226],[230,222,206],[236,228,212],[220,212,198],[238,232,220],[226,210,188],[216,212,206]],[238,234,225]);
const olaya=paint([[228,216,194],[220,202,172],[228,214,184],[210,190,160],[224,212,196],[202,184,158],[228,206,176]],[228,216,194]);
const mud=paint([[204,166,124],[192,150,108],[202,172,136],[178,138,102],[196,160,122],[184,152,118],[204,160,116]],[204,166,124]);
const balad=paint([[236,229,214],[230,220,198],[234,226,208],[222,206,178],[234,214,190],[214,208,194],[226,214,186]],[236,229,214]);
const compound=paint([[234,224,204],[228,214,188],[232,218,190],[220,202,174],[234,222,208],[212,196,170],[230,208,180]],[234,224,204]);
const jurassic=[[250,248,242],[240,226,204],[226,210,186],[250,240,220],[214,200,178],[234,218,196],[222,214,204]];
const dusty=[[250,250,250],[240,234,222],[230,220,204],[246,240,230],[220,212,198],[236,224,204],[212,204,192]];

/* id       the folder under regions/ and the name in the statistics
 * within   the set whose outline surrounds this one. Its own comes first in
 *          the list and is loaded as soon as the flight enters
 * lands    rings of [lon,lat], a rough outline of the country
 * cells    [name, width, height, storeys, tints, side]: metres per
 *          repeat, colours, and the windowless wall (default stucco)
 * old, modern, houses, commerce, civic   which walls stand where. A name
 *          may repeat to make it more common.
 * cores    [lat, lon, km]: old towns. Inside the radius nearly every
 *          building is old, at twice the radius nearly none.
 * quarters [lat, lon, metres, walls, [least, most], tiles]: districts whose old
 *          houses are mostly of one kind. A wall may be [name, tints], in
 *          colours of its own. The optional pair is the
 *          height in metres of their unmeasured houses inside a core,
 *          the optional tiles the share of tiled roofs in place of `tiled`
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
  // Kuwait, Bahrain, Qatar, the Emirates and Oman.
  id:'gulf',
  lands:[[[46.55,29.1],[47.1,29.96],[47.7,30.1],[47.93,29.99],[48.15,29.98],[48.4,29.8],[48.9,29],[48.6,28.54],[48.42,28.54],[47.7,28.53],[47.46,28.99]],
    [[50.4,25.6],[50.33,26.1],[50.36,26.4],[50.9,26.4],[50.68,25.6]],
    [[50.7,24.75],[51.1,24.6],[51.4,24.6],[51.7,24.5],[52.4,25],[52,26.2],[51,26.3],[50.7,25.6]],
    [[51.4,24.4],[51.59,24.1],[52,23],[55,22.5],[55.67,22],[55,20],[52,19],[52.8,17.3],[53.1,16.6],[54,16.4],[57,18.4],[58.9,20.3],[60.1,22.5],[59,23.9],[57.2,24.5],[56.6,25.2],[56.65,26.5],[56.2,26.5],[55,25.7],[54.2,24.8],[53.5,24.7],[52.2,24.7]]],
  cells:[
    ['gulf_block',8,6.2,2,khaleej],
    ['gulf_creek',7.6,6,2,coral],
    ['gulf_strip',8,6.4,2,cladding],
    ['gulf_marina',8,6.2,2,pearl],
    ['gulf_villa',7.8,6.2,2,pearl],
    ['gulf_majlis',8,9,2,pale],
    ['gulf_souq',8,4.4,1],
    ['gulf_screed',5.6,5.6,0,dusty],
  ],
  old:['gulf_block','gulf_block','gulf_strip','gulf_block','gulf_creek','gulf_block','gulf_block','gulf_strip'],
  modern:['gulf_strip','gulf_marina','gulf_block','gulf_marina','gulf_block'],
  houses:['gulf_villa','gulf_villa','gulf_block','gulf_villa','gulf_villa'],
  commerce:['gulf_strip','gulf_marina','gulf_block'],
  civic:['gulf_majlis'],
  brick:'gulf_creek',
  rear:'gulf_block',
  cores:[[25.266,55.303,1.9],[25.357,55.389,1],[24.486,54.36,2.2],[25.288,51.533,1.3],[26.228,50.585,1.4],[26.2555,50.613,.9],[29.372,47.978,1.6],[23.6185,58.5655,.7],[23.6145,58.594,.5],[22.933,57.53,.7]],
  // Al Fahidi and the souq of Deira, Sharjah's heart, Souq Waqif, Muharraq,
  // Muttrah, old Muscat, Nizwa.
  quarters:[[25.2637,55.2995,280],[25.2685,55.297,260],[25.3575,55.3835,300],[25.2874,51.5333,280],[26.2555,50.612,700],[23.6185,58.5655,500],[23.6145,58.594,400],[22.933,57.53,500]]
    .map(at=>[...at,['gulf_creek','gulf_creek','gulf_block','gulf_creek','gulf_creek'],[5.5,8.5]]),
  // Emirates Palace, Qasr Al Watan, the Louvre, the Museum of Islamic Art,
  // Atlantis, the Sultan Qaboos Mosque, the Al Fateh Mosque.
  places:[[24.4617,54.3173,210,'stone'],[24.4633,54.3045,190,'stone'],[24.5338,54.3984,90,'steel'],[25.29554,51.5394,60,'stone'],[25.1305,55.1171,60,'stone'],[23.5838,58.3893,110,'stone'],[26.2187,50.598,50,'stone']],
  age:.18,
  tiled:[.97,.93,.96],
  deck:'roof_membrane',
  pitched:[1,1],
  // Read once towers can be chosen by a region.
  towers:{office:['glass_blue','gulf_strip','glass_sky','ribbon_light','glass_green','glass_blue','glass_dark','piers_light'],
    flats:['gulf_marina','gulf_marina','gulf_block','gulf_strip','gulf_marina'],
    tints:[[250,250,250],[232,238,242],[246,238,224],[214,222,228],[238,232,220],[222,230,226],[240,226,206]]},
},{
  // Saudi Arabia, and Yemen in the same clothes.
  id:'arabia',
  lands:[[[34.96,29.36],[36.07,29.19],[36.5,29.5],[37.5,30],[37.67,30.34],[38,30.5],[37,31.5],[39,32],[39.2,32.15],[40.4,31.95],[42.07,31.08],[44.7,29.2],[46.55,29.1],[47.46,28.99],[47.7,28.53],[48.42,28.54],[49,28.2],[50,27.2],[50.36,26.7],[50.33,26.1],[50.4,25.6],[50.7,24.9],[50.7,24.75],[51.1,24.6],[51.4,24.6],[51.4,24.4],
    [51.59,24.1],[52,23],[55,22.5],[55.67,22],[55,20],[52,19],[52.8,17.3],[53.1,16.6],[52.5,15.3],[49,13.7],[45,12.5],[43.5,12.5],[43.3,12.9],[42.5,14],[42.2,15.5],[41.5,16.6],[40.5,18.8],[38.8,21.3],[37,24.2],[35,27.6],[34.58,28.05],[34.65,28.5],[34.77,29],[34.87,29.34]]],
  cells:[
    ['arabia_flats',8,6.2,2,olaya],
    ['arabia_najd',7.7,5.8,2,mud],
    ['arabia_roshan',7.8,6.6,2,balad],
    ['arabia_limestone',8,6.4,2,jurassic],
    ['arabia_villa',7.8,6,2,compound],
    ['arabia_ablaq',8,9,2,pale],
    ['arabia_shops',8,4.4,1],
    ['arabia_screed',5.6,5.6,0,dusty],
  ],
  old:['arabia_flats','arabia_flats','arabia_villa','arabia_flats','arabia_limestone','arabia_flats','arabia_flats','arabia_limestone'],
  modern:['arabia_limestone','arabia_flats','arabia_limestone','arabia_flats','arabia_villa'],
  houses:['arabia_villa','arabia_villa','arabia_flats','arabia_villa','arabia_villa'],
  commerce:['arabia_limestone','arabia_flats','arabia_limestone'],
  civic:['arabia_ablaq'],
  brick:'arabia_limestone',
  rear:'arabia_flats',
  cores:[[24.631,46.713,1.6],[24.7337,46.5755,.6],[21.484,39.187,1],[21.4215,39.828,1.8],[24.468,39.611,1.5],[25.379,49.587,.9],[15.355,44.214,1.2],[12.779,45.037,.9],[15.927,48.627,.4]],
  // Mud around Masmak and in Diriyah, Shibam and Sana'a in brown towers,
  // the teak bays of Jeddah.
  quarters:[[24.6312,46.7133,350,['arabia_najd','arabia_najd','arabia_flats'],[5,8]],[24.7337,46.5755,600,['arabia_najd'],[5,9]],
    [15.927,48.627,350,['arabia_najd'],[16,28]],[15.355,44.214,900,['arabia_najd','arabia_najd','arabia_flats'],[12,22]],
    [21.484,39.187,650,['arabia_roshan','arabia_roshan','arabia_flats','arabia_roshan','arabia_roshan'],[9,20]]],
  // The Masjid al-Haram and the towers in front of it, the Prophet's Mosque.
  places:[[21.42367,39.82485,335,'stone'],[21.4183,39.8258,175,'brick'],[24.46865,39.61118,60,'stone']],
  age:.2,
  tiled:[.97,.93,.96],
  deck:'roof_membrane',
  pitched:[1,1],
  towers:{office:['glass_blue','arabia_limestone','glass_dark','arabia_limestone','ribbon_light','glass_sky','arabia_limestone','office_stone'],
    flats:['arabia_limestone','arabia_flats','arabia_limestone'],
    tints:[[250,250,250],[240,232,218],[226,230,232],[246,234,210],[216,212,204],[236,222,198],[226,216,200]]},
},{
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
    [45.4371,12.3326,2.6],[44.4939,11.3428,1.4],[44.4093,8.9317,1.5],[38.1157,13.3613,1.5],[45.4386,10.9928,1.3],
    [40.5508,14.2428,.6],[40.5556,14.2165,.8],[45.8108,9.0838,.8],[45.9862,9.2612,.35],[46.0104,9.2838,.6],[46.0208,9.2385,.35]],   // Capri, Anacapri, Como, Bellagio, Varenna, Menaggio
  // Capri is limewashed and two floors high, the small towns on Lake Como
  // have three or four. A core lifts whole z14 tiles: the circles cover them.
  quarters:[...[[40.5525,14.232,4300]]
    .map(at=>[...at,[['italy_umbertino',whitewash],['italy_old_flats',whitewash],['italy_umbertino',whitewash],'italy_palazzo',['italy_old_flats',whitewash]],[5.5,9.5]]),
  ...[[45.9862,9.2612,2400],[46.0104,9.2838,2400],[46.0208,9.2385,2400]]
    .map(at=>[...at,['italy_palazzo','italy_old_flats','italy_old_flats','italy_umbertino','italy_palazzo'],[7,13]])],
  places:[[45.81193,9.08294,12,'stone'],                               // the civic tower of Como
    [41.8946,12.4831,95,'stone'],[41.9031,12.4663,115,'stone'],   // Vittoriano, Castel Sant'Angelo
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
  // Before Spain, whose outline surrounds it: the city between Llobregat and
  // Besòs with its neighbours. Its roofs are flat terraces of red tile.
  id:'barcelona',
  within:'spain',
  lands:[[[1.9,41.27],[2.06,41.24],[2.3,41.36],[2.52,41.52],[2.44,41.57],[2.3,41.64],[2.1,41.61],[1.98,41.6],[1.93,41.46]]],
  cells:[
    ['barcelona_eixample',8.8,7.4,2,eixample],
    ['barcelona_gothic',7.7,6.2,2,gothic],
    ['barcelona_brick',8,6,2,caravista,'blank_brick'],
    ['barcelona_flats',8,6,2,glazed],
    ['barcelona_modernista',8.4,7.2,2,eixample],
    ['barcelona_montjuic',8,9,2,pale],
    ['barcelona_shops',8,4.4,1],
    ['barcelona_terrat',5.6,5.6,0,[[250,250,250],[232,222,216],[246,230,214],[214,204,200],[238,240,240],[226,206,194],[204,196,190]]],
  ],
  old:['barcelona_eixample','barcelona_eixample','barcelona_modernista','barcelona_eixample','barcelona_gothic','barcelona_eixample','barcelona_flats','barcelona_brick'],
  modern:['barcelona_flats','barcelona_brick','barcelona_flats','barcelona_brick','barcelona_eixample'],
  houses:['barcelona_gothic','barcelona_gothic','barcelona_modernista','barcelona_flats'],
  commerce:['barcelona_eixample','barcelona_modernista','barcelona_montjuic','barcelona_flats'],
  civic:['barcelona_montjuic'],
  brick:'barcelona_brick',
  rear:'barcelona_gothic',
  cores:[[41.392,2.167,2.9],[41.4485,2.2465,.8],[41.548,2.1075,.9]],
  // Ciutat Vella, Barceloneta, Gràcia, Sants, Sarrià: narrow plaster fronts.
  quarters:[[41.3825,2.1765,820],[41.38,2.189,330],[41.403,2.1565,520],[41.3755,2.1345,480],[41.4005,2.1215,350]]
    .map(at=>[...at,['barcelona_gothic','barcelona_gothic','barcelona_eixample','barcelona_gothic','barcelona_gothic']]),
  places:[[41.384,2.1762,46,'stone'],[41.3838,2.182,32,'stone'],[41.3685,2.1535,78,'stone'],   // the cathedral, Santa Maria del Mar, the national museum
    [41.3827,2.1771,42,'stone'],[41.3803,2.1737,34,'stone'],[41.3858,2.1838,20,'brick'],       // Generalitat and city hall, Liceu, El Born
    [41.3754,2.1758,70,'brick'],[41.4128,2.1745,150,'brick'],[41.3634,2.166,150,'castle'],     // Drassanes, Sant Pau, Montjuïc castle
    [41.4219,2.1187,38,'stone'],[41.391,2.18065,16,'arch']],                                    // Tibidabo, the triumphal arch
  age:.34,
  tiled:[.8,.5,.72],
  deck:'roof_gravel',
  pitched:[1,1],
},{
  id:'spain',
  lands:[
    // The Portuguese border along the Minho, the Douro and the Guadiana, the
    // strait without Gibraltar, the Pyrenees without Andorra.
    [[-8.95,41.86],[-8.86,41.875],[-8.75,41.96],[-8.66,42.04],[-8.5,42.075],[-8.3,42.11],[-8.2,42.13],[-8.17,41.92],[-8.05,41.82],[-7.9,41.88],[-7.6,41.84],[-7.44,41.81],[-7.2,41.88],[-6.98,41.95],[-6.6,41.95],[-6.53,41.68],[-6.2,41.58],[-6.31,41.42],
      [-6.68,41.22],[-6.76,41.1],[-6.92,41.03],[-6.81,40.85],[-6.82,40.4],[-6.87,40.26],[-7.02,40.19],[-6.87,40.02],[-7,39.68],[-7.53,39.66],[-7.3,39.46],[-7.24,39.2],[-6.98,39.06],[-7.04,38.9],[-7.2,38.75],[-7.31,38.45],[-7.11,38.17],[-6.95,38.2],[-7,38.03],[-7.25,37.98],[-7.51,37.55],[-7.415,37.2],[-7.39,37.1],
      [-6.5,36.6],[-6.1,36],[-5.6,35.95],[-5.42,36.02],[-5.38,36.155],[-5.34,36.157],[-5.2,36.2],[-4,36.5],[-2,36.6],[-1.5,37.2],[-.6,37.5],[.4,38.7],[.1,39.5],[.9,40.5],[2.2,41.1],[3.4,41.8],[3.35,42.434],
      [3.17,42.433],[3.05,42.47],[2.87,42.456],[2.67,42.39],[2.5,42.34],[2.25,42.43],[1.98,42.44],[1.93,42.438],[1.73,42.49],[1.5,42.43],[1.42,42.5],[1.44,42.6],[1.17,42.71],[.86,42.83],[.66,42.84],[.66,42.69],[0,42.69],[-.3,42.84],[-.55,42.79],[-.75,42.96],
      [-1.35,43.09],[-1.3,43.12],[-1.4,43.26],[-1.6,43.26],[-1.73,43.3],[-1.783,43.35],[-1.79,43.4],[-3.5,43.6],[-5.8,43.75],[-8,43.9],[-9.5,43.2]],
    [[1.1,38.55],[1.1,39.2],[3,40.2],[4.5,40.2],[4.5,39.7],[3.2,39.1],[1.7,38.55]],
    [[-18.3,27.5],[-18.3,29],[-13.3,29.5],[-13.3,28],[-15.5,27.5]],
    [[-5.39,35.87],[-5.39,35.93],[-5.26,35.93],[-5.26,35.87]],
    [[-2.97,35.26],[-2.97,35.33],[-2.92,35.33],[-2.92,35.26]],
  ],
  cells:[
    ['spain_madrid',8.8,7.2,2,castile],
    ['spain_old_plaster',7.8,6.4,2,oldTown],
    ['spain_brick',8,6,2,caravista,'blank_brick'],
    ['spain_slab',8,6.2,2,estate],
    ['spain_white',7.8,6,2,whitewash],
    ['spain_granite',8,9,2,pale],
    ['spain_shops',8,4.4,1],
    ['spain_teja',5,5,0,[[250,250,250],[238,222,206],[248,234,212],[222,202,190],[212,206,198],[236,212,190],[204,186,174]]],
  ],
  old:['spain_madrid','spain_madrid','spain_old_plaster','spain_madrid','spain_brick','spain_old_plaster','spain_madrid','spain_old_plaster'],
  modern:['spain_brick','spain_brick','spain_slab','spain_brick','spain_slab'],
  houses:['spain_old_plaster','spain_white','spain_brick','spain_old_plaster','spain_white'],
  commerce:['spain_madrid','spain_granite','spain_madrid','spain_brick'],
  civic:['spain_granite'],
  brick:'spain_brick',
  rear:'spain_old_plaster',
  cores:[[40.4225,-3.6995,2.8],[37.3895,-5.9915,1.6],[39.473,-.377,1.6],[41.6535,-.8785,1.3],[43.261,-2.932,1.3],[37.176,-3.598,1.2],[37.8825,-4.7785,1.1],[36.7205,-4.4215,1],
    [39.858,-4.0245,1.1],[40.9635,-5.6645,.9],[40.9485,-4.119,.7],[41.652,-4.7265,1],[42.341,-3.7025,.8],[42.5985,-5.569,.8],[42.8795,-8.5445,.8],[43.319,-1.981,.9],[42.8165,-1.644,.9],[39.571,2.65,1.1],[36.531,-6.294,.9],[43.367,-8.4,1]],
  // Whitewash in the old towns of the south, Ibiza and Menorca. La
  // Latina, Lavapiés and Malasaña are older and plainer than the Ensanche.
  quarters:[...[[37.3895,-5.9915,1700],[37.8825,-4.7785,1500],[36.531,-6.294,1100]]
    .map(at=>[...at,['spain_white','spain_old_plaster','spain_white','spain_old_plaster','spain_white']]),
    [37.181,-3.593,520,['spain_white','spain_old_plaster','spain_white','spain_old_plaster','spain_white'],[5.5,10.5]],   // the Albaicín
    ...[[36.742,-5.166,900],[36.7485,-5.806,900],[36.2525,-5.9645,800],[36.6825,-6.138,1100],[37.0165,-4.561,1000],   // Ronda, Arcos, Vejer, Jerez, Antequera
      [36.5955,-4.6375,700],[36.5105,-4.883,450],[36.7455,-3.8765,500],[36.7915,-3.8955,400],[36.4255,-5.1455,450],   // Mijas, Marbella, Nerja, Frigiliana, Estepona
      [36.935,-5.267,700],[36.8635,-5.181,500],[36.7585,-5.366,500],[37.471,-5.641,900],[37.2375,-5.103,900],[37.5415,-5.0825,900],   // Olvera, Setenil, Grazalema, Carmona, Osuna, Écija
      [36.0135,-5.604,600],[38.4255,-6.417,700],[36.8405,-2.4675,600],[38.9067,1.436,500],[39.889,4.264,700],[40.0015,3.8385,700]].map(at=>[...at,['spain_white','spain_white','spain_white','spain_old_plaster','spain_white']]),
    ...[[40.4105,-3.7065,680],[40.4265,-3.7045,420]].map(at=>[...at,['spain_old_plaster','spain_madrid','spain_old_plaster','spain_old_plaster','spain_madrid']]),
    ...[[42.8795,-8.5445,900],[40.9485,-4.119,700]].map(at=>[...at,['spain_granite','spain_old_plaster','spain_granite','spain_old_plaster','spain_granite']]),
    [40.9635,-5.6645,800,[['spain_granite',gothic],'spain_old_plaster',['spain_granite',gothic],'spain_old_plaster',['spain_granite',gothic]]]],   // Salamanca, of golden stone
  places:[[40.418,-3.7143,82,'stone'],[40.4157,-3.7146,52,'stone'],[40.4189,-3.6921,55,'stone'],   // the Royal Palace, the Almudena, Cibeles
    [40.4138,-3.6921,95,'stone'],[40.4079,-3.6947,75,'stone'],[40.41634,-3.70377,26,'stone'],          // Prado, Reina Sofía, Puerta del Sol
    [40.4066,-3.6892,70,'stone'],[40.4321,-3.6633,55,'brick'],                                       // Atocha, the bullring of Las Ventas
    [40.5891,-4.1477,112,'stone'],                                                                   // El Escorial
    [37.1768,-3.5899,36,'stone'],[37.1772,-3.5899,190,'castle'],[37.1771,-3.5924,75,'castle'],[37.1765,-3.5991,48,'stone'],       // Charles V's palace, the Alhambra, Granada cathedral
    [37.3858,-5.9931,68,'stone'],[37.3772,-5.9869,95,'brick'],[37.8789,-4.7794,92,'stone'],         // Sevilla cathedral, Plaza de España, the mosque of Córdoba
    [39.8572,-4.0239,72,'stone'],[39.858,-4.0205,62,'stone'],[40.9526,-4.1325,45,'castle'],        // Toledo: cathedral, Alcázar; Segovia: Alcázar
    [42.8806,-8.5446,60,'stone'],[42.3407,-3.7044,55,'stone'],[42.5994,-5.5668,48,'stone'],         // Santiago, Burgos, León
    [40.95,-4.1256,62,'stone'],[40.9607,-5.6664,62,'stone'],[40.6558,-4.6973,52,'stone'],           // the cathedrals of Segovia, Salamanca, Ávila,
    [36.7202,-4.4194,85,'stone'],[39.4755,-.3753,50,'stone'],[36.5291,-6.2952,50,'stone'],[43.3625,-5.8433,50,'stone'],   // Málaga, Valencia, Cádiz and Oviedo
    [40.65679,-4.70473,12,'castle'],[40.65744,-4.69954,12,'castle'],[40.65393,-4.70175,12,'castle'],[40.65471,-4.6997,12,'castle'],   // the walls of Ávila
    [37.3824,-5.9963,20,'arch'],                                                                    // Torre del Oro
    [40.42026,-3.70194,30,'stone'],[40.4241,-3.711,60,'brick'],[40.42444,-3.71227,30,'stone'],   // Gran Vía: Telefónica, Edificio España, Torre de Madrid,
    ...[[40.4204,-3.7024,60],[40.4206,-3.7041,60],[40.4205,-3.7053,65],[40.4208,-3.7062,55],[40.4213,-3.7082,55],[40.422,-3.7091,60],[40.423,-3.7097,50]].map(at=>[...at,'stone']),   // and its stone fronts
    [41.6569,-.8783,90,'stone'],[39.5674,2.6483,58,'stone'],[43.2687,-2.934,75,'steel']],            // El Pilar, Palma, Guggenheim
  age:.26,
  tiled:[.84,.42,.92],
  deck:'roof_gravel',
  pitched:[700,22],
},{
  // The Cyclades. Before Greece, whose outline surrounds them. Few houses
  // are measured, and two floors are the rule. An age above the limit of a
  // core keeps wide low blocks from becoming factories, and the last quarter
  // holds the unmeasured houses at their 5 m.
  id:'aegean',
  within:'greece',
  lands:[[[24.18,37.7],[24.5,37.8],[24.66,38.03],[25.3,37.8],[25.75,37.5],[26.15,37.1],[26.5,36.72],[26.5,36.45],[25.5,36.2],[24.2,36.5],[24.1,37.3]]],
  cells:[
    ['aegean_cubes',7.6,5.6,2,lime],
    ['aegean_vaults',8,6,2,lime],
    ['aegean_captain',7.7,6.2,2,otto],
    ['aegean_verandas',8,5.8,2,lime],
    ['aegean_schist',7.7,5.6,2,schist,'blank_brick'],
    ['aegean_church',8,9,2,lime],
    ['aegean_market',8,4,1],
    ['aegean_lime',5.6,5.6,0,[[250,250,250],[244,244,240],[236,234,228],[248,246,238],[226,224,218]]],
  ],
  old:['aegean_cubes','aegean_vaults','aegean_cubes','aegean_captain','aegean_cubes','aegean_vaults','aegean_schist','aegean_cubes'],
  modern:['aegean_verandas','aegean_cubes','aegean_verandas','aegean_vaults','aegean_cubes'],
  houses:['aegean_cubes','aegean_cubes','aegean_vaults','aegean_verandas','aegean_schist'],
  commerce:['aegean_verandas','aegean_captain','aegean_cubes'],
  civic:['aegean_church'],
  brick:'aegean_schist',
  rear:'aegean_cubes',
  cores:[[37.4435,24.942,.8]],
  quarters:[[37.4435,24.942,1100,['aegean_captain','aegean_captain','aegean_cubes','aegean_captain','aegean_captain'],[5.5,11.5]],
    [37.4455,25.328,900,['aegean_cubes','aegean_vaults','aegean_cubes'],[5,5]],   // Mykonos is all white
    [37.1,25.3,140000,['aegean_cubes','aegean_vaults','aegean_cubes','aegean_captain','aegean_cubes','aegean_vaults','aegean_schist','aegean_verandas','aegean_cubes'],[5,5]]],
  places:[[37.4005,25.2675,520,'castle'],[37.44511,24.94278,26,'stone']],   // Delos, the town hall of Ermoupoli
  age:.36,
  tiled:[.96,.94,.97],
  deck:'roof_membrane',
  pitched:[1,1],
},{
  id:'greece',
  lands:[
    // Corfu's strait, the northern border, the Evros, and the line between
    // the Turkish coast and Lesbos, Chios, Samos, Kos, Symi and Rhodes.
    [[19.2,39.75],[19.85,39.84],[19.955,39.81],[19.96,39.7],[20.1,39.6],[20.19,39.62],[20.3,39.72],[20.38,39.83],[20.33,39.9],[20.45,40.06],[20.67,40.09],[20.72,40.27],[21.03,40.56],[21.05,40.68],[20.98,40.86],[21.4,40.91],[21.6,40.87],[21.93,41.1],[22.3,41.12],[22.5,41.123],[22.73,41.15],[22.76,41.33],[22.95,41.34],[23.25,41.375],[23.63,41.375],[24.06,41.53],[24.5,41.56],[24.8,41.36],[25.25,41.24],[25.9,41.31],[26.15,41.35],[26.1,41.6],[26.13,41.73],[26.35,41.71],[26.5,41.655],
      [26.6,41.6],[26.62,41.34],[26.35,41.23],[26.32,41.1],[26.35,40.95],[26.24,40.89],[26.03,40.72],[25.8,40.6],[25.75,40.35],[25.6,40.05],[25.65,39.7],[25.8,39.35],[26.15,39.42],[26.4,39.4],[26.6,39.2],[26.65,39.05],[26.6,38.92],[26.2,38.7],[26.27,38.55],[26.27,38.48],[26.19,38.4],[26.19,38.1],[26.5,37.9],[27.05,37.83],[27.08,37.69],[27.08,37.4],[27.1,37.05],[27.2,36.94],[27.3,36.92],[27.37,36.85],[27.33,36.65],[27.6,36.62],[27.78,36.675],[27.92,36.64],[27.95,36.53],
      [28.25,36.5],[28.35,36.3],[28,35.75],[27.3,35.3],[26.4,34.9],[24,34.7],[23.4,35.1],[22.7,36],[21.5,36.5],[20.5,37.5],[20.2,38.3],[19.2,39.6]],
    [[29.5,36.1],[29.5,36.17],[29.61,36.17],[29.61,36.1]],
  ],
  cells:[
    ['greece_polykatoikia',8,6,2,concrete],
    ['greece_interwar',7.8,6.2,2,concrete],
    ['greece_neoclassical',7.7,7,2,otto],
    ['greece_modern',8,6.2,2,concrete],
    ['greece_house',7.7,5.6,2,village],
    ['greece_academy',8,9,2,pale],
    ['greece_arcade',8,4.4,1],
    ['greece_tiles',5,5,0,[[250,250,250],[240,226,208],[250,236,214],[226,206,190],[216,208,198],[238,214,192],[208,190,178]]],
  ],
  old:['greece_polykatoikia','greece_polykatoikia','greece_interwar','greece_polykatoikia','greece_modern','greece_polykatoikia','greece_interwar','greece_neoclassical'],
  modern:['greece_polykatoikia','greece_modern','greece_polykatoikia','greece_modern','greece_interwar'],
  houses:['greece_house','greece_house','greece_modern','greece_house','greece_neoclassical'],
  commerce:['greece_modern','greece_interwar','greece_neoclassical','greece_polykatoikia'],
  civic:['greece_academy'],
  brick:'greece_neoclassical',
  rear:'greece_interwar',
  cores:[[37.985,23.734,4.2],[37.945,23.645,2.1],[40.633,22.947,2.2],[38.2455,21.735,1.3],[39.638,22.418,1.1],[39.363,22.945,1.1],[35.3385,25.133,1.2],[40.9385,24.411,.9],[39.665,20.852,1],
    [39.6245,19.9225,.8],[37.566,22.797,.6],[35.5165,24.018,1.2],[35.371,24.474,1.1],[36.4445,28.2265,.8]],   // Corfu, Nafplio, Chania, Rethymno, Rhodes
  // Plaka and Anafiotika, Psyrri, and the old harbours.
  quarters:[[39.6245,19.9225,750,['greece_neoclassical','greece_house','greece_neoclassical','greece_house','greece_house'],[9,17],.8],   // Corfu is Venetian: four to six floors
    ...[[37.9728,23.7285,420,.8],[37.9785,23.7235,260,.4],[37.566,22.797,2300,.85],[35.5165,24.018,650,.7],[35.371,24.474,500,.7],[36.4445,28.2265,600,.4],[40.9355,24.4155,350,.85]]
    .map(([lat,lon,d,tiles])=>[lat,lon,d,['greece_neoclassical','greece_house','greece_neoclassical','greece_house','greece_house'],[5.5,11.5],tiles])],
  // Bare walls of pale stone: 'ruin' is the brick of Rome.
  places:[[37.9753,23.7241,50,'stone'],[37.9748,23.7224,150,'castle'],[37.9715,23.7262,175,'castle'],   // the Stoa of Attalos, the Agora, the Acropolis
    [37.9693,23.7331,95,'castle'],[37.9703,23.7279,60,'castle'],[37.9708,23.7246,48,'castle'],             // Olympian Zeus, the theatre of Dionysos, the Odeon of Herodes
    [37.9753,23.7369,62,'stone'],[37.9804,23.7335,115,'stone'],[37.9713,23.7363,62,'stone'],         // Parliament, the Academy and its neighbours, the Zappeion
    [37.989,23.7322,85,'stone'],[37.9684,23.7285,60,'concrete'],                                     // the National Museum, the Acropolis Museum
    [40.6264,22.9484,22,'arch'],[36.4457,28.2242,52,'castle'],[35.298,25.1631,130,'castle'],       // the White Tower, the palace of Rhodes, Knossos
    [37.98195,23.7434,45,'low'],[37.98403,23.74707,60,'castle'],[37.5616,22.8038,130,'castle'],      // the chapel and the theatre of Lykavittos, Palamidi
    [36.4467,28.2268,30,'castle'],[36.4464,28.2285,35,'castle'],                                     // the harbour wall of Rhodes
    [38.4824,22.5012,240,'castle'],[37.6385,21.63,260,'castle']],                                        // Delphi, Olympia
  age:.24,
  tiled:[.1,.14,.86],
  deck:'roof_gravel',
  pitched:[420,13],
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
  r.quarters=r.quarters.map(([lat,lon,d,walls,low,tiles])=>[lat,lon,d,walls.map(wall=>Array.isArray(wall)?{...r.named[wall[0]],tints:wall[1]}:r.named[wall]),low,tiles]);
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
  // The outline of Spain goes on under Barcelona: 15 km past it never come.
  if(regions.some(e=>e.within===id&&covers(e,lat,lon)))return true;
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
  if(!list.length)return;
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
  const low=around(r.quarters,lat,lon,{cx,cz},undefined,4);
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
  const house=!civic&&!commercial&&area<380&&height<9;
  const list=civic?r.civic:commercial?r.commerce:old?district||r.old:house?r.houses:r.modern;
  const wall=list[draw(seed,3)%list.length];
  // Tall post-war blocks end in a terrace.
  const tiled=!old&&height>22?0:around(r.quarters,lastLat,lastLon,{cx,cz},undefined,5)??r.tiled[house?2:old?0:1];
  return {wall,
    ground:civic||house&&key%4||r.quiet&&around(r.quiet,lastLat,lastLon,{cx,cz})?undefined:r.ground,
    roof:draw(seed,6)/256<tiled?r.roof:undefined};
}

/** The far layer stores only cells of the base atlas. Give its ordinary
 * walls and roofs the same set as the buildings that replace them. */
const plain=/^(apartment_|house_siding|sunset_house|victorian|edwardian|rear_stucco|modern_midrise)/;
const office=/^(glass_|office_|piers_light|grid_precast|ribbon_light)/;
const factory=/^(brick_warehouse|industrial_|pier_shed)/;
const deck=/^roof_(gravel|tar|membrane|concrete|shingle|tile)$/;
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
