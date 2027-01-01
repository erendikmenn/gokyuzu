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

// Coats of the north and east: imperial yellow and grey, the ochre and rose
// of Stockholm, the reds of iron oxide, the green, red and grey of sheet roofs.
const imperial=paint([[232,206,142],[222,212,190],[214,186,130],[204,206,196],[230,222,200],[218,176,140],[196,204,186]],[226,223,213]);
const merchant=paint([[216,166,96],[206,140,100],[226,196,142],[196,116,88],[222,210,184],[214,178,124],[186,150,116]],[222,217,203]);
const oxide=paint([[136,62,46],[128,56,42],[222,190,112],[232,228,216],[148,74,54],[176,184,180],[196,158,96]],[232,230,221]);
const planks=paint([[196,170,112],[136,150,130],[158,118,80],[206,200,182],[116,132,144],[172,140,96],[140,86,62]],[216,212,202]);
const timbered=paint([[232,226,210],[222,176,96],[190,96,72],[238,234,222],[212,192,150],[226,206,162],[202,214,206]],[240,236,226]);
const empire=paint([[218,178,100],[222,204,160],[164,194,184],[216,162,126],[206,214,204],[220,198,140],[170,188,206]],[226,223,212]);
const facing=paint([[206,184,150],[196,172,132],[208,196,172],[196,170,140],[210,196,168],[188,164,130],[202,174,148]],[208,196,173]);
const slab=paint([[214,212,204],[196,204,208],[222,212,190],[176,192,204],[230,228,220],[204,196,180],[208,186,164]],[229,226,218]);
const metal=paint([[122,66,52],[96,102,104],[74,76,78],[132,136,136],[104,134,116],[112,58,46],[84,70,62]],[230,231,227]);
const tin=paint([[96,130,106],[138,142,142],[126,68,54],[112,116,118],[88,118,98],[150,152,150],[110,90,76]],[230,231,227]);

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
const forbidden=[paint([[150,60,46],[138,54,42],[158,68,52]],[150,150,148]),paint([[202,146,58],[190,134,52],[208,156,70]],[196,197,197])];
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
 *          building is old, at twice the radius nearly none. A fourth
 *          number marks a small town of one to three storeys.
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
 *          named by brick, 'ruin' bare masonry, 'rampart' bare red brick
 *          of any height
 *          'court' has the wall and the colours of `court`
 *          'shrine' has those of `shrine`
 * court    [cell, tints of the wall, tints of the roof] of a palace. Its low
 *          halls stay low
 * shrine   the same for a second kind of hall in that country
 * age      the share of old buildings everywhere else
 * brick    the wall of brick monuments
 * low      wooden walls. A house of more than 10 m gets the rear wall, and
 *          an unmeasured one in a district of these stays low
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
  lands:[[[124.2,39.75],[124.37,40.12],[124.7,40.4],[125.9,41],[126.15,41.14],[126.8,41.75],[127.2,41.55],[128.15,41.45],[128.9,42.1],[129.75,42.5],[129.83,42.98],[130.2,42.93],[130.55,42.6],[130.5,42.85],[131,43],[131.2,43.6],[131.2,44.7],[131.7,45.15],[132.9,45.1],[133.4,45.6],[133.9,46.6],[134.6,47.9],[134.3,48.33],[132.6,47.68],[131,47.65],[130.5,48.75],[129.5,49.3],[127.9,49.55],[127.5,49.8],[127.52,50.24],[127.46,50.262],[127.375,50.27],[127.335,50.31],[127.32,50.35],[127.35,50.39],[127.35,50.43],[127.02,51],[126.93,51.05],[126.91,51.11],[126.89,51.2],[126.75,51.72],[126.54,51.87],[126.4,52.1],[126.3,52.3],[125.3,53],[123.6,53.4],[121.4,53.2],[120.2,52.4],[120.5,51.8],[119.5,50.7],[119.45,50.4],[119.38,50.2],[119.2,50.05],[117.8,49.51],[117.5,49.61],[117.36,49.625],[116.8,49.7],[116.1,48.8],[115.9,47.9],[117.4,47.6],[118.6,47.9],[119.6,47.1],[119.6,46.7],[117.4,46.5],[116.3,46.2],[115.6,45.5],[113.7,44.8],[112,45],[111.6,44.3],[112,43.68],[111.7,43.55],[110.4,42.7],[107.4,42.3],[105,41.5],[101.8,42.4],[97,42.5],[97,35],[99,33],[99.2,28.2],[98.8,27],[98.8,25.8],[98.2,25.2],[97.65,24.4],[97.7,23.99],[97.84,23.995],[97.91,24.02],[98.3,24.1],[98.8,24],[99.1,23.2],[99.6,22.9],[99.5,22.2],[100.2,21.6],[101.05,21.8],[101.7,21.4],[101.9,22.4],[102.6,22.8],[103.3,22.8],[103.96,22.53],[104.8,23],[105.5,23.4],[106.6,22.95],[106.75,22.05],[107.4,21.7],[107.98,21.55],[108.4,21.2],[108.2,19.2],[108.5,18],[110,17.9],[111.3,19.8],[111,21.1],[113.2,21.7],[116.9,22.9],[118.17,24.2],[118.2,24.5],[118.55,24.6],[119.3,24.9],[119.95,25.5],[119.8,26.1],[120.4,26.5],[122.3,28.9],[123,30.5],[122.2,31.9],[120.9,33.6],[119.7,35.2],[122.8,36.7],[122.9,37.7],[121,38.4],[121.9,38.7]],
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
  court:['china_courtyard',...forbidden],
  shrine:['china_courtyard',forbidden[0],greenGlaze],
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
  // Before Italy, whose rough outline crosses the Brenner. Land borders of
  // this one and the six after Czechia: Natural Earth 1:10m (public domain),
  // simplified. The coasts are drawn some way out at sea.
  id:'austria',
  lands:[[[16.95,48.6],[16.95,48.54],[16.86,48.46],[16.84,48.37],[16.95,48.27],[16.98,48.16],[17.08,48.1],[17.07,48.04],[17.15,48.01],[17.09,47.97],[17.07,47.88],[17,47.86],[17.08,47.71],[16.9,47.68],[16.85,47.71],
      [16.8,47.68],[16.57,47.75],[16.41,47.66],[16.63,47.62],[16.69,47.54],[16.64,47.45],[16.43,47.4],[16.47,47.28],[16.41,47.19],[16.43,47.15],[16.51,47.14],[16.45,47.08],[16.49,47.05],[16.42,47.02],
      [16.49,47],[16.29,47],[16.285,46.972],[16.22,46.94],[16.09,46.86],[15.97,46.82],[16.02,46.67],[15.85,46.72],[15.64,46.72],[15.63,46.68],[15.55,46.67],[15.46,46.61],[15.39,46.65],[15.06,46.65],[14.97,46.6],[14.93,46.62],[14.85,46.6],
      [14.79,46.51],[14.59,46.43],[14.54,46.38],[14.5,46.42],[14.41,46.44],[14.15,46.44],[14.05,46.48],[13.7,46.52],[13.48,46.56],[13.23,46.55],[13.15,46.58],[12.83,46.61],[12.41,46.69],[12.34,46.77],
      [12.27,46.79],[12.27,46.87],[12.13,46.91],[12.11,46.99],[12.2,47.05],[12.18,47.09],[11.73,46.97],[11.47,47.01],[11.41,46.97],[11.31,46.99],[11.17,46.96],[11.09,46.91],[11,46.77],[10.72,46.79],
      [10.74,46.83],[10.65,46.86],[10.53,46.84],[10.45,46.86],[10.46,46.94],[10.38,47],[10.3,46.92],[10.24,46.92],[10.2,46.87],[10.11,46.85],[9.88,46.93],[9.86,47.02],[9.58,47.06],[9.62,47.11],[9.55,47.27],[9.565,47.303],[9.58,47.32],[9.585,47.34],[9.668,47.38],[9.655,47.42],[9.65,47.45],[9.55,47.53],[9.68,47.52],[9.78,47.59],[9.83,47.53],[9.95,47.54],[9.98,47.48],[10.02,47.49],[10.07,47.44],[10.08,47.36],[10.21,47.37],[10.16,47.27],[10.31,47.3],[10.43,47.4],
      [10.43,47.58],[10.48,47.53],[10.58,47.56],[10.76,47.51],[10.86,47.53],[10.89,47.51],[10.86,47.49],[10.98,47.39],[11.08,47.39],[11.19,47.43],[11.24,47.39],[11.38,47.44],[11.37,47.47],[11.41,47.51],
      [11.55,47.51],[11.62,47.59],[11.82,47.58],[11.94,47.61],[12.17,47.6],[12.205,47.606],[12.2,47.65],[12.18,47.71],[12.24,47.73],[12.24,47.68],[12.42,47.69],[12.5,47.63],[12.65,47.68],[12.76,47.67],[12.81,47.61],
      [12.78,47.55],[13,47.47],[13.07,47.66],[13.05,47.71],[12.89,47.72],[12.99,47.85],[12.94,47.942],[12.74,48.11],[12.829,48.154],[12.86,48.2],[13.03,48.26],[13.27,48.31],[13.41,48.38],[13.45,48.57],
      [13.458,48.561],[13.62,48.55],[13.66,48.55],[13.72,48.52],[13.8,48.61],[13.79,48.72],[13.82,48.77],[13.86,48.76],[13.99,48.7],[14.03,48.66],[14.01,48.63],[14.07,48.59],[14.33,48.56],[14.46,48.64],[14.53,48.61],
      [14.59,48.62],[14.68,48.58],[14.7,48.67],[14.8,48.78],[14.94,48.76],[14.96,48.97],[15,49.01],[15.14,48.99],[15.14,48.94],[15.24,48.95],[15.27,48.99],[15.68,48.86],[15.82,48.87],[15.87,48.862],[16.09,48.74],
      [16.36,48.73],[16.44,48.79],[16.52,48.81],[16.64,48.78],[16.68,48.73],[16.87,48.72],[16.91,48.63]]],
  cells:[
    ['austria_zinshaus',8.4,7.6,2,stucco],
    ['austria_baroque',8.4,6.8,2,imperial],
    ['austria_plain',8.2,5.8,2,limewash],
    ['austria_council',8,5.8,2,render],
    ['austria_alpine',8,5.4,2,[[250,250,250],[244,238,226],[238,226,206],[228,220,212],[246,240,234],[222,206,186],[236,230,216]]],
    ['austria_ring',8,9,2,[[250,250,250],[240,232,218],[228,220,206],[246,240,230],[218,208,192],[236,224,202],[230,228,222]]],
    ['austria_shops',8,4.4,1],
    ['austria_tiles',5,5,0,clayRed],
  ],
  whole:['austria_council'],
  old:['austria_zinshaus','austria_zinshaus','austria_baroque','austria_zinshaus','austria_zinshaus','austria_baroque'],
  modern:['austria_council','austria_plain','austria_council','austria_plain','austria_council'],
  houses:['austria_plain','austria_plain','austria_plain'],
  commerce:['austria_zinshaus','austria_ring','austria_council','austria_ring'],
  civic:['austria_ring'],
  rear:'austria_plain',
  low:['austria_alpine'],
  brick:'brick_warehouse',
  cores:[[48.2085,16.3725,4.3],[47.0707,15.4395,1.5],[47.7995,13.046,1.4],[47.2685,11.3935,1.2],[48.3055,14.2865,1.2],[46.6245,14.308,.9],[48.0395,14.4185,.7,1],[48.4105,15.604,.8,1],[48.2045,15.6265,.7],[47.503,9.747,.6,1],
    [47.846,16.523,.5,1],[48.157,14.024,.5],[47.8115,16.243,.7],[46.614,13.849,.6,1]],
  // The Hofburg and the Ringstrasse, the baroque of the inner cities and of
  // Spittelberg, Josefstadt and Wieden. Wooden balconies in the high valleys.
  quarters:[[48.2063,16.3655,420,['austria_ring','austria_ring','austria_baroque','austria_ring']],
    ...[[48.2085,16.3725,850],[48.2035,16.3555,260],[48.2105,16.3505,450],[47.7995,13.046,1100],[47.0707,15.4395,750],[47.2685,11.3935,520],[48.3055,14.2865,520],[48.4105,15.604,700],[48.0395,14.4185,600]]
      .map(at=>[...at,['austria_baroque','austria_zinshaus','austria_baroque','austria_baroque','austria_zinshaus']]),
    ...[[47.446,12.392,16000],[47.17,11.87,22000],[47.0,11.25,15000],[47.13,10.2,26000],[47.0,10.85,18000],[47.32,12.8,20000],[47.35,13.35,22000],[47.6,13.65,17000],[47.28,9.95,16000],[46.95,12.55,20000],[47.25,14.0,16000]]
      .map(at=>[...at,['austria_alpine','austria_alpine','austria_plain','austria_alpine','austria_plain']])],
  places:[[48.2051,16.3647,75,'stone'],[48.2077,16.3659,85,'palace'],[48.2038,16.3617,75,'stone'],[48.2052,16.3598,75,'stone'], // Hofburg New Castle, Hofburg, Kunsthistorisches, Naturhistorisches
    [48.2031,16.3691,55,'stone'],[48.2082,16.3583,75,'stone'],[48.2103,16.3615,55,'stone'],[48.2131,16.36,75,'stone'], // Opera House, Parliament, Burgtheater, University
    [48.2065,16.3573,50,'stone'],[48.1915,16.3809,70,'palace'],[48.1967,16.3797,40,'palace'],[48.2005,16.3727,30,'stone'], // Justizpalast, Upper Belvedere, Lower Belvedere, Musikverein
    [48.1977,16.353,25,'concrete'],[47.795,13.0475,100,'castle'],[47.7988,13.0456,40,'palace'],[48.2286,15.3319,150,'palace'], // Flak tower Esterhazy, Hohensalzburg, Residenz Salzburg, Melk Abbey
    [47.0738,15.3915,45,'palace'],[46.6261,14.3072,20,'stone'],[46.6132,13.8452,20,'stone'],[47.269,11.3945,45,'palace'], // Eggenberg, St Egid Klagenfurt, St Jakob Villach, Hofburg Innsbruck
    ...churches('stone',[
      [48.2095,16.3638,20],[48.2154,16.3593,36],[48.2094,16.37,20],[48.1959,16.3817,20],[48.2073,16.3425,20], // Vienna
      [47.0694,15.4411,21],[47.0717,15.4426,20],[47.0587,15.4412,20],[47.072,15.442,20],[47.0708,15.4361,20],[47.7979,13.0468,36],[47.806,13.0436,31],[47.7992,13.0432,31],[47.2694,11.3944,20], // Graz, Salzburg, Innsbruck
      [48.3003,14.286,20],[48.0375,14.4172,20],[46.6091,13.8518,20], // Linz, Steyr, Villach
    ]),
    ...churches('brick',[
      [47.0694,15.4557,20], // Graz
    ]),
    // Their towers, and towers on their own: 38 m and more needs a place.
    ...churches('stone',[
      [47.27293,11.41624,9],[48.25761,13.03421,9],[46.60828,13.8449,9],[48.15293,14.0007,9],[48.77348,14.98767,9],[48.22807,15.33003,9],[47.07456,15.40496,9],[47.05501,15.47513,9],[47.10722,15.49143,27],
      [48.21626,15.62623,9],[48.21065,16.27876,9],[48.17287,16.2749,14],[48.21349,16.30891,9],[48.21915,16.3222,9],[48.2144,16.31858,17],[48.20198,16.30861,9],[48.22534,16.33412,13],[48.22582,16.34431,9],
      [48.22044,16.34015,9],[48.21727,16.33191,9],[48.19702,16.34043,9],[48.19212,16.33624,12],[48.24773,16.35041,16],[48.22856,16.35198,26],[48.21469,16.35282,15],[48.2106,16.34952,20],
      [48.19897,16.3531,35],[48.20484,16.35258,16],[48.20047,16.35603,9],[48.26314,16.39121,9],[48.19745,16.38505,9],[48.20231,16.39053,9],[48.17299,16.38592,9],[48.17124,16.37778,34],[48.1787,16.37536,16],
      [48.22433,16.4053,33],[48.22643,16.42438,9],
    ]),
    ...churches('brick',[
      [48.19701,16.32368,9],[48.1931,16.33806,23],[48.23042,16.33163,9],[48.21215,16.33996,16],[48.23247,16.37116,14],[48.19065,16.37547,9],[48.25302,16.4085,9],
    ]),
    ...churches('stone',[
      [48.2189,16.3791,10],[48.2044,16.3721,10],[48.2147,16.3803,10],[48.2024,16.3904,10],[48.209,16.3775,18],[48.206,16.375,10],[48.208,16.367,10],[48.2161,16.3863,10],[48.2086,16.3794,17], // Vienna
      [48.2163,16.3802,10],[48.2128,16.3706,10],[48.2207,16.364,16],[48.2094,16.3697,10],[48.2082,16.3738,10],[47.7979,13.046,24],[47.8001,13.0447,10],[47.2694,11.3938,19],[47.2682,11.3934,10], // Vienna, Salzburg, Innsbruck
      [48.3007,14.2859,10],[47.5011,9.7493,10],[46.616,13.8493,10],[48.2073,16.3431,21],[47.5634,13.6488,24],[47.5627,13.6496,18], // Linz, Bregenz, Villach, Vienna, Hallstatt
    ]),
    ...churches('brick',[
      [48.2094,16.3911,10],[48.2097,16.3909,10],[47.0695,15.4554,10], // Vienna, Graz
    ])],
  age:.24,
  tiled:[.62,.2,.95],
  deck:'roof_gravel',
  pitched:[620,19],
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
      [13.07,47.66],[13,47.47],[12.78,47.55],[12.81,47.61],[12.76,47.67],[12.65,47.68],[12.5,47.63],[12.42,47.69],[12.24,47.68],[12.24,47.73],[12.18,47.71],[12.2,47.65],[12.205,47.606],[12.17,47.6],[11.94,47.61],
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
      [6.9,53.46],[6.6,53.56],[6.6,53.68],[7.6,54.35],[8.15,55.1],[8.47,55.075],[8.52,54.98],[8.66,54.9],[8.9,54.9],[9.19,54.85],[9.24,54.8],[9.44,54.82],[9.5,54.843],[9.6,54.882],[9.68,54.835],[9.9,54.84],[10.3,54.75],[10.9,54.62],[11.3,54.57],[11.8,54.42],
      [12.5,54.62],[13.2,54.8],[13.8,54.65],[14.25,54.1],[14.21,53.92],[14.26,53.7],[14.3,53.51],[14.44,53.25],[14.38,53.19],[14.34,53.05],[14.14,52.96],[14.16,52.9],[14.12,52.85],[14.64,52.58],[14.55,52.38],[14.545,52.351],[14.566,52.346],
      [14.58,52.29],[14.71,52.24],[14.69,52.12],[14.76,52.08],[14.722,51.949],[14.69,51.91],[14.59,51.8],[14.73,51.66],[14.71,51.53],[14.95,51.45],[14.985,51.33],[15.03,51.28],[15.007,51.158],[14.955,51.05],[14.92,50.98],[14.89,50.935],[14.82,50.88],[14.81,50.86],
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
      [17.45,48.84],[17.37,48.82],[17.17,48.86],[17.05,48.77],[16.95,48.62],[16.95,48.6],[16.91,48.63],[16.87,48.72],[16.68,48.73],[16.64,48.78],[16.52,48.81],[16.44,48.79],[16.36,48.73],[16.09,48.74],[15.87,48.862],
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
  id:'hungary',
  lands:[[[22.88,47.95],[22.76,47.87],[22.75,47.83],[22.64,47.77],[22.56,47.76],[22.45,47.79],[22.4,47.74],[22.27,47.72],[22.16,47.59],[22.01,47.52],[22,47.39],[21.86,47.3],[21.76,47.11],[21.63,47.02],
      [21.67,46.99],[21.59,46.91],[21.58,46.85],[21.5,46.81],[21.47,46.74],[21.5,46.7],[21.4,46.63],[21.3,46.6],[21.25,46.48],[21.28,46.42],[21.18,46.38],[21.14,46.28],[21.03,46.23],[20.8,46.27],[20.66,46.14],
      [20.6,46.13],[20.47,46.17],[20.44,46.15],[20.28,46.14],[20.24,46.11],[20.1,46.15],[19.93,46.16],[19.79,46.13],[19.67,46.17],[19.55,46.16],[19.45,46.08],[19.31,46.03],[19.26,45.98],[19.15,45.98],
      [19.09,46.02],[19.05,45.96],[18.98,45.95],[18.99,45.92],[18.9,45.93],[18.78,45.88],[18.66,45.91],[18.57,45.82],[18.4,45.74],[18.21,45.79],[17.89,45.79],[17.86,45.77],[17.81,45.81],[17.66,45.85],
      [17.59,45.94],[17.41,45.94],[17.29,45.98],[17.32,46],[17.21,46.12],[17.05,46.15],[16.89,46.29],[16.84,46.38],[16.76,46.38],[16.66,46.46],[16.52,46.5],[16.37,46.64],[16.41,46.67],[16.31,46.74],
      [16.33,46.84],[16.27,46.86],[16.09,46.86],[16.22,46.94],[16.285,46.972],[16.29,47],[16.49,47],[16.42,47.02],[16.49,47.05],[16.45,47.08],[16.51,47.14],[16.43,47.15],[16.41,47.19],[16.47,47.28],[16.43,47.4],[16.64,47.45],[16.69,47.54],
      [16.63,47.62],[16.41,47.66],[16.57,47.75],[16.8,47.68],[16.85,47.71],[16.9,47.68],[17.08,47.71],[17,47.86],[17.07,47.88],[17.09,47.97],[17.15,48.01],[17.34,48],[17.57,47.83],[17.83,47.75],[18.24,47.75],
      [18.55,47.79],[18.69,47.775],[18.722,47.79],[18.727,47.812],[18.82,47.83],[18.75,47.87],[18.74,47.97],[18.84,48.04],[19.43,48.09],[19.48,48.11],[19.51,48.2],[19.62,48.23],[19.76,48.2],[19.78,48.15],[19.93,48.13],[20.11,48.2],
      [20.13,48.25],[20.32,48.28],[20.51,48.53],[20.8,48.57],[21.11,48.49],[21.22,48.52],[21.26,48.5],[21.32,48.55],[21.42,48.56],[21.52,48.5],[21.59,48.49],[21.68,48.37],[21.76,48.33],[22.13,48.4],[22.18,48.42],
      [22.27,48.4],[22.26,48.36],[22.3,48.35],[22.36,48.24],[22.48,48.24],[22.61,48.1],[22.75,48.12],[22.8,48.09],[22.85,48.05],[22.83,47.98]]],
  cells:[
    ['hungary_eclectic',8.4,7.6,2,stucco],
    ['hungary_secession',8.4,6.8,2,pastel],
    ['hungary_plain',8,5.8,2,limewash],
    ['hungary_panel',8.2,5.6,2,slabs],
    ['hungary_smooth',8,6,2,render],
    ['hungary_stone',8,9,2,[[250,250,250],[240,232,216],[228,220,206],[246,238,226],[216,206,190],[234,222,200],[232,228,220]]],
    ['hungary_shops',8,4.4,1],
    ['hungary_tiles',5,5,0,clayRed],
  ],
  whole:['hungary_eclectic'],
  old:['hungary_eclectic','hungary_eclectic','hungary_secession','hungary_eclectic','hungary_eclectic','hungary_smooth'],
  modern:['hungary_panel','hungary_smooth','hungary_panel','hungary_plain','hungary_panel'],
  houses:['hungary_plain','hungary_plain','hungary_plain'],
  commerce:['hungary_eclectic','hungary_stone','hungary_smooth','hungary_secession'],
  civic:['hungary_stone'],
  rear:'hungary_plain',
  brick:'brick_warehouse',
  cores:[[47.498,19.056,4],[47.531,21.625,1.1],[46.2535,20.148,1.3],[46.0763,18.228,1],[47.6875,17.6345,.9],[48.1035,20.785,1],[47.9025,20.3735,.8],[47.6855,16.5905,.7],[47.1915,18.41,.8],[46.9065,19.691,.8],
    [47.6675,19.0765,.5,1],[47.7935,18.74,.6,1],[47.0955,17.905,.5,1],[47.389,16.541,.4,1],[47.2306,16.6218,.7],[46.359,17.795,.7],[47.956,21.717,.8]],
  // New Leopold Town of the 1930s, the lime of the Castle Hill and the small
  // old towns, Szeged and Kecskemét rebuilt around 1900.
  quarters:[[47.5165,19.0525,480,['hungary_smooth','hungary_smooth','hungary_smooth','hungary_eclectic']],
    ...[[47.5005,19.0335,560],[47.6675,19.0765,500],[47.9025,20.3735,600],[47.6855,16.5905,450],[47.389,16.541,400],[47.7935,18.74,500],[47.0955,17.905,400]].map(at=>[...at,['hungary_plain','hungary_plain','hungary_eclectic','hungary_plain','hungary_plain']]),
    ...[[46.2535,20.148,1100],[46.9065,19.691,500]].map(at=>[...at,['hungary_secession','hungary_eclectic','hungary_eclectic','hungary_secession','hungary_eclectic']])],
  places:[[47.516,19.0763,60,'stone'],[47.5139,19.0788,40,'stone'],[47.5029,19.0583,40,'stone'],[47.4912,19.0625,55,'stone'], // Heroes Square Fine Arts, Kunsthalle, Opera House, National Museum
    [47.5013,19.0464,30,'stone'],[47.4997,19.048,35,'stone'],[47.4959,19.0607,35,'brick'],[47.4866,19.0589,45,'brick'], // Academy, Gresham, Dohany Synagogue, Great Market
    [47.5004,19.0839,60,'stone'],[47.4838,19.0525,55,'stone'],[47.5079,19.048,55,'stone'],[46.2488,20.1491,34,'brick'], // Keleti, Gellert Baths, old Palace of Justice, Votive Church Szeged
    [46.0772,18.2278,22,'stone'],[46.0785,18.2233,45,'stone'],[47.8994,20.3731,40,'stone'],[47.5322,21.6243,35,'stone'], // Mosque Pecs, Pecs Cathedral, Eger Basilica, Debrecen Great Church
    [47.6868,16.5914,15,'stone'],[47.6209,16.8717,75,'palace'],[47.5956,19.3474,70,'palace'], // Fire tower Sopron, Esterhaza, Godollo
    ...churches('stone',[
      [46.2539,20.1427,20],[47.689,17.6311,20],[46.9074,19.6912,20],[47.7991,18.7364,20],[47.2314,16.6174,20], // Szeged, Győr, Kecskemét, Esztergom, Szombathely
    ]),
    // Their towers, and towers on their own: 38 m and more needs a place.
    ...churches('stone',[
      [47.09699,17.90285,9],[47.50579,19.02096,9],[47.4787,19.04219,18],[47.47568,19.07824,9],[47.48692,19.13213,9],[46.25935,20.14062,9],
    ]),
    ...churches('stone',[
      [46.2585,20.1502,10],[46.2594,20.1405,10],[46.0787,18.224,10],[46.0785,18.224,10],[47.6833,17.6352,10],[47.6879,17.6347,15],[47.0971,17.9027,10], // Szeged, Pécs, Győr, Veszprém
    ]),
    ...churches('brick',[
      [46.2487,20.1448,10], // Szeged
    ])],
  age:.24,
  tiled:[.66,.2,.96],
  deck:'roof_gravel',
  pitched:[620,19],
},{
  id:'poland',
  lands:[[[18.83,49.51],[18.84,49.53],[18.79,49.67],[18.62,49.71],[18.633,49.747],[18.56,49.91],[18.48,49.9],[18.37,49.93],[18.29,49.91],[18,50.05],[18.03,50],[17.84,49.97],[17.73,50.09],[17.63,50.11],
      [17.59,50.16],[17.75,50.22],[17.71,50.31],[17.63,50.26],[17.47,50.27],[17.42,50.24],[17.39,50.27],[17.34,50.26],[17.34,50.31],[17.21,50.34],[17.19,50.38],[16.89,50.43],[16.87,50.41],[17.01,50.22],
      [16.96,50.23],[16.82,50.19],[16.66,50.09],[16.57,50.14],[16.34,50.37],[16.26,50.36],[16.2,50.41],[16.21,50.45],[16.35,50.49],[16.43,50.57],[16.33,50.64],[16.23,50.66],[16.18,50.62],[16.09,50.65],
      [15.98,50.6],[15.97,50.68],[15.85,50.68],[15.79,50.74],[15.68,50.73],[15.44,50.8],[15.36,50.78],[15.26,50.9],[15.27,50.95],[15.14,51.01],[15.11,50.98],[15,51.02],[14.96,50.99],[15,50.96],[14.98,50.86],
      [14.83,50.86],[14.81,50.86],[14.82,50.88],[14.89,50.935],[14.92,50.98],[14.955,51.05],[15.007,51.158],[15.03,51.28],[14.985,51.33],[14.95,51.45],[14.71,51.53],[14.73,51.66],[14.59,51.8],[14.69,51.91],[14.722,51.949],[14.76,52.08],
      [14.69,52.12],[14.71,52.24],[14.58,52.29],[14.566,52.346],[14.545,52.351],[14.55,52.38],[14.64,52.58],[14.12,52.85],[14.16,52.9],[14.14,52.96],[14.34,53.05],[14.38,53.19],[14.44,53.25],[14.3,53.51],[14.26,53.7],[14.21,53.92],
      [14.25,54.1],[15,54.3],[16,54.5],[16.8,54.85],[18,55],[18.9,54.95],[19.5,54.55],[19.61,54.46],[20.3,54.403],[20.9,54.357],[21.4,54.326],[22.3,54.34],[22.77,54.36],[22.84,54.4],[22.96,54.38],[23.04,54.34],[23.05,54.29],[23.12,54.3],[23.35,54.22],[23.47,54.11],
      [23.49,53.94],[23.59,53.61],[23.675,53.51],[23.8,53.24],[23.89,53.15],[23.86,53.07],[23.91,53.01],[23.92,52.74],[23.87,52.67],[23.39,52.51],[23.17,52.29],[23.19,52.24],[23.49,52.18],[23.51,52.12],[23.64,52.08],
      [23.68,51.99],[23.53,51.66],[23.61,51.52],[23.7,51.4],[23.64,51.3],[23.86,51.15],[23.98,50.94],[24.14,50.86],[23.96,50.81],[24.08,50.71],[24.11,50.54],[24.01,50.49],[23.98,50.4],[23.68,50.37],
      [23.64,50.31],[23.1,49.96],[22.94,49.84],[22.94,49.79],[22.77,49.67],[22.64,49.53],[22.74,49.28],[22.68,49.16],[22.84,49.09],[22.87,49.01],[22.54,49.07],[22.04,49.2],[21.93,49.33],[21.82,49.38],[21.76,49.35],[21.6,49.43],
      [21.43,49.41],[21.26,49.45],[21.19,49.4],[21.07,49.42],[21.03,49.4],[21.07,49.36],[20.92,49.29],[20.78,49.33],[20.69,49.4],[20.54,49.37],[20.44,49.4],[20.32,49.39],[20.28,49.34],[20.14,49.31],
      [20.05,49.17],[19.94,49.23],[19.83,49.19],[19.76,49.19],[19.81,49.27],[19.77,49.39],[19.63,49.4],[19.63,49.44],[19.56,49.45],[19.46,49.6],[19.34,49.53],[19.23,49.51],[19.14,49.39],[18.96,49.39],
      [18.96,49.49]]],
  cells:[
    ['poland_tenement',8.4,7.4,2,stucco],
    ['poland_painted',8.4,6.4,2,pastel],
    ['poland_plain',8,5.7,2,limewash],
    ['poland_panel',8.4,5.6,2,pastel],
    ['poland_brick',8,5.8,2,redBrick,'blank_brick'],
    ['poland_limestone',8,9,2,[[250,250,250],[240,234,220],[226,220,208],[244,236,222],[212,204,190],[232,222,202],[230,228,222]]],
    ['poland_shops',8,4.4,1],
    ['poland_pantiles',5,5,0,clayRed],
  ],
  old:['poland_tenement','poland_tenement','poland_plain','poland_tenement','poland_brick','poland_tenement'],
  modern:['poland_panel','poland_panel','poland_plain','poland_panel','poland_plain'],
  houses:['poland_plain','poland_plain','poland_brick','poland_plain'],
  commerce:['poland_limestone','poland_tenement','poland_panel','poland_limestone'],
  civic:['poland_limestone'],
  brick:'poland_brick',
  rear:'poland_plain',
  cores:[[52.2355,21.0145,2.7],[50.0615,19.938,1.9],[51.1095,17.0325,1.8],[52.408,16.934,1.7],[54.3485,18.653,1.2],[51.771,19.4565,2.2],[53.0105,18.606,1],[51.2475,22.566,1.1],[53.4285,14.5515,1.7],[53.122,18,1.2],[50.2595,19.021,1.4],
    [53.1325,23.159,.9],[50.2945,18.6655,.8],[50.717,23.2525,.6,1],[54.4445,18.564,.8],[53.7775,20.475,.6],[50.668,17.922,.7],[51.2075,16.161,.7],[50.0375,22.0045,.7],[50.0125,20.9885,.6],[50.811,19.12,.8],[50.9035,15.7345,.5],[50.8425,16.4885,.6]],
  // The rebuilt market squares, brick around the mills and mines, the
  // limestone of Warsaw's Marszałkowska and of Nowa Huta.
  quarters:[...[[52.2497,21.0122,470],[50.0615,19.9373,330],[51.1098,17.0325,430],[52.4083,16.9341,260],[54.3485,18.6535,620],[53.0105,18.606,520],[51.2483,22.5685,300],[50.717,23.2525,300],[53.7775,20.475,260],[50.668,17.922,260]]
      .map(at=>[...at,['poland_painted','poland_painted','poland_tenement','poland_painted','poland_painted']]),
    ...[[50.2437,19.0815,420],[51.7535,19.4795,650],[54.3595,18.6455,520]].map(at=>[...at,['poland_brick','poland_brick','poland_tenement','poland_brick','poland_brick']]),
    ...[[52.2235,21.0155,480],[50.0725,20.0375,900],[52.2375,21.0165,260]].map(at=>[...at,['poland_limestone','poland_plain','poland_limestone','poland_tenement']])],
  // First the gates and kiosks around the National Stadium in Warsaw.
  places:[[52.2395,21.0457,240,'low'],
    [50.0546,19.9354,40,'stone'],[50.0544,19.9367,45,'palace'],[50.0617,19.9373,55,'palace'],[50.0615,19.9364,14,'brick'], // Wawel Cathedral, Wawel Castle, Cloth Hall, Town Hall tower Krakow
    [54.0399,19.0278,110,'castle'],[52.1651,21.09,45,'palace'],[52.2151,21.0358,25,'palace'],[52.2434,21.0106,60,'stone'], // Malbork, Wilanow, Lazienki, Grand Theatre
    [52.2393,21.0115,20,'stone'],[52.2316,21.0248,60,'stone'],[52.408,16.9189,40,'stone'],[52.4085,16.9341,24,'stone'], // Zacheta, National Museum, Imperial Castle of Poznan, Town Hall Poznan
    [51.1096,17.032,28,'brick'],[51.1069,17.0773,65,'concrete'],[54.3489,18.6527,18,'brick'],[51.2471,22.5681,18,'stone'], // Town Hall Wroclaw, Centennial Hall, Main Town Hall Gdansk, Trinitarian Tower
    [51.2505,22.5722,50,'palace'],[50.7175,23.2525,20,'stone'],[50.6673,17.9194,14,'brick'],[53.1346,23.1452,30,'stone'], // Lublin Castle, Zamosc Town Hall, Piast Tower, St Roch Bialystok
    [53.1305,23.165,60,'palace'],[50.8125,19.097,75,'brick'],[50.2662,19.0252,70,'steel'],[50.8422,16.2917,60,'palace'], // Branicki Palace, Jasna Gora, Spodek, Ksiaz
    [53.4261,14.5605,45,'palace'],[52.2506,21.0102,24,'rampart'], // Szczecin Castle, Warsaw Barbican
    ...churches('stone',[
      [52.2351,21.0035,20],[51.7782,19.4809,20],[50.2516,19.0191,20], // Warsaw, Łódź, Katowice
    ]),
    ...churches('brick',[
      [50.0617,19.939,20],[50.0499,19.9446,20],[51.1147,17.041,30],[51.1065,17.0308,20],[51.1209,17.0507,34],[51.115,17.0441,20],[51.0941,17.0101,20],[51.1142,17.0471,20], // Kraków, Wrocław
      [52.4115,16.9482,21],[54.3498,18.6532,42],[54.3453,18.6502,20],[54.352,18.6559,20],[54.357,18.6502,20],[53.0093,18.606,20],[53.0118,18.6125,20],[53.013,18.613,20], // Poznań, Gdańsk, Toruń
      [53.4263,14.5473,20],[53.4272,14.5493,20],[50.2638,19.0005,20],[53.1303,23.1739,20],[53.1327,23.163,31], // Szczecin, Katowice, Białystok
    ]),
    // Their towers, and towers on their own: 38 m and more needs a place.
    ...churches('brick',[
      [51.08748,17.01774,11],[52.25191,21.03037,18],
    ]),
    ...churches('stone',[
      [50.00775,19.92554,9],[52.21947,20.98333,9],[52.21933,21.01787,15],[53.14707,23.1215,9],
    ]),
    ...churches('stone',[
      [52.2354,21.0031,10],[52.2355,21.0035,10],[50.054,19.9367,10],[51.1138,17.0334,10],[51.114,17.0354,10], // Warsaw, Kraków, Wrocław
    ]),
    ...churches('brick',[
      [51.1085,17.0445,10],[51.1115,17.0299,10],[51.1096,17.0347,19],[51.1141,17.0461,13],[51.1092,17.0394,10],[51.1127,17.0385,10],[51.1065,17.0312,10],[51.1149,17.0445,11],[51.1148,17.0441,10], // Wrocław
      [52.4116,16.9489,16],[54.3499,18.6524,22],[54.354,18.6509,10],[54.3521,18.6522,10],[54.3457,18.6474,10],[51.7832,19.4536,16],[53.0131,18.6062,10],[53.1324,23.1631,14], // Poznań, Gdańsk, Łódź, Toruń, Białystok
      [51.2097,16.1654,14],[51.0939,17.0106,12], // Legnica, Wrocław
    ])],
  age:.24,
  tiled:[.6,.12,.9],
  deck:'roof_gravel',
  pitched:[560,18],
},{
  id:'denmark',
  lands:[[[8.15,55.1],[8.5,54.95],[8.66,54.9],[8.9,54.9],[9.19,54.85],[9.24,54.8],[9.44,54.82],[9.5,54.843],[9.6,54.882],[9.68,54.835],[9.9,54.84],[10.3,54.75],[10.9,54.62],[11.3,54.57],[11.8,54.42],[12.5,54.62],[12.75,54.9],[12.7,55.3],[12.87,55.5],
      [12.78,55.75],[12.67,55.9],[12.65,56.04],[12.57,56.1],[12.45,56.25],[11.9,57],[11.3,57.5],[10.7,57.9],[10,57.75],[9.3,57.3],[8.3,57.2],[7.95,56.7],[7.9,55.6]],
    [[14.55,54.9],[15.3,54.9],[15.3,55.4],[14.55,55.4]]],
  cells:[
    ['denmark_blocks',8.4,6,2,redBrick,'blank_brick'],
    ['denmark_harbour',8.2,6,2,merchant],
    ['denmark_villa',8,5.5,2,redBrick,'blank_brick'],
    ['denmark_altan',8.4,5.7,2,[[250,250,250],[222,206,186],[190,158,136],[238,232,224],[176,168,164],[230,196,168],[206,190,176]],'blank_brick'],
    ['denmark_timber',8,5.5,2,timbered],
    ['denmark_sandstone',8,9,2,[[250,250,250],[238,232,222],[226,216,202],[242,234,220],[210,206,200],[232,214,196],[220,222,220]]],
    ['denmark_shops',8,4.4,1],
    ['denmark_pantiles',5,5,0,clayRed],
  ],
  old:['denmark_blocks','denmark_blocks','denmark_harbour','denmark_blocks','denmark_harbour','denmark_blocks'],
  modern:['denmark_altan','denmark_villa','denmark_altan','denmark_blocks','denmark_altan'],
  houses:['denmark_villa','denmark_villa','denmark_blocks','denmark_villa','denmark_harbour'],
  commerce:['denmark_sandstone','denmark_altan','denmark_blocks','denmark_altan'],
  civic:['denmark_sandstone'],
  brick:'denmark_blocks',
  rear:'denmark_blocks',
  low:['denmark_timber'],
  cores:[[55.6795,12.5725,3.2],[56.1565,10.209,1.5],[55.3955,10.388,1.2],[57.048,9.921,1.1],[56.036,12.6135,.7,1],[55.6415,12.083,.6],[55.3285,8.763,.6,1],[56.4525,9.403,.7],[55.4665,8.4525,.9],[56.461,10.038,.7],[55.4915,9.4725,.6],
    [55.0605,10.608,.7],[55.5935,12.674,.4,1],[54.8885,10.4115,.4,1],[56.195,10.68,.4,1],[55.0995,14.697,.6,1],[54.9095,9.7885,.5]],
  // Painted plaster at Nyhavn, Christianshavn, Nyboder and in the inner
  // city, half timber in the small old towns, glass and brick in Ørestad.
  quarters:[...[[55.6798,12.5905,340],[55.6725,12.5925,450],[55.687,12.59,200],[55.5935,12.674,500]].map(at=>[...at,['denmark_harbour']]),
    [55.6842,12.593,260,['denmark_sandstone','denmark_harbour','denmark_harbour']],
    [55.6795,12.5765,850,['denmark_harbour','denmark_blocks','denmark_harbour','denmark_harbour','denmark_blocks']],
    ...[[55.3285,8.763,600],[55.3985,10.391,260],[56.195,10.68,450],[54.8885,10.4115,450],[56.1587,10.192,190]].map(at=>[...at,['denmark_timber','denmark_harbour','denmark_timber','denmark_timber','denmark_villa']]),
    ...[[55.6315,12.5775,1500],[55.7095,12.598,900],[55.6555,12.555,600]].map(at=>[...at,['denmark_altan']])],
  places:[[55.6841,12.593,85,'palace'],[55.6753,12.5701,45,'brick'],[55.6752,12.5702,30,'brick'],[55.6725,12.5719,50,'brick'], // Amalienborg, Copenhagen City Hall, City Hall tower, Glyptotek
    [55.6755,12.5842,40,'brick'],[55.6747,12.5748,60,'stone'],[55.6889,12.5784,60,'stone'],[55.6791,12.5865,35,'stone'], // Borsen, National Museum, Statens Museum, Royal Theatre
    [55.6815,12.5759,32,'brick'],[55.6766,12.5838,28,'brick'],[55.6786,12.5813,24,'brick'],[55.7165,12.5335,45,'brick'], // Round Tower, Holmens Kirke, Nikolaj, Grundtvig
    [55.6735,12.5829,40,'glass'],[55.6819,12.6006,75,'glass'],[56.039,12.6217,50,'palace'],[55.9349,12.3012,65,'palace'], // Black Diamond, Opera House, Kronborg, Frederiksborg
    [55.1762,10.4899,25,'palace'],[56.1523,10.2032,50,'stone'], // Egeskov, Aarhus City Hall
    ...churches('stone',[
      [55.6793,12.5723,20],[57.0464,9.924,20], // Copenhagen, Aalborg
    ]),
    ...churches('brick',[
      [56.157,10.21,20],[55.3954,10.3886,20],[57.0479,9.9195,20],[56.0357,12.6137,20],[55.6427,12.0798,21],[55.3282,8.7611,20], // Aarhus, Odense, Aalborg, Helsingør, Roskilde, Ribe
    ]),
    // Their towers, and towers on their own: 38 m and more needs a place.
    ...churches('brick',[
      [55.69175,12.5617,9],[55.7035,12.57666,9],
    ]),
    ...churches('stone',[
      [56.1519,10.203,10],[57.0464,9.9236,10], // Aarhus, Aalborg
    ]),
    ...churches('brick',[
      [55.6877,12.5869,10],[56.1515,10.2046,10],[56.1568,10.2113,11],[55.3963,10.3909,10],[57.0479,9.9191,10],[55.6426,12.0807,10],[55.3281,8.7618,10],[55.328,8.7612,11], // Copenhagen, Aarhus, Odense, Aalborg, Roskilde, Ribe
    ])],
  age:.24,
  tiled:[.76,.2,.88],
  deck:'roof_gravel',
  pitched:[560,18],
},{
  // Sweden, Norway and Finland.
  id:'scandinavia',
  lands:[[[30.84,69.81],[30.93,69.67],[30.9,69.54],[30.76,69.52],[30.51,69.54],[30.23,69.64],[30.12,69.63],[30.23,69.56],[30.12,69.44],[29.95,69.37],[29.38,69.3],[29.22,69.1],[29.12,69.05],[28.95,69.03],
      [28.41,68.9],[28.44,68.87],[28.73,68.87],[28.8,68.84],[28.45,68.53],[28.66,68.2],[29.33,68.07],[29.65,67.82],[30.01,67.69],[29.92,67.51],[29.52,67.3],[29.05,66.91],[29.52,66.49],[29.65,66.29],
      [29.9,66.11],[30.11,65.71],[30.1,65.66],[30,65.68],[29.7,65.63],[29.84,65.56],[29.73,65.49],[29.72,65.33],[29.58,65.24],[29.83,65.21],[29.85,65.12],[29.6,65.03],[29.63,64.91],[29.78,64.8],[30.12,64.77],
      [30.18,64.64],[29.95,64.57],[30.07,64.47],[30.03,64.4],[30.56,64.22],[30.55,64.02],[30.2,63.79],[29.98,63.74],[30.46,63.47],[30.82,63.38],[31.2,63.21],[31.26,63.1],[31.57,62.91],[31.24,62.5],
      [30.93,62.3],[30.65,62.19],[29.2,61.25],[28.8,61.1],[28.61,60.96],[28.48,60.93],[27.81,60.55],[27.6,60.4],[27,60.1],[25,59.85],[22.8,59.55],[20.8,59.6],[19.6,59],[19.8,58],[18.9,56.8],[17,55.9],
      [15.6,55.7],[14.5,55.45],[14.2,55.22],[13.3,55.2],[12.7,55.3],[12.87,55.5],[12.78,55.75],[12.67,55.9],[12.65,56.04],[12.57,56.1],[12.45,56.25],[12.2,56.7],[11.9,57],[11.5,57.4],[11,58.1],[10.5,58.85],[9.3,58.6],
      [8,57.85],[6.8,57.8],[5.3,58.6],[4.6,60],[4.4,61.8],[6,63],[8,64.2],[10.8,65.8],[11.6,67.3],[12.4,68.6],[14.4,69.5],[17,70.2],[20,71],[25.5,71.5],[29,71.2],[31.6,70.5],[31.3,70.1]]],
  cells:[
    ['scandinavia_ochre',8.4,6.4,2,merchant],
    ['scandinavia_heavy',8.4,6.8,2,stucco],
    ['scandinavia_boards',8,5.4,2,oxide],
    ['scandinavia_smooth',8.2,5.7,2,pastel],
    ['scandinavia_brick',8,5.7,2,redBrick,'blank_brick'],
    ['scandinavia_granite',8,9,2,[[250,250,250],[236,226,214],[222,216,208],[244,234,218],[206,200,196],[230,208,192],[220,220,218]]],
    ['scandinavia_shops',8,4.4,1],
    ['scandinavia_sheet',5,5,0,metal],
  ],
  old:['scandinavia_heavy','scandinavia_heavy','scandinavia_ochre','scandinavia_heavy','scandinavia_brick','scandinavia_ochre'],
  modern:['scandinavia_smooth','scandinavia_brick','scandinavia_smooth','scandinavia_smooth','scandinavia_brick'],
  houses:['scandinavia_boards','scandinavia_boards','scandinavia_boards','scandinavia_brick','scandinavia_boards'],
  commerce:['scandinavia_granite','scandinavia_smooth','scandinavia_brick','scandinavia_heavy'],
  civic:['scandinavia_granite'],
  brick:'scandinavia_brick',
  rear:'scandinavia_smooth',
  low:['scandinavia_boards'],
  cores:[[59.3305,18.066,3.4],[57.7015,11.966,2],[55.6045,13.002,1.4],[59.8585,17.639,1],[55.704,13.194,.7],[57.639,18.2935,.7,1],[58.5915,16.187,1],[56.0465,12.6955,.8],[59.2735,15.213,.7],[56.1615,15.587,.7],[56.663,16.366,.6],[62.3905,17.3065,.6],[55.4295,13.8205,.5,1],
    [59.9145,10.7415,2.3],[60.3925,5.324,1.4],[63.4305,10.395,1.2],[58.97,5.7315,.9,1],[58.146,7.995,.8],[69.649,18.956,.7],[62.4725,6.155,.6],[59.7435,10.2045,.7],[60.1685,24.9415,2.2],[60.4515,22.267,1.2],[61.498,23.762,1.1],[60.3965,25.6575,.4,1],[61.128,21.5115,.4,1]],
  // Ochre in Gamla stan, granite around Helsinki's Senate Square, and the
  // wooden quarters: Bryggen, Bakklandet, old Stavanger, Kampen, Vallila.
  quarters:[[59.325,18.0707,450,['scandinavia_ochre']],[60.1695,24.952,330,['scandinavia_granite','scandinavia_ochre','scandinavia_ochre','scandinavia_granite']],[57.639,18.2935,650,['scandinavia_ochre','scandinavia_boards','scandinavia_ochre','scandinavia_boards']],
    ...[[60.397,5.3235,170],[60.3965,5.313,480],[60.3955,5.334,380],[58.973,5.7255,400],[63.428,10.4035,280],[63.4305,10.395,520],[60.3965,25.6575,380],[61.128,21.5115,420],[57.6985,11.957,300],[59.3135,18.0895,220],[59.9125,10.781,380],[60.1935,24.957,320],[58.146,7.995,420],[69.649,18.956,500]]
      .map(at=>[...at,['scandinavia_boards','scandinavia_boards','scandinavia_boards','scandinavia_ochre','scandinavia_boards']])],
  places:[[59.3292,18.0939,70,'stone'],[59.3275,18.0675,60,'stone'],[59.3297,18.0702,45,'stone'],[59.3285,18.0783,45,'stone'], // Nordiska museet, Riksdag, Royal Opera, Nationalmuseum
    [59.3433,18.0547,20,'brick'],[59.3218,17.8867,60,'palace'],[59.8581,17.6331,60,'brick'],[59.8533,17.6354,70,'palace'], // Stockholm City Library, Drottningholm, Uppsala Cathedral, Uppsala Castle
    [55.7042,13.1935,45,'stone'],[56.6581,16.3553,55,'palace'],[55.6133,12.9763,25,'steel'],[59.9172,10.7273,50,'palace'], // Lund Cathedral, Kalmar Castle, Turning Torso, Royal Palace Oslo
    [59.912,10.7337,65,'brick'],[59.913,10.74,40,'brick'],[59.9144,10.7343,30,'brick'],[59.9074,10.7531,85,'concrete'], // Oslo City Hall, Storting, National Theatre Oslo, Oslo Opera
    [59.9067,10.7363,50,'castle'],[63.4269,10.3966,55,'stone'],[58.9697,5.7331,30,'stone'],[69.6481,18.9875,30,'concrete'], // Akershus, Nidaros, Stavanger Cathedral, Arctic Cathedral
    [60.3997,5.3176,25,'stone'],[60.1704,24.9522,45,'stone'],[60.1714,24.9414,50,'stone'],[60.1725,24.9333,60,'stone'], // Haakon's Hall, Helsinki Cathedral, Helsinki Central Station, Finnish Parliament
    [60.175,24.9317,40,'stone'],[60.173,24.9252,25,'low'],[60.4353,22.2286,60,'castle'],[56.1611,15.5882,20,'stone'], // National Museum Helsinki, Temppeliaukio, Turku Castle, Karlskrona Fredrik
    [57.6419,18.2981,30,'stone'], // Visby Cathedral
    ...churches('stone',[
      [59.3258,18.0704,20],[59.3171,18.0781,20],[59.319,18.0672,20],[59.3123,18.0883,20],[59.3379,18.0601,20],[59.3304,18.0705,20],[59.3335,18.0935,20],[63.4302,10.3976,20],[58.1461,7.995,20], // Stockholm, Trondheim, Kristiansand
      [60.1841,24.9494,20],[61.5025,23.7698,20], // Helsinki, Tampere
    ]),
    ...churches('brick',[
      [59.3176,18.0376,23],[59.3352,18.0806,20],[59.3392,18.0646,28],[59.3312,18.0614,27],[59.3241,18.0716,21],[59.3441,18.0675,20],[59.3375,18.0984,20],[57.6971,11.9375,20],[57.6966,11.9472,20], // Stockholm, Gothenburg
      [55.6069,13.0028,20],[55.7096,13.1937,20],[56.0384,12.7025,20],[62.3912,17.3,20],[59.9168,10.7452,20],[59.9126,10.7465,20],[59.9113,10.7676,20],[59.7465,10.2065,20], // Malmö, Lund, Helsingborg, Sundsvall, Oslo, Drammen
      [60.1685,24.9599,20],[60.1582,24.9392,20],[60.4524,22.2787,33],[60.4488,22.2483,20], // Helsinki, Turku
    ]),
    // Their towers, and towers on their own: 38 m and more needs a place.
    ...churches('stone',[
      [60.40542,5.32527,9],[63.43697,10.42989,9],[59.93667,10.72898,9],[59.92723,10.72944,9],[59.93763,10.75311,9],[59.92209,10.81965,9],[59.87602,17.68606,9],
      [60.44104,22.25459,9],[61.4991,23.79416,33],[60.15878,24.86955,9],[60.17595,24.92728,9],[60.14786,24.98637,9],
    ]),
    ...churches('brick',[
      [58.96852,5.74899,9],[59.9119,10.78162,9],[59.92226,10.76594,9],[59.92637,10.75873,9],[60.19749,24.96015,9],
    ]),
    ...churches('stone',[
      [59.3257,18.0699,10],[59.319,18.0668,10],[60.3868,5.3197,10],[60.397,5.3133,10],[60.3939,5.3305,10],[60.389,5.3234,10],[60.3949,5.3275,10],[58.9703,5.7368,10],[60.1652,24.9454,10], // Stockholm, Bergen, Stavanger, Helsinki
      [60.1619,24.9453,15],[61.5024,23.7695,10],[60.1711,24.9424,10],[59.3333,18.0933,10], // Helsinki, Tampere, Stockholm
    ]),
    ...churches('brick',[
      [59.3394,18.0648,10],[58.5922,16.1871,10],[56.0483,12.6974,10],[59.9213,10.7196,10],[59.918,10.7541,10],[59.9183,10.7441,10],[59.9169,10.747,10],[59.9167,10.7449,10],[60.3887,5.3196,10], // Stockholm, Norrköping, Helsingborg, Oslo, Bergen
      [60.4524,22.2778,15],[59.3174,18.0379,10], // Turku, Stockholm
    ])],
  age:.24,
  tiled:[.8,.3,.95],
  deck:'roof_gravel',
  pitched:[620,20],
},{
  // Estonia, Latvia and Lithuania.
  id:'baltics',
  lands:[[[28.02,59.48],[28.11,59.4455],[28.137,59.422],[28.165,59.411],[28.191,59.401],[28.2045,59.388],[28.2085,59.38],[28.2035,59.374],[28.21,59.3705],[28.2,59.361],[28.18,59.35],[28,59.33],[28.08,59.31],[27.96,59.31],[27.88,59.28],[27.71,58.99],[27.48,58.88],[27.41,58.75],[27.55,58.4],[27.49,58.32],[27.5,58.22],[27.63,58.09],[27.66,57.92],
      [27.8,57.86],[27.52,57.81],[27.51,57.71],[27.39,57.68],[27.38,57.6],[27.33,57.58],[27.35,57.53],[27.53,57.53],[27.51,57.43],[27.84,57.29],[27.82,57.16],[27.68,57.1],[27.75,57.04],[27.63,56.84],
      [27.79,56.87],[27.91,56.82],[27.87,56.74],[27.98,56.69],[28.01,56.59],[28.13,56.55],[28.09,56.5],[28.16,56.44],[28.22,56.27],[28.15,56.14],[28.11,56.16],[27.91,56.1],[27.74,55.96],[27.65,55.92],
      [27.59,55.79],[27.44,55.8],[27.35,55.83],[27.26,55.79],[27.15,55.83],[26.98,55.83],[26.82,55.71],[26.74,55.68],[26.64,55.7],[26.59,55.67],[26.61,55.59],[26.45,55.33],[26.77,55.3],[26.8,55.27],
      [26.66,55.22],[26.6,55.12],[26.26,55.14],[26.14,54.97],[25.87,54.94],[25.78,54.87],[25.78,54.81],[25.72,54.77],[25.74,54.57],[25.63,54.51],[25.53,54.32],[25.7,54.32],[25.79,54.24],[25.76,54.16],
      [25.65,54.13],[25.52,54.14],[25.5,54.22],[25.55,54.23],[25.46,54.3],[25.37,54.25],[25.21,54.26],[25.16,54.18],[25.07,54.13],[24.82,54.13],[24.78,54.09],[24.81,53.98],[24.71,53.96],[24.67,53.99],
      [24.38,53.89],[24.26,53.89],[24.17,53.96],[23.63,53.9],[23.49,53.94],[23.47,54.11],[23.35,54.22],[23.12,54.3],[23.05,54.29],[23.04,54.34],[22.96,54.38],[22.84,54.4],[22.77,54.36],[22.68,54.45],
      [22.68,54.57],[22.72,54.72],[22.83,54.78],[22.84,54.83],[22.75,54.93],[22.63,54.96],[22.57,55.07],[22.25,55.07],[22.08,55.03],[22,55.09],[21.94,55.08],[21.9,55.079],[21.61,55.19],[21.5,55.19],[21.37,55.29],
      [21.27,55.25],[20.96,55.28],[20.7,55.35],[20.7,56.2],[20.8,57],[21.4,57.8],[21.5,58.6],[22.2,59.3],[23.5,59.5],[24.5,59.7],[26,59.9],[27.3,59.8],[28,59.65]]],
  cells:[
    ['baltics_nouveau',8.4,7.4,2,stucco],
    ['baltics_lime',8.2,6.2,2,pastel],
    ['baltics_wood',8,5.5,2,planks],
    ['baltics_panel',8.4,5.6,2,slabs],
    ['baltics_silicate',8,5.6,2,pale,'blank_brick'],
    ['baltics_dolomite',8,9,2,[[250,250,250],[238,232,220],[226,218,204],[246,236,218],[212,206,196],[232,220,198],[226,226,220]]],
    ['baltics_shops',8,4.4,1],
    ['baltics_pantiles',5,5,0,clayRed],
  ],
  old:['baltics_nouveau','baltics_nouveau','baltics_lime','baltics_nouveau','baltics_wood','baltics_lime'],
  modern:['baltics_panel','baltics_silicate','baltics_panel','baltics_panel','baltics_silicate'],
  houses:['baltics_wood','baltics_silicate','baltics_wood','baltics_wood'],
  commerce:['baltics_dolomite','baltics_panel','baltics_nouveau','baltics_silicate'],
  civic:['baltics_dolomite'],
  rear:'baltics_lime',
  low:['baltics_wood'],
  brick:'brick_warehouse',
  cores:[[56.951,24.111,2.5],[59.4365,24.745,1.6],[54.682,25.282,1.9],[54.897,23.9,1.5],[58.38,26.7225,1],[55.707,21.134,.8],[56.509,21.0115,1.1],[55.871,26.5155,.9],[58.385,24.499,.8,1],[56.9715,23.79,.8],[56.9675,21.97,.5,1],[55.933,23.3165,.7],[58.9445,23.54,.5,1],[57.313,25.2715,.5,1]],
  // The lime of the walled towns, Riga's Art Nouveau, the wooden suburbs.
  quarters:[...[[56.9485,24.107,480],[59.437,24.7455,540],[54.6795,25.287,950],[54.8975,23.8865,420],[55.707,21.134,350]].map(at=>[...at,['baltics_lime']]),
    [56.958,24.115,1100,['baltics_nouveau']],
    ...[[59.4445,24.7345,560],[59.4365,24.782,480],[54.6935,25.25,650],[58.369,26.732,520],[56.9715,23.79,1100],[56.937,24.075,750],[56.9675,21.97,450],[58.385,24.499,500],[58.9445,23.54,450],[56.509,21.0115,900]].map(at=>[...at,['baltics_wood','baltics_wood','baltics_lime','baltics_wood','baltics_wood']])],
  places:[[56.9471,24.1069,24,'brick'],[56.9509,24.1009,45,'palace'],[56.9495,24.1143,40,'stone'],[56.941,24.0965,65,'glass'], // House of Blackheads, Riga Castle, National Opera Riga, National Library
    [56.9431,24.1217,45,'stone'],[56.9437,24.1146,110,'brick'],[59.4356,24.7373,60,'palace'],[59.437,24.7454,28,'stone'], // Academy of Sciences, Riga Central Market, Toompea, Tallinn Town Hall
    [59.4359,24.7424,28,'stone'],[59.4347,24.7413,14,'castle'],[59.4385,24.7909,35,'palace'],[54.6858,25.2877,38,'stone'], // Niguliste, Kiek in de Kok, Kadriorg, Vilnius Cathedral
    [54.6857,25.2867,12,'stone'],[54.686,25.2893,45,'palace'],[54.6867,25.2907,16,'castle'],[54.6831,25.2938,30,'brick'], // Vilnius bell tower, Palace of Grand Dukes, Gediminas Tower, St Anne Vilnius
    [54.6824,25.2881,30,'stone'],[54.6831,25.2859,35,'palace'],[54.6524,24.9334,60,'castle'],[54.8969,23.8859,22,'stone'], // St John bell tower, Presidential Palace, Trakai, Kaunas Town Hall
    [54.9028,23.9174,35,'stone'],[54.8989,23.8853,35,'castle'],[56.4137,24.0249,80,'palace'],[58.9475,23.539,50,'castle'], // Resurrection Kaunas, Kaunas Castle, Rundale, Haapsalu Castle
    [58.3811,26.7199,40,'stone'],[58.38,26.7218,16,'stone'],[58.2469,22.4792,30,'castle'], // Tartu University, Tartu Town Hall, Kuressaare
    ...churches('stone',[
      [56.954,24.1155,20],[59.4413,24.7476,27],[59.4371,24.739,23],[59.4357,24.7393,20],[55.9327,23.32,20], // Riga, Tallinn, Šiauliai
    ]),
    ...churches('brick',[
      [56.9475,24.1094,20],[56.9492,24.1043,20],[56.9508,24.1044,20],[54.8972,23.8885,20],[58.3827,26.7201,20],[58.3903,26.7286,20],[56.5044,21.0114,20], // Riga, Kaunas, Tartu, Liepāja
    ]),
    // Their towers, and towers on their own: 38 m and more needs a place.
    [58.24694,22.47972,9,'castle'],
    ...churches('stone',[
      [56.99787,24.1247,9],
    ]),
    ...churches('stone',[
      [59.4319,24.7387,14],[59.4338,24.745,10],[55.9327,23.3195,10], // Tallinn, Šiauliai
    ]),
    ...churches('brick',[
      [56.9475,24.1088,10],[56.9476,24.1107,10],[56.51,21.013,10], // Riga, Liepāja
    ])],
  age:.22,
  tiled:[.62,.1,.88],
  deck:'roof_gravel',
  pitched:[560,18],
},{
  id:'russia',
  lands:[[[87.3,49.1],[86.8,49.5],[86.6,49.6],[86.7,49.8],[86.6,49.8],[86.2,49.5],[85.6,49.6],[85.2,49.6],[85,49.9],[85,50.1],[84.2,50.3],[84,50.8],[83.4,51],[82.7,50.9],[82.5,50.7],[81.5,50.7],[81.4,51],
      [81.1,51],[81.2,51.2],[80.7,51.3],[80.4,51.2],[80.4,51],[80,50.8],[77.9,53.3],[76.5,54],[76.4,54.2],[76.7,54.1],[76.9,54.5],[75.4,54.1],[75.4,54],[75,53.8],[74.8,53.8],[74.6,53.7],[74.4,53.7],
      [74.4,53.5],[74.2,53.6],[73.9,53.6],[73.7,53.6],[73.4,53.4],[73.2,53.7],[73.4,53.9],[73.7,53.9],[73.7,54.1],[73.4,53.9],[73.1,54],[72.9,54.1],[72.6,54.1],[72.5,54.1],[72.7,54],[72.4,53.9],[72.4,54.1],
      [72.5,54.1],[72,54.4],[72.2,54.1],[71.8,54.2],[71.6,54.1],[71.3,54.2],[71.2,54.1],[71,54.3],[71.2,54.3],[71.1,54.6],[71.3,54.7],[71,54.8],[70.8,55.3],[70.4,55.3],[70.2,55.1],[69.7,55.3],[69.2,55.3],
      [68.9,55.4],[69,55.3],[68.7,55.4],[68.6,55.2],[68.2,55.2],[68.3,55.1],[68.2,55],[66,54.6],[65.9,54.7],[65.7,54.6],[65.4,54.6],[65.2,54.5],[65.2,54.3],[64.6,54.4],[64,54.3],[63.9,54.2],[63.2,54.2],
      [63.1,54.1],[62.6,54.1],[62.5,53.9],[62.4,54],[62,54],[62,53.9],[61.8,54],[61.6,53.9],[61.3,54.1],[61.2,54],[61.2,53.9],[61,53.9],[61.2,53.8],[60.9,53.6],[61.3,53.5],[61.5,53.6],[61.6,53.5],[61.4,53.4],
      [61.2,53.5],[61.2,53.3],[62.1,53.1],[62.1,53],[61,53],[61.1,52.9],[60.7,52.7],[61,52.3],[60,52],[60.1,51.9],[60.5,51.8],[60.4,51.7],[60.9,51.6],[61,51.5],[61.5,51.4],[61.7,51.3],[61.4,50.8],[60.7,50.7],
      [60.3,50.7],[60,50.9],[59.8,50.6],[59.5,50.5],[59.6,50.6],[59.4,50.6],[58.7,50.8],[58.6,51],[58.3,51.2],[58.2,51.1],[57.8,51.1],[57.7,50.9],[57.5,50.9],[57.2,51.1],[56.7,51.1],[56.7,51],[56.5,51.1],
      [55.7,50.5],[54.6,51],[54.5,50.9],[54.6,50.9],[54.7,50.6],[54.5,50.5],[54.4,50.6],[54.5,50.9],[53.9,51.2],[53.7,51.2],[53.4,51.5],[52.5,51.5],[52.3,51.8],[52.1,51.7],[51.9,51.7],[51.7,51.5],[51.6,51.5],
      [51.3,51.5],[51.2,51.5],[51.4,51.6],[50.8,51.8],[50.8,51.6],[50.6,51.6],[50.3,51.3],[49.8,51.1],[49.4,51.1],[49.4,50.8],[48.8,50.6],[48.6,50.6],[48.9,50.1],[48.8,49.9],[48.4,49.8],[48.2,49.9],
      [48,50.2],[47.5,50.4],[47.3,50.3],[47.3,50],[46.9,49.8],[46.8,49.3],[47,49.2],[46.8,48.9],[46.5,48.4],[47.1,48.3],[47.1,47.8],[47.4,47.7],[47.4,47.8],[48.2,47.7],[49,46.8],[48.8,46.7],[48.6,46.8],
      [48.5,46.7],[49.2,46.3],[49.5,45.8],[48.9,44],[48.3,43],[48.8,42.2],[48.75,41.8],[48.6,41.8],[48.4,41.6],[47.7,41.2],[47.3,41.3],[47.1,41.6],[46.7,41.9],[46.6,41.8],[46.4,41.9],[45.6,42.2],[45.7,42.5],
      [45.3,42.5],[45.1,42.7],[44.9,42.8],[44.8,42.6],[44.5,42.8],[43.9,42.6],[43.7,42.6],[43.8,42.7],[43.2,42.9],[42.8,43.2],[41.6,43.2],[40.7,43.5],[40.2,43.6],[40.1,43.6],[40,43.4],[39.6,43.3],[38,44.1],
      [37,44.6],[36.55,45.05],[36.65,45.5],[37.2,46.6],[38,47],[38.22,47.1],[38.2,47.19],[38.3,47.28],[38.2,47.29],[38.19,47.32],[38.26,47.39],[38.29,47.56],[38.35,47.61],[38.56,47.63],[38.66,47.68],
      [38.73,47.68],[38.83,47.85],[39.04,47.86],[39.11,47.83],[39.32,47.85],[39.7,47.81],[39.76,47.83],[39.8,47.96],[39.76,48.01],[39.84,48.04],[39.84,48.12],[39.99,48.27],[39.82,48.31],[39.92,48.38],
      [39.84,48.48],[39.87,48.51],[39.84,48.57],[39.63,48.59],[39.7,48.75],[39.78,48.81],[39.98,48.79],[40.05,48.87],[40.01,48.89],[39.95,48.85],[39.76,48.9],[39.67,48.97],[39.68,49.02],[39.92,49.05],
      [39.95,49.12],[40.14,49.25],[40.16,49.33],[40.03,49.49],[40.13,49.58],[40,49.61],[39.8,49.54],[39.62,49.61],[39.56,49.72],[39.26,49.74],[39.16,49.87],[39.05,49.81],[38.94,49.8],[38.85,49.87],
      [38.69,49.91],[38.66,49.97],[38.5,49.95],[38.36,49.98],[38.3,50.06],[38.17,50.06],[38.17,49.94],[38,49.9],[37.92,50],[37.73,50.08],[37.6,50.2],[37.6,50.29],[37.48,50.34],[37.42,50.43],[37.29,50.42],
      [37.2,50.36],[36.85,50.32],[36.59,50.2],[36.53,50.22],[36.54,50.27],[36.41,50.3],[36.27,50.28],[36.11,50.42],[35.84,50.42],[35.7,50.35],[35.61,50.35],[35.54,50.45],[35.43,50.5],[35.38,50.62],
      [35.47,50.67],[35.34,50.92],[35.28,50.94],[35.28,50.99],[35.36,51.03],[35.14,51.06],[35.08,51.21],[34.95,51.21],[34.67,51.17],[34.61,51.23],[34.37,51.26],[34.28,51.23],[34.19,51.25],[34.31,51.33],
      [34.3,51.37],[34.19,51.39],[34.22,51.51],[34.09,51.67],[34.38,51.71],[34.41,51.78],[34.29,51.87],[34.1,51.95],[34.07,52.16],[33.8,52.35],[33.69,52.36],[33.51,52.29],[33.48,52.36],[33.42,52.34],
      [33.18,52.37],[32.91,52.24],[32.73,52.25],[32.53,52.32],[32.39,52.33],[32.35,52.32],[32.37,52.25],[32.23,52.08],[31.91,52.03],[31.86,52.1],[31.76,52.1],[31.76,52.15],[31.68,52.2],[31.7,52.25],
      [31.57,52.31],[31.61,52.37],[31.55,52.51],[31.56,52.54],[31.63,52.55],[31.48,52.68],[31.57,52.73],[31.56,52.79],[31.25,53.01],[31.36,53.09],[31.42,53.2],[31.74,53.19],[31.8,53.11],[31.93,53.09],
      [32.2,53.1],[32.42,53.2],[32.48,53.27],[32.45,53.3],[32.72,53.33],[32.72,53.44],[32.43,53.56],[32.4,53.64],[32.49,53.68],[32.44,53.71],[32.08,53.81],[31.87,53.78],[31.74,53.79],[31.84,53.96],
      [31.82,54.05],[31.77,54.05],[31.74,54.09],[31.51,54.14],[31.32,54.23],[31.21,54.45],[31.06,54.49],[31.17,54.62],[30.77,54.79],[30.81,54.93],[30.92,54.95],[30.91,55.02],[31.01,55.02],[30.96,55.16],
      [30.79,55.29],[30.92,55.39],[30.88,55.45],[30.91,55.57],[30.85,55.61],[30.74,55.59],[30.69,55.65],[30.6,55.67],[30.59,55.72],[30.48,55.75],[30.47,55.79],[30.2,55.86],[30.11,55.82],[29.91,55.84],
      [29.81,55.77],[29.68,55.77],[29.48,55.68],[29.35,55.77],[29.38,55.88],[29.44,55.91],[29.38,55.95],[29.03,56.02],[28.81,55.93],[28.71,55.96],[28.61,56.09],[28.39,56.09],[28.31,56.04],[28.15,56.14],
      [28.22,56.27],[28.16,56.44],[28.09,56.5],[28.13,56.55],[28.01,56.59],[27.98,56.69],[27.87,56.74],[27.91,56.82],[27.79,56.87],[27.63,56.84],[27.75,57.04],[27.68,57.1],[27.82,57.16],[27.84,57.29],
      [27.51,57.43],[27.53,57.53],[27.35,57.53],[27.33,57.58],[27.38,57.6],[27.39,57.68],[27.51,57.71],[27.52,57.81],[27.8,57.86],[27.66,57.92],[27.63,58.09],[27.5,58.22],[27.49,58.32],[27.55,58.4],
      [27.41,58.75],[27.48,58.88],[27.71,58.99],[27.88,59.28],[27.96,59.31],[28.08,59.31],[28,59.33],[28.18,59.35],[28.2,59.361],[28.21,59.3705],[28.2035,59.374],[28.2085,59.38],[28.2045,59.388],[28.191,59.401],[28.165,59.411],[28.137,59.422],[28.11,59.4455],[28.02,59.48],[28,59.65],[27.6,60],[27.6,60.4],[27.81,60.55],[28.48,60.93],[28.61,60.96],
      [28.8,61.1],[29.2,61.25],[30.65,62.19],[30.93,62.3],[31.24,62.5],[31.57,62.91],[31.26,63.1],[31.2,63.21],[30.82,63.38],[30.46,63.47],[29.98,63.74],[30.2,63.79],[30.55,64.02],[30.56,64.22],[30.03,64.4],
      [30.07,64.47],[29.95,64.57],[30.18,64.64],[30.12,64.77],[29.78,64.8],[29.63,64.91],[29.6,65.03],[29.85,65.12],[29.83,65.21],[29.58,65.24],[29.72,65.33],[29.73,65.49],[29.84,65.56],[29.7,65.63],
      [30,65.68],[30.1,65.66],[30.11,65.71],[29.9,66.11],[29.65,66.29],[29.52,66.49],[29.05,66.91],[29.52,67.3],[29.92,67.51],[30.01,67.69],[29.65,67.82],[29.33,68.07],[28.66,68.2],[28.45,68.53],[28.8,68.84],
      [28.73,68.87],[28.44,68.87],[28.41,68.9],[28.95,69.03],[29.12,69.05],[29.22,69.1],[29.38,69.3],[29.95,69.37],[30.12,69.44],[30.23,69.56],[30.12,69.63],[30.23,69.64],[30.51,69.54],[30.76,69.52],
      [30.9,69.54],[30.93,69.67],[30.84,69.81],[31.3,70.1],[33,70.2],[41,69],[45,69.5],[50,72],[55,77],[70,77.5],[90,82],[110,79.5],[140,77],[180,72],[180,61.5],[172,59.3],[165,54],[163,51],[157,49],
      [150,45.2],[146.6,43.2],[145.9,43.5],[145.55,43.7],[145.35,43.9],[145.5,44.4],[144,45.3],[142.5,45.75],[141.5,45.9],[140.5,46.5],[138,45.5],[135,43.2],[133,42.4],[131,42.1],[130.7,42.3],[130.5,42.5],
      [130.6,42.6],[130.4,42.7],[131.1,42.9],[131.3,43.4],[131.2,43.5],[131.29,44.1],[131.2,44.39],[131.1,44.72],[131,44.8],[131.4,45],[131.9,45.3],[132,45.2],[132.9,45],[133.1,45.1],[133.2,45.5],[133.5,45.6],[133.7,46.1],[133.9,46.3],
      [133.8,46.5],[134.2,47.1],[134.2,47.3],[134.6,47.5],[134.8,47.7],[134.6,48],[134.7,48.3],[134.4,48.4],[133.7,48.3],[133.5,48.1],[133.1,48.1],[132.7,48],[132.5,47.7],[131.3,47.73],[131.1,47.67],[130.93,47.84],[130.7,48.1],[130.8,48.3],
      [130.8,48.5],[130.6,48.5],[130.5,48.6],[130.7,48.9],[130.2,48.9],[129.5,49.4],[129.1,49.3],[128.8,49.5],[128.8,49.6],[128.7,49.6],[127.9,49.6],[127.5,49.8],[127.6,50.2],[127.5,50.247],[127.3,50.3],[127.3,50.8],
      [126.9,51.1],[127,51.3],[126.8,51.3],[126.9,51.4],[126.4,52],[126.6,52.1],[126.3,52.2],[126.4,52.3],[126.2,52.5],[126,52.6],[126.1,52.8],[125.8,52.9],[125.6,52.9],[125.7,53],[125.6,53.1],[125.1,53.2],
      [124.9,53.1],[123.6,53.6],[122.3,53.5],[120.8,53.3],[120,52.8],[120.1,52.6],[120.5,52.6],[120.7,52.5],[120.6,52.3],[120.8,52.1],[120.6,51.9],[120.1,51.7],[119.5,50.7],[119.1,50.4],[119.4,50.3],
      [119.3,50.1],[118.6,50],[117.8,49.52],[117.5,49.616],[117.2,49.65],[116.7,49.8],[116.2,50],[115.7,49.9],[115.4,49.9],[114.8,50.2],[114.3,50.3],[113.6,50],[113.2,49.8],[113.1,49.6],[112.8,49.5],[112.5,49.5],[111.3,49.4],[110.7,49.1],
      [109.3,49.3],[108.5,49.3],[107.9,49.7],[107.9,49.9],[107.2,50],[106.7,50.3],[106.2,50.3],[105.3,50.5],[104.4,50.3],[104.1,50.1],[103.3,50.2],[103.2,50.3],[102.9,50.3],[102.3,50.6],[102.2,51.3],
      [102.1,51.4],[101.4,51.5],[100.5,51.7],[99.9,51.7],[98.9,52.1],[98.7,51.8],[98.3,51.7],[98.2,51.5],[98,51.5],[97.8,51],[98,50.6],[98.3,50.5],[98.3,50.3],[98,50],[97.6,49.9],[97.3,49.7],[97,49.9],
      [96.6,49.9],[96.1,50],[95.9,49.9],[95.8,50],[95.5,49.9],[94.9,50],[94.6,50],[94.4,50.2],[94.3,50.6],[93.1,50.6],[93,50.8],[92.6,50.7],[92.4,50.9],[92.2,50.7],[91.7,50.7],[91.4,50.5],[91,50.4],
      [90.7,50.2],[89.7,49.9],[89.7,49.7],[89.4,49.6],[89.2,49.6],[89.2,49.5],[89,49.5],[88.9,49.5],[88.9,49.4],[88.2,49.5],[88.1,49.3],[87.8,49.2]],
    [[-180,72],[-169.2,67],[-168.98,65.7],[-172,64.1],[-174,63.5],[-180,61.5]],
    [[22.77,54.36],[22.3,54.34],[21.4,54.326],[20.9,54.357],[20.3,54.403],[19.61,54.46],[19.5,54.55],[19.6,54.9],[20.2,55.15],[20.7,55.35],[20.96,55.28],[21.27,55.25],[21.37,55.29],[21.5,55.19],[21.61,55.19],[21.9,55.079],[21.94,55.08],
      [22,55.09],[22.08,55.03],[22.25,55.07],[22.57,55.07],[22.63,54.96],[22.75,54.93],[22.84,54.83],[22.83,54.78],[22.72,54.72],[22.68,54.57],[22.68,54.45]]],
  cells:[
    ['russia_classic',8.4,6.8,2,empire],
    ['russia_stalin',8.4,6.8,2,facing],
    ['russia_khrushchev',8.2,5.5,2,[[250,250,250],[240,232,216],[232,206,178],[244,240,234],[222,184,160],[228,222,212],[238,220,190]],'blank_brick'],
    ['russia_panel',8.4,5.6,2,slab],
    ['russia_logs',8,5.5,2,planks],
    ['russia_stone',8,9,2,[[250,250,250],[242,230,208],[228,218,202],[246,236,216],[214,202,186],[238,218,186],[226,224,218]]],
    ['russia_shops',8,4.4,1],
    ['russia_sheet',5,5,0,tin],
  ],
  old:['russia_classic','russia_stalin','russia_classic','russia_classic','russia_stalin','russia_khrushchev'],
  modern:['russia_panel','russia_khrushchev','russia_panel','russia_panel','russia_khrushchev','russia_stalin'],
  houses:['russia_logs','russia_logs','russia_khrushchev','russia_logs'],
  commerce:['russia_stone','russia_stalin','russia_panel','russia_stone'],
  civic:['russia_stone'],
  rear:'russia_classic',
  low:['russia_logs'],
  brick:'brick_warehouse',
  cores:[[55.7535,37.62,5],[59.9345,30.325,5],[55.7925,49.115,1.5],[56.3245,44.003,1.6],[56.8385,60.605,1.6],[55.03,82.92,1.6],[53.189,50.094,1.6],[51.5315,46.034,1.6],[47.222,39.7185,1.7],[48.7075,44.5165,1.6],[43.585,39.72,.9],[43.1165,131.885,1.4],
    [52.284,104.284,1.7],[56.4845,84.949,1.5],[54.985,73.3735,1.2],[58.01,56.24,1.3],[54.7245,55.943,1.3],[51.6615,39.2,1.3],[45.025,38.97,1.4],[57.6265,39.8935,1.3],[54.193,37.6185,1],[56.1285,40.407,1],[56.4195,40.449,.9,1],[56.31,38.13,.7,1],[57.768,40.927,1],
    [59.2205,39.891,1],[64.539,40.516,1],[68.97,33.075,1.1],[58.5225,31.275,1],[57.817,28.334,.9],[54.7825,32.045,1],[48.476,135.0575,1.2],[56.858,35.9,1],[51.8335,107.584,.9,1],[46.349,48.036,1.2],[60.714,28.7335,.8],[56.01,92.87,1.2],[55.16,61.4025,1.3],[54.71,20.51,1.2]],
  // Moscow's avenues of the 1930s to 1950s before the old streets between
  // them, the palaces of St Petersburg, log houses in the wooden towns.
  quarters:[...[[55.7635,37.606,480],[55.7425,37.545,1100],[55.708,37.586,1000],[55.692,37.545,900],[55.796,37.636,800],[55.806,37.513,900],[55.7275,37.582,700],[55.7705,37.6495,400],[59.868,30.32,1900],[48.7075,44.5165,1500],[56.8385,60.605,900],[55.03,82.92,900],[55.16,61.4025,900]]
      .map(at=>[...at,['russia_stalin','russia_stalin','russia_classic','russia_stalin','russia_stalin']]),
    ...[[55.7455,37.595,950],[55.7555,37.6275,620],[55.7405,37.6255,900],[59.9345,30.32,2600],[55.7925,49.115,900],[57.6265,39.8935,900]].map(at=>[...at,['russia_classic','russia_classic','russia_stone','russia_classic','russia_classic']]),
    ...[[52.279,104.297,650],[56.48,84.963,900],[56.4195,40.449,1000],[59.2205,39.891,700],[51.8335,107.584,600],[56.31,38.13,700],[58.5225,31.275,700]].map(at=>[...at,['russia_logs','russia_logs','russia_classic','russia_logs','russia_logs']])],
  places:[
    // Slopes of the Arsenal's roof within reach of the wall behind it.
    [55.75376,37.61573,2,'palace'],[55.75476,37.61705,1.2,'palace'],[55.75469,37.6172,1.2,'palace'],[55.7526,37.6156,9,'palace'],
    // The walls and towers of the Kremlin, before the palaces inside.
    ...churches('rampart',[
      [55.74849,37.61387,9],[55.75,37.61316,8],[55.75042,37.62273,9],[55.75442,37.61606,9],[55.75134,37.61412,12],[55.75301,37.62043,9],[55.75404,37.61853,9],[55.75203,37.62167,8],[55.75137,37.62207,8],
      [55.75478,37.61715,12],[55.75372,37.61989,8],[55.75185,37.61449,8],[55.74967,37.6208,9],[55.74956,37.62001,10],[55.74954,37.61927,10],[55.74886,37.61553,8],[55.74944,37.61842,9],[55.74932,37.6173,9],
      [55.74914,37.61637,9],[55.74922,37.61272,9],[55.75117,37.62233,10],[55.75514,37.61653,8],[55.74969,37.622,8],[55.74949,37.61893,9],[55.7496,37.62032,7],[55.74869,37.61519,8],[55.75061,37.6136,7],
      [55.75372,37.61558,12],[55.74939,37.61271,6],[55.7536,37.61938,8],[55.75165,37.62195,7],[55.74975,37.62296,9],[55.74971,37.62222,6],[55.74952,37.61966,6],
      [55.7489,37.61253,11],[55.74808,37.6136,9],[55.74973,37.6232,13],[55.75181,37.62185,8],[55.74934,37.61786,11],[55.75317,37.61524,4],[55.75116,37.61403,5],
      [55.74971,37.62272,6],[55.74968,37.62141,6],[55.75211,37.61465,8],[55.74908,37.61259,6],
      [55.74972,37.62247,5],[55.74971,37.62174,5],[55.74903,37.61637,5],[55.74967,37.62116,5],[55.75442,37.61657,5],[55.75235,37.62148,5],[55.75149,37.62202,5], // a wall and its battlements by the river, the middle of long walls
      [55.75224,37.62155,6],[55.75231,37.62148,4],[55.75236,37.63288,8], // the Tsar's Tower beside the Saviour Tower, the wall of Kitay-gorod
    ]),
    [55.7471,37.6428,75,'stone'],[55.7463,37.5843,75,'stone'],[55.7514,37.5657,75,'stone'],[55.774,37.6519,45,'stone'], // Kotelnicheskaya, Foreign Ministry, Hotel Ukraina, Leningradskaya
    [55.759,37.5813,75,'stone'],[55.7697,37.6497,60,'stone'],[55.7502,37.6157,75,'palace'],[55.7534,37.6188,55,'palace'], // Kudrinskaya, Red Gates, Grand Kremlin Palace, Senate
    [55.754,37.6163,90,'palace'],[55.7496,37.6134,45,'palace'],[55.7553,37.6178,50,'brick'],[55.7523,37.6146,14,'rampart'], // Arsenal, Armoury, Historical Museum, Trinity Tower
    [55.7489,37.6125,12,'rampart'],[55.7481,37.6136,12,'rampart'],[55.7506,37.6136,10,'rampart'],[55.7493,37.6179,12,'rampart'], // Borovitskaya, Vodovzvodnaya, Commandant, Secret Tower
    [55.7518,37.6218,10,'rampart'],[55.7497,37.6232,10,'rampart'],[55.7537,37.6199,16,'low'],[55.7499,37.6083,36,'stone'], // Alarm Tower, Beklemishevskaya, Lenin Mausoleum, Pashkov House
    [55.7535,37.6123,45,'stone'],[55.7261,37.5562,35,'stone'],[55.7735,37.6563,90,'brick'],[55.77415,37.65499,12,'brick'],[55.7767,37.6569,60,'stone'], // Manege, Novodevichy, Kazansky Station, Yaroslavsky
    [55.7429,37.5655,60,'stone'],[55.7416,37.6201,45,'brick'],[55.7473,37.6052,40,'stone'],[55.6673,37.6708,20,'stone'], // Kievsky, Tretyakov, Pushkin Museum, Kolomenskoye Ascension
    [55.6155,37.6821,50,'palace'],[59.9341,30.3062,62,'stone'],[59.9405,30.3138,90,'palace'],[59.9386,30.317,130,'palace'], // Tsaritsyno, St Isaac, Winter Palace, General Staff
    [59.9374,30.3086,170,'palace'],[59.9343,30.3246,45,'stone'],[59.9401,30.3288,35,'brick'],[59.9501,30.3165,38,'stone'], // Admiralty, Kazan Cathedral, Spilled Blood, Peter and Paul
    [59.9486,30.3953,60,'stone'],[59.9402,30.3378,50,'palace'],[59.9387,30.3322,65,'palace'],[59.9256,30.2959,48,'stone'], // Smolny, Mikhailovsky Castle, Russian Museum, Mariinsky
    [59.9435,30.3046,30,'stone'],[59.8846,29.9087,75,'palace'],[59.7161,30.3957,110,'palace'],[59.6855,30.4532,60,'palace'], // Exchange, Peterhof, Catherine Palace, Pavlovsk
    [59.857,30.3309,18,'stone'],[59.9871,30.1776,60,'glass'],[55.7984,49.1052,40,'stone'],[55.8004,49.1052,14,'rampart'], // Chesme, Lakhta, Kul Sharif, Kazan Soyembika
    [55.8005,49.112,85,'stone'],[56.8444,60.609,35,'stone'],[56.8383,60.6092,35,'palace'],[55.0302,82.9246,65,'stone'], // Palace of Agriculture, Church on Blood, Sevastyanov House, Novosibirsk Opera
    [48.7094,44.5136,30,'stone'],[56.1292,40.4061,30,'stone'],[56.3103,38.1301,25,'stone'],[56.4164,40.4431,24,'stone'],[56.4161,40.4427,24,'stone'],[56.4167,40.4429,20,'stone'], // Volgograd Alexander, Assumption Vladimir, Trinity Lavra Assumption, Suzdal: bell tower, bishop's chambers, Nativity
    [58.5221,31.2767,25,'stone'],[57.8222,28.329,26,'stone'],[54.7065,20.5121,35,'brick'],[60.7157,28.729,40,'castle'], // Novgorod Sophia, Pskov Trinity, Kaliningrad Cathedral, Vyborg Castle
    ...churches('stone',[
      [59.9165,30.3059,20],[59.9225,30.3001,20],[59.9463,30.2858,28],[59.9551,30.324,20],[59.9221,30.2984,20],[55.7994,49.1133,20],[56.3337,43.9714,33], // St Petersburg, Kazan, Nizhny Novgorod
      [47.2173,39.712,20],[43.1146,131.8871,20],[51.6762,39.2103,30],[45.0205,38.9747,20],[45.0143,38.967,20],[57.6225,39.902,20],[57.6268,39.8944,20],[54.195,37.6198,20], // Rostov, Vladivostok, Voronezh, Krasnodar, Yaroslavl, Tula
      [56.4243,40.447,20],[56.3104,38.1307,20],[57.7636,40.9276,20],[59.2244,39.8824,20],[57.8218,28.3297,20],[48.4729,135.0566,20],[46.3494,48.0331,20],[46.3497,48.0336,20], // Suzdal, Sergiyev Posad, Kostroma, Vologda, Pskov, Khabarovsk, Astrakhan
      [55.1742,61.3991,20],[54.7209,20.5031,20], // Chelyabinsk, Kaliningrad
    ]),
    // Their towers, and towers on their own: 38 m and more needs a place.
    ...churches('stone',[
      [57.60927,39.8347,9],[57.75573,40.94852,9],[59.95172,30.29509,9],[55.72576,37.55745,9],[55.66682,37.56169,9],[55.77795,37.58554,9],[55.7632,37.63895,9],[55.73203,37.65762,9],[51.67607,39.21077,9],
    ]),
    ...churches('stone',[
      [55.7567,37.6405,10],[59.9347,30.3296,10],[55.7965,49.1082,10],[55.7882,49.1195,10],[47.2171,39.7114,10],[56.4786,84.9456,10],[56.1273,40.4094,10],[56.3105,38.1296,10],[59.224,39.8828,10], // Moscow, St Petersburg, Kazan, Rostov, Tomsk, Vladimir, Sergiyev Posad, Vologda
      [56.0095,92.8725,10],[55.7467,37.6418,20],[55.7461,37.6424,20],[55.7506,37.5643,20],[55.7514,37.5636,20],[55.7508,37.5649,20],[55.7516,37.5642,20],[55.7703,37.6494,20],[55.7696,37.6486,20], // Krasnoyarsk, the wings of the Seven Sisters
      [59.9554,30.3238,17],[51.676,39.2106,10], // St Petersburg, Voronezh
    ]),
    ...churches('brick',[
      [54.7064,20.5115,10], // Kaliningrad
    ])],
  // Of these walls of the Kremlin the map draws the battlements only: along the
  // river, in the west, at the Arsenal, on Red Square.
  palaces:[[55.74903,37.61637,6,9],[55.7493,37.61728,6,9],[55.74942,37.61842,6,9],[55.74956,37.61963,6,9],[55.74967,37.62116,6,9],
    [55.75134,37.61412,6,14],[55.75192,37.61449,6,14],[55.75442,37.61657,6,12],[55.75235,37.62148,6,12],[55.75204,37.6217,6,12],[55.75149,37.62202,6,12]],
  age:.22,
  tiled:[.86,.12,.96],
  deck:'roof_gravel',
  pitched:[620,20],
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
  r.brick=r.named[r.brick]||r.brick;
  r.low=r.low?.map(name=>r.named[name]);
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
let lastLat=NaN,lastLon=NaN,last=null,share=0,smallTown=false;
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
  smallTown=false;
  for(const [y,x,km,small] of r.cores) {
    const d=Math.hypot(lat-y,(lon-x)*Math.cos(lat*Math.PI/180))*111.195/km,old=Math.min(.96,1.94-.98*d);
    if(old>share){share=old;smallTown=!!small;}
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
  if(!core(r)||draw(seed,1)/256>=share||/^(ruin|rampart|castle|keep|court|shrine|low|steel|glass)$/.test(placeAt(r,lat,lon,{cx,cz,height})))return height;
  const low=around(r.quarters,lat,lon,{cx,cz},undefined,4)||r.rise;
  if(low)return low[0]+(low[1]-low[0])*(.6*draw(seed,8)/255+(area<140?0:.4));
  // One or two storeys, under a wooden roof mostly one.
  if(r.low?.includes(around(r.quarters,lat,lon,{cx,cz})?.[0]))return 5+draw(seed,8)/100;
  if(smallTown)return (area<140?5:6)+draw(seed,8)/75;
  return area<140?8+draw(seed,8)/51:12+draw(seed,8)/28;
}
// Weathered stone of a town wall.
export const rampart=[[196,184,160],[186,174,152],[204,192,168]];
/** The shape of a town wall, which the map does not name: a plan too thin for
 * a house. A building with a courtyard or a colour of its own is no wall, and
 * a high thin plan is the edge of a tower. `footprints` also asks that it
 * stands free, because many a strip like this is the front of a house.
 * joined: for a piece that touches a wall, which may be shorter or wider. */
export function wallShape({area,perimeter=0,height,base=0,rings,tags},joined=false) {
  const length=perimeter/2,width=area/length;
  return !base&&height<=14&&length>=(joined?20:35)&&!tags?.colour&&!(rings?.length>1)&&
    width<(joined||length>=300?4.6:length>=100?4:length>=45?2.6:2);
}
// Wall and roof of each kind of place. 'civic', 'brick', 'house' and 'roof'
// are the region's own, the house in its lightest colour.
const finishes={
  stone:['civic','roof_membrane'],brick:['brick','roof_membrane'],palace:['civic','roof'],court:['court','courtRoof'],shrine:['shrine','shrineRoof'],
  low:['civic','roof_membrane'],arch:['blank_stucco','roof_membrane'],ruin:['blank_brick','roof_gravel'],rampart:['blank_brick','roof_gravel'],castle:['blank_stucco','roof_gravel'],keep:['house','roof'],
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
  if(height>10&&r.low?.includes(wall))wall=r.rear;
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
