// Country building sets: who gets one, what a building looks like there,
// and that the set of only one country is copied, whole or not at all.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {extrudeCity} from '../src/maps/world/city-extrusion.js';
import {footprints} from '../src/maps/world/city-footprints.js';
import {cityZones} from '../src/maps/world/city-zones.js';
import {cells,named,repeats,styleFor,tooNarrow,layerName} from '../src/maps/world/city-styles.js';
import {regions,regionAt,leftRegion,regionalHeight,regionalLayer,fallbacks,regionalSkyline,regionalStyle,regionalPlace} from '../src/maps/world/city-regions.js';
import {spareLayers,sheetLayers,regionalFolder,fillRegion} from '../src/maps/world/city-regional.js';
import {cityMaterials} from '../src/maps/world/city-materials.js';

assert.equal(regionalLayer,cells.length,'regional cells follow the shared atlas');
assert.equal(spareLayers.length,8);
assert.ok(spareLayers.every((i,n)=>cells[i].name===fallbacks[n]));
assert.equal(new Set(regions.map(r=>r.id)).size,regions.length);

function webp(path) {
  const b=readFileSync(path);
  assert.equal(b.toString('latin1',0,4)+b.toString('latin1',8,16),'RIFFWEBPVP8 ',path);
  return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
}
for(const r of regions) {
  assert.equal(r.cells.length,8,r.id);
  for(const [i,c] of r.cells.entries()) {
    assert.equal(c.index,cells.length+i);
    assert.ok(named[c.side],c.name+' has a windowless side');
    // The stand-in shows for a moment with the same coordinates.
    const f=named[fallbacks[i]];
    assert.ok(Math.abs(c.width/f.width-1)<.3&&Math.abs(c.height/f.height-1)<.35,c.name+' repeats like '+f.name);
    assert.equal(c.floors,f.floors,c.name);
    // Pure white on layer 43 is the flag of a native map.
    for(const t of c.tints)assert.ok(t.length===3&&t.every(v=>Number.isInteger(v)&&v>=0&&v<=250),c.name);
  }
  for(const use of ['old','modern','houses','commerce','civic'])
    assert.ok(r[use].length&&r[use].every(c=>c&&c.index<cells.length+6),r.id+' '+use);
  assert.ok(r.age>=0&&r.age<=1&&r.rear?.index>=cells.length&&r.pitched.every(v=>v>0),r.id+' complete');
  let bytes=0;
  for(const cell of [512,256,128])for(const k of ['albedo','mat','nrm']) {
    const path=new URL('../'+regionalFolder(r.id,cell)+k+'.webp',import.meta.url);
    assert.ok(existsSync(path),path.pathname);
    assert.deepEqual(webp(path),[cell*4,cell*2]);
    if(cell===512)bytes+=statSync(path).size;
  }
  assert.ok(bytes<1.2e6,r.id+' is a small download: '+bytes);
}

// Where the sets apply. Rough outlines, but the neighbours' cities stay out.
const italy=regions.find(r=>r.id==='italy');
const at=(lat,lon)=>regionAt(lat,lon)?.id;
for(const [name,lat,lon] of [['Roma',41.9,12.48],['Milano',45.46,9.19],['Napoli',40.85,14.26],['Palermo',38.12,13.36],
  ['Cagliari',39.22,9.12],['Venezia',45.44,12.33],['Torino',45.07,7.69],['Bari',41.12,16.87],['Trieste',45.65,13.77],['Bolzano',46.5,11.35],['Reggio',38.11,15.65],['Catania',37.5,15.09],['Lecce',40.35,18.17],['Genova',44.41,8.93],
  ['Ventimiglia',43.79,7.61],['Sanremo',43.82,7.78],['Imperia',43.88,8.03],['Savona',44.31,8.48],['Cuneo',44.39,7.54],['Bardonecchia',45.08,6.7],['Aosta',45.74,7.32],['Como',45.805,9.085],
  ['La Maddalena',41.21,9.41],['Ponza',40.9,12.97],['Ustica',38.71,13.19],['Lipari',38.47,14.95],['Pantelleria',36.83,11.95],['Lampedusa',35.5,12.61]])
  assert.equal(at(lat,lon),'italy',name);
for(const [name,lat,lon] of [['Nice',43.7,7.26],['Ajaccio',41.93,8.74],['Zürich',47.37,8.54],['Ljubljana',46.05,14.5],['Innsbruck',47.27,11.4],
  ['Genève',46.2,6.14],['Tunis',36.8,10.18],['Valletta',35.9,14.51],['Split',43.51,16.44],['Tiranë',41.33,19.82],['Pula',44.87,13.85],
  ['Menton',43.775,7.5],['Monaco',43.74,7.42],['Briançon',44.9,6.64],['Bonifacio',41.39,9.16],['Chiasso',45.835,9.025],['Mendrisio',45.87,8.98],['Lugano',46.005,8.95],['St. Moritz',46.5,9.84],['Poschiavo',46.32,10.06],['İstanbul',41.01,28.97]])
  assert.notEqual(at(lat,lon),'italy',name);

for(const [name,lat,lon] of [['Paris',48.86,2.35],['Lille',50.63,3.06],['Dunkerque',51.03,2.37],['Calais',50.95,1.86],['Strasbourg',48.58,7.75],['Mulhouse',47.75,7.34],['Neuf-Brisach',48.018,7.528],['Marckolsheim',48.165,7.545],['Metz',49.12,6.18],['Brest',48.39,-4.49],
  ['Quimper',47.99,-4.1],['Cherbourg',49.64,-1.62],['Rennes',48.11,-1.68],['Nantes',47.22,-1.55],['Dijon',47.32,5.04],['Besançon',47.24,6.02],['Le Havre',49.49,.11],['Reims',49.25,4.03],['Poitiers',46.58,.34],['Forbach',49.19,6.9],['Saint-Louis',47.59,7.56],['Auderville',49.715,-1.935],['Longwy',49.52,5.76],['Delle',47.51,6.99]])
  assert.equal(at(lat,lon),'france',name);
for(const [name,lat,lon] of [['London',51.51,-.12],['Dover',51.13,1.31],['Brighton',50.82,-.14],['Plymouth',50.37,-4.14],['Penzance',50.12,-5.54],['Cardiff',51.48,-3.18],['Holyhead',53.31,-4.63],['Liverpool',53.41,-2.99],['Hull',53.74,-.34],
  ['Norwich',52.63,1.3],['Great Yarmouth',52.61,1.73],['Newcastle',54.97,-1.61],['Edinburgh',55.95,-3.19],['Glasgow',55.86,-4.25],['Aberdeen',57.15,-2.09],['Inverness',57.48,-4.22],['Stornoway',58.21,-6.39],['Kirkwall',58.98,-2.96],['Lerwick',60.15,-1.14],
  ['Belfast',54.6,-5.93],['Derry',55,-7.32],['Enniskillen',54.34,-7.64],['Newry',54.18,-6.34],['Armagh',54.35,-6.65],['Strabane',54.827,-7.465],['Aughnacloy',54.41,-6.97],['Newtownbutler',54.18,-7.36],['Belleek',54.48,-8.09],
  ['Castlederg',54.71,-7.59],['Crossmaglen',54.077,-6.61],['Warrenpoint',54.1,-6.25],['Kilkeel',54.06,-6]])
  assert.equal(at(lat,lon),'uk',name);
