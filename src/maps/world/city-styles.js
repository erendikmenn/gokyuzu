import { towerFinish } from './city-facade-palette.js';
import { fallbacks,noFactory,regionalLayer,regionalPlace,regionAt,regionalStyle,regionalTint,deckTint,regionalTower,rampart } from './city-regions.js';

// The same cell order, physical repeat lengths and storey counts as the
// SF packs at all resolutions. A small table lets the paint worker build
// UVs while the main renderer is still fetching the texture arrays.
export const cells = [
  ['glass_blue',6,8,2],
  ['glass_dark',6,8,2],
  ['glass_green',6,7.6,2],
  ['office_stone',6,7.6,2],
  ['office_concrete',6,7.6,2],
  ['office_granite',6,7.6,2],
  ['apartment_stucco',7.6,6.2,2],
  ['apartment_brick',7.6,6.2,2],
  ['modern_midrise',8,6.4,2],
  ['highrise_res',8,6.2,2],
  ['victorian',7.6,7,2],
  ['edwardian',7.6,6.8,2],
  ['sunset_house',7.6,3.4,1],
  ['house_siding',8,3,1],
  ['brick_warehouse',8,9,2],
  ['industrial_metal',8,8,0],
  ['industrial_concrete',9,8,0],
  ['parking',8,6,2],
  ['civic_stone',8,9,2],
  ['blank_stucco',8,6,0],
  ['blank_brick',8,6,0],
  ['hvac',4,3,0],
  ['gf_storefront',8,4.5,1],
  ['gf_lobby',6,5,1],
  ['gf_garage',7.6,3,1],
  ['gf_victorian',7.6,3.2,1],
  ['gf_warehouse',9,4.5,1],
  ['roof_gravel',12,12,0],
  ['roof_membrane',16,16,0],
  ['roof_tar',12,12,0],
  ['roof_shingle',8,8,0],
  ['roof_tile',6,6,0],
  ['roof_metal',8,8,0],
  ['roof_concrete',12,12,0],
  ['rear_stucco',7.6,6,2],
  ['piers_light',6,8,2],
  ['grid_precast',6,7.6,2],
  ['ribbon_light',6,7.6,2],
  ['glass_sky',6,8,2],
  ['glass_res',8,6.2,2],
  ['deco_stone',6,7.4,2],
  ['pier_shed',9,9,0],
].map(([name,width,height,floors],index)=>({name,width,height,floors,index}));
export const named=Object.fromEntries(cells.map(c=>[c.name,c]));
// Reports which cover several countries name a regional layer after the
// shared cell it stands in for.
export const layerName=i=>i<regionalLayer?cells[i].name:fallbacks[i-regionalLayer];
const choices=(...names)=>names.map(name=>named[name]);
const office=choices('glass_blue','glass_blue','glass_dark','glass_green','office_stone','office_concrete',
                     'office_granite','glass_sky','piers_light','grid_precast','ribbon_light');
const flats=choices('highrise_res','highrise_res','glass_res','modern_midrise','apartment_stucco');
const low=choices('apartment_stucco','apartment_stucco','apartment_brick','modern_midrise','rear_stucco');
const small=choices('house_siding','sunset_house','apartment_stucco','house_siding');
const masonry=choices('edwardian','victorian','apartment_brick','apartment_stucco');
const courtyard=choices('apartment_stucco','rear_stucco','apartment_stucco','modern_midrise');
const terrace=choices('roof_gravel','roof_membrane','roof_gravel','roof_membrane','roof_gravel');
const limestone=[[254,248,229],[228,209,173],[239,225,201],[210,191,162],[209,179,147],[252,241,213]];
const factory=choices('brick_warehouse','industrial_metal','industrial_concrete','pier_shed');
const special=/^(tower|chimney|silo|tank|water_tower|mast|roof|spire|dome|bridge|construction|ruins|monument|castle|church|cathedral|mosque|temple|synagogue|stadium|arena)$/;
// city_prep.py, flat roofs. The concrete layer has painted parking
// stripes. Reserve its use for garages and the occasional commercial deck.
const deck=choices('roof_gravel','roof_gravel','roof_gravel','roof_gravel','roof_tar','roof_tar',
  'roof_tar','roof_membrane','roof_membrane','roof_membrane');
const officeDeck=choices('roof_membrane','roof_membrane','roof_membrane','roof_gravel','roof_gravel',
  'roof_gravel','roof_gravel','roof_concrete','roof_concrete');
const warehouseDeck=choices('roof_metal','roof_metal','roof_metal','roof_membrane','roof_membrane',
  'roof_membrane','roof_membrane','roof_gravel','roof_gravel');
