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
  if(!core(r)||draw(seed,1)/256>=share||/^(ruin|castle|low|steel|glass)$/.test(placeAt(r,lat,lon,{cx,cz,height})))return height;
  return area<140?8+draw(seed,8)/51:12+draw(seed,8)/28;
}
// Weathered stone of a town wall.
export const rampart=[[196,184,160],[186,174,152],[204,192,168]];
/** A town wall. The map does not name it, so the plan must be too thin for a
 * house. Terraces and platform roofs are 3 to 5 m wide too, but shorter. A
 * building with a courtyard or a colour of its own is no wall, and a high
 * thin plan is the edge of a tower. */
export function cityWall({area,perimeter=0,height,base=0,rings,tags}) {
  const length=perimeter/2,width=area/length;
  return !base&&height<=14&&length>=35&&!tags?.colour&&(length>=300||!(rings?.length>1))&&
    width<(length>=300?4.6:length>=150?4:length>=45?2.6:2);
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
  const tiled=!old&&height>22?0:r.tiled[house?2:old?0:1];
  return {wall,
    ground:civic||house&&key%4||r.quiet&&around(r.quiet,lastLat,lastLon,{cx,cz})?undefined:r.ground,
    roof:draw(seed,6)/256<tiled?r.roof:undefined};
}

/** The far layer stores only cells of the base atlas. Give its ordinary
 * walls and roofs the same set as the buildings that replace them. */
const plain=/^(apartment_|house_siding|sunset_house|victorian|edwardian|rear_stucco|modern_midrise)/;
const office=/^(glass_|office_|piers_light|grid_precast|ribbon_light)/;
const factory=/^(brick_warehouse|industrial_|pier_shed)/;
const deck=/^roof_(gravel|tar|membrane|shingle|tile)$/;
export function regionalSkyline(style,lat,lon,{area,height,seed,cx,cz,wall},named) {
  const r=regionAt(lat,lon),place=regionalPlace(r,{cx,cz,height},lat,lon);
  if(place) {
    style.wall=style.side=named[place.wall]||place.wall;style.roof=named[place.roof]||place.roof;
    if(style.wall.regional)style.tint=regionalTint(style.wall,seed);
    if(style.roof.regional)style.roofTint=regionalTint(style.roof,seed);
    return style;
  }
  if(wall) {
    style.wall=style.side=named.blank_stucco;style.roof=named.roof_gravel;style.tint=style.roofTint=rampart[seed%rampart.length];
    style.rampart=true;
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