// The clay roofs of the south are no part of the northern French set.
for(const [name,lat,lon] of [['Bruxelles',50.85,4.35],['Tournai',50.605,3.39],['Brugge',51.21,3.22],['Luxembourg',49.61,6.13],['Saarbrücken',49.235,7],['Freiburg',47.99,7.85],['Karlsruhe',49.01,8.4],['Breisach',48.03,7.585],['Neuenburg am Rhein',47.815,7.565],['Basel',47.555,7.59],['Lausanne',46.52,6.63],['Genève',46.2,6.14],
  ['Neuchâtel',46.99,6.93],['Saint Helier',49.19,-2.1],['Marseille',43.3,5.37],['Nice',43.7,7.26],['Bordeaux',44.84,-.58],['Toulouse',43.6,1.44],['Lyon',45.76,4.84],
  ['Dublin',53.35,-6.26],['Dundalk',54.0,-6.4],['Letterkenny',54.95,-7.73],['Sligo',54.27,-8.47],['Monaghan',54.25,-6.97],['Emyvale',54.34,-6.96],['Clones',54.18,-7.23],['Castleblayney',54.12,-6.74],
  ['Lifford',54.835,-7.48],['Pettigo',54.55,-7.83],['Muff',55.07,-7.27],['Moville',55.19,-7.04],['Ballybay',54.13,-6.9],['Porrentruy',47.415,7.075],['Esch-sur-Alzette',49.495,5.98],['Dudelange',49.48,6.09],['Amsterdam',52.37,4.9],['Bergen',60.39,5.32]])
  assert.equal(at(lat,lon),undefined,name);

for(const [id,list] of [
  ['barcelona',[['Barcelona',41.39,2.165],['Badalona',41.45,2.247],["L'Hospitalet",41.36,2.1],['Sabadell',41.548,2.107],['El Prat',41.325,2.095]]],
  ['spain',[['Madrid',40.42,-3.7],['Sevilla',37.39,-5.99],['Valencia',39.47,-.376],['Bilbao',43.26,-2.93],['A Coruña',43.37,-8.4],['Vigo',42.23,-8.72],['Tui',42.055,-8.63],['Verín',41.94,-7.44],['Zamora',41.5,-5.75],['Ciudad Rodrigo',40.6,-6.53],
    ['Badajoz',38.88,-6.97],['Ayamonte',37.215,-7.4],['Huelva',37.26,-6.95],['Cádiz',36.53,-6.29],['Tarifa',36.02,-5.6],['Algeciras',36.13,-5.45],['La Línea',36.175,-5.345],['Málaga',36.72,-4.42],['Almería',36.84,-2.46],['Cartagena',37.6,-.98],
    ['Alicante',38.34,-.48],['Dénia',38.84,.11],['Tarragona',41.12,1.25],['Girona',41.98,2.82],['Cadaqués',42.29,3.28],['Portbou',42.425,3.155],['Puigcerdà',42.43,1.925],["La Seu d'Urgell",42.357,1.46],['Vielha',42.7,.795],['Jaca',42.57,-.55],['Pamplona',42.82,-1.64],
    ['Irun',43.335,-1.79],['San Sebastián',43.32,-1.98],['Palma',39.57,2.65],['Maó',39.89,4.26],['Eivissa',38.91,1.43],['Las Palmas',28.12,-15.43],['Santa Cruz',28.47,-16.25],['Arrecife',28.96,-13.55],['Ceuta',35.89,-5.31],['Melilla',35.29,-2.94]]],
  ['aegean',[['Fira',36.417,25.432],['Mykonos',37.446,25.328],['Naxos',37.105,25.376],['Paros',37.085,25.15],['Ermoupoli',37.444,24.942],['Milos',36.745,24.43],['Andros',37.84,24.94],['Kea',37.64,24.34],['Amorgos',36.83,25.9],['Astypalea',36.545,26.355]]],
  ['greece',[['Athina',37.98,23.73],['Pireas',37.945,23.645],['Thessaloniki',40.63,22.94],['Patra',38.25,21.73],['Kerkyra',39.62,19.92],['Kassiopi',39.785,19.92],['Igoumenitsa',39.5,20.265],['Ioannina',39.665,20.85],['Florina',40.78,21.41],['Kilkis',40.99,22.87],['Serres',41.09,23.55],
    ['Xanthi',41.14,24.88],['Komotini',41.12,25.4],['Alexandroupoli',40.85,25.87],['Orestiada',41.5,26.53],['Didymoteicho',41.35,26.5],['Samothraki',40.47,25.52],['Myrina',39.875,25.06],['Mytilini',39.105,26.555],['Molyvos',39.37,26.17],['Chios',38.37,26.135],
    ['Vathy',37.755,26.975],['Pythagoreio',37.69,26.94],['Patmos',37.32,26.545],['Kos',36.893,27.288],['Rodos',36.44,28.225],['Symi',36.615,27.837],['Kastellorizo',36.148,29.59],['Karpathos',35.51,27.21],['Irakleio',35.34,25.13],['Chania',35.515,24.02],
    ['Kythira',36.15,23],['Kalamata',37.04,22.11],['Zakynthos',37.79,20.9],['Argostoli',38.175,20.49],['Karystos',38.015,24.42],['Hydra',37.35,23.465],['Lavrio',37.71,24.055]]]])
  for(const [name,lat,lon] of list)assert.equal(at(lat,lon),id,name);
for(const [name,lat,lon] of [['Lisboa',38.72,-9.14],['Porto',41.15,-8.61],['Valença',42.025,-8.645],['Chaves',41.74,-7.47],['Bragança',41.81,-6.76],['Miranda do Douro',41.495,-6.275],['Guarda',40.54,-7.27],['Castelo Branco',39.82,-7.49],['Elvas',38.88,-7.165],
  ['Vila Real de Santo António',37.19,-7.425],['Andorra la Vella',42.507,1.52],['Hendaye',43.36,-1.77],['Biarritz',43.48,-1.56],['Perpignan',42.7,2.9],['Cerbère',42.442,3.165],['Le Perthus',42.465,2.865],['Gibraltar',36.135,-5.35],['Tanger',35.77,-5.8],['Tétouan',35.57,-5.37],['Nador',35.17,-2.93],
  ['Çeşme',38.323,26.305],['Kuşadası',37.86,27.26],['Bodrum',37.035,27.43],['Turgutreis',37.005,27.26],['Datça',36.725,27.685],['Marmaris',36.85,28.27],['Kaş',36.2,29.64],['Ayvalık',39.32,26.69],['Dikili',39.07,26.89],['Karaburun',38.64,26.51],['Didim',37.37,27.27],
  ['İzmir',38.42,27.14],['Bozcaada',39.835,26.07],['Gökçeada',40.2,25.9],['Edirne',41.677,26.56],['İpsala',40.92,26.38],['Uzunköprü',41.27,26.69],['Svilengrad',41.77,26.2],['Zlatograd',41.38,25.1],['Kulata',41.39,23.365],['Gevgelija',41.14,22.505],['Bitola',41.03,21.335],
  ['Sarandë',39.875,20.005],['Ksamil',39.77,20.005],['Gjirokastër',40.075,20.14],['Lefkoşa',35.18,33.36]])
  assert.equal(at(lat,lon),undefined,name);

// The peninsula: the line between the two sets, and the shores across.
for(const [id,list] of [
  ['gulf',[['Dubai',25.2,55.27],['Palm Jumeirah',25.13,55.117],['Sharjah',25.36,55.39],['Ras Al Khaimah',25.79,55.94],['Fujairah',25.12,56.33],['Khasab',26.18,56.25],['Abu Dhabi',24.47,54.36],['Al Ain',24.2,55.75],['Buraimi',24.25,55.79],['Liwa',23.13,53.77],
    ['Doha',25.29,51.53],['Dukhan',25.43,50.78],['Al Wakrah',25.17,51.6],['Manama',26.23,50.585],['Kuwait',29.37,47.98],['Al Jahra',29.34,47.66],['Muscat',23.6,58.55],['Sur',22.57,59.53],['Nizwa',22.93,57.53],['Salalah',17.02,54.09]]],
  ['arabia',[['Riyadh',24.69,46.69],['Mecca',21.42,39.83],['Medina',24.47,39.61],['Jeddah',21.49,39.19],['Dammam',26.43,50.1],['Al Khobar',26.28,50.21],['Hofuf',25.38,49.59],['Jubail',27,49.66],['Khafji',28.43,48.49],['Hafar Al-Batin',28.43,45.97],['Arar',30.98,41.02],
    ['Tabuk',28.38,36.57],['Haql',29.28,34.945],['Yanbu',24.09,38.06],['Al Wajh',26.23,36.47],['Abha',18.22,42.5],['Jizan',16.89,42.55],['Najran',17.49,44.13],["Sana'a",15.355,44.21],['Aden',12.79,45.03],['Hodeidah',14.8,42.95],['Mukalla',14.54,49.13]]]])
  for(const [name,lat,lon] of list)assert.equal(at(lat,lon),id,name);