const industrialPaint=[[255,255,255],[217,217,217],[191,209,224],[230,217,199],[178,178,184]];
const roofMaterials=new Map([
  ['tiles',named.roof_tile],['roof_tiles',named.roof_tile],['metal',named.roof_metal],
  ['metal_sheet',named.roof_metal],['zinc',named.roof_metal],['shingle',named.roof_shingle],
  ['shingles',named.roof_shingle],['gravel',named.roof_gravel],['tar_paper',named.roof_tar],
  ['membrane',named.roof_membrane],['asphalt',named.roof_tar],
]);
const white=[255,255,255], plaster=[white,[250,242,224],[242,235,219],[235,235,235],[250,240,204],[245,230,224],[224,219,209]];
const house=[white,[217,219,219],[237,224,199],[199,217,235],[250,235,179],[194,209,184],[213,183,165]];
const neutral=[white,[242,242,240],[235,237,242],[247,242,235],[230,230,230]];
const asphalt=[[107,107,110],[84,84,89],[133,117,102],[153,153,153],[102,112,107]];
const tile=[white,[235,217,204],[255,230,199],[217,184,168]];
const concrete=[white,[230,230,230],[204,204,204],[255,245,230],[217,222,230],[184,184,184],[242,230,209]];
const pick=(values,key)=>values[key%values.length];

// A low-rise fallback for the arid belt, shared with plot planting and
// missing houses. Reported building heights and roof tags take priority.
export const dryBelt=(lat,lon)=>lat>=16 && lat<=34 && lon>-17 && lon<60;

// Stable across the order of the merged features and across day/night.
// World coordinates distinguish two different cells with the same local plan.
export function featureSeed(x,y) {
  let h=Math.imul(x|0,0x85ebca6b)^Math.imul(y|0,0xc2b2ae35);
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return (h^(h>>>16))>>>0;
}

// A measured render height is the top of the *whole* structure, including
// the roof. Fall back to levels and then the floor-area rules from city_prep.
export function dimensions(tags,area,key,zone) {
  const base=Math.max(0,Number(tags.render_min_height)||Number(tags.min_height)||3*Number(tags['building:min_level'])||0);
  const value=tags['building:levels'];
  const levels=typeof value==='string'&&/^,?\d+(,\d+)+$/.test(value)
    ? value.split(',').reduce((n,v)=>Math.max(n,Number(v)),0) : Number(value);
  const raw=tags.height;
  const metres=typeof raw==='string'&&/^\d+,\d+$/.test(raw)?Number(raw.replace(',','.')):Number(raw);
  let height=Number(tags.render_height)||metres||3*levels;
  if (!(height>0)) {
    const r=(key&65535)/65536;
    height=base+(zone==='industrial' ? (area>300?6.5+5*r:4+2*r)
      : area<45 ? 2.8+r : area<330 ? (r<.5 ? 3.4+.6*r : 5.8+.8*r)
      : area<1200 ? 6+5*r : 7+5*r);
  }
  height=Math.min(1000,height);
  return Number.isFinite(height)&&height>base+.1 ? {height,base} : null;
}

