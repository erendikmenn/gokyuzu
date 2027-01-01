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
  'apartment_brick','civic_stone','gf_storefront','roof_gravel'];
/** The same for one region. Red tiles stand in for a red picture only: any
 * other tint over them, slate or brick red, gives a bright red roof. */
export const standIns=r=>r?.clay?[...fallbacks.slice(0,7),'roof_tile']:fallbacks;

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
const pastel=paint([[234,208,146],[228,186,140],[206,214,182],[236,224,194],[222,170,138],[208,206,196],[232,196,172]],[240,236,228]);
const darkBrick=[[236,222,212],[206,184,170],[178,158,150],[226,196,176],[160,146,142],[214,170,150],[194,176,164]];
const clayRed=paint([[172,96,70],[150,84,66],[186,112,80],[134,80,66],[162,104,84],[120,78,68],[178,104,72]],[205,199,192]);
const clayDark=paint([[148,86,68],[106,96,92],[126,82,70],[164,98,74],[92,88,88],[136,92,76],[112,82,74]],[205,199,192]);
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

// Churches, town halls and gate towers. Anything of 38 m or more that is no
// known monument gets the front of an office tower.
const churches=(kind,list)=>list.map(at=>[...at,kind]);

// The Gulf: cream and sand render, white villas. Najd and the Red Sea:
// beige render and Riyadh limestone, mud from straw to brown, white coral.
const khaleej=paint([[234,226,208],[226,212,186],[220,202,170],[236,230,218],[214,204,186],[230,214,192],[208,188,158]],[236,230,218]);
const coral=paint([[226,214,190],[216,198,166],[230,222,204],[206,184,150],[222,206,180],[196,178,150],[232,218,188]],[232,222,204]);
const cladding=[[250,248,242],[236,226,210],[220,214,206],[246,236,216],[206,198,186],[238,232,226],[226,208,184]];
const pearl=paint([[238,234,226],[230,222,206],[236,228,212],[220,212,198],[238,232,220],[226,210,188],[216,212,206]],[238,234,225]);
const olaya=paint([[228,216,194],[220,202,172],[228,214,184],[210,190,160],[224,212,196],[202,184,158],[228,206,176]],[228,216,194]);
const mud=paint([[204,166,124],[192,150,108],[202,172,136],[178,138,102],[196,160,122],[184,152,118],[204,160,116]],[206,172,136]);
// The towers of Shibam and San'a, and the mud plaster on flat roofs.
const brown=paint([[178,142,108],[164,128,96],[188,154,120],[156,120,90],[172,138,108]],[206,172,136]);
const earth=[[222,190,152],[210,176,138],[230,200,166],[200,166,130],[216,186,154]];
const balad=paint([[236,229,214],[230,220,198],[234,226,208],[222,206,178],[234,214,190],[214,208,194],[226,214,186]],[236,229,214]);
const compound=paint([[234,224,204],[228,214,188],[232,218,190],[220,202,174],[234,222,208],[212,196,170],[230,208,180]],[234,224,208]);
const jurassic=[[250,248,242],[240,226,204],[226,210,186],[250,240,220],[214,200,178],[234,218,196],[222,214,204]];
const dusty=[[250,250,250],[240,234,222],[230,220,204],[246,240,230],[220,212,198],[236,224,204],[212,204,192]];

// North America. Brown sandstone; bricks from buff to oxblood; boarded walls
// in white, sage and barn red; the pastels of South Beach; asphalt shingles.
const brownstone=paint([[128,94,74],[112,82,66],[142,108,86],[158,134,110],[178,166,146],[134,78,62],[104,88,80]],[205,200,190]);
const pressed=paint([[164,104,80],[138,84,68],[182,136,104],[120,80,66],[172,120,92],[150,112,88],[194,160,126]],[194,150,124]);
const buff=paint([[196,176,140],[176,150,116],[206,196,176],[160,112,82],[148,92,72],[186,160,124],[132,104,84]],[212,198,176]);
const postwar=paint([[168,108,84],[150,92,72],[186,160,132],[206,190,168],[134,96,80],[176,128,98],[158,120,100]],[206,178,154]);
const boards=paint([[238,236,230],[206,212,214],[222,214,190],[176,188,172],[196,180,154],[160,172,184],[166,92,76]],[240,238,232]);
const shingles=paint([[96,96,98],[118,110,102],[84,86,90],[132,126,120],[110,96,84],[92,104,98],[146,144,142]],[180,179,177]);
const southBeach=paint([[244,238,224],[240,186,172],[242,218,142],[160,220,202],[160,200,228],[240,182,138],[210,190,226]],[247,246,241]);
const boom=paint([[230,218,190],[226,200,164],[218,178,150],[234,228,212],[212,190,150],[222,208,178],[204,160,132]],[236,230,218]);
const seaside=paint([[240,239,234],[230,228,220],[236,226,208],[220,226,228],[240,232,222],[212,208,200],[228,214,194]],[242,241,236]);
const barrel=paint([[184,180,172],[178,104,74],[170,122,94],[150,148,144],[186,142,118],[142,92,72],[172,164,150]],[190,186,180]);
const mission=paint([[240,234,222],[232,220,196],[222,200,166],[236,228,216],[212,184,150],[226,206,186],[206,196,178]],[242,236,226]);
const tract=paint([[238,232,218],[222,206,178],[206,190,164],[232,216,190],[196,186,170],[214,192,170],[186,196,190]],[240,236,226]);
const spring=paint([[190,160,126],[170,116,88],[204,188,158],[150,98,78],[194,176,146],[178,140,104],[134,112,94]],[206,190,162]);
const clay=paint([[176,104,74],[160,92,66],[186,122,88],[142,100,80],[150,140,128],[186,136,104],[124,110,100]],[190,186,180]);
const bedford=paint([[186,180,166],[168,162,150],[196,188,168],[150,146,138],[178,160,134],[156,110,88],[202,196,180]],[208,204,194]);
const common=paint([[150,92,70],[128,80,64],[172,128,96],[182,146,112],[140,104,82],[160,84,64],[118,92,80]],[190,148,122]);
const glazedBrick=paint([[234,226,206],[222,210,184],[240,236,226],[206,192,166],[196,204,190],[214,196,168],[186,176,160]],[240,236,226]);
const frame=paint([[222,218,208],[200,196,188],[176,172,164],[214,204,184],[230,228,222],[188,176,158],[156,154,150]],[232,229,222]);
const montreal=paint([[186,184,176],[166,164,158],[198,194,182],[148,146,142],[176,164,146],[158,108,88],[204,202,196]],[210,208,200]);
const walkUp=paint([[168,124,92],[150,98,74],[188,158,118],[136,92,74],[176,140,104],[160,110,84],[196,174,140]],[204,178,146]);
// Towers of an unknown colour.
const manhattan=[[236,222,194],[222,204,172],[206,198,184],[240,236,226],[196,170,138],[178,176,170],[214,190,156]];
const bright=[[248,247,242],[240,236,226],[226,232,234],[246,238,222],[214,224,228],[236,228,214],[232,232,228]];
const smoked=[[178,176,170],[206,200,188],[150,156,160],[222,214,198],[190,198,204],[166,158,146],[232,228,218]];

// East Asia. Glazed tiles from white to brown, boarded houses, dark timber,
// kawara from silver to charcoal; washed render, mosaic and the rose tiles of
// Hong Kong's towers, one strong colour a block on the estates; the pastels of
// Singapore's shop houses and its orange tiles.
const mansion=paint([[232,228,218],[214,198,170],[176,144,118],[142,114,98],[194,192,186],[190,142,112],[224,212,186]],[226,218,204]);
const arcadeTiles=paint([[226,222,212],[196,192,186],[178,154,130],[212,200,176],[164,162,160],[206,212,212],[188,132,106]],[218,213,203]);
const umeda=paint([[214,206,190],[186,178,166],[170,144,124],[222,218,208],[196,190,180],[156,138,124],[204,194,172]],[220,214,203]);
const siding=paint([[236,232,222],[222,208,182],[204,190,168],[196,198,196],[178,154,130],[226,218,200],[156,148,140]],[236,231,220]);
const timber=paint([[236,230,214],[216,200,168],[192,164,130],[226,214,190],[180,150,120],[206,188,158],[222,206,176]],[232,226,210]);
const kawara=paint([[112,116,120],[92,96,102],[134,136,138],[104,102,100],[120,106,97],[146,148,148],[88,97,110]],[196,197,198]);
const balconies=paint([[218,206,180],[196,200,186],[214,186,160],[188,180,164],[204,212,208],[222,196,150],[176,168,156]],[226,218,200]);
const kowloon=paint([[214,208,196],[196,186,168],[206,178,154],[186,194,194],[222,212,186],[172,158,142],[198,206,190]],[222,214,200]);
const blocks=paint([[226,170,150],[170,196,214],[232,206,140],[176,206,178],[214,190,210],[232,226,212],[200,180,160]],[232,228,220]);
const rose=paint([[234,228,216],[222,190,174],[214,200,176],[196,206,206],[226,212,190],[206,172,152],[188,192,190]],[232,226,215]);
const villageTiles=paint([[234,226,212],[224,190,170],[216,204,176],[232,218,186],[206,196,180],[228,206,196],[196,204,198]],[234,226,212]);
const patched=[[244,242,236],[216,210,198],[206,160,138],[188,192,186],[228,224,214],[176,172,164],[192,206,192]];
const peranakan=paint([[238,232,216],[234,202,130],[166,204,190],[230,168,148],[156,190,212],[238,224,188],[206,178,204]],[238,232,218]);
const board=paint([[232,172,148],[158,192,216],[234,210,148],[176,208,180],[226,226,222],[206,186,214],[214,196,170]],[236,232,224]);
const tropic=paint([[238,235,227],[230,224,210],[236,226,202],[214,212,206],[232,216,192],[222,226,224],[206,196,180]],[238,235,227]);
const orange=paint([[190,104,70],[172,92,64],[198,122,88],[176,104,78],[180,110,80],[168,116,96],[204,134,96]],[208,198,190]);

// Korea: apartment stripes, burnt brick, tile and granite; the green, grey and
// ochre waterproof paint of its flat roofs.
const danji=paint([[232,228,218],[190,204,212],[222,196,166],[176,190,172],[226,214,188],[204,180,170],[206,206,202]],[232,228,220]);
const redVilla=paint([[156,96,78],[138,82,68],[172,116,90],[182,140,112],[122,78,68],[196,176,156],[164,104,86]],[206,190,178]);
const tenants=paint([[224,218,206],[198,190,178],[178,158,138],[214,200,176],[160,152,146],[206,210,208],[188,142,116]],[222,214,202]);
const granite=paint([[206,200,192],[184,170,158],[166,162,158],[196,176,162],[218,212,200],[148,144,142],[178,158,146]],[218,212,203]);
const hanji=paint([[238,233,220],[230,220,198],[226,216,200],[236,228,210],[214,204,184],[232,226,214],[222,208,184]],[238,233,220]);
const giwa=paint([[92,96,102],[78,82,88],[108,112,116],[86,86,86],[120,122,122],[98,102,110],[104,98,94]],[194,196,198]);
const greenDecks=paint([[104,146,116],[122,158,130],[190,190,184],[92,132,108],[134,160,136],[168,168,162],[112,150,126],[200,196,186],[96,126,112],[176,152,126],[146,150,148]],[220,221,216]);
// China: washed render, towers in two paints, white tile, lane brick, hutong brick.
const danwei=paint([[222,212,192],[204,190,166],[214,196,174],[190,184,172],[226,206,180],[196,164,142],[208,208,200]],[226,219,204]);
const compounds=paint([[226,212,188],[206,176,148],[232,222,204],[186,150,126],[216,202,184],[196,192,184],[222,190,158]],[232,226,214]);
const whiteTile=paint([[230,227,218],[222,216,204],[226,206,190],[206,212,212],[214,204,186],[218,222,214],[196,194,188]],[232,230,222]);
const lilong=paint([[158,156,150],[146,142,136],[168,108,84],[178,172,162],[152,98,80],[134,132,128],[188,164,140]],[206,200,192]);
const hutong=paint([[148,148,146],[132,132,130],[142,138,130],[136,134,126],[120,122,123],[146,140,136],[126,120,114]],[150,150,148]);
const greyTiles=paint([[108,110,112],[96,98,100],[122,122,120],[88,90,94],[132,128,122],[114,110,106],[102,106,110]],[196,197,197]);
// The palaces of Seoul: red posts on warm render, under the grey tiles.
const joseon=[paint([[196,160,132],[186,146,120],[206,178,150]],[238,233,220]),giwa];
// Red walls and yellow glazed tiles of the emperor's palace.
const imperial=[paint([[150,60,46],[138,54,42],[158,68,52]],[150,150,148]),paint([[202,146,58],[190,134,52],[208,156,70]],[196,197,197])];
// Blue and green tiles on the halls round the Temple of Heaven.
const greenGlaze=paint([[70,104,108],[62,92,104],[80,112,100]],[196,197,197]);
const coveredDecks=paint([[190,188,182],[172,170,164],[164,96,80],[204,200,192],[98,128,158],[156,154,150],[180,174,162],[148,84,72],[196,194,190],[164,164,162],[136,148,158]],[220,221,216]);
// Orange and green tiles of the Thai temples.
const temple=paint([[206,112,58],[190,98,52],[98,128,92]],[208,200,193]);
// Thailand: stained render, white towers, boards, old stucco, glazed tiles.
const taeo=paint([[224,216,200],[206,200,186],[226,206,166],[190,204,196],[222,188,164],[196,190,178],[212,212,208]],[228,221,206]);
const sukhumvit=paint([[238,235,227],[230,222,206],[222,212,196],[226,228,226],[212,196,174],[236,230,214],[206,204,200]],[238,235,227]);
const ministry=paint([[230,225,213],[214,206,190],[222,210,184],[202,206,202],[232,218,194],[196,188,174],[218,216,208]],[230,225,213]);
const teak=paint([[236,230,216],[206,214,196],[232,214,170],[222,196,164],[196,212,216],[214,206,190],[228,200,176]],[236,230,216]);
const rattanakosin=paint([[234,210,150],[228,200,136],[238,222,176],[232,216,190],[222,190,140],[236,226,200],[226,196,164]],[238,232,218]);
const saffron=paint([[186,96,58],[166,84,56],[196,112,72],[96,120,96],[150,92,70],[134,126,118],[176,106,74]],[208,200,193]);
const tinDecks=paint([[184,182,174],[168,164,156],[152,108,84],[200,198,192],[142,140,136],[172,128,100],[190,184,172],[126,150,140],[160,158,152],[134,96,78],[206,202,194]],[220,221,216]);