for(const [name,lat,lon] of [['Aqaba',29.53,35],['Eilat',29.56,34.95],['Nuweiba',29.03,34.66],['Dahab',28.5,34.52],['Sharm El Sheikh',27.91,34.33],['Hurghada',27.26,33.81],["Ma'an",30.19,35.73],['Basra',30.51,47.78],['Umm Qasr',30.036,47.92],['Abadan',30.34,48.3],['Bushehr',28.97,50.84],
  ['Bandar Abbas',27.18,56.28],['Qeshm',26.95,56.27],['Kish',26.55,53.98],['Port Sudan',19.62,37.22],['Massawa',15.61,39.45],['Assab',13.01,42.74],['Djibouti',11.59,43.15]])
  assert.equal(at(lat,lon),undefined,name);

assert.ok(!leftRegion('italy',43.775,7.5)&&!leftRegion('italy',45.835,9.025),'the border strip belongs to both');
assert.ok(leftRegion('italy',43.7,7.0)&&leftRegion('italy',48.86,2.35)&&leftRegion('nowhere',41.9,12.48));
// The outlines of Spain, Greece and Italy only touch those of their
// neighbours: over each large city every other set has been left.
for(const [name,lat,lon] of [['Madrid',40.42,-3.7],['Sevilla',37.39,-5.99],['Bilbao',43.26,-2.93],['Vigo',42.24,-8.72],['Badajoz',38.88,-6.97],['Girona',41.98,2.82],['Palma',39.57,2.65],['Barcelona',41.39,2.17],['Lisboa',38.72,-9.14],['Porto',41.15,-8.61],['Faro',37.02,-7.93],['Tanger',35.77,-5.8],
  ['Bordeaux',44.84,-.58],['Bayonne',43.49,-1.475],['Pau',43.3,-.37],['Perpignan',42.7,2.9],['Toulouse',43.6,1.44],['Marseille',43.3,5.37],['Nice',43.7,7.265],['Grenoble',45.19,5.72],['Ajaccio',41.92,8.74],['Torino',45.07,7.69],['Genova',44.41,8.93],['Cagliari',39.22,9.11],['Lecce',40.35,18.17],['Capri',40.551,14.243],['Como',45.81,9.085],
  ['Αθήνα',37.98,23.73],['Θεσσαλονίκη',40.64,22.94],['Κέρκυρα',39.62,19.92],['Ρόδος',36.44,28.22],['Ηράκλειο',35.34,25.13],['Μύκονος',37.446,25.329],['Σαντορίνη',36.416,25.432],['İstanbul',41.01,28.98],['İzmir',38.42,27.14],['Marmaris',36.855,28.27],['Çanakkale',40.15,26.41],['Sofia',42.7,23.32],['Tirana',41.33,19.82]])
  for(const r of regions)assert.equal(leftRegion(r.id,lat,lon),r.id!==at(lat,lon),r.id+' over '+name);
// A set inside another: in at once, out well past its own border.
assert.ok(leftRegion('spain',41.39,2.165)&&leftRegion('greece',36.417,25.432));
assert.ok(!leftRegion('spain',40.42,-3.7)&&!leftRegion('greece',37.98,23.73));
assert.ok(!leftRegion('barcelona',41.625,2.1)&&leftRegion('barcelona',41.65,-.88)&&leftRegion('aegean',37.98,23.73));
for(const r of regions)if(r.within)
  assert.ok(regions.indexOf(r)<regions.findIndex(q=>q.id===r.within),r.id+' comes before '+r.within);

const rnd=n=>{n=Math.imul(n^(n>>>15),0x2c1b3c6d);n=Math.imul(n^(n>>>12),0x297a2d39);return (n^(n>>>15))>>>0;};
function town(lat,lon,plan) {
  const styles=[];
  for(let i=1;i<=1200;i++)styles.push(styleFor({area:240,height:15,base:0,zone:'residential',tags:{},...plan,key:rnd(i)},lat,lon));
  return styles;
}
const by=id=>regions.find(r=>r.id===id);
const part=(styles,test)=>styles.filter(test).length/styles.length;
const centre=town(41.8986,12.4768),edge=town(41.85,12.60);
for(const s of [...centre,...edge])assert.ok(s.wall.regional,'no San Francisco house in Rome');
assert.ok(part(centre,s=>italy.old.includes(s.wall))>.93);
assert.ok(part(edge,s=>!italy.old.includes(s.wall)||s.wall.name==='italy_umbertino')>.6);
assert.ok(part(centre,s=>s.roof===italy.roof)>.8&&part(edge,s=>s.roof===italy.roof)<.45);
assert.ok(part(centre,s=>s.pitched)>.8,'hips and gables on narrow blocks');
assert.ok(italy.old.every(w=>centre.some(s=>s.wall===w)),'every old front is in use');
const civic=styleFor({area:900,height:18,base:0,key:5,zone:'',tags:{building:'church'}},41.9,12.48);
assert.equal(civic.wall.name,'italy_travertine');
assert.equal(styleFor({area:900,height:18,base:0,key:5,zone:'',tags:{'roof:material':'roof_tiles'}},41.9,12.48).roof,italy.roof);
// Towers, sheds and factories keep the shared cells; so does the rest of the world.
const shared=s=>!s.wall.regional&&!s.roof.regional;
for(const plan of [{height:80},{zone:'industrial'},{area:12,height:3}])
  assert.ok(town(41.9,12.48,plan).every(s=>!s.wall.regional),JSON.stringify(plan));
for(const [lat,lon] of [[37.77,-122.42],[35.68,139.76],[-33.87,151.2]])assert.ok(town(lat,lon).every(shared));

// Each wall of a list gets all its colours, and none loses its hue at the upper limit.
for(const r of regions.filter(r=>r.id!=='italy')) {
  const common=(a,b)=>b?common(b,a%b):a;
  for(const c of r.cells.filter(c=>c.floors))for(const list of [r.old,r.modern,r.houses,r.commerce,...r.quarters.map(q=>q[3])])
    if(list.includes(c)&&new Set(list).size>1&&c.tints.length>3)assert.equal(common(list.length,c.tints.length),1,c.name);
  for(const c of r.cells)assert.ok(c.tints.filter(t=>Math.max(...t)>=250&&Math.min(...t)<190).length<=1,c.name+' has a palette brighter than its ground');
}
// Every core and monument lies in its own country.
for(const r of regions)for(const [lat,lon] of [...r.cores,...r.places,...r.quarters])assert.equal(at(lat,lon),r.id,lat+','+lon);
// Districts of one kind, also for a building away from the centre of its cell.
for(const [lat,lon,plan,name,least,most] of [[51.4965,-.151,{},'uk_stucco',.7,.9],[51.4992,-.1535,{},'uk_stucco',.9,1],[51.4945,-.178,{},'uk_stucco',.6,.9],[48.8556,2.3655,{},'france_brick',.6,.8],[51.5135,-.14,{},'uk_stucco',.2,.45],[51.5135,-.14,{cx:-760,cz:1890},'uk_stucco',.7,.9],
  [55.9505,-3.1935,{},'uk_portland',.45,.7],[50.6372,3.0634,{},'france_brick',.45,.7],[48.8698,2.3338,{},'france_brick',0,.05]]) {
  const p=part(town(lat,lon,plan),s=>s.wall.name===name);
  assert.ok(p>=least&&p<=most,name+' at '+lat+': '+p);
}
{
  // Half a front fits a narrow house. A shared cell keeps its exact scale.
  const front=by('uk').named.uk_georgian;
  assert.equal(repeats(front,4.4),.5);assert.equal(repeats(front,9),1);
  // The middle of this one is a window.
  const flats=by('italy').named.italy_old_flats;
  assert.ok(tooNarrow(flats,4)&&!tooNarrow(by('italy').named.italy_palazzo,4)&&!tooNarrow(flats,4.3));
  assert.ok(tooNarrow(front,2.3)&&!tooNarrow(front,2.6)&&tooNarrow(named.apartment_stucco,4));
}
{
  // Shops line a boulevard whose middle is 20 m away, a lane does not reach.
  const road=kind=>{
    const line=[[0,2048],[4096,2048]].map(([x,y])=>({x,y}));
    return cityZones({transportation:{length:1,extent:4096,feature:()=>({type:2,properties:{class:kind},loadGeometry:()=>[line]})}},1500);
  };
  assert.equal(road('primary').road(10,-20,0,1,26),2);assert.equal(road('primary').road(10,-20,0,1),0);
  // Its own pavement does not hide it, and a front on a lane keeps its rank.
  const pair=cityZones({transportation:{length:2,extent:4096,feature:i=>({type:2,properties:{class:i?'path':'primary'},loadGeometry:()=>[[[0,2048-i*33],[4096,2048-i*33]].map(([x,y])=>({x,y}))]})}},1500);
  assert.equal(pair.road(10,-20,0,1,26),2);assert.equal(pair.road(10,-20,0,1),1);
  assert.equal(road('minor').road(10,-20,0,1,26),0);assert.equal(road('minor').road(10,-9,0,1,26),1);
}