// World tiles do not include San Francisco's neighbourhood names or LiDAR
// labels. Use their own land-use polygons, footprint area and building tags.
// Archives keep only shared cells (sets=false). Countries are dressed when
// the archive is read, so a new set does not need a new archive.
export function styleFor({area,height,base,key,zone,tags,cx,cz,freeWall},lat,lon,sets=true) {
  const kind=tags.building&&tags.building!=='yes'?tags.building:zone;
  const industrial=/^(industrial|warehouse|hangar|railway|port|service|manufacture|storage_tank)$/.test(kind);
  const commercial=/^(commercial|office|hotel|retail|supermarket|mixed_use)$/.test(kind);
  const civic=/^(school|hospital|university|college|library|church|public|civic|government)$/.test(kind);
  const brick=lat>44&&lat<61&&lon>-11&&lon<32;
  const clay=lat>30&&lat<46&&lon>-11&&lon<45 || lat<13&&lat>-36&&lon>-81&&lon<-35;
  const shape=tags['roof:shape'];
  let wall,ground,roof,tower,paint=plaster;
  const country=sets?regionAt(lat,lon):null,region=height<38?country:null;
  const place=regionalPlace(country,{cx,cz,height},lat,lon);
  if(place) {
    wall=named[place.wall]||place.wall;roof=named[place.roof]||place.roof;
    // The same top 8 bits as in the far layer.
    if(place.tints)paint=[place.tints[(key>>>24)%place.tints.length]];
  } else if(freeWall) {
    wall=named.roof_gravel;roof=named.roof_gravel;paint=[rampart[(key>>>24)%rampart.length]];
  } else if(area<30&&height<4||/^(garage|shed|carport|hut)$/.test(kind)) {
    wall=named.blank_stucco;
  } else if(kind==='parking'||tags.amenity==='parking') {
    wall=named.parking;roof=named.roof_concrete;paint=neutral;
  } else if(height>=38) {
    wall=pick(kind==='residential'||kind==='apartments'||(!commercial&&key%4===0)?flats:office,key>>>5);
    ground=named.gf_lobby;paint=neutral;
    if(!industrial&&!special.test(kind)&&!special.test(tags['building:part'])) {
      tower=towerFinish(tags,kind,height,key,wall.name);
      const own=!tower.painted&&!tower.material&&regionalTower(country,named[tower.wall],key>>>24);
      if(own)Object.assign(tower,own);
      wall=named[tower.wall]||tower.wall;
    }
  } else if(industrial||(!civic&&area>1700&&height<=12&&!noFactory(region))) {
    wall=pick(factory,key>>>3);ground=named.gf_warehouse;roof=pick(warehouseDeck,key>>>11);paint=neutral;
  } else if(region) {
    // The archive tells a shop or an office by its stone or its glass alone,
    // and took every wide low one for a hall.
    ({wall,ground,roof}=regionalStyle(region,{area,height,key,cx,cz},{civic,commercial:commercial&&(height>23||key%3===0)&&!(area>1700&&height<=12)}));
    if(shape==='flat')roof=undefined;
  } else if(civic) {
    wall=named.civic_stone;
  } else if(commercial) {
    wall=height>23 ? pick(office,key>>>5) : key%3===0 ? named.deco_stone : named.modern_midrise;
    ground=named.gf_storefront;paint=neutral;
  } else if(area<660&&height<17&&dryBelt(lat,lon)&&(!shape||shape==='flat')&&
            (kind===''||kind==='residential'||kind==='house'||kind==='apartments')) {
    wall=pick(courtyard,key>>>4);paint=limestone;
    roof=pick(terrace,key>>>11);
  } else if(area<380&&height<13.5) {
    wall=pick(brick?masonry:small,key>>>4);paint=house;
    ground=wall===named.victorian||wall===named.edwardian ? named.gf_victorian : named.gf_garage;
    if(shape!=='flat')roof=(key>>>8)%10<(clay?8:2) ? named.roof_tile : named.roof_shingle;
  } else {
    wall=pick(low,key>>>3);ground=named.gf_storefront;
  }
  roof=roofMaterials.get(tags['roof:material'])||roof||pick(height>=30||commercial?officeDeck:deck,key>>>11);
  if(region&&!place&&roof===named.roof_tile)roof=region.roof;
  if(!place&&!tags['roof:material']&&region?.deck&&roof===named.roof_tar)roof=named[region.deck];
  // A country with a set of its own has parking bays on its car parks only.
  // No roof:material names this cell, so that nothing stated is lost.
  if(country&&roof===named.roof_concrete&&wall!==named.parking)roof=named[country.deck||'roof_gravel'];
  const painted=!place&&!freeWall&&!tags['roof:material']&&deckTint(region,roof,key>>>24);
  if(painted)roof=named[region.deck];
  const [most,highest]=region?.pitched||[450,16];
  // SF's non-LiDAR branch selects a hip or gable on compact homes.
  // A source shape and a measured roof rise take priority over inference.
  const stated=shape==='gabled'||shape==='hipped'||shape==='pyramidal';
  const pitched=!base && height>=2.8 && height<=highest && area>=25 &&
    (stated?area<=700:!shape&&area<=most&&(roof===named.roof_tile||roof===named.roof_shingle||roof.regional));
  const gable=pitched&&(shape==='gabled'||!shape&&!!(key&128));
  const rise=pitched?Number(tags['roof:height']):0;
  const side=wall===named.roof_gravel?wall:wall.regional?named[wall.side]:wall===named.blank_brick||wall===named.apartment_brick||wall===named.brick_warehouse||wall===named.civic_stone
    ?named.blank_brick:named.blank_stucco;
  const rear=tower?null:wall.regional?(!place&&region.old.includes(wall)&&wall!==region.rear?region.rear:null):wall===named.sunset_house||wall===named.apartment_stucco||wall===named.edwardian
    ?named.rear_stucco:wall===named.victorian?named.house_siding:null;
  const style={wall,side,rear,ground,roof,pitched,gable,pyramid:shape==='pyramidal',
    rise:rise>0&&rise<=7?rise:0,tint:tower?.tint||(wall.regional?regionalTint(wall,key>>>24):pick(paint,key>>>13)),
    roofTint:painted||(roof.regional?regionalTint(roof,key>>>24):pick(roof===named.roof_tile?tile:roof===named.roof_shingle?asphalt:
      paint===limestone&&(roof===named.roof_membrane||roof===named.roof_gravel)?limestone:
      roof===named.roof_metal?industrialPaint:concrete,key>>>17))};
  if(freeWall)style.rampart=true;
  if(freeWall&&!place)style.roofTint=style.tint;
  if(tower)style.tower=tower;
  return style;
}

// Port of tools/geo/city_mesh.py wall_u and wall_v. Narrow edges retain
// their true width and windows end at whole storeys instead of being cut.
// Half a repeat of a regional front is complete in itself: a house with one
// or two windows. Only narrower walls stay blank.
export const tooNarrow=(cell,length)=>length<(cell.slim?.13:cell.regional&&cell.floors&&!cell.whole?.27:.55)*cell.width;
export const repeats=(cell,length)=>length<.55*cell.width ? tooNarrow(cell,length)||!cell.regional?length/cell.width:length<.27*cell.width?.25:.5 : Math.max(1,Math.round(length/cell.width));
export const storeys=(cell,height)=>cell.floors>0 ? Math.min(cell.low?cell.floors:Infinity,Math.max(1,Math.round(height*cell.floors/cell.height)))/cell.floors : height/cell.height;