// The border of Canada from the Pacific to Lake Erie and on to the Bay of
// Fundy. Both sides use these points: an outline that reached far into a
// neighbour would keep its set over the neighbour's cities (leftRegion).
// Thinned from Natural Earth 1:10m, moved to the middle of the river where
// a city stands on both banks.
const lakes=[
  [-124.76,48.49],[-123.585,48.213],[-123.273,48.267],[-123.119,48.415],[-123.26,48.683],[-123.003,48.785],[-123.313,49],[-123.07,49],[-123.058,49.003],[-123.045,49],[-122.873,49],[-122.28,49],[-122.27,49.003],[-122.24,49.003],[-122.23,49],[-95.177,49],[-95.161,49.369],
  [-94.839,49.309],[-94.711,48.808],[-94.593,48.726],[-93.6,48.526],[-93.492,48.542],[-93.46,48.557],[-93.451,48.597],[-93.384,48.604],[-93.384,48.616],[-93.258,48.63],[-93.132,48.625],[-92.649,48.536],
  [-92.719,48.46],[-92.491,48.433],[-92.372,48.223],[-92.07,48.347],[-91.428,48.036],[-90.874,48.234],[-90.75,48.084],[-90.12,48.115],[-89.92,47.987],[-89.364,47.98],[-88.347,48.299],
  [-84.879,46.898],[-84.694,46.565],[-84.567,46.461],[-84.492,46.457],[-84.423,46.512],[-84.332,46.513],[-84.33,46.503],[-84.305,46.502],[-84.197,46.546],[-84.11,46.526],[-84.159,46.433],[-84.105,46.348],
  [-84.119,46.314],[-83.965,46.063],[-83.614,46.116],[-83.474,46.023],[-83.637,45.774],[-82.548,45.335],[-82.145,43.601],[-82.411,43.051],[-82.415,42.983],[-82.465,42.884],[-82.483,42.719],
  [-82.526,42.62],[-82.576,42.572],[-82.644,42.558],[-82.8,42.418],[-82.924,42.352],[-82.959,42.339],[-83.019,42.329],[-83.052,42.321],[-83.06,42.319],[-83.074,42.319],[-83.079,42.309],[-83.129,42.24],[-83.127,42.116],[-83.141,42.112],[-83.159,42.046],[-83.157,42],
  [-83.097,41.876],[-82.711,41.68],[-82.425,41.677],[-81.277,42.209],[-80.247,42.365]],
  seaway=[
  [-78.963,42.84],[-78.904,42.889],[-78.909,42.93],[-78.915,42.948],[-78.984,42.976],[-79.032,43.013],[-79.023,43.062],[-79.045,43.069],[-79.0755,43.0765],[-79.0677,43.0902],[-79.0583,43.109],[-79.066,43.119],[-79.046,43.155],[-79.049,43.171],[-79.057,43.26],[-79.075,43.264],[-79.092,43.343],[-79.174,43.465],
  [-78.688,43.632],[-76.842,43.626],[-76.455,44.084],[-76.317,44.185],[-76.186,44.226],[-76.169,44.242],[-76.179,44.279],[-76.15,44.305],[-75.87,44.409],[-75.74,44.525],[-75.67,44.578],
  [-75.56,44.655],[-75.51,44.697],[-75.2,44.868],[-75.015,44.966],[-74.868,45.01],[-74.696,44.998],[-72.185,45.01],[-72.18,44.998],[-72.048,44.998],[-72.043,45.011],[-72.003,45.011],[-71.803,45.012],[-71.504,45.014],[-71.334,45.289],[-71.16,45.246],[-70.993,45.348],[-70.892,45.235],
  [-70.813,45.423],[-70.654,45.395],[-70.73,45.508],[-70.263,45.923],[-70.281,46.212],[-70.074,46.42],[-70.008,46.704],[-69.251,47.453],[-69.07,47.432],[-69.057,47.269],[-68.906,47.19],
  [-68.626,47.255],[-68.6,47.2555],[-68.592,47.275],[-68.467,47.306],[-68.435,47.291],[-68.386,47.302],[-68.382,47.328],[-68.36,47.354],[-68.25,47.354],[-68.184,47.333],[-68.039,47.245],[-67.942,47.186],[-67.94,47.166],[-67.809,47.075],
  [-67.807,45.713],[-67.431,45.598],[-67.429,45.387],[-67.475,45.282],[-67.428,45.237],[-67.356,45.166],[-67.319,45.154],[-67.303,45.155],[-67.302,45.166],[-67.281,45.167],[-67.28,45.186],[-67.25,45.186],[-67.176,45.179],
  [-66.998,44.92],[-66.975,44.917],[-66.968,44.875],[-66.95,44.85]],
  // From the Beaufort Sea to the Dixon Entrance.
  alaska=[
  [-141,70],[-141.01,69.65],[-140.995,60.304],[-140.016,60.187],[-139.68,60.327],[-139.079,60.341],[-139.182,60.073],
  [-137.611,59.239],[-137.487,58.9],[-136.569,59.172],[-136.468,59.462],[-136.275,59.486],[-136.35,59.592],[-136.258,59.622],[-135.483,59.792],[-135.088,59.607],[-135.016,59.543],
  [-135.096,59.419],[-134.958,59.281],[-134.692,59.235],[-134.222,58.843],[-133.831,58.718],[-133.392,58.404],[-132.231,57.197],[-132.341,57.08],[-132.032,57.028],[-132.107,56.859],
  [-131.872,56.793],[-131.826,56.593],[-131.56,56.594],[-130.76,56.345],[-130.404,56.122],[-130.072,56.084],[-130.017,55.919],[-130.144,55.724],[-129.978,55.273],[-130.621,54.708],
  [-131.5,54.65],[-133.6,54.45]];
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
 * quarters [lat, lon, metres, walls, [least, most], tiles, roofs]: districts whose old
 *          houses are mostly of one kind. A wall may be [name, tints], in
 *          colours of its own. The optional pair is the
 *          height in metres of their unmeasured houses inside a core,
 *          the optional tiles the share of tiled roofs in place of `tiled`,
 *          the optional roofs colours for the regional roof
 * whole    cells whose middle cuts a window or a balcony. Half of one is
 *          never shown, a narrow front stays blank
 * slim     cells whose last quarter holds one whole window, for the narrow
 *          sides of a bay
 * most     {cell: metres}: the tallest building which wears a wall. A higher
 *          one has a wall of the modern list, which holds none of these
 * house    a small building below this height in metres is a house (9)
 * places   [lat, lon, metres, kind]: single monuments which are no house.
 *          'stone' has the civic wall and a flat roof, 'brick' the wall
 *          named by brick, 'ruin' bare masonry
 *          'court' has the wall and the colours of `court`
 *          'shrine' has those of `shrine`
 * court    [cell, tints of the wall, tints of the roof] of a palace. Its low
 *          halls stay low
 * shrine   the same for a second kind of hall in that country
 * age      the share of old buildings everywhere else
 * brick    the wall of brick monuments
 * rear     the wall in the courtyards of the other old buildings
 * deck     a flat roof in place of black tar, where that is rare
 * decks    colours of the flat roofs nobody has described, over the membrane:
 *          the green paint of Seoul, rust and tin in Bangkok
 * noHalls  true: wide low blocks are shops, halls of worship and villas, not
 *          the brick warehouses of San Francisco. Works by land use stay so near by,
 *          the far layer does not know the use
 * towers   {office, flats, tints}: walls above 38 m, by the use of the
 *          building, shared cells or the region's own, and the colours of
 *          the shared ones. Without it the towers are those of everywhere
 * rise     [least, most]: the same height range for the unmeasured houses
 *          of every core
 * tiled    share of tiled roofs: [old, modern, houses]
 * clay     true: the roof's picture itself is red and its tints are nearly
 *          neutral. Until it is there the roof is of red tiles, otherwise of
 *          grey gravel, which takes the red of a tint as well as that of slate
 * pitched  the largest [area, height] which gets an inferred hip or gable */