// London and Paris: brick and stucco here, limestone and zinc there.
for(const [id,inner,outer,wall] of [['france',[48.8698,2.3338],[48.93,2.49],'france_haussmann'],['uk',[51.5135,-.15],[51.6,-.33],'uk_georgian']]) {
  const r=by(id),middle=town(...inner),suburb=town(...outer),semis=town(...outer,{area:90,height:6});
  for(const s of [...middle,...suburb,...semis])assert.ok(s.wall.regional&&s.wall.name.startsWith(id+'_'),s.wall.name);
  assert.ok(part(middle,s=>r.old.includes(s.wall))>.95&&part(middle,s=>s.wall===r.named[wall])>.4,id+' old town');
  assert.ok(part(suburb,s=>r.modern.includes(s.wall))>.65,id+' suburb');
  assert.ok(part(semis,s=>r.houses.includes(s.wall))>.65,id+' houses');
  assert.ok(part(semis,s=>s.roof===r.roof)>.8&&part(middle,s=>s.roof===r.roof)>.55,id+' roofs');
  for(const w of new Set([...r.old,...r.modern,...r.houses]))
    assert.ok(new Set([...middle,...suburb,...semis].filter(s=>s.wall===w).map(s=>s.tint.join())).size>=w.tints.length-1,w.name);
  for(const s of middle.slice(0,300))assert.ok(s.wall.height>5&&!s.tower);
}
// The great mosques wear their striped stone in the near and the far layer.
for(const [lat,lon] of [[21.42367,39.82485],[24.46865,39.61118]])
  assert.equal(styleFor({area:9000,height:21,base:0,key:5,zone:'',tags:{},cx:0,cz:0},lat,lon).wall.name,'arabia_ablaq');
// The walls of the towers are written down for the field which reads them.
for(const id of ['gulf','arabia'])for(const use of ['office','flats'])
  assert.ok(by(id).towers[use].every(n=>typeof n!=='string'||named[n]||by(id).named[n]),id+' '+use+' towers');
// Spain and Greece: brown brick around Madrid, tile only on old roofs in
// Athens, flat terraces in Barcelona, white cubes of two floors in Oia.
for(const [id,inner,outer,wall,tiles] of [['spain',[40.428,-3.69],[40.36,-3.76],'spain_madrid',[.7,.95]],['barcelona',[41.392,2.158],[41.54,2.2],'barcelona_eixample',[.7,.9]],
  ['greece',[37.987,23.737],[38.06,23.85],'greece_polykatoikia',[.04,.2]],['aegean',[36.46,25.376],[36.4,25.45],'aegean_cubes',[.9,1]],
  ['gulf',[25.268,55.31],[25.1,55.2],'gulf_block',[.9,1]],['arabia',[24.64,46.712],[24.8,46.75],'arabia_flats',[.9,1]]]) {
  const r=by(id),middle=town(...inner),suburb=town(...outer),small=town(...outer,{area:90,height:6}),all=[...middle,...suburb,...small];
  for(const s of all)assert.ok(s.wall.regional&&s.wall.name.startsWith(id+'_'),s.wall.name);
  assert.ok(part(middle,s=>s.wall===r.named[wall])>.3,id+' centre');
  assert.ok(part(suburb,s=>r.modern.includes(s.wall))>.6&&part(small,s=>r.houses.includes(s.wall))>.6,id+' suburb');
  const share=part(middle,s=>s.roof===r.roof);
  assert.ok(share>tiles[0]&&share<=tiles[1],id+' roofs '+share);
  if(/^(barcelona|aegean)$/.test(id))assert.ok(all.every(s=>!s.pitched),id+' has terraces');
  for(const w of new Set([...r.old,...r.modern,...r.houses]))
    assert.ok(new Set(all.filter(s=>s.wall===w).map(s=>s.tint.join())).size>=w.tints.length-1,w.name);
}
for(const [lat,lon,height,wall] of [[48.8462,2.3459,75,'france_civic'],
  // Telefónica and the Gran Vía, cathedral towers of Toledo, Segovia, Salamanca and Málaga.
  [40.42026,-3.70194,89,'spain_granite'],[40.42046,-3.70206,53,'spain_granite'],[40.42137,-3.70825,44,'spain_granite'],[40.42406,-3.71108,117,'spain_brick'],[39.85728,-4.02438,90,'spain_granite'],[40.95021,-4.12609,88,'spain_granite'],[40.96067,-5.66687,57,'spain_granite'],[36.72034,-4.41997,84,'spain_granite'],
  [48.872,2.3316,70,'france_civic'],[48.858,2.349,52,'france_civic'],[48.8764,2.3188,70,'france_civic'],[51.51877,-.12616,20,'uk_portland'],[51.4993,-.1273,43,'uk_portland'],[51.5009,-.1774,44,'uk_victorian'],[51.4962,-.1395,82,'uk_victorian']]) {
  const s=styleFor({area:900,height,base:0,key:9,zone:'',tags:{},cx:3,cz:-3},lat,lon);
  assert.equal(s.wall.name,wall);assert.ok(!s.tower&&!s.ground,'no glass tower at '+lat);
}

// Archives and reports know the shared cells only.
for(let i=1;i<300;i++) {
  const s=styleFor({area:240,height:15,base:0,zone:'residential',tags:{},key:rnd(i)},41.9,12.48,false);
  assert.ok(shared(s),'no regional layer in an archive');
}
assert.deepEqual([0,41,42,48,49].map(layerName),['glass_blue','pier_shed','apartment_stucco','gf_storefront','roof_tile']);

// The far layer carries indices of the shared atlas only.
const far=(wall,roof,height,lat,lon,seed=77,area=240,at={})=>regionalSkyline({wall:named[wall],side:named[wall],roof:named[roof],tint:[1,2,3],roofTint:[4,5,6]},lat,lon,{height,seed,area,...at},named);
assert.ok(far('house_siding','roof_tile',12,41.9,12.48).wall.regional);
assert.equal(far('house_siding','roof_tile',12,41.9,12.48).roof,italy.roof);
assert.equal(far('glass_blue','roof_membrane',60,41.9,12.48).wall,named.glass_blue);
assert.equal(far('house_siding','roof_tile',12,37.8,-122.4).wall,named.house_siding);
// The building which replaces a far block has its wall, roof and colours.
for(const [lat,lon] of [[41.8986,12.4768],[41.85,12.6],[45.2,10.5],[48.8698,2.3338],[48.93,2.49],[51.5135,-.15],[51.4985,-.153],[51.6,-.33],
  [40.42,-3.7],[37.181,-3.593],[41.3825,2.1765],[37.98,23.73],[36.417,25.432]])for(let i=1;i<=600;i++) {
  const key=rnd(i),height=6+i%28,area=120+i%7*90,civic=i%9===0;
  const near=styleFor({area,height,base:0,zone:'residential',tags:civic?{building:'church'}:{},key},lat,lon);
  const b=far(civic?'civic_stone':'apartment_stucco','roof_gravel',height,lat,lon,key>>>24,area);
  assert.equal(b.wall,near.wall);assert.deepEqual(b.tint,near.tint);
  const tiles=regionAt(lat,lon).roof;
  assert.equal(b.roof===tiles,near.roof===tiles);
  if(b.roof===tiles)assert.deepEqual(b.roofTint,near.roofTint);
}
// The same through the archive, which knows the shared style only: shops,
// offices and wide low halls, in the old town and outside.
for(const [lat,lon] of [[41.8986,12.4768],[41.7,12.9],[48.8698,2.3338],[48.93,2.49],[51.5135,-.14],[51.6,-.33]])for(let i=1;i<=900;i++) {
  const plan={area:[240,900,2600][i%3],height:7+i%30,base:0,key:rnd(i),zone:'',tags:i%2?{building:i%4===1?'commercial':'retail'}:{}};
  const near=styleFor(plan,lat,lon),kept=styleFor(plan,lat,lon,false);
  const b=far(kept.wall.name,kept.roof.name,plan.height,lat,lon,plan.key>>>24,plan.area);
  assert.equal(b.wall.name,near.wall.name,[lat,plan.area,plan.height,kept.wall.name].join());
  // A roof of the set in one of the two is a change of colour on approach.
  assert.equal(!!b.roof.regional,!!near.roof.regional,[lat,plan.area,plan.height,kept.roof.name].join());
  assert.ok(!/^roof_(shingle|tile)$/.test(b.roof.name),'a far roof the near city does not have');
}
// The hall of a railway station is one near and far.
for(const [lat,lon] of [[41.8986,12.4768],[48.8698,2.3338],[51.5135,-.14]])for(let i=1;i<=200;i++) {
  const plan={area:2600,height:12.5+i%25,base:0,key:rnd(i),zone:'railway',tags:{}},near=styleFor(plan,lat,lon),kept=styleFor(plan,lat,lon,false);
  assert.equal(far(kept.wall.name,kept.roof.name,plan.height,lat,lon,plan.key>>>24,plan.area).wall,near.wall,'station at '+plan.height);
}
// Unmeasured blocks (5 m in the tiles) of an old town get its usual height,
// near and far alike. Measured ones, villages and other countries stay.
{
  const tall=(lat,lon,o)=>Array.from({length:256},(_,seed)=>regionalHeight({area:300,height:5,base:0,seed,cx:0,cz:0,...o},lat,lon));
  const rome=tall(41.8986,12.4768),raised=rome.filter(h=>h>5);
  assert.ok(raised.length>230&&raised.every(h=>h>=12&&h<=21.2));
  assert.ok(new Set(raised.map(Math.round)).size>7,'no flat top over the town');
  assert.ok(tall(41.8986,12.4768,{area:90}).every(h=>h===5||h>=8&&h<=13));
  for(const [lat,lon,o] of [[41.8986,12.4768,{height:5.1}],[41.8986,12.4768,{base:2}],[41.8986,12.4768,{area:40}],[41.7,12.9],[38.72,-9.14],[41.8922,12.4862]])
    assert.deepEqual(new Set(tall(lat,lon,o)).size,1,lat+' keeps its height');
  // The low blocks of central Athens rise, the cubes of Santorini do not.
  assert.ok(tall(37.985,23.734).filter(h=>h>=12).length>230&&tall(36.417,25.432).every(h=>h===5));
  // A town wall: 900 m² in a strip four metres wide.
  assert.equal(new Set(tall(41.8986,12.4768,{area:900,perimeter:450})).size,1);
  assert.ok(new Set(tall(41.8986,12.4768,{area:900,perimeter:150})).size>7);
  // Plaka and the Albaicín keep two or three floors in the middle of a high
  // town. A district without its own heights rises like the town around it.
  for(const [lat,lon,most] of [[37.9728,23.7285,11.5],[37.181,-3.593,10.5]]) {
    const blocks=tall(lat,lon).filter(h=>h!==5),small=tall(lat,lon,{area:90}).filter(h=>h!==5);
    assert.ok(blocks.length>200&&blocks.every(h=>h>7&&h<=most)&&small.every(h=>h>=5.5&&h<9.2));
    assert.ok(new Set(blocks.map(h=>Math.round(2*h))).size>5);
    assert.ok(tall(lat,lon,{cx:900}).some(h=>h>most),'only inside the district');
  }
  // The chapel and the theatre of Lykavittos stay low in the middle of Athens.
  for(const [lat,lon] of [[37.98195,23.7434],[37.98403,23.74707],[37.5616,22.8038],[36.4464,28.2285]])assert.ok(tall(lat,lon).every(h=>h===5),lat+' is no block of flats');
  // The old towns of Corfu, Plaka and Nafplio are tiled in a country of
  // terraces. A share without heights counts, and none is not 'no share'.
  const tiled=(lat,lon,o)=>part(town(lat,lon,o),s=>s.roof===regionAt(lat,lon).roof);
  for(const [lat,lon] of [[39.6245,19.9225],[37.9728,23.7285],[37.566,22.797]])assert.ok(tiled(lat,lon)>.65,'tiles at '+lat);
  assert.ok(tiled(37.987,23.737)<.2);
  // The far layer draws the same share.
  const distant=(lat,lon)=>part(Array.from({length:256},(_,seed)=>far('house_siding','roof_tar',12,lat,lon,seed)),s=>s.roof===regionAt(lat,lon).roof);
  for(const [lat,lon] of [[39.6245,19.9225],[37.9728,23.7285],[37.566,22.797],[37.987,23.737]])
    assert.ok(Math.abs(distant(lat,lon)-tiled(lat,lon))<.12,'far tiles at '+lat+' '+distant(lat,lon)+' '+tiled(lat,lon));
  {
    const {quarters}=regionAt(39.6245,19.9225),q=quarters[0],[low,share]=q.slice(4),walls=town(39.6245,19.9225).map(s=>s.wall.name);
    q[4]=undefined;assert.ok(tiled(39.6245,19.9225)>.65,'a share without heights');
    q[5]=0;assert.equal(tiled(39.6245,19.9225),0,'no tile at all');
    q[5]=undefined;assert.ok(tiled(39.6245,19.9225)<.2,'the share of the country');
    q[4]=low;q[5]=share;
    assert.deepEqual(town(39.6245,19.9225).map(s=>s.wall.name),walls);
  }
  // In Italy only Capri and the small towns on Lake Como are low.
  assert.ok(regions.filter(r=>/^(italy|france|uk)$/.test(r.id)).every(r=>r.quarters.every(q=>q[4]===undefined||r.id==='italy'&&(q[0]<40.6||q[0]>45.9))));
  // The archive asks with the centre of a z14 tile: all of these are inside.
  const centre=(lat,lon)=>{
    const x=Math.floor((lon+180)*16384/360),y=Math.floor(8192*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI));
    const la=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI,lo=(x+.5)*360/16384-180,k=111195;
    return [la,lo,{cx:(lon-lo)*k*Math.cos(la*Math.PI/180),cz:(la-lat)*k}];
  };
  // The cores of Chania, Rethymno and Toledo reach over the borders of the tiles.
  for(const [name,lat,lon] of [['Χανιά',35.5165,24.018],['Ρέθυμνο',35.371,24.474],['Toledo',39.858,-4.0245]])for(const u of [-450,0,450])for(const v of [-350,0,350]) {
    const [la,lo,at]=centre(lat+v/111195,lon+u/(111195*Math.cos(lat*Math.PI/180)));
    assert.ok(tall(la,lo,at).filter(h=>h>5).length>90,name+' '+u+' '+v);
  }
  for(const [name,lat,lon,least,most] of [['Capri',40.5508,14.2428,5.5,9.5],['Anacapri',40.5556,14.2165,5.5,9.5],
    ['Bellagio',45.9862,9.2612,7,13],['Varenna',46.0104,9.2838,7,13],['Menaggio',46.0208,9.2385,7,13],['Como',45.8108,9.0838,12,21.2]]) {
    const [la,lo,at]=centre(lat,lon),up=tall(la,lo,at).filter(h=>h!==5);
    assert.ok(up.length>150&&up.every(h=>h>=least&&h<=most),name);
    if(name==='Capri') {
      const fronts=town(la,lo,at),bright=fronts.filter(s=>Math.min(...s.tint)>=160);
      assert.ok(bright.length>.6*fronts.length,'Capri is limewashed');
      assert.ok(town(41.8986,12.4768).filter(s=>Math.min(...s.tint)>=160).length<.4*fronts.length,'Rome is not');
    }
    // The core lifts the whole tile, so the low circle has to cover it.
    if(name!=='Como')for(const cx of [-850,0,850])for(const cz of [-850,0,850])
      assert.ok(tall(la,lo,{cx,cz}).every(h=>h===5||h>=least&&h<=most),name+' '+cx+' '+cz);
  }
  for(const [lat,lon] of [[51.4985,-.153],[41.8986,12.4768]])for(const area of [90,300]) {
    const list=tall(lat,lon,{area}),up=list.filter(h=>h>5);
    assert.ok(up.length>150&&up.every(h=>area<140?h>=8&&h<=13:h>=12&&h<=21.2),'unchanged at '+lat);
  }
  // The unmeasured wing of a monument rises with the town around it.
  assert.ok(tall(51.5135,-.1133).filter(h=>h>=12).length>200);
  // The rank of a block comes from the height in the source, or the detailed
  // city would replace others than the ones the archive holds. The archive
  // itself (sets=false) keeps the source heights.
  const lat=41.8986,lon=12.4768,x=Math.floor((lon+180)/360*16384),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192);
  const box=(u,v,w)=>[{x:u,y:v},{x:u+w,y:v},{x:u+w,y:v+w},{x:u,y:v+w},{x:u,y:v}];
  const blocks=Array.from({length:150},(_,i)=>({type:3,properties:{render_height:i%3?5:9+i%7},loadGeometry:()=>[box(40+i%15*30,40+(i/15|0)*190,14+i%6*3)]}));
  const layer={extent:2048,length:blocks.length,feature:i=>blocks[i]},span=1820;
  const shown=footprints(layer,span,x,y,cityZones({},span)),packed=footprints(layer,span,x,y,cityZones({},span),false);
  assert.ok(packed.length>100&&packed.every(b=>b.height===5||b.height>=9&&b.height<=15));
  assert.ok(shown.filter((b,i)=>b.height>packed[i].height).length>60,'raised');
  assert.deepEqual(shown.map(b=>[b.key,b.score]),packed.map(b=>[b.key,b.score]));
  // A kiosk in a park has no neighbour and stays low, a palace there does not.
  const lone=(w,gap,at=100,step=450)=>{
    const all=Array.from({length:16},(_,i)=>[box(at+i%4*step,100+(i/4|0)*450,w),box(at+i%4*step+w+gap,100+(i/4|0)*450,w)]);
    const l={extent:2048,length:32,feature:i=>({type:3,properties:{render_height:5},loadGeometry:()=>[all[i>>1][i&1]]})};
    return footprints(l,span,x,y,cityZones({},span)).filter(b=>b.height>5).length;
  };
  assert.equal(lone(16,16),0);
  assert.ok(lone(16,10)>20&&lone(40,26)>20);
  // The neighbour across the edge of the tile counts, from its margin.
  const pair=[box(2028,900,16),box(2050,900,16)],across=list=>footprints({extent:2048,length:list.length,
    feature:i=>({type:3,properties:{render_height:5},loadGeometry:()=>[list[i]]})},span,x,y,cityZones({},span)).map(b=>b.height);
  assert.equal(across([pair[0]])[0],5);assert.ok(across(pair).length===1&&across(pair)[0]>5,'neighbour in the margin');
  // Neighbours on two sides of a grid line, which lies at every 256 units.
  assert.ok(lone(16,10,235,512)>20);
  // A wide palace is no factory, a zoned one is, and one in the suburbs may be.
  const wide={area:2600,height:5};
  assert.ok(town(41.8986,12.4768,wide).every(s=>s.wall.regional));
  assert.ok(town(41.8986,12.4768,{...wide,zone:'industrial'}).every(s=>!s.wall.regional));
  assert.ok(town(41.7,12.9,wide).every(s=>!s.wall.regional));
  assert.ok(far('industrial_metal','roof_metal',5,41.8986,12.4768,3,2600).wall.regional);
  assert.equal(far('industrial_metal','roof_metal',5,41.7,12.9,3,2600).wall,named.industrial_metal);
}
// Monuments: stone without a tower's glass, ruins without windows.
for(const [lat,lon,height,wall] of [[41.8946,12.4831,60,'italy_travertine'],[41.9031,12.4663,45,'italy_travertine'],[41.8976,12.4985,75,'italy_travertine'],[41.893,12.4835,45,'italy_travertine'],[41.8912,12.489,41,'italy_travertine'],[41.8922,12.4862,6,'blank_brick'],
  [41.8898,12.4907,21,'blank_stucco'],[41.8906,12.4909,5,'blank_brick'],[41.8793,12.5007,5,'blank_brick'],[41.8825,12.4944,5,'blank_brick'],
  [41.89142,12.49513,5,'blank_brick'],[41.89117,12.49662,5,'blank_brick'],[41.89254,12.49394,5,'blank_brick'],[41.88768,12.49065,5,'blank_brick']]) {
  const near=styleFor({area:900,height,base:0,key:9,zone:'',tags:{},cx:3,cz:-3},lat,lon);
  assert.equal(near.wall.name,wall);assert.ok(!near.tower&&!near.ground&&!near.pitched&&near.roof.name!=='roof_tile');
  const b=far('glass_blue','roof_tile',height,lat,lon,0,900,{cx:3,cz:-3});
  assert.equal(b.wall,near.wall);assert.equal(b.roof,near.roof);
}
for(const [lat,lon,height,wall,roof] of [[51.508,-.0759,5,'blank_stucco','roof_gravel'],[51.508,-.0759,27,'uk_portland','roof_membrane'],[48.861,2.3352,21,'france_civic','france_zinc'],
  [51.5066,-.0813,8,'industrial_metal','roof_metal'],[51.5048,-.0787,30,'glass_blue','roof_membrane'],[51.5072,-.1139,22,'industrial_concrete','roof_concrete']]) {
  const near=styleFor({area:900,height,base:0,key:9<<24,zone:'',tags:{},cx:3,cz:-3},lat,lon),b=far('glass_blue','roof_tile',height,lat,lon,9,900,{cx:3,cz:-3});
  assert.equal(near.wall.name,wall);assert.equal(near.roof.name,roof);assert.equal(b.wall,near.wall);assert.equal(b.roof,near.roof);
  if(b.roof.regional)assert.deepEqual(b.roofTint,near.roofTint);
}
// No black tar over London and Paris. Rome keeps its few.
for(const [lat,lon,tar] of [[51.5135,-.14,false],[48.8698,2.3338,false],[41.8986,12.4768,true]]) {
  assert.equal(town(lat,lon).some(s=>s.roof===named.roof_tar),tar,lat+' tar');
  assert.equal(far('industrial_metal','roof_tar',30,lat,lon).roof===named.roof_tar,tar);
}
assert.notEqual(styleFor({area:900,height:25,base:0,key:9,zone:'',tags:{building:'church'}},41.8922,12.4862).wall.name,'blank_brick','a church in the Forum');
assert.notEqual(styleFor({area:900,height:60,base:0,key:9,zone:'',tags:{},cx:150,cz:0},41.8946,12.4831).wall.name,'italy_travertine');
// Eight bits are enough to use every wall in every colour.
for(const w of [...new Set([...italy.old,...italy.modern])])
  assert.ok(new Set([...centre,...edge].filter(s=>s.wall===w).map(s=>s.tint.join())).size>=w.tints.length-1,w.name);