export const regions=[{
  // From Hokkaido to Yonaguni. Tsushima belongs to it, Busan does not.
  id:'japan',
  lands:[[[129.1,34.75],[129.6,34.85],[131.2,35.2],[133,36.7],[136.4,37.9],[138,38.8],[139.2,41.2],[139.2,43.5],[141,45.4],[141.6,45.75],[142.3,45.7],[145.2,44.5],[145.35,43.75],[145.95,43.4],[145,42.7],[143.4,41.7],[142.6,39.5],[141.5,37],[141.3,35.4],[140.3,34.2],[137,33.8],[135.8,33.1],[133,32.4],[131,30.1],[129.6,30.1],[128.2,32.5],[128.9,34.1]],
    [[122.7,24.2],[122.7,24.8],[127,27.2],[129.3,28.9],[130.4,28.6],[129,26.6],[127.8,25.8],[124.3,24]]],
  cells:[
    ['japan_mansion',8,5.8,2,mansion],
    ['japan_zakkyo',8,6.4,2,arcadeTiles],
    ['japan_office',8,6.8,2,umeda],
    ['japan_house',8,5.6,2,siding],
    ['japan_machiya',8,5.4,2,timber],
    ['japan_civic',8,9,2,pale],
    ['japan_shops',8,4.2,1],
    ['japan_kawara',5.4,4.8,0,kawara],
  ],
  old:['japan_zakkyo','japan_mansion','japan_house','japan_zakkyo','japan_house','japan_office'],
  modern:['japan_mansion','japan_zakkyo','japan_mansion','japan_office','japan_mansion'],
  houses:['japan_house','japan_house','japan_house','japan_machiya','japan_house'],
  commerce:['japan_zakkyo','japan_office','japan_zakkyo','japan_office'],
  civic:['japan_civic'],
  brick:'japan_office',
  rear:'japan_mansion',
  cores:[[35.69,139.76,5],[34.685,135.505,4],[35.01,135.762,3.4],[35.17,136.905,2.4],[33.59,130.4,1.8],[43.06,141.353,1.8],[34.395,132.457,1.6],[36.566,136.66,1.8],[34.682,135.83,1.2],[36.1425,137.2595,.8],[34.69,135.19,1.6],[35.444,139.64,1.6]],
  // The timber streets of Kyoto, Nara, Kanazawa and Takayama; Yanaka and the
  // lanes of Asakusa; the offices of Marunouchi and the shops of Ginza.
  quarters:[...[[35.0037,135.7755,900],[36.5725,136.6672,350],[36.1425,137.2595,500],[34.677,135.8305,500]].map(at=>[...at,['japan_machiya'],[5.5,8],.95]),
    [35.012,135.757,2600,['japan_machiya','japan_house','japan_house','japan_machiya','japan_zakkyo'],[5.5,8.5],.8],
    [35.7265,139.766,600,['japan_house','japan_machiya','japan_house'],[5.5,8],.85],
    [35.7135,139.7945,650,['japan_zakkyo','japan_machiya','japan_zakkyo'],[6,10],.3],
    [35.681,139.763,480,['japan_office'],[12,24],0],
    [35.6715,139.765,520,['japan_zakkyo','japan_office','japan_zakkyo'],[14,28],0]],
  // The Diet, the National Museum, the Akasaka Palace, the Bank of Japan; the
  // keeps of Osaka, Nagoya and Himeji.
  places:[[35.6759,139.7448,105,'stone'],[35.7188,139.7765,62,'stone'],[35.6803,139.7286,62,'stone'],[35.6863,139.7714,55,'stone'],
    [34.68733,135.52586,24,'keep'],[35.1856,136.8991,28,'keep'],[34.8394,134.6939,30,'keep'],
    // Platform roofs and canopies of Tokyo Station; stalls and cloister of Sensō-ji.
    [35.680416,139.767834,12,'low'],[35.681467,139.768244,12,'low'],[35.682673,139.766754,8,'low'],[35.681222,139.76834,5,'low'],[35.680725,139.767761,10,'low'],[35.681284,139.767064,62,'low'],[35.682113,139.765851,12,'low'],[35.680953,139.76543,16,'low'],[35.680633,139.765297,9,'low'],[35.680673,139.764693,16,'low'],[35.714268,139.796694,24,'keep'],[35.714059,139.796117,6,'keep']],
  noHalls:true,
  most:{japan_machiya:10.5,japan_house:12},
  towers:{office:['glass_blue','japan_office','glass_dark','ribbon_light','glass_sky','japan_office','grid_precast','glass_green'],
    flats:['japan_mansion','japan_mansion','glass_res','japan_mansion','highrise_res'],tints:bright},
  age:.05,
  rise:[6,11],
  tiled:[.15,.03,.72],
  deck:'roof_membrane',
  pitched:[300,10],
},{
  // Hong Kong, Macau and the cities of the Pearl River up to Guangzhou.
  id:'hongkong',
  lands:[[[112.8,22.85],[112.95,23.35],[113.5,23.5],[114.1,23.2],[114.75,22.85],[114.75,22.3],[114.4,22],[113.5,21.9],[113.2,22.1]]],
  cells:[
    ['hongkong_tonglau',8,6.2,2,balconies],
    ['hongkong_composite',8,5.8,2,kowloon],
    ['hongkong_estate',8,5.5,2,blocks],
    ['hongkong_tower',8,5.7,2,rose],
    ['hongkong_village',8,5.5,2,villageTiles],
    ['hongkong_colonial',8,9,2,pale],
    ['hongkong_street',8,4.4,1],
    ['hongkong_deck',5.6,5.6,0,patched],
  ],
  old:['hongkong_tonglau','hongkong_composite','hongkong_tonglau','hongkong_composite','hongkong_tonglau'],
  modern:['hongkong_composite','hongkong_estate','hongkong_composite','hongkong_tower'],
  houses:['hongkong_village','hongkong_village','hongkong_tonglau','hongkong_village'],
  commerce:['hongkong_composite','hongkong_composite','hongkong_tonglau'],
  civic:['hongkong_colonial'],
  brick:'hongkong_composite',
  rear:'hongkong_composite',
  cores:[[22.283,114.155,2],[22.279,114.175,1.6],[22.29,114.2,1.3],[22.316,114.17,2.2],[22.331,114.162,1.4],[22.324,114.189,1.2],[22.195,113.543,1.4],[23.125,113.26,3]],
  // Sham Shui Po, Yau Ma Tei; the squares of Macau.
  quarters:[[22.3305,114.1625,650,['hongkong_tonglau'],[14,24]],[22.311,114.1705,600,['hongkong_tonglau','hongkong_tonglau','hongkong_composite'],[14,26]],
    [22.194,113.5405,420,['hongkong_colonial','hongkong_tonglau','hongkong_tonglau'],[8,14]]],
  // The old Supreme Court, the University, the Senate and the cathedral of Macau.
  places:[[22.281,114.1602,36,'stone'],[22.2841,114.1378,40,'stone'],[22.1935,113.5398,24,'stone'],[22.1938,113.5418,20,'stone'],
    // The malls below ICC, West Kowloon station, and the Convention Centre.
    [22.301532,114.163849,10,'glass'],[22.304215,114.165172,8,'glass'],[22.304957,114.164791,10,'glass'],[22.283495,114.17369,8,'glass'],[22.304912,114.16166,12,'glass'],[22.304667,114.160993,8,'glass'],[22.281115,114.172921,12,'glass'],[22.282122,114.173063,12,'glass'],[22.283478,114.173003,12,'glass']],
  noHalls:true,
  most:{hongkong_tonglau:30,hongkong_colonial:20},
  towers:{office:['glass_blue','hongkong_tower','glass_dark','hongkong_composite','glass_sky','hongkong_tower','ribbon_light','hongkong_estate','glass_blue'],
    flats:['hongkong_tower','hongkong_estate','hongkong_tower','hongkong_composite','hongkong_estate','hongkong_tower'],tints:bright},
  house:9.5,
  age:.12,
  rise:[12,24],
  tiled:[.94,.9,.95],
  deck:'roof_membrane',
  pitched:[1,1],
},{
  // Singapore and Johor Bahru across the strait.
  id:'singapore',
  lands:[[[103.35,1.3],[103.45,1.7],[103.95,1.72],[104.15,1.45],[104.12,1.27],[103.85,1.18],[103.6,1.12]]],
  cells:[
    ['singapore_shophouse',8,6.8,2,peranakan],
    ['singapore_housing',8,5.6,2,board],
    ['singapore_condominium',8,6,2,tropic],
    ['singapore_walkup',8,5.8,2,tropic],
    ['singapore_terrace',8,6,2,tropic],
    ['singapore_palladian',8,9,2,pale],
    ['singapore_fivefoot',8,4.6,1],
    ['singapore_tiles',5,4.8,0,orange],
  ],
  old:['singapore_shophouse','singapore_walkup','singapore_shophouse','singapore_shophouse'],
  modern:['singapore_walkup','singapore_housing','singapore_walkup','singapore_condominium'],
  houses:['singapore_terrace'],
  commerce:['singapore_walkup','singapore_condominium','singapore_walkup'],
  civic:['singapore_palladian'],
  brick:'singapore_walkup',
  rear:'singapore_walkup',
  house:12.5,
  cores:[[1.284,103.8465,1.1],[1.303,103.856,1.1],[1.311,103.902,1.1],[1.285,103.832,.6],[1.456,103.764,.5]],
  // Chinatown, Boat Quay, Kampong Glam, Little India, Emerald Hill, Joo Chiat,
  // old Johor Bahru; Tiong Bahru with its flats of the 1930s.
  quarters:[...[[1.2815,103.8445,620],[1.2867,103.8495,190],[1.302,103.8592,420],[1.3068,103.8525,560],[1.3025,103.839,190],[1.3105,103.902,1000],[1.4565,103.7635,320]].map(at=>[...at,['singapore_shophouse'],[8,11.5],.94]),
    [1.285,103.832,430,['singapore_walkup'],[10,14],.2]],
  // The National Gallery, Raffles, the National Museum, the Victoria Theatre,
  // the Fullerton, St Andrew's.
  places:[[1.2903,103.8515,72,'stone'],[1.2949,103.8545,75,'stone'],[1.2968,103.8485,52,'stone'],[1.2885,103.8515,34,'stone'],[1.2862,103.8531,46,'stone'],[1.2924,103.8524,32,'stone'],
    // The floating stage; the Sultan Mosque; the halls and shops of Marina Bay Sands.
    [1.288658,103.858942,20,'low'],[1.30224,103.85906,34,'stone'],[1.282381,103.858362,8,'glass'],[1.283925,103.859602,8,'glass'],[1.285062,103.860031,8,'glass'],[1.284019,103.858894,8,'glass'],[1.283113,103.860463,8,'glass'],[1.285263,103.861109,8,'glass'],
    // The stepped roofs on top of them.
    [1.282829,103.858892,27,'glass'],[1.282316,103.858658,34,'glass'],[1.281813,103.858298,30,'glass'],[1.28157,103.858028,16,'glass'],[1.283548,103.85945,24,'glass'],[1.28389,103.859702,28,'glass'],[1.284358,103.859828,28,'glass'],[1.284834,103.85999,22,'glass'],[1.285149,103.860142,22,'glass'],[1.285509,103.86016,24,'glass']],
  noHalls:true,
  most:{singapore_shophouse:17},
  towers:{office:['glass_blue','glass_dark','singapore_condominium','glass_sky','ribbon_light','glass_green','piers_light','glass_blue'],
    flats:['singapore_housing','singapore_condominium','singapore_housing','singapore_housing','singapore_condominium'],tints:bright},
  age:.05,
  rise:[8,12],
  tiled:[.04,0,.88],
  deck:'roof_membrane',
  pitched:[320,13],
},{
  // South Korea up to the armistice line, with Jeju. Tsushima is Japanese.
  id:'korea',
  lands:[[[126.05,37.55],[126.5,37.82],[126.68,37.93],[127.05,38.2],[127.8,38.32],[128.3,38.58],[128.75,38.35],[129.35,37.4],[129.65,36.1],[129.5,35.4],[129.15,34.95],[128.75,34.6],[127.4,34.1],[127.1,33.2],[126.3,33],[125.9,33.4],[125.7,34.4],[125.9,36.4]]],
  cells:[
    ['korea_apartment',8,5.6,2,danji],
    ['korea_villa',8,5.6,2,redVilla],
    ['korea_shopblock',8,6.8,2,tenants],
    ['korea_office',8,7.2,2,granite],
    ['korea_hanok',8,5.8,2,hanji],
    ['korea_civic',8,9,2,pale],
    ['korea_shops',8,4.2,1],
    ['korea_giwa',5.4,5.2,0,giwa],
  ],
  old:['korea_shopblock','korea_shopblock','korea_villa','korea_shopblock','korea_office'],
  modern:['korea_apartment','korea_shopblock','korea_apartment','korea_villa','korea_apartment','korea_office'],
  houses:['korea_villa','korea_villa','korea_shopblock','korea_villa','korea_villa'],
  commerce:['korea_shopblock','korea_office','korea_shopblock','korea_office'],
  civic:['korea_civic'],
  brick:'korea_villa',
  rear:'korea_villa',
  house:12.5,
  cores:[[37.567,126.99,2.6],[37.556,126.925,1.3],[37.4995,127.03,1.6],[37.5205,126.925,1.2],[35.101,129.03,1.6],[35.157,129.06,1.2],[37.472,126.622,1.2],[35.8705,128.595,1.6],[36.329,127.427,1.2],[35.147,126.918,1.2],[35.8155,127.152,1],[35.839,129.21,1.1],[33.513,126.525,1]],
  // Bukchon, Seochon and Ikseon-dong; the hanok of Jeonju and Gyeongju; the
  // market streets of Jongno and Myeong-dong; the towers of Jung-gu.
  quarters:[...[[37.5832,126.9852,420],[37.5802,126.9702,330],[37.5742,126.9893,130],[35.8147,127.1532,420],[35.8325,129.2115,420]].map(at=>[...at,['korea_hanok'],[4,6],.97]),
    [37.5705,126.9985,900,['korea_shopblock','korea_villa','korea_shopblock'],[7,14],.05],
    [37.563,126.985,420,['korea_shopblock','korea_office','korea_shopblock'],[12,24],0]],
  // City Hall, the Bank of Korea, the station of 1925 and the stone hall of
  // Deoksugung; the timber halls of the five palaces and of Jongmyo.
  places:[[37.5663,126.9779,40,'stone'],[37.5618,126.9806,36,'stone'],[37.5558,126.9716,45,'stone'],[37.5659,126.9742,34,'stone'],
    ...[[37.5796,126.977,330],[37.5794,126.991,260],[37.5779,126.9948,190],[37.5745,126.994,170],[37.5658,126.9754,90],[37.5714,126.9681,110],[37.5762,126.977,80]].map(at=>[...at,'court']),
    [37.55115,126.98745,14,'concrete']],   // the 60 m block beside N Seoul Tower, no flats up there
  court:['korea_hanok',...joseon],
  noHalls:true,
  most:{korea_hanok:9},
  towers:{office:['glass_blue','korea_office','glass_dark','glass_sky','korea_office','ribbon_light','glass_green','grid_precast'],
    flats:['korea_apartment','korea_apartment','glass_res','korea_apartment','korea_apartment'],tints:bright},
  age:.12,
  rise:[7,14],
  tiled:[.05,.02,.12],
  deck:'roof_membrane',
  decks:greenDecks,
  pitched:[320,9],
},{
  // China from the Amur to Hainan and west to the deserts, and the basin of
  // Ürümqi. The Pearl River wears the set of Hong Kong, whose record comes
  // first; Tibet and the oases of the Tarim keep the shared look.
  id:'china',
  lands:[[[124.2,39.75],[124.37,40.12],[124.7,40.4],[125.9,41],[126.15,41.14],[126.8,41.75],[127.2,41.55],[128.15,41.45],[128.9,42.1],[129.75,42.5],[129.83,42.98],[130.2,42.93],[130.55,42.6],[130.5,42.85],[131,43],[131.2,43.6],[131.2,44.7],[131.7,45.15],[132.9,45.1],[133.4,45.6],[133.9,46.6],[134.6,47.9],[134.3,48.33],[132.6,47.68],[131,47.65],[130.5,48.75],[129.5,49.3],[127.9,49.55],[127.45,50.245],[127.1,51.2],[126.3,52.3],[125.3,53],[123.6,53.4],[121.4,53.2],[120.2,52.4],[120.5,51.8],[119.5,50.7],[119.2,50.2],[117.8,49.5],[117.35,49.58],[116.8,49.7],[116.1,48.8],[115.9,47.9],[117.4,47.6],[118.6,47.9],[119.6,47.1],[119.6,46.7],[117.4,46.5],[116.3,46.2],[115.6,45.5],[113.7,44.8],[112,45],[111.6,44.3],[112,43.68],[111.7,43.55],[110.4,42.7],[107.4,42.3],[105,41.5],[101.8,42.4],[97,42.5],[97,35],[99,33],[99.2,28.2],[98.8,27],[98.8,25.8],[98.2,25.2],[97.65,24.4],[97.7,23.99],[97.84,23.995],[97.91,24.02],[98.3,24.1],[98.8,24],[99.1,23.2],[99.6,22.9],[99.5,22.2],[100.2,21.6],[101.05,21.8],[101.7,21.4],[101.9,22.4],[102.6,22.8],[103.3,22.8],[103.96,22.53],[104.8,23],[105.5,23.4],[106.6,22.95],[106.75,22.05],[107.4,21.7],[107.98,21.55],[108.4,21.2],[108.2,19.2],[108.5,18],[110,17.9],[111.3,19.8],[111,21.1],[113.2,21.7],[116.9,22.9],[118.17,24.2],[118.2,24.5],[118.55,24.6],[119.3,24.9],[119.95,25.5],[119.8,26.1],[120.4,26.5],[122.3,28.9],[123,30.5],[122.2,31.9],[120.9,33.6],[119.7,35.2],[122.8,36.7],[122.9,37.7],[121,38.4],[121.9,38.7]],
    [[86,43.2],[86,44.8],[89.6,44.8],[89.6,43.2]]],
  cells:[
    ['china_walkup',8,5.6,2,danwei],
    ['china_tower',8,5.8,2,compounds],
    ['china_office',8,6.8,2,whiteTile],
    ['china_lane',8,6.4,2,lilong],
    ['china_courtyard',8,5.6,2,hutong],
    ['china_bank',8,9,2,pale],
    ['china_shops',8,4.2,1],
    ['china_wa',5.28,5.04,0,greyTiles],
  ],
  old:['china_walkup','china_walkup','china_office','china_walkup','china_courtyard'],
  modern:['china_walkup','china_tower','china_office','china_walkup','china_tower'],
  houses:['china_walkup','china_courtyard','china_office','china_courtyard'],
  commerce:['china_office','china_tower','china_office'],
  civic:['china_bank'],
  brick:'china_lane',
  rear:'china_walkup',
  cores:[[39.915,116.397,4.2],[31.23,121.48,2.6],[31.213,121.447,2.4],[31.255,121.49,1.6],[39.13,117.195,2.2],[34.262,108.947,2.2],[32.04,118.785,3],[31.313,120.62,2.4],[30.25,120.165,1.8],[30.58,114.29,1.8],[30.66,104.065,2.2],[24.455,118.075,1.2],[36.066,120.32,1.4],[38.92,121.637,1.3],[26.08,119.297,1.4],[37.202,112.174,1],[26.873,100.234,1]],
  // Hutongs around the Drum Tower, Shichahai, Dashilan and Nanluoguxiang; the
  // Bund; the lanes of Huangpu, Xintiandi, Hongkou and Jing'an; the old Chinese
  // town; the drum tower quarter of Xi'an, Pingjiang in Suzhou, Pingyao, Lijiang.
  quarters:[...[[39.9385,116.4,1500],[39.931,116.374,900],[39.8955,116.394,700],[39.922,116.413,520],[39.922,116.376,620],[34.2645,108.94,520],[37.202,112.174,950],[26.873,100.234,650],[31.317,120.631,520]].map(at=>[...at,['china_courtyard'],[4,6],.93]),
    [31.2385,121.4865,330,['china_bank'],[18,30],0],
    ...[[31.2215,121.4735,620],[31.2355,121.4665,560],[31.254,121.4855,700],[31.2125,121.4585,700],[31.2275,121.4915,520]].map(at=>[...at,['china_lane'],[8,12],.9]),
    [39.137,117.193,500,['china_bank','china_lane'],[10,16],.4],[39.108,117.197,650,['china_lane'],[8,12],.85]],
  // The Great Hall, the National Museum, the old station, the Military Museum;
  // the Exhibition Centre in Shanghai and the low hall round its Financial Center; the Forbidden City,
  // the front gate and the Temple of Heaven.
  places:[[39.9035,116.3876,190,'stone'],[39.9035,116.3952,150,'stone'],[39.9028,116.4212,90,'stone'],[39.9075,116.3172,110,'stone'],[31.2285,121.451,110,'stone'],[31.23604,121.5035,45,'low'],
    ...[[39.9197,116.3886],[39.9197,116.3930],[39.9168,116.3886],[39.9168,116.3930],[39.9139,116.3886],[39.9139,116.3930]].map(at=>[...at,250,'court']),   // as far as the moat
    // The gates and temples between the square and the palace, the monument and
    // the memorial hall on the square.
    ...[[39.91,116.3912,200],[39.908,116.3912,180],[39.9101,116.3943,170],[39.9105,116.388,190]].map(at=>[...at,'court']),
    [39.90318,116.39139,25,'arch'],[39.901,116.3917,70,'stone'],
    [39.8995,116.3918,60,'shrine'],[39.898,116.3917,30,'shrine'],[39.8818,116.4066,260,'shrine'],
    [39.90701,116.3901,30,'court'],[39.90703,116.39231,30,'court']],   // the red stands beside Tiananmen
  court:['china_courtyard',...imperial],
  shrine:['china_courtyard',imperial[0],greenGlaze],
  noHalls:true,
  most:{china_courtyard:8.5,china_lane:16},
  towers:{office:['glass_blue','china_office','glass_dark','glass_sky','ribbon_light','glass_green','glass_blue','grid_precast'],
    flats:['china_tower','china_tower','china_walkup','china_tower','glass_res'],tints:bright},
  age:.08,
  rise:[7,17],
  tiled:[.3,.04,.7],
  deck:'roof_membrane',
  decks:coveredDecks,
  pitched:[420,10],
},{
  // Thailand. Vientiane, Savannakhet, Poipet and Kawthaung face it over a river.
  id:'thailand',
  lands:[[[99.885,20.44],[100.1,20.3],[100.42,20.22],[100.5,19.7],[101.1,19.5],[100.95,18.4],[100.95,17.7],[101.3,17.5],[101.65,17.88],[102.1,18.15],[102.56,17.94],[102.6,17.86],[102.74,17.885],[103.3,18.35],[104,18.25],[104.6,17.65],[104.795,17.42],[104.79,16.9],[104.735,16.55],[105,16.2],[105.5,15.35],[105.45,14.6],[104.8,14.45],[103.5,14.38],[102.9,14.2],[102.55,13.75],[102.52,13.6],[102.3,13.5],[102.45,12.5],[102.85,11.7],[102.3,11.4],[100.5,12],[100.6,9.2],[102,6.6],[102.08,6.22],[101.98,6],[101.7,5.95],[101.15,5.7],[100.95,6.25],[100.3,6.68],[100,6.4],[98.9,7],[97.9,7.7],[98.2,9.6],[98.59,9.97],[98.85,10.6],[99.55,11.7],[99.15,12.8],[98.6,14.6],[98.4,15.2],[98.65,16.2],[98.53,16.71],[97.8,18.4],[97.9,19.5],[98.9,19.8],[99.5,20.2]]],
  cells:[
    ['thailand_rowshop',8,6.6,2,taeo],
    ['thailand_condominium',8,6,2,sukhumvit],
    ['thailand_office',8,6.6,2,ministry],
    ['thailand_house',8,5.8,2,teak],
    ['thailand_oldrow',8,7,2,rattanakosin],
    ['thailand_royal',8,9,2,pale],
    ['thailand_street',8,4.4,1],
    ['thailand_tiles',5,4.8,0,saffron],
  ],
  old:['thailand_rowshop','thailand_rowshop','thailand_rowshop','thailand_oldrow','thailand_rowshop'],
  modern:['thailand_rowshop','thailand_condominium','thailand_rowshop','thailand_office'],
  houses:['thailand_house','thailand_house','thailand_rowshop','thailand_house'],
  commerce:['thailand_rowshop','thailand_office','thailand_rowshop'],
  civic:['thailand_royal'],
  brick:'thailand_rowshop',
  rear:'thailand_rowshop',
  cores:[[13.752,100.5,1.9],[13.74,100.512,1.4],[13.727,100.525,1.6],[13.745,100.535,1.4],[13.725,100.49,1.3],[18.7885,98.987,1.3],[7.884,98.388,.8],[7.006,100.472,1.2],[14.353,100.568,1.6],[12.928,100.878,1.2]],
  // Tha Tien, Tha Chang and Dinso Road; Talat Noi and Charoen Krung; Chinatown;
  // old Phuket; the walled town of Chiang Mai.
  quarters:[...[[13.7455,100.4915,260],[13.7535,100.4895,200],[13.754,100.5005,420],[7.8848,98.3885,420]].map(at=>[...at,['thailand_oldrow'],[7,10],.85]),
    [13.7325,100.5135,380,['thailand_oldrow','thailand_rowshop'],[7,11],.55],
    [13.741,100.509,620,['thailand_rowshop','thailand_rowshop','thailand_oldrow'],[10,16],.12],
    [18.788,98.987,800,['thailand_house','thailand_house','thailand_rowshop'],[5.5,8.5],.85]],
  // Ministry of Defence, the National Museum, Hua Lamphong, the Ananta
  // Samakhom Throne Hall, Government House; the halls of Wat Pho and Wat Suthat.
  places:[[13.7517,100.4947,70,'stone'],[13.7577,100.4922,90,'palace'],[13.7387,100.5167,80,'stone'],[13.7717,100.5131,60,'stone'],[13.7635,100.512,90,'stone'],
    ...[[13.7505,100.4918,235],[13.7437,100.489,105],[13.7465,100.493,150],[13.7512,100.501,80]].map(at=>[...at,'court'])],
  court:['thailand_royal',pale,temple],
  noHalls:true,
  most:{thailand_oldrow:16,thailand_house:12},
  towers:{office:['glass_blue','thailand_office','glass_green','thailand_condominium','glass_sky','ribbon_light','glass_dark','thailand_office'],
    flats:['thailand_condominium','thailand_condominium','glass_res','thailand_condominium','highrise_res'],tints:bright},
  age:.1,
  rise:[8,15],
  tiled:[.18,.05,.86],
  deck:'roof_membrane',
  decks:tinDecks,
  pitched:[320,11],
},{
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
  noHalls:true,
  tiled:[.97,.93,.96],
  deck:'roof_membrane',
  pitched:[1,1],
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
  cores:[[24.631,46.713,1.6],[24.7337,46.5755,.6],[21.484,39.187,1],[21.4215,39.828,1.8],[24.468,39.611,1.5],[25.379,49.587,.9],[15.355,44.214,1.2],[12.779,45.037,.9],[15.927,48.627,1.1]],
  // Mud around Masmak and in Diriyah, Shibam and Sana'a in brown towers,
  // the teak bays of Jeddah.
  quarters:[[24.6312,46.7133,350,['arabia_najd','arabia_najd','arabia_flats'],[5,8],undefined,earth],[24.7337,46.5755,600,['arabia_najd'],[5,9],undefined,earth],
    [15.927,48.627,350,[['arabia_najd',brown]],[16,28],undefined,earth],[15.355,44.214,900,[['arabia_najd',brown],['arabia_najd',brown],'arabia_flats'],[12,22],undefined,earth],
    [21.484,39.187,650,['arabia_roshan','arabia_roshan','arabia_flats','arabia_roshan','arabia_roshan'],[9,20]]],
  // The Masjid al-Haram and the towers in front of it, the Prophet's Mosque.
  places:[[21.42367,39.82485,335,'stone'],[21.4183,39.8258,175,'brick'],[24.46865,39.61118,60,'stone']],
  age:.2,
  noHalls:true,
  // No shops in the mud quarters: around Masmak, in Diriyah and Shibam.
  // The souqs of Sana'a keep theirs.
  quiet:[[24.6312,46.7133,200,true],[24.7337,46.5755,600,true],[15.927,48.627,350,true]],
  tiled:[.97,.93,.96],
  deck:'roof_membrane',
  pitched:[1,1],
  towers:{office:['glass_blue','arabia_limestone','glass_dark','arabia_limestone','ribbon_light','glass_sky','arabia_limestone','office_stone'],
    flats:['arabia_limestone','arabia_flats','arabia_limestone'],
    tints:[[250,250,250],[240,232,218],[226,230,232],[246,234,210],[216,212,204],[236,222,198],[226,216,200]]},
},{
  id:'italy',
  lands:[
    [[7.53,43.78],[7.7,44.12],[7.0,44.25],[6.62,45.08],[6.9,45.17],[6.8,45.85],[7.9,45.98],[8.4,46.45],[8.6,46.12],[8.75,46.08],[8.8,46],[8.87,45.96],[8.93,45.875],[8.92,45.845],[9,45.825],[9.05,45.825],[9.045,45.93],[9,45.96],[9.03,46],[9.07,46.05],[9.25,46.2],[9.3,46.45],[9.7,46.33],[10.1,46.25],[10.08,46.6],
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
  clay:true,
  tiled:[.86,.24,.93],
  pitched:[650,21],
},{
  // Land borders of the next four: Natural Earth 1:10m (public domain),
  // simplified to 2 km. The coasts are drawn some way out at sea.
  // They stand before France, whose outline crosses the Rhine at Kehl.
  id:'germany',
  lands:[[[13.82,48.77],[13.79,48.72],[13.8,48.61],[13.72,48.52],[13.66,48.55],[13.62,48.55],[13.458,48.561],[13.45,48.57],[13.41,48.38],[13.27,48.31],[13.03,48.26],[12.86,48.2],[12.829,48.154],[12.74,48.11],[12.94,47.942],[12.99,47.85],[12.89,47.72],[13.05,47.71],
      [13.07,47.66],[13,47.47],[12.78,47.55],[12.81,47.61],[12.76,47.67],[12.65,47.68],[12.5,47.63],[12.42,47.69],[12.24,47.68],[12.24,47.73],[12.18,47.71],[12.2,47.65],[12.2,47.605],[12.17,47.605],[11.94,47.61],
      [11.82,47.58],[11.62,47.59],[11.55,47.51],[11.41,47.51],[11.37,47.47],[11.38,47.44],[11.24,47.39],[11.19,47.43],[11.08,47.39],[10.98,47.39],[10.86,47.49],[10.89,47.51],[10.86,47.53],[10.76,47.51],
      [10.58,47.56],[10.48,47.53],[10.43,47.58],[10.43,47.4],[10.31,47.3],[10.16,47.27],[10.21,47.37],[10.08,47.36],[10.07,47.44],[10.02,47.49],[9.98,47.48],[9.95,47.54],[9.83,47.53],[9.78,47.59],[9.68,47.52],
      [9.55,47.53],[9.27,47.65],[9.172,47.651],[9.02,47.68],[8.88,47.66],[8.8,47.72],[8.78,47.69],[8.72,47.69],[8.71,47.76],[8.64,47.79],[8.62,47.76],[8.56,47.8],[8.46,47.76],[8.39,47.67],[8.46,47.64],[8.61,47.66],[8.56,47.59],
      [8.52,47.62],[8.455,47.605],[8.445,47.565],[8.35,47.57],[8.23,47.615],[8.14,47.585],[8.04,47.55],[7.91,47.55],[7.9,47.59],[7.82,47.6],[7.795,47.548],[7.68,47.54],[7.61,47.56],[7.64,47.59],[7.59,47.58],[7.59,47.59],[7.51,47.71],[7.62,47.97],[7.56,48.026],
      [7.59,48.13],[7.75,48.34],[7.81,48.62],[7.97,48.76],[8.09,48.81],[8.2,48.96],[8.19,48.979],[7.947,49.038],[7.93,49.03],[7.63,49.04],[7.41,49.17],[7.27,49.11],[7.08,49.14],[7.04,49.11],[7.01,49.18],[6.91,49.21],[6.83,49.21],
      [6.82,49.15],[6.73,49.16],[6.7,49.21],[6.56,49.33],[6.58,49.36],[6.51,49.42],[6.4,49.47],[6.35,49.45],[6.35,49.46],[6.372,49.474],[6.372,49.547],[6.35,49.57],[6.4,49.66],[6.456,49.669],[6.5,49.71],[6.5,49.8],[6.429,49.824],[6.3,49.83],[6.22,49.89],[6.216,49.934],[6.12,50],
      [6.11,50.11],[6.12,50.12],[6.13,50.13],[6.16,50.22],[6.27,50.27],[6.29,50.3],[6.37,50.32],[6.35,50.43],[6.34,50.48],[6.21,50.49],[6.17,50.52],[6.25,50.61],[6.16,50.62],[6.1,50.7],[6.01,50.71],[6.021,50.718],
      [5.99,50.75],[6,50.76],[6.019,50.775],[5.97,50.79],[6.06,50.85],[6.06,50.91],[6,50.93],[6,50.97],[5.87,50.97],[5.889,50.994],[5.85,51.04],[5.94,51.03],[6.15,51.15],[6.13,51.18],[6.06,51.17],[6.06,51.21],[6.19,51.34],[6.21,51.46],
      [6.09,51.6],[6.1,51.64],[6.01,51.68],[6.01,51.72],[5.94,51.73],[5.96,51.78],[5.93,51.82],[6.08,51.85],[6.16,51.84],[6.09,51.89],[6.13,51.9],[6.34,51.82],[6.38,51.86],[6.46,51.85],[6.72,51.9],[6.81,51.96],
      [6.67,52.05],[7.03,52.23],[7.05,52.37],[6.97,52.45],[6.9,52.43],[6.71,52.46],[6.67,52.54],[6.74,52.56],[6.7,52.58],[6.74,52.63],[7.02,52.63],[7.04,52.65],[7.06,52.82],[7.19,53],[7.19,53.25],[7.02,53.33],
      [6.9,53.46],[6.6,53.56],[6.6,53.68],[7.6,54.35],[8.15,55.1],[8.47,55.075],[8.52,54.98],[8.66,54.9],[8.9,54.9],[9.19,54.85],[9.24,54.8],[9.44,54.81],[9.55,54.85],[9.9,54.86],[10.3,54.75],[10.9,54.62],[11.3,54.57],[11.8,54.42],
      [12.5,54.62],[13.2,54.8],[13.8,54.65],[14.25,54.1],[14.21,53.92],[14.26,53.7],[14.3,53.51],[14.44,53.25],[14.38,53.19],[14.34,53.05],[14.14,52.96],[14.16,52.9],[14.12,52.85],[14.64,52.58],[14.55,52.38],
      [14.58,52.29],[14.71,52.24],[14.69,52.12],[14.76,52.08],[14.722,51.949],[14.69,51.91],[14.59,51.8],[14.73,51.66],[14.71,51.53],[14.95,51.45],[14.985,51.33],[15.02,51.27],[15.007,51.158],[14.96,51.02],[14.9,50.925],[14.83,50.89],[14.81,50.88],[14.81,50.86],
      [14.79,50.83],[14.74,50.81],[14.61,50.85],[14.63,50.92],[14.55,50.91],[14.57,50.98],[14.48,51.04],[14.4,51.01],[14.29,51.04],[14.24,50.98],[14.38,50.92],[14.35,50.88],[14.23,50.88],[14.03,50.8],
      [13.96,50.8],[13.83,50.72],[13.56,50.71],[13.45,50.6],[13.37,50.63],[13.31,50.58],[13.23,50.58],[13.16,50.5],[13.042,50.485],[13.044,50.499],[13.01,50.49],[12.985,50.42],[12.95,50.4],[12.82,50.44],[12.69,50.39],[12.51,50.39],[12.34,50.26],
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
    [52.5167,13.3947,36,'stone'],[52.5158,13.3947,22,'stone'],[52.5128,13.3925,20,'stone'],[52.5144,13.3924,20,'stone'],[52.5168,13.4007,20,'stone'],                  // Opera, St Hedwig's, the two domes of Gendarmenmarkt, the dome of the City Palace
    [52.5202,13.375,90,'glass'],[52.525,13.3694,90,'glass'],[52.507,13.3676,60,'steel'],[52.505,13.335,40,'stone'],                       // Parliament offices, central station, New National Gallery, Memorial Church
    [52.5176,13.3532,50,'palace'],[52.5209,13.2957,120,'palace'],[48.1386,11.5735,50,'brick'],[50.9413,6.9583,60,'stone'],            // Bellevue, Charlottenburg, Munich and Cologne cathedrals
    ...churches('stone',[
      [50.9433,6.9461,24],[50.9316,6.9411,20],[48.1352,11.5877,16],[48.1361,11.5777,16],[47.9955,7.8529,26],[50.9909,11.0265,16],[49.8908,10.8831,14],[49.8905,10.8821,24],[49.4097,8.7062,14],[49.4121,8.7093,16],[51.1537,14.9871,14], // Cologne, Munich, Freiburg, Erfurt, Bamberg, Heidelberg, Görlitz
      [52.5255,13.3999,20],[52.5074,13.4194,20],[53.5504,9.9926,51],[53.5484,9.9785,20], // Berlin, Hamburg
      [48.1488,11.5811,40],[48.1164,11.5778,20],[48.142,11.5768,38],[48.1352,11.5873,20],[48.1519,11.5526,41],[48.1297,11.582,20],[48.1375,11.5755,20],[48.1617,11.5805,20],[48.1364,11.5525,20],[48.1365,11.5756,20],[48.1331,11.5652,20],[48.1412,11.5787,20], // Munich
      [50.9431,6.9569,37],[50.9433,6.9457,20],[50.9386,6.9618,20],[50.9467,6.9626,41],[50.9384,6.9593,20],[50.9226,6.9513,20],[50.9457,6.954,20],[50.9547,6.9574,20],[50.9366,6.9445,20],[50.9235,6.9593,20],[50.9385,6.9339,21],[50.942,6.9549,20], // Cologne
      [50.1111,8.6808,23],[50.1106,8.6849,20], // Frankfurt
      [51.3393,12.3727,26],[51.3363,12.3725,44],[51.3331,12.3698,20],[51.3241,12.397,20],[51.3352,12.3726,20],[51.3308,12.3761,20],[51.3403,12.3782,20],[51.3526,12.3741,20],[51.3446,12.3734,20], // Leipzig
      [51.052,13.7415,30],[51.0536,13.7376,33],[51.0487,13.7389,20],[51.053,13.737,20],[51.061,13.743,20],[51.0519,13.7418,26],[51.0747,13.7597,20],[51.0643,13.7567,20], // Dresden
      [48.7765,9.1777,20],[48.7767,9.1781,20], // Stuttgart
      [49.4553,11.0767,20],[49.451,11.0786,51],[49.4501,11.0697,20],[49.4477,11.0814,20],[49.4577,11.0882,20],[49.4484,11.067,20],[49.4563,11.0715,20],[49.4583,11.0774,20],[49.4504,11.0707,20],[49.4561,11.0836,20],[49.4575,11.0742,20],[49.451,11.0781,20], // Nuremberg
      [53.0755,8.8085,23],[53.0767,8.8074,20],[53.0752,8.8041,20],[49.4101,8.7153,20],[49.4181,8.6907,20],[49.4093,8.7057,20], // Bremen, Heidelberg
      [49.0194,12.0982,40],[49.0196,12.0978,20],[49.0195,12.0989,20],[49.0203,12.0947,20],[52.3963,13.0609,20],[51.2332,6.7882,20],[52.3672,9.7373,20], // Regensburg, Potsdam, Düsseldorf, Hanover
      [47.9956,7.8534,20],[47.9955,7.8522,20],[47.9929,7.8541,20],[47.9937,7.8489,20],[47.997,7.8373,20],[51.1584,14.9918,20],[50.9758,11.0229,20],[49.891,10.8829,20], // Freiburg, Görlitz, Erfurt, Bamberg
      [49.7535,6.6434,20],[49.7558,6.6431,20],[49.7563,6.6432,27],[49.7563,6.6406,20],[50.7747,6.0839,20],[50.7747,6.0836,20],[50.775,6.0946,20],[50.7749,6.0849,20],[49.3779,10.1777,20], // Trier, Aachen, Rothenburg
      [51.7896,11.1492,20],[51.9076,10.4333,20] // Quedlinburg, Goslar
    ]),
    ...churches('brick',[
      [52.5168,13.4072,32],[52.5249,13.3942,20],[52.5206,13.4067,45],[53.546,9.9941,43],[53.5504,9.9966,20],[53.5475,9.9907,20],[53.548,9.9914,12],[53.5504,10.0004,20],[53.5575,10.0133,20], // Berlin, Hamburg
      [53.8659,10.6829,20],[53.8663,10.6797,30],[53.8709,10.6886,20],[53.8639,10.6894,20],[53.8677,10.6848,60],[52.5345,13.4039,20],[52.5262,13.4281,16],[52.4948,13.4056,20],[48.1352,11.5816,16],[52.3718,9.7352,42],[52.373,9.7268,20],[52.3734,9.7324,20],[52.3855,9.7276,20],[52.3694,9.739,20],[52.3694,9.7473,20],[52.3812,9.7259,20] // Lübeck, Hanover
    ])],
  age:.24,
  tiled:[.7,.2,.94],
  deck:'roof_gravel',
  pitched:[620,19],
},{
  id:'netherlands',
  lands:[[[7.19,53.25],[7.19,53],[7.06,52.82],[7.04,52.65],[7.02,52.63],[6.74,52.63],[6.7,52.58],[6.74,52.56],[6.67,52.54],[6.71,52.46],[6.9,52.43],[6.97,52.45],[7.05,52.37],[7.03,52.23],[6.67,52.05],[6.81,51.96],
      [6.72,51.9],[6.46,51.85],[6.38,51.86],[6.34,51.82],[6.13,51.9],[6.09,51.89],[6.16,51.84],[6.08,51.85],[5.93,51.82],[5.96,51.78],[5.94,51.73],[6.01,51.72],[6.01,51.68],[6.1,51.64],[6.09,51.6],[6.21,51.46],
      [6.19,51.34],[6.06,51.21],[6.06,51.17],[6.13,51.18],[6.15,51.15],[5.94,51.03],[5.85,51.04],[5.889,50.994],[5.87,50.97],[6,50.97],[6,50.93],[6.06,50.91],[6.06,50.85],[5.97,50.79],[6.019,50.775],[6,50.76],[5.99,50.75],[5.97,50.75],
      [5.75,50.77],[5.71,50.75],[5.7,50.8],[5.62,50.83],[5.76,50.96],[5.72,50.96],[5.77,51.06],[5.85,51.1],[5.83,51.16],[5.57,51.21],[5.49,51.29],[5.22,51.26],[5.2,51.31],[5.12,51.31],[5.07,51.37],[5.08,51.44],
      [5.03,51.48],[4.91,51.39],[4.76,51.41],[4.82,51.41],[4.82,51.48],[4.78,51.5],[4.63,51.42],[4.54,51.42],[4.53,51.48],[4.48,51.47],[4.466,51.481],[4.38,51.44],[4.41,51.36],[4.26,51.37],[4.24,51.35],[4.05,51.25],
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
  cores:[[51.37,6.17,.8],[52.3685,4.892,3.1],[52.0905,5.1215,1.3],[52.079,4.309,1.7],[52.159,4.493,1.1],[52.3812,4.6365,1.2],[52.0116,4.359,1],[50.849,5.69,1.1],[53.2175,6.5665,1.2],[51.6885,5.304,1],[51.4995,3.614,.8],[51.8135,4.668,1]],
  // The ring of canals, then the brick of the Amsterdam School around it.
  quarters:[[52.3715,4.8915,1450,['netherlands_canal','netherlands_canal','netherlands_painted','netherlands_canal','netherlands_canal']],
    ...[[52.3465,4.884,1500],[52.3675,4.8545,1250],[52.3545,4.92,900]].map(at=>[...at,['netherlands_school','netherlands_school','netherlands_terrace','netherlands_school','netherlands_canal']])],
  places:[[52.375,4.8963,50,'brick'],[52.3579,4.8798,46,'brick'],[52.3562,4.879,34,'stone'],[52.3738,4.8913,34,'brick'],[52.3743,4.8981,26,'brick'],   // Exchange, Stedelijk, Concertgebouw, New and Old Church
    [52.3644,4.8819,34,'brick'],[52.3742,4.9123,55,'steel'],[52.3844,4.9009,50,'steel'],[52.3681,4.901,70,'brick'],                    // Theatre, NEMO, Eye, town hall and opera
    [52.0799,4.3132,60,'brick'],[52.0907,5.1213,30,'brick'],                                                                          // Binnenhof, the Dom of Utrecht
    ...churches('brick',[
      [52.3679,4.8883,16],[52.3811,4.8904,16],[52.3703,4.8997,20],[52.3618,4.9247,20],[52.3764,4.9012,20],[52.3766,4.901,14],[52.3811,4.6373,20],[52.3743,4.89754,20],[52.0863,4.2959,20],[52.1504,4.4953,20],[52.0125,4.3554,20],[52.0121,4.3602,20],[52.0114,4.3583,20], // Amsterdam, The Hague, Leiden, Delft
      [53.2149,6.5728,20],[53.2233,6.5617,20],[53.2194,6.5682,20] // Groningen
    ])],
  palaces:[[52.38385,4.9021,6,65]],   // A'DAM Toren: the map hides its shaft and draws the crown only
  age:.26,
  tiled:[.74,.2,.95],
  deck:'roof_gravel',
  pitched:[420,18],
},{
  // Belgium and Luxembourg.
  id:'belgium',
  lands:[[[2.45,51.15],[3.2,51.42],[3.36,51.37],[3.36,51.3],[3.4,51.27],[3.52,51.25],[3.59,51.3],[3.79,51.21],[3.9,51.21],[4.05,51.25],[4.24,51.35],[4.26,51.37],[4.41,51.36],[4.38,51.44],[4.466,51.481],[4.48,51.47],[4.53,51.48],
      [4.54,51.42],[4.63,51.42],[4.78,51.5],[4.82,51.48],[4.82,51.41],[4.76,51.41],[4.91,51.39],[5.03,51.48],[5.08,51.44],[5.07,51.37],[5.12,51.31],[5.2,51.31],[5.22,51.26],[5.49,51.29],[5.57,51.21],
      [5.83,51.16],[5.85,51.1],[5.77,51.06],[5.72,50.96],[5.76,50.96],[5.62,50.83],[5.7,50.8],[5.71,50.75],[5.75,50.77],[5.97,50.75],[5.99,50.75],[6.021,50.718],[6.01,50.71],[6.1,50.7],[6.16,50.62],[6.25,50.61],[6.17,50.52],
      [6.21,50.49],[6.34,50.48],[6.35,50.43],[6.37,50.32],[6.29,50.3],[6.27,50.27],[6.16,50.22],[6.13,50.13],[6.12,50.12],[6.1,50.12],[6.08,50.16],[5.96,50.17],[5.72,49.89],[5.76,49.86],[5.73,49.8],
      [5.85,49.71],[5.89,49.64],[5.81,49.55],[5.79,49.54],[5.78,49.54],[5.64,49.54],[5.6,49.51],[5.46,49.5],[5.4,49.6],[5.3,49.61],[5.26,49.69],[5.17,49.69],[4.97,49.8],[4.86,49.79],[4.86,49.91],[4.78,49.96],
      [4.87,50.12],[4.82,50.16],[4.68,50.08],[4.65,49.98],[4.44,49.93],[4.13,49.97],[4.14,50.03],[4.21,50.06],[4.18,50.13],[4.13,50.13],[4.2,50.26],[4.13,50.26],[4,50.34],[3.9,50.33],[3.76,50.35],[3.7,50.3],
      [3.61,50.48],[3.5,50.49],[3.48,50.52],[3.36,50.49],[3.27,50.53],[3.23,50.7],[3.13,50.78],[2.97,50.76],[2.89,50.7],[2.79,50.72],[2.69,50.81],[2.59,50.85],[2.61,50.96],[2.52,51.09]],
    [[6.12,50.12],[6.11,50.11],[6.12,50],[6.216,49.934],[6.22,49.89],[6.3,49.83],[6.429,49.824],[6.5,49.8],[6.5,49.71],[6.456,49.669],[6.4,49.66],[6.35,49.57],[6.372,49.547],[6.372,49.474],[6.35,49.46],[6.33,49.46],[6.19,49.5],[6.101,49.469],[5.96,49.44],[5.93,49.48],[5.82,49.51],[5.79,49.54],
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
  cores:[[50.8445,4.36,3.6],[51.2185,4.409,2.6],[51.0535,3.724,1.8],[51.2085,3.2255,1.4],[50.643,5.572,1.6],[50.879,4.7005,1.1],[51.028,4.4795,1],[50.4635,4.866,1],[50.454,3.952,.9],[50.605,3.388,.9],[49.6105,6.131,1.1],[49.4955,5.981,.8]],
  // The guild houses around the Grand-Place, the brick of Bruges and Ghent.
  quarters:[[50.8467,4.3524,170,['belgium_civic','belgium_eclectic','belgium_maitre','belgium_civic','belgium_eclectic']],
    ...[[51.2085,3.2255,1300],[51.0535,3.724,900]].map(at=>[...at,['belgium_eclectic','belgium_rendered','belgium_eclectic','belgium_interwar','belgium_eclectic']])],
  places:[[50.8419,4.3624,80,'palace'],[50.8478,4.3601,62,'stone'],[50.8437,4.3597,40,'stone'],[50.8434,4.3561,50,'concrete'],         // Royal Palace, cathedral, Bozar, royal library
    [50.8417,4.3578,34,'stone'],[50.8473,4.362,40,'palace'],[50.8424,4.3569,36,'palace'],[50.8413,4.3588,40,'palace'],                  // Museums, parliament, palaces around the Sablon
    [50.8388,4.3749,110,'glass'],[50.8436,4.3824,70,'glass'],[51.2203,4.4015,40,'stone'],[49.6107,6.1331,36,'palace'],                  // European quarter, Antwerp cathedral, Grand Ducal palace
    ...churches('stone',[
      [51.2166,4.3975,16],[50.6339,5.5749,16],[51.0231,4.4782,14], // Antwerp, Liège, Mechelen
      [51.2239,4.4014,39],[51.053,3.7273,37],[51.054,3.7229,35],[51.0537,3.7248,20],[51.2048,3.2243,20],[51.2082,3.2248,20],[51.2054,3.221,20],[50.8795,4.7012,51],[51.0288,4.4783,20], // Antwerp, Ghent, Bruges, Leuven, Mechelen
      [50.4645,4.86,20],[50.4731,4.8586,20],[50.4638,4.8671,20],[50.4541,3.95,20],[50.6066,3.389,28],[50.6056,3.3992,20],[50.6063,3.389,40],[50.608,3.3948,26],[50.6064,3.3886,20] // Namur, Mons, Tournai
    ])],
  age:.34,   // above .35 the whole country would be an old town, see core()
  tiled:[.8,.2,.95],
  deck:'roof_gravel',
  pitched:[480,18],
},{
  id:'czechia',
  lands:[[[14.81,50.86],[14.83,50.86],[14.98,50.86],[15,50.96],[14.96,50.99],[15,51.02],[15.11,50.98],[15.14,51.01],[15.27,50.95],[15.26,50.9],[15.36,50.78],[15.44,50.8],[15.68,50.73],[15.79,50.74],[15.85,50.68],
      [15.97,50.68],[15.98,50.6],[16.09,50.65],[16.18,50.62],[16.23,50.66],[16.33,50.64],[16.43,50.57],[16.35,50.49],[16.21,50.45],[16.2,50.41],[16.26,50.36],[16.34,50.37],[16.57,50.14],[16.66,50.09],
      [16.82,50.19],[16.96,50.23],[17.01,50.22],[16.87,50.41],[16.89,50.43],[17.19,50.38],[17.21,50.34],[17.34,50.31],[17.34,50.26],[17.39,50.27],[17.42,50.24],[17.47,50.27],[17.63,50.26],[17.71,50.31],
      [17.75,50.22],[17.59,50.16],[17.63,50.11],[17.73,50.09],[17.84,49.97],[18.03,50],[18,50.05],[18.29,49.91],[18.37,49.93],[18.48,49.9],[18.56,49.91],[18.633,49.747],[18.62,49.71],[18.79,49.67],[18.84,49.53],[18.83,49.51],
      [18.79,49.51],[18.73,49.48],[18.56,49.49],[18.44,49.4],[18.39,49.39],[18.39,49.34],[18.16,49.26],[18.1,49.07],[18.05,49.03],[17.91,49.01],[17.86,48.92],[17.8,48.92],[17.73,48.86],[17.54,48.81],
      [17.45,48.84],[17.37,48.82],[17.17,48.86],[17.05,48.77],[16.95,48.62],[16.95,48.6],[16.91,48.63],[16.87,48.72],[16.68,48.73],[16.64,48.78],[16.52,48.81],[16.44,48.79],[16.36,48.73],[16.09,48.74],
      [15.82,48.87],[15.68,48.86],[15.27,48.99],[15.24,48.95],[15.14,48.94],[15.14,48.99],[15,49.01],[14.96,48.97],[14.94,48.76],[14.8,48.78],[14.7,48.67],[14.68,48.58],[14.59,48.62],[14.53,48.61],
      [14.46,48.64],[14.33,48.56],[14.07,48.59],[14.01,48.63],[14.03,48.66],[13.99,48.7],[13.86,48.76],[13.82,48.77],[13.8,48.78],[13.61,48.95],[13.52,48.97],[13.46,48.95],[13.3,49.09],[13.18,49.12],[13,49.29],
      [12.88,49.34],[12.78,49.33],[12.64,49.43],[12.5,49.67],[12.38,49.74],[12.45,49.78],[12.52,49.9],[12.46,49.93],[12.45,49.98],[12.25,50.04],[12.18,50.18],[12.08,50.24],[12.11,50.28],[12.08,50.32],
      [12.15,50.31],[12.18,50.27],[12.24,50.26],[12.3,50.16],[12.34,50.26],[12.51,50.39],[12.69,50.39],[12.82,50.44],[12.95,50.4],[12.985,50.42],[13.01,50.49],[13.044,50.499],[13.042,50.485],[13.16,50.5],[13.23,50.58],[13.31,50.58],[13.37,50.63],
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
  places:[[50.0902,14.4003,150,'palace'],[50.0888,14.3899,40,'palace'],[50.0867,14.4159,50,'palace'],[50.0789,14.4309,62,'stone'],      // Castle, Černín Palace, Klementinum, National Museum
    [50.0811,14.4134,36,'stone'],[50.0899,14.4152,36,'stone'],[50.0881,14.4033,45,'stone'],[50.0646,14.4177,30,'stone'],                // National Theatre, Rudolfinum, St Nicholas, Vyšehrad
    ...churches('stone',[
      [50.0913,14.4027,18],[50.0861,14.4154,16],[50.0753,14.4369,18],[50.0755,14.4368,14],[50.0763,14.4246,14],[50.0883,14.4249,26],[50.0867,14.3895,14],[50.0864,14.3896,14],[50.0848,14.4304,14],[50.0912,14.4341,14],[49.191,16.6076,18],[49.5952,17.251,18],[49.7474,13.3779,14], // Prague, Brno, Olomouc, Pilsen
      [50.0755,14.4372,20],[50.0888,14.4056,34],[50.083,14.4236,20],[50.0864,14.4143,20],[50.0872,14.4278,20],[50.0878,14.4036,20],[50.0782,14.4213,20],[50.078,14.4509,20],[50.0856,14.4033,20],[50.0923,14.4283,20],[50.0854,14.4135,20],[50.0912,14.4481,25],[50.0851,14.4301,16], // Prague
      [49.191,16.6073,20],[49.7476,13.3774,27],[49.7515,13.3911,20],[49.5978,17.2624,20],[49.5976,17.2627,23],[48.8101,14.316,20],[48.8123,14.3159,20],[48.9755,14.4757,20],[50.209,15.8308,20], // Brno, Plzeň, Olomouc, Český Krumlov, České Budějovice, Hradec Králové
      [49.836,18.2888,30],[49.8417,18.2916,20] // Ostrava
    ])],
  age:.24,
  tiled:[.9,.16,.96],
  deck:'roof_gravel',
  pitched:[760,21],
},{
  // Paris and the north, down to Poitiers and Bourges. Farther south and in
  // the Rhône valley roofs are red clay and walls plaster: another set. The
  // eastern line runs a few km into the countries before it, so that no town
  // on the border is left without a set.
  id:'france',
  lands:[[[-5.3,48.7],[-5.3,47.7],[-3.2,46.9],[-2.4,46.6],[-.5,46.7],[1.5,46.4],[3,46.3],[4.6,46.5],[5.9,46.5],[6.1,46.6],[6.45,46.95],[7.04,47.33],[6.88,47.37],[6.99,47.5],[7.17,47.49],[7.2,47.435],[7.4,47.44],[7.5,47.53],[7.585,47.577],
    [7.6,47.66],[7.68,47.72],[7.68,48.1],[7.88,48.5],[8.28,48.96],[7.4,49.26],[6.6,49.3],[6.5,49.53],[5.97,49.58],[5.4,49.62],[4.96,49.86],[4.95,50.2],[4.3,50.15],[4.2,50.36],
    [3.7,50.5],[3.36,50.6],[3.3,50.8],[2.75,50.88],[2.62,51.1],[2.56,51.1],[1.75,51.05],[1.45,50.85],[.6,50.2],[-.5,49.95],[-1.8,49.85],[-2,49.75],[-1.98,49.6],[-1.75,48.95],[-2.3,48.85],[-3.5,49]]],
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
    [48.8559,2.3125,140,'palace'],[48.8598,2.341,12,'stone'],                                    // the courts of the Invalides, the belfry before the Louvre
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
  places:[[41.384,2.1762,46,'stone'],[41.3838,2.182,42,'stone'],[41.3685,2.1535,78,'stone'],   // the cathedral, Santa Maria del Mar, the national museum
    [41.3827,2.1771,42,'stone'],[41.3803,2.1737,34,'stone'],[41.3858,2.1838,20,'brick'],       // Generalitat and city hall, Liceu, El Born
    [41.3754,2.1758,70,'brick'],[41.4128,2.1745,150,'brick'],[41.3634,2.166,150,'castle'],     // Drassanes, Sant Pau, Montjuïc castle
    [41.4219,2.1187,38,'stone'],[41.391,2.18065,16,'arch']],                                    // Tibidabo, the triumphal arch
  age:.34,
  tiled:[.8,.5,.72],
  deck:'roof_gravel',
  clay:true,
  pitched:[1,1],
},{
  id:'spain',
  lands:[
    // The Portuguese border along the Minho, the Douro and the Guadiana, the
    // strait without Gibraltar, the Pyrenees without Andorra.
    [[-8.95,41.86],[-8.86,41.875],[-8.75,41.96],[-8.66,42.025],[-8.5,42.075],[-8.3,42.11],[-8.2,42.13],[-8.17,41.92],[-8.05,41.82],[-7.9,41.88],[-7.6,41.84],[-7.44,41.81],[-7.2,41.88],[-6.98,41.95],[-6.6,41.95],[-6.53,41.68],[-6.2,41.58],[-6.31,41.42],
      [-6.68,41.22],[-6.76,41.1],[-6.92,41.03],[-6.81,40.85],[-6.82,40.4],[-6.87,40.26],[-7.02,40.19],[-6.87,40.02],[-7,39.68],[-7.53,39.66],[-7.3,39.46],[-7.24,39.2],[-6.98,39.06],[-7.04,38.9],[-7.2,38.75],[-7.31,38.45],[-7.11,38.17],[-6.95,38.2],[-7,38.03],[-7.25,37.98],[-7.51,37.55],[-7.415,37.2],[-7.39,37.1],
      [-6.5,36.6],[-6.1,36],[-5.6,35.95],[-5.42,36.02],[-5.38,36.155],[-5.34,36.157],[-5.2,36.2],[-4,36.5],[-2,36.6],[-1.5,37.2],[-.6,37.5],[.4,38.7],[.1,39.5],[.9,40.5],[2.2,41.1],[3.4,41.8],[3.35,42.434],
      [3.17,42.433],[3.05,42.47],[2.87,42.456],[2.67,42.39],[2.5,42.34],[2.25,42.43],[1.98,42.44],[1.93,42.438],[1.73,42.49],[1.5,42.43],[1.42,42.5],[1.44,42.6],[1.17,42.71],[.86,42.83],[.66,42.84],[.66,42.69],[0,42.69],[-.3,42.84],[-.55,42.79],[-.75,42.96],
      [-1.35,43.09],[-1.3,43.12],[-1.4,43.25],[-1.46,43.275],[-1.6,43.275],[-1.68,43.305],[-1.73,43.305],[-1.783,43.35],[-1.79,43.4],[-3.5,43.6],[-5.8,43.75],[-8,43.9],[-9.5,43.2]],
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
    [37.3858,-5.9931,68,'stone'],[37.3772,-5.9869,95,'brick'],[37.8789,-4.7794,92,'stone'],         // Sevilla cathedral, Plaza de España, the mosque of Córdoba,
    [37.37787,-5.98805,15,'brick'],[37.37587,-5.98685,15,'brick'],[37.87954,-4.78033,15,'stone'],         // the two towers of the square, the bell tower of the mosque
    [39.8572,-4.0239,72,'stone'],[39.858,-4.0205,62,'stone'],[40.9526,-4.1325,45,'castle'],        // Toledo: cathedral, Alcázar; Segovia: Alcázar
    [42.8806,-8.5446,60,'stone'],[42.3407,-3.7044,55,'stone'],[42.5994,-5.5668,48,'stone'],         // Santiago, Burgos, León
    [40.95,-4.1256,62,'stone'],[40.9607,-5.6664,62,'stone'],[40.6558,-4.6973,52,'stone'],           // the cathedrals of Segovia, Salamanca, Ávila,
    [36.7202,-4.4194,85,'stone'],[39.4755,-.3753,50,'stone'],[36.5291,-6.2952,50,'stone'],[43.3625,-5.8433,50,'stone'],   // Málaga, Valencia, Cádiz and Oviedo
    [40.65679,-4.70473,12,'castle'],[40.65744,-4.69954,12,'castle'],[40.65393,-4.70175,12,'castle'],[40.65471,-4.6997,12,'castle'],   // the walls of Ávila
    [37.3824,-5.9963,20,'arch'],                                                                    // Torre del Oro
    [40.42026,-3.70194,30,'stone'],[40.4241,-3.711,60,'brick'],[40.42444,-3.71227,30,'stone'],   // Gran Vía: Telefónica, Edificio España, Torre de Madrid,
    ...[[40.4204,-3.7024,60],[40.4206,-3.7041,60],[40.4205,-3.7053,65],[40.4208,-3.7062,55],[40.4213,-3.7082,55],[40.422,-3.7091,60],[40.423,-3.7097,50]].map(at=>[...at,'stone']),   // and its stone fronts
    [41.6569,-.8783,90,'stone'],[39.5674,2.6483,58,'stone'],[43.2687,-2.934,75,'steel'],            // El Pilar, Palma, Guggenheim
    // The Clerecía of Salamanca, the tower of Granada, Valladolid, San Sebastián, Vitoria (two), Girona, Manresa, Huesca.
    ...churches('stone',[[40.9628,-5.6664,40],[37.17644,-3.59986,15],[41.6525,-4.7234,45],[43.3171,-1.9817,40],[42.84538,-2.67719,45],[42.84751,-2.67165,20],[41.9873,2.82615,45],[41.72193,1.82723,45],[42.13684,-.40634,30]])],
  age:.26,
  tiled:[.84,.42,.92],
  deck:'roof_gravel',
  clay:true,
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
    [[19.2,39.75],[19.85,39.84],[19.955,39.81],[19.96,39.7],[20.1,39.6],[20.19,39.62],[20.3,39.72],[20.38,39.83],[20.33,39.9],[20.45,40.06],[20.67,40.09],[20.72,40.27],[21.03,40.56],[21.05,40.68],[20.98,40.86],[21.4,40.91],[21.6,40.87],[21.93,41.1],[22.3,41.12],[22.5,41.123],[22.73,41.15],[22.76,41.33],[22.95,41.34],[23.25,41.375],[23.63,41.375],[24.06,41.53],[24.5,41.56],[24.8,41.36],[25.25,41.24],[25.9,41.31],[26.15,41.35],[26.16,41.6],[26.13,41.73],[26.35,41.71],[26.5,41.655],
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
  clay:true,
  pitched:[420,13],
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
  places:[[43.6527,-79.3818,62,'stone'],[43.6626,-79.3916,74,'stone'],[43.6781,-79.4094,30,'stone'],[43.6447,-79.3804,90,'stone'],[43.6677,-79.3947,65,'stone'],
    [45.4246,-75.6995,170,'stone'],[45.4256,-75.6952,64,'stone'],[46.8118,-71.2055,60,'brick'],[45.5044,-73.556,35,'stone'],[45.5088,-73.5541,30,'stone'],[45.492,-73.6169,55,'stone']],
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
    ['us_florida_deco',8.4,6.2,2,southBeach],
    ['us_florida_mediterranean',8,6.4,2,boom],
    ['us_florida_gallery',8,5.8,2,southBeach],
    ['us_florida_condominium',8,6.2,2,seaside],
    ['us_florida_block',8.4,5.6,2,southBeach],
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
  lands:[[[-124.9,42],[-114.05,42],[-114.05,37],[-103,37],[-103.06,32],[-106.62,31.99],[-106.517,31.774],[-106.53,31.783],[-108.215,31.783],[-108.215,31.327],[-109.411,31.327],[-111.006,31.327],[-111.067,31.334],[-112.795,31.871],[-112.8,31.891],[-112.86,31.892],[-114.74,32.474],[-114.805,32.476],[-114.809,32.511],
      [-114.796,32.552],[-114.803,32.594],[-114.719,32.713],[-114.72,32.727],[-114.741,32.727],[-114.745,32.712],[-115.353,32.665],[-116.64,32.578],[-117.13,32.53],[-118.9,32.6],[-121,33.7],[-122.5,36.4],[-122.6,37.1],[-121.65,37.1],[-121.65,38.2],[-122.3,38.35],[-123.4,38.3],[-124.9,40.4]],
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
  places:[[40.7586,-73.9763,48,'stone'],[40.7794,-73.9634,130,'stone'],[40.7526,-73.9773,62,'stone'],[40.7811,-73.9742,105,'stone'],[40.7127,-74.006,30,'stone'],[40.713,-74.0038,42,'stone'],[40.7515,-73.9959,95,'stone'],
    // Washington: White House, Lincoln, Supreme Court, Library of Congress,
    // National Gallery, Natural History, Union Station, the Cathedral.
    [38.8976,-77.0366,100,'stone'],[38.8893,-77.0502,30,'stone'],[38.8906,-77.0044,45,'stone'],[38.8887,-77.0046,60,'stone'],[38.8913,-77.0199,100,'stone'],[38.8913,-77.026,110,'stone'],[38.8976,-77.0062,75,'stone'],[38.9306,-77.0708,60,'stone'],
    // Philadelphia: City Hall, the Museum of Art. Boston: the State House,
    // Trinity Church, the Library.
    [39.9524,-75.1636,65,'stone'],[39.9656,-75.1809,85,'stone'],[42.3586,-71.0637,60,'brick'],[42.3501,-71.0755,43,'stone'],[42.3493,-71.0783,60,'stone']],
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
      [-97.376,25.847],[-97.39,25.866],[-97.404,25.851],[-97.425,25.855],[-97.45,25.88],[-97.49,25.88],[-97.495,25.9],[-97.538,25.902],[-97.605,25.98],[-97.66,26.028],[-97.878,26.064],[-98.065,26.042],[-98.083,26.071],[-98.103,26.075],[-98.15,26.064],
      [-98.223,26.075],[-98.3,26.111],[-98.377,26.164],[-98.392,26.178],[-98.392,26.198],[-98.702,26.272],[-98.701,26.299],[-98.836,26.372],[-98.851,26.364],[-98.87,26.372],[-98.893,26.368],[-98.93,26.392],[-98.945,26.378],[-98.963,26.396],
      [-99.006,26.394],[-99.012,26.411],[-99.085,26.411],[-99.106,26.423],[-99.091,26.484],[-99.165,26.54],[-99.178,26.614],[-99.462,27.057],[-99.452,27.261],[-99.521,27.311],[-99.485,27.392],[-99.473,27.427],[-99.473,27.468],
      [-99.48,27.491],[-99.51,27.5],[-99.535,27.508],[-99.535,27.526],[-99.515,27.532],[-99.507,27.574],[-99.515,27.589],[-99.555,27.614],[-99.706,27.663],[-100.356,28.478],[-100.323,28.51],[-100.384,28.537],[-100.43,28.59],[-100.46,28.597],[-100.465,28.635],[-100.503,28.652],[-100.503,28.709],
      [-100.525,28.711],[-100.525,28.805],[-100.624,28.925],[-100.683,29.067],[-100.796,29.258],[-100.864,29.291],[-100.915,29.337],[-100.998,29.372],[-101.026,29.414],[-101.038,29.46],[-101.164,29.501],[-101.405,29.778],[-102.321,29.894],[-102.406,29.777],
      [-102.691,29.737],[-102.859,29.229],[-103.123,28.996],[-103.387,29.029],[-104.345,29.535],[-104.395,29.562],[-104.517,29.654],[-104.934,30.611],[-106.275,31.563],[-106.331,31.682],[-106.358,31.718],[-106.392,31.746],[-106.429,31.758],[-106.473,31.754],
      [-106.48,31.748],[-106.521,31.75],[-106.517,31.774],[-106.62,31.99],[-103.06,32],[-103,37],[-114.05,37],[-114.05,42],[-124.9,42]],
    [...alaska,[-137,57],[-147,59],[-155,55.5],[-165,53],[-168,53],[-168.4,65.5],[-166.8,68.6],[-156.5,71.6]]],
  cells:[
    ['us_central_greystone',9.4,6.8,2,bedford,'blank_brick'],
    ['us_central_brick',8.4,6.2,2,common,'blank_brick'],
    ['us_central_loop',8,7.4,2,glazedBrick,'blank_brick'],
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
  [r.ground,r.roof]=r.cells.slice(6);
  for(const k of ['court','shrine'])if(r[k])r[k]={wall:{...r.named[r[k][0]],tints:r[k][1]},roof:{...r.roof,tints:r[k][2]}};
  r.quarters=r.quarters.map(([lat,lon,d,walls,low,tiles,roofs])=>[lat,lon,d,walls.map(wall=>Array.isArray(wall)?{...r.named[wall[0]],tints:wall[1]}:r.named[wall]),low,tiles,roofs&&{...r.roof,tints:roofs}]);
  if(r.towers)for(const use of ['office','flats'])r.towers[use]=r.towers[use].map(name=>r.named[name]||name);
  r.rear=r.named[r.rear];
  r.brick=r.named[r.brick];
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
const owner=(lat,lon)=>regions.find(r=>covers(r,lat,lon))||null;
export function regionAt(lat,lon) {
  if(lat===lastLat&&lon===lastLon)return last;
  lastLat=lat;lastLon=lon;
  last=owner(lat,lon);
  share=last?oldShare(last,lat,lon):0;
  return last;
}
/** Some 3 km past the border of a country, or in an old town of the next
 * one. A flight along the border does not exchange the sets at every turn.
 * Where two outlines overlap, the land is that of the first record. */
export function leftRegion(id,lat,lon) {
  const r=regions.find(r=>r.id===id),y=.03,x=y/Math.cos(lat*Math.PI/180);
  if(!r)return true;
  const next=regionAt(lat,lon);
  // A set inside this one (Barcelona in Spain) and an old town of the next
  // country come at once, everything else some 3 km past the border.
  if(next!==r&&(next?.within===id||core(next)))return true;
  return [-1,0,1].every(i=>[-1,0,1].every(j=>owner(lat+y*i,lon+x*j)!==r));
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
// Where a wide low block is no factory: in an old town, or in the whole set.
const noHall=r=>core(r)||r?.noHalls;

// The far layer stores the top 8 bits of a building's key. Near and far
// draw every choice from these alone, so that a block keeps its colours
// while the detailed building replaces it.
const draw=(seed,n)=>(Math.imul(seed+1,0x9e3779b1)^Math.imul(seed+7,0x5bd1e995+2*n)>>>5)>>>(24-n)&255;
export const regionalTint=(cell,seed)=>cell.tints[draw(seed,cell.floors?4:7)%cell.tints.length];

/** Colour of a flat roof which only the style table chose, or nothing. */
const guessed=/^roof_(gravel|tar|membrane)$/;
export const deckTint=(r,roof,seed)=>r?.decks&&guessed.test(roof.name)?r.decks[draw(seed,7)%r.decks.length]:undefined;

/** The tiles say 5 m where nobody has measured a building: four of five
 * in Rome. A block of an old town gets the usual height instead. The
 * skyline archive is packed from source heights and has nothing below 7 m.
 * The low parts of a monument rise too. A ruin stays as it is, and so does
 * anything long and thin: a city wall, a greenhouse. */
export function regionalHeight({area,perimeter=0,height,base,seed,zone,cx,cz},lat,lon) {
  if(height!==5||base||area<60||area>430&&2*area<4.5*perimeter||/^(industrial|railway|parking)$/.test(zone))return height;
  const r=regionAt(lat,lon);
  if(!core(r)||draw(seed,1)/256>=share||/^(ruin|castle|keep|court|shrine|low|steel|glass)$/.test(placeAt(r,lat,lon,{cx,cz,height})))return height;
  const low=around(r.quarters,lat,lon,{cx,cz},undefined,4)||r.rise;
  if(low)return low[0]+(low[1]-low[0])*(.6*draw(seed,8)/255+(area<140?0:.4));
  return area<140?8+draw(seed,8)/51:12+draw(seed,8)/28;
}
// Wall and roof of each kind of place. 'civic', 'brick', 'house' and 'roof'
// are the region's own, the house in its lightest colour.
const finishes={
  stone:['civic','roof_membrane'],brick:['brick','roof_membrane'],palace:['civic','roof'],court:['court','courtRoof'],shrine:['shrine','shrineRoof'],
  low:['civic','roof_membrane'],arch:['blank_stucco','roof_membrane'],ruin:['blank_brick','roof_gravel'],castle:['blank_stucco','roof_gravel'],keep:['house','roof'],
  concrete:['industrial_concrete','roof_concrete'],steel:['industrial_metal','roof_metal'],glass:['glass_blue','roof_membrane'],
};
/** A monument, or a wide low block of an old town, which is no factory. */
export function regionalPlace(r,plan,lat,lon) {
  let kind=placeAt(r,lat,lon,plan);
  // The keep has windows, the walls around it have none.
  if(kind==='castle'&&plan.height>21)kind='stone';
  if(!kind)return null;
  const own={civic:r.civic[0],brick:r.brick||'blank_brick',house:{...r.houses[0],tints:r.houses[0].tints.slice(0,1)},roof:r.roof,court:r.court?.wall,courtRoof:r.court?.roof,shrine:r.shrine?.wall,shrineRoof:r.shrine?.roof},[wall,roof]=finishes[kind];
  return {wall:own[wall]||wall,roof:own[roof]||roof};
}
/** The height of a palace whose outline is drawn although the map hides it. */
export const wholePalace=(plan,lat,lon)=>{
  const r=regionAt(lat,lon);
  return r&&around(r.palaces,lat,lon,plan);
};
export const noFactory=noHall;

/** Wall, street floor and roof of an ordinary building in region r, which
 * regionAt() has just found for this place. roof undefined: a flat deck. */
export function regionalStyle(r,{area,height,key,cx,cz},{civic,commercial}) {
  const seed=key>>>24;
  const district=around(r.quarters,lastLat,lastLon,{cx,cz});
  const old=draw(seed,1)/256<(district?Math.max(share,.88):share);
  const house=!civic&&!commercial&&area<380&&height<(r.house??9);
  const list=civic?r.civic:commercial?r.commerce:old?district||r.old:house?r.houses:r.modern;
  let wall=list[draw(seed,3)%list.length];
  // Too tall for that wall: a later block in the old street, roof and all.
  const taller=height>r.most?.[wall.name];
  if(taller)wall=r.modern[draw(seed,3)%r.modern.length];
  // Tall post-war blocks end in a terrace. Where houses may be tall, a
  // small one in an old row has the roof of its row.
  const tiled=(taller||!old)&&height>22?0:taller?r.tiled[1]:around(r.quarters,lastLat,lastLon,{cx,cz},undefined,5)??r.tiled[house&&!(old&&r.house)?2:old?0:1];
  return {wall,
    ground:civic||house&&key%4||r.quiet&&around(r.quiet,lastLat,lastLon,{cx,cz})?undefined:r.ground,
    roof:draw(seed,6)/256<tiled?around(r.quarters,lastLat,lastLon,{cx,cz},undefined,6)||r.roof:undefined};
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
  const hall=noHall(r)&&area>1700&&height<=12&&factory.test(style.wall.name);
  if(civic||commercial||hall||plain.test(style.wall.name)) {
    const {wall,roof}=regionalStyle(r,{area,height,key:seed<<24,cx,cz},{civic,commercial});
    style.wall=style.side=wall;style.tint=regionalTint(wall,seed);
    if(roof&&(hall||deck.test(style.roof.name)))style.roof=roof;
    else if(!roof&&/^roof_(shingle|tile)$/.test(style.roof.name))style.roof=named.roof_gravel;
  }
  if(style.roof.name==='roof_tile')style.roof=r.roof;
  if(style.roof.name==='roof_tar'&&r.deck)style.roof=named[r.deck];
  const painted=deckTint(r,style.roof,seed);
  if(painted) { style.roof=named[r.deck];style.roofTint=painted; }
  if(style.roof.regional)style.roofTint=regionalTint(style.roof,seed);
  return style;
}