// The sheet has four cells in a row, the array one after the other.
{
  const cell=2,px=new Uint8Array(4*cell*4*cell*2);
  for(let y=0;y<4;y++)for(let x=0;x<8;x++)px[4*(y*8+x)]=10*((y>>1)*4+(x>>1))+(y&1)*2+(x&1);
  const out=sheetLayers(px,cell);
  for(let l=0;l<8;l++)assert.deepEqual([0,4,8,12].map(i=>out[16*l+i]),[0,1,2,3].map(i=>10*l+i));
}

// Loading: nothing before the aircraft is over a country with a set, one
// download, all three maps in the same task, and none into a dead atlas.
const saved={};
const swap=(k,value)=>{saved[k]??=Object.getOwnPropertyDescriptor(globalThis,k)||null;Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});};
try {
  let now=0,fail=0;
  const asked=[],copies=[];
  swap('performance',{now:()=>now});swap('navigator',{onLine:true});
  swap('setTimeout',(f,ms)=>{now+=ms;queueMicrotask(f);return 0;});
  swap('createImageBitmap',async b=>b.size===8?{width:512,height:256,close(){}}:{width:128,height:128,close(){}});
  swap('OffscreenCanvas',class {
    constructor(w,h){this.width=w;this.height=h;}
    getContext(){return {drawImage(){},getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(4*w*h)})};}
  });
  const layers=cells.map(()=>({}));
  swap('fetch',async url=>{
    const p=String(url);
    if(p.endsWith('build.json'))return Response.json({});
    if(p.endsWith('atlas.json'))return Response.json({size:128,grid:1,cell:128,layers,images:{albedo:'a',mat:'m',nrm:'n'}});
    if(!p.includes('/regions/'))return new Response(new Uint8Array(4));
    asked.push(p.split('/regions/')[1].split('?')[0]);
    return fail?new Response(null,{status:fail}):new Response(new Uint8Array(8));
  });
  const renderer={isWebGLRenderer:true,capabilities:{maxTextureSize:4096},getContext:()=>({}),initTexture(){},
    copyTextureToTexture(from,to,box,p){
      assert.ok(from.isDataTexture||from.isData3DTexture,'three uploads no other source');copies.push([from.image.width,from.image.depth,p.z,to]);}};
  const make=async playable=>{
    const stats={},m=cityMaterials({quality:{deviceClass:'software'},renderer,playable},false,stats);
    return {stats,m};
  };
  const settle=async()=>{for(let i=0;i<60;i++)await new Promise(setImmediate);};
  {
    const {m,stats}=await make(true);
    m.visit(38.72,-9.14);await m.load();await settle();
    assert.equal(asked.length,0,'no set over Lisbon yet');
    m.visit(41.9,12.48);await settle();
    assert.deepEqual(asked.sort(),['italy/128/albedo.webp','italy/128/mat.webp','italy/128/nrm.webp']);
    assert.equal(stats.cityRegion,'italy');
    assert.equal(copies.length,3);
    assert.ok(copies.every(([w,d,z])=>w===128&&d===8&&z===cells.length));
    for(let i=0;i<50;i++)m.visit(41.9,12.48);
    m.visit(38.72,-9.14);now+=1e6;m.visit(45.46,9.19);await settle();
    assert.equal(asked.length,3,'still resident after an excursion');
    // Across the Channel one set replaces the other.
    m.visit(48.86,2.35);await settle();assert.equal(stats.cityRegion,'france');
    now+=1e6;m.visit(51.51,-.12);await settle();assert.equal(stats.cityRegion,'uk');
    assert.equal(asked.length,9);assert.equal(copies.length,9);
    // Madrid to Barcelona and back, Athens to Santorini and back.
    for(const [lat,lon,id] of [[40.42,-3.7,'spain'],[41.39,2.165,'barcelona'],[41.65,-.88,'spain'],[41.39,2.165,'barcelona'],
      [37.98,23.73,'greece'],[36.417,25.432,'aegean'],[37.98,23.73,'greece'],[37.446,25.328,'aegean']]) {
      now+=1e6;m.visit(lat,lon);await settle();assert.equal(stats.cityRegion,id);
    }
    // To and fro over the inner border, two kilometres either way: one exchange.
    now+=1e6;m.visit(40.42,-3.7);await settle();
    const before=asked.length;
    for(let i=0;i<20;i++) { now+=1e6;m.visit(i%2?41.625:41.59,2.1);await settle(); }
    assert.equal(asked.length,before+3);assert.equal(stats.cityRegion,'barcelona');
    m.dispose();
  }
  asked.length=copies.length=0;fail=503;
  {
    const {m,stats}=await make(true);
    m.visit(41.9,12.48);await m.load();m.visit(41.9,12.48);await settle();
    const tries=asked.length;
    assert.ok(tries>=3&&!copies.length&&!stats.cityRegion,'keeps the stand-ins');
    m.visit(41.9,12.48);await settle();
    assert.equal(asked.length,tries,'waits before it asks again');
    fail=0;now+=1e6;m.visit(41.9,12.48);await settle();
    assert.equal(stats.cityRegion,'italy');
    m.dispose();
  }
  // A line that never answers holds the start back for eight seconds only.
  {
    const answer=globalThis.fetch;
    swap('fetch',async url=>String(url).includes('/regions/')?new Promise(()=>{}):answer(url));
    const {m,stats}=await make(false);
    m.visit(41.9,12.48);
    const began=now;
    await m.load();
    assert.ok(now-began>=7900&&now-began<12000,'waited '+(now-began));
    assert.ok(!stats.cityRegion);
    m.dispose();
    swap('fetch',answer);
  }
  // A second country: exchanged only well past the border, never mixed.
  const other={...italy,id:'elsewhere',lands:[[[20,50],[24,50],[24,54],[20,54]]],boxes:[[[20,24],[50,54]]]};
  regions.push(other);
  asked.length=copies.length=0;
  try {
    const {m,stats}=await make(true);
    m.visit(41.9,12.48);await m.load();
    m.visit(41.9,12.48);m.visit(52,22);          // gone while the set is on its way
    await settle();
    assert.notEqual(stats.cityRegion,'italy','a late set is dropped');
    assert.equal(copies.length,0);
    m.visit(52,22);await settle();
    assert.equal(stats.cityRegion,'elsewhere');assert.equal(copies.length,3);
    asked.length=0;fail=404;now+=1e6;
    for(let i=0;i<12;i++){m.visit(41.9,12.48);await settle();now+=1e6;}
    assert.ok(asked.length>=3&&asked.length<=12,'gives up on a missing file: '+asked.length);
    assert.equal(stats.cityRegion,'elsewhere');
    m.dispose();
  } finally {regions.splice(regions.indexOf(other),1);fail=0;}
  asked.length=copies.length=0;
  {
    const {m,stats}=await make(false);
    m.visit(41.9,12.48);await m.load();
    assert.equal(stats.cityRegion,'italy','behind the loading screen the set comes with the atlas');
    m.dispose();
  }
  copies.length=0;
  assert.equal(await fillRegion(renderer,null,{meta:{cell:128},textures:[{},{},{}]},'italy',{live:()=>false}),false);
  assert.equal(copies.length,0);
} finally {
  for(const [k,d] of Object.entries(saved))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];
}
{
  // A pontoon on the river stays low, the bank beside it rises. The map
  // hides the outline of the Louvre, which has too few parts to stand for it.
  const [x,y]=[8298,5636],lat=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI,lon=(x+.5)*360/16384-180,span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
  const square=(u,v,r)=>[[u-r,v-r],[u+r,v-r],[u+r,v+r],[u-r,v+r],[u-r,v-r]].map(([x,y])=>({x,y}));
  const layer=list=>({length:list.length,extent:4096,feature:i=>({type:3,properties:list[i][1],loadGeometry:()=>[list[i][0]]})});
  const at=(la,lo)=>[2048+(lo-lon)*Math.cos(lat*Math.PI/180)*111195*4096/span,2048-(la-lat)*111195*4096/span];
  const palace=at(48.86148,2.33517),other=at(48.857,2.331);
  const zones=cityZones({water:layer([[square(1000,3000,300),{class:'river'}]])},span);
  const buildings=[];
  for(let i=0;i<8;i++)for(const v of [2800,2300])buildings.push([square(760+i*60,v,18),{render_height:5}]);
  buildings.push([square(...palace,200),{render_height:11,hide_3d:true}],[square(...other,100),{render_height:19,hide_3d:true}]);
  const plans=footprints(layer(buildings),span,x,y,zones);
  assert.equal(plans.filter(p=>p.tags.hide_3d).length,1);
  assert.equal(plans.find(p=>p.tags.hide_3d).height,21);
  const wet=plans.filter(p=>p.area<2000&&zones.submerged(p.cx/zones.step+zones.width/2,p.cz/zones.step+zones.width/2)),dry=plans.filter(p=>p.area<2000&&!wet.includes(p));
  assert.ok(wet.length===8&&wet.every(p=>p.height===5),'boats '+wet.map(p=>p.height));
  assert.ok(dry.length===8&&dry.filter(p=>p.height>5).length>4,'bank '+dry.map(p=>p.height));
  // Low parts of the palace go with its outline, tall ones stand on it.
  const parts=[[...buildings.at(-2)],[square(...palace,60),{render_height:19}],[square(...palace,50),{render_height:30}],[square(...other,40),{render_height:19}]];
  assert.deepEqual(footprints(layer(parts),span,x,y,zones).map(p=>p.height).sort(),[19,21,30]);
  // The archive has no outline of the palace and still has its low parts. Every building knows its place there.
  const all=layer([...buildings,...parts.slice(1)]),packed=footprints(all,span,x,y,zones,false),city=footprints(all,span,x,y,zones);
  const mesh=list=>extrudeCity({toHalfFloat:v=>v,cut:()=>[0,1,2]},list,zones,{lat,x,y,size:1024,cityProfile:'high'},span,4096);
  const {places}=mesh(city);
  assert.ok(city.length===packed.length&&places.length===city.length&&city[0].tags.hide_3d&&places[0]===0);
  city.slice(1).forEach((b,i)=>assert.equal(packed[places[i+1]-1].key,b.key));
  assert.equal(mesh(packed).places,undefined);
  // A palace may stand alone. A pool in its court does not sink it.
  const court=[square(3000,1000,120),square(3000,1000,60).reverse()],pool=cityZones({water:layer([[square(3000,1000,40),{class:'lake'}]])},span);
  const ring={length:1,extent:4096,feature:()=>({type:3,properties:{render_height:5},loadGeometry:()=>court})};
  let high=0;
  for(let i=0;i<5;i++) {
    if(i)for(const r of court)for(const p of r)p.x+=8;
    high+=footprints(ring,span,x,y,cityZones({water:layer([[square(3000+i*8,1000,40),{class:'lake'}]])},span))[0].height>5;
  }
  assert.ok(pool.submerged(3000*pool.width/4096,1000*pool.width/4096)&&high>2,'courtyard '+high);
  assert.equal(footprints(layer(buildings),span,x,y,zones,false).filter(p=>p.tags.hide_3d).length,0);
}
{
  // The built walls: a narrow London house has windows, a boulevard shops.
  const span=1500,scale=span/4096,lat=51.5135,y=5447,x=8185;
  const house=(w,z)=>{
    const u=2048,v=2048+z/scale,q=w/scale,d=14/scale,ring=[[u,v],[u+q,v],[u+q,v+d],[u,v+d],[u,v]].map(([x,y])=>({x,y}));
    return {rings:[ring],tags:{},area:w*14,corners:4,cx:w/2,cz:z+7,key:7<<24,zone:'residential',height:14,base:0,score:1};
  };
  const line=[[0,2048],[4096,2048]].map(([x,y])=>({x,y})),zones=cityZones({transportation:{length:1,extent:4096,feature:()=>({type:2,properties:{class:'primary'},loadGeometry:()=>[line]})}},span);
  const layers=(w,z)=>{
    const m=extrudeCity({toHalfFloat:v=>v,cut:()=>[]},[house(w,z)],zones,{lat,x,y,size:1024,cityProfile:'high'},span,4096);
    return new Set(Array.from(m.layer).filter((_,i)=>i%2===0));
  };
  const uk=by('uk'),walls=uk.cells.filter(c=>uk.old.includes(c)).map(c=>c.index);
  assert.ok(walls.some(i=>layers(4.4,60).has(i)),'narrow front with windows');
  assert.ok(layers(20,21).has(uk.ground.index),'shops on a wide road');
  assert.ok(!layers(20,60).has(uk.ground.index),'no shops far from it');
  // Down a slope a blank plinth follows, not a second row of shops.
  const m=extrudeCity({toHalfFloat:v=>v,cut:()=>[]},[house(20,21)],zones,{lat,x,y,size:1024,cityProfile:'high'},span,4096);
  let shops=0;
  for(let i=0;i<m.layer.length/2;i++)if(m.layer[2*i]===uk.ground.index){shops++;assert.ok(m.pos[3*i+1]>=0&&m.uv[2*i+1]>=0,'shop below its floor');}
  assert.ok(shops>=4&&Math.min(...m.pos.filter((_,i)=>i%3===1))<-3);
  // A tile that is just full keeps every building and has fewer plinths.
  const rows=n=>extrudeCity({toHalfFloat:v=>v,cut:()=>[]},Array.from({length:n},()=>house(20,21)),zones,{lat,x,y,size:1024,cityProfile:'software'},span,4096);
  const bare=v=>{let k=0;for(let i=0;i<v.layer.length/2;i++)if(v.pos[3*i+1]<-3&&v.layer[2*i]===named.blank_stucco.index)k+=2;return k;};
  const one=m.pos.length/3-bare(m),many=Math.floor(36000/one)-1,full=rows(many);
  assert.ok(bare(m)>=4&&one*many>35000);
  assert.equal(full.ends.length,many,'buildings of a full tile');
  // A front 30 m from the middle of the road is too far for shops.
  assert.ok(layers(20,25).has(uk.ground.index)&&!layers(20,34).has(uk.ground.index));
  // Belgravia has none on the same road, and the Lido stays low.
  const plan={area:300,height:16,key:7<<24,cx:0,cz:0},plain={civic:false,commercial:false};
  const ground=(...at)=>regionalStyle(regionAt(...at),plan,plain).ground;
  assert.ok(ground(51.5154,-.1415)&&!ground(51.4992,-.1535));
  assert.equal(regionalPlace(regionAt(48.86604,2.31497),{height:13,cx:0,cz:0},48.86604,2.31497)?.wall.name,'france_civic');
  const low=(...at)=>regionalHeight({area:820,perimeter:120,height:5,base:0,seed:7,zone:'',cx:0,cz:0},...at);
  assert.equal(low(51.5046,-.16955),5);assert.ok(low(51.5046,-.1665)>5);
  // So do the walls of the Tower, whose tile lies in the old town.
  for(const at of [[51.508,-.0759],[51.5066,-.0813],[51.5048,-.0787]])for(let seed=0;seed<256;seed++)
    assert.equal(regionalHeight({area:300,perimeter:80,height:5,base:0,seed,zone:'',cx:0,cz:0},...at),5);
}
console.log('PASS regional building sets: outlines, styles, files, stand-ins, one resident set, retry and disposal');
