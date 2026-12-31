// Country building sets: who gets one, what a building looks like there,
// and that the set of only one country is copied, whole or not at all.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {extrudeCity} from '../src/maps/world/city-extrusion.js';
import {footprints} from '../src/maps/world/city-footprints.js';
import {cityZones} from '../src/maps/world/city-zones.js';
import {cells,named,repeats,styleFor,tooNarrow,layerName} from '../src/maps/world/city-styles.js';
import {regions,regionAt,leftRegion,regionalHeight,regionalLayer,fallbacks,regionalSkyline,regionalStyle,regionalPlace,wholePalace} from '../src/maps/world/city-regions.js';
import {spareLayers,sheetLayers,regionalFolder,fillRegion} from '../src/maps/world/city-regional.js';
import {mineral} from '../src/maps/world/city-facade-palette.js';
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

// North America: one set for Canada, four for the United States.
for(const [id,...places] of [
  ['canada',['Toronto',43.65,-79.38],['Montréal',45.5,-73.57],['Québec',46.81,-71.21],['Ottawa',45.42,-75.7],['Vancouver',49.28,-123.12],['White Rock',49.02,-122.8],['Victoria',48.43,-123.37],['Calgary',51.05,-114.07],['Winnipeg',49.9,-97.14],['Halifax',44.65,-63.58],["St. John's",47.56,-52.71],
    ['Windsor',42.312,-83.035],['Amherstburg',42.1,-83.1],['Sarnia',42.975,-82.395],['Niagara Falls',43.09,-79.085],['Fort Erie',42.905,-78.915],['Kingston',44.23,-76.49],['Brockville',44.59,-75.685],['Cornwall',45.02,-74.73],['Sault Ste. Marie',46.52,-84.345],['Thunder Bay',48.38,-89.25],['Fort Frances',48.614,-93.395],
    ['Edmundston',47.375,-68.325],['St. Stephen',45.195,-67.275],['Yarmouth',43.84,-66.12],['Prince Rupert',54.31,-130.32],['Stewart',55.94,-129.99],['Whitehorse',60.72,-135.05],['Atlin',59.575,-133.7],['Iqaluit',63.75,-68.52],['Tofino',49.15,-125.9]],
  ['us_northeast',['New York',40.75,-73.99],['Newark',40.735,-74.17],['Montauk',41.04,-71.95],['Boston',42.36,-71.06],['Provincetown',42.05,-70.19],['Portland',43.66,-70.26],['Bangor',44.8,-68.77],['Eastport',44.905,-66.99],['Calais',45.183,-67.279],['Philadelphia',39.95,-75.16],['Baltimore',39.29,-76.61],['Washington',38.9,-77.04],['Norfolk',36.85,-76.29],
    ['Pittsburgh',40.44,-80],['Buffalo',42.89,-78.878],['Niagara Falls NY',43.095,-79.05],['Goat Island',43.08,-79.066],['LaSalle',43.077,-79.047],['Rochester',43.16,-77.61],['Ogdensburg',44.695,-75.487],['Plattsburgh',44.7,-73.45],['Madawaska',47.352,-68.33]],
  ['us_florida',['Miami',25.77,-80.19],['Miami Beach',25.79,-80.13],['Key West',24.556,-81.78],['Tampa',27.95,-82.46],['Orlando',28.54,-81.38],['Jacksonville',30.33,-81.66],['Tallahassee',30.44,-84.28],['Pensacola',30.42,-87.22]],
  ['us_southwest',['Los Angeles',34.05,-118.25],['Avalon',33.34,-118.33],['San Diego',32.72,-117.16],['San Ysidro',32.552,-117.043],['Calexico',32.679,-115.499],['Yuma',32.69,-114.62],['Nogales AZ',31.345,-110.935],['Tucson',32.22,-110.97],['Phoenix',33.45,-112.07],['Las Vegas',36.17,-115.14],['Reno',39.53,-119.81],['Santa Fe',35.69,-105.94],['Albuquerque',35.08,-106.65],['Sunland Park',31.8,-106.58],['Sacramento',38.58,-121.49],
    ['Fresno',36.74,-119.79],['Monterey',36.6,-121.89],['Eureka',40.8,-124.16],['Honolulu',21.31,-157.86],['Hilo',19.72,-155.08]],
  ['us_central',['Chicago',41.88,-87.63],['Detroit',42.331,-83.048],['Rivertown',42.334,-83.024],['Belle Isle',42.342,-82.965],['Port Huron',42.975,-82.43],['Sault Ste. Marie MI',46.49,-84.345],['Cleveland',41.5,-81.69],['Atlanta',33.75,-84.39],['Charleston',32.78,-79.93],['New Orleans',29.95,-90.07],['Houston',29.76,-95.37],['Dallas',32.78,-96.8],['El Paso',31.765,-106.485],['Laredo',27.51,-99.507],['Brownsville',25.905,-97.495],['Denver',39.74,-104.99],
    ['Salt Lake City',40.76,-111.89],['Minneapolis',44.98,-93.27],['International Falls',48.6,-93.405],['Seattle',47.61,-122.33],['Blaine',48.99,-122.745],['Port Angeles',48.118,-123.43],['Portland OR',45.52,-122.68],['Anchorage',61.22,-149.9],['Juneau',58.3,-134.42],['Haines',59.235,-135.445],['Skagway',59.458,-135.313],['Sitka',57.05,-135.33],['Utqiagvik',71.29,-156.79],['Ketchikan',55.34,-131.65],['Nome',64.5,-165.41],['Kodiak',57.79,-152.41]],
  // San Francisco Bay keeps the walls it lends to the world.
  [undefined,['San Francisco',37.77,-122.42],['Oakland',37.8,-122.27],['San Jose',37.34,-121.89],['Palo Alto',37.44,-122.14],['Half Moon Bay',37.46,-122.43],['San Rafael',37.97,-122.53],['Vallejo',38.1,-122.26],['Concord',37.98,-122.03],
    ['Tijuana',32.525,-117.02],['Mexicali',32.65,-115.47],['Nogales',31.31,-110.945],['Ciudad Juárez',31.735,-106.485],['Nuevo Laredo',27.485,-99.515],['Matamoros',25.87,-97.505],['San Juan',18.45,-66.07],['La Habana',23.13,-82.38],['Nassau',25.05,-77.35],['Bimini',25.73,-79.3],['Freeport',26.53,-78.7],['Hamilton BM',32.29,-64.78],
    ['Saint-Pierre',46.78,-56.18],['Nuuk',64.18,-51.72],['Qaanaaq',77.47,-69.23],['Провидения',64.42,-173.23]]])
  for(const [name,lat,lon] of places)assert.equal(at(lat,lon),id,name);

// Africa: five sets side by side, and the neighbours over the sea.
for(const [id,...places] of [
  ['egypt',['Kahire',30.05,31.24],['İskenderiye',31.2,29.9],['Port Said',31.265,32.3],['Rafah',31.28,34.23],['Taba',29.48,34.88],['Sharm el-Sheikh',27.91,34.33],['Asvan',24.09,32.9],['Abu Simbel',22.34,31.62],['Salloum',31.55,25.16],['Siva',29.2,25.52],['Hartum',15.6,32.53],['Port Sudan',19.62,37.22],['Kassala',15.45,36.4],['Tiné SD',15.043,22.83],['Gallabat',12.97,36.14],['Geneina',13.45,22.45]],
  ['maghreb',['Kazablanka',33.59,-7.61],['Tanca',35.78,-5.81],['Nador',35.17,-2.93],['Marakeş',31.63,-7.99],['Agadir',30.42,-9.6],['El Ayun',27.15,-13.2],['Dahla',23.7,-15.93],['Cezayir',36.77,3.06],['Oran',35.7,-.65],['Annaba',36.9,7.77],['Tamanrasset',22.79,5.53],['Tunus',36.8,10.18],['Kelibia',36.85,11.09],['Bizerte',37.27,9.87],['Houmt Souk',33.88,10.86],['Trablus',32.89,13.18],['Bingazi',32.12,20.07],['Tobruk',32.08,23.96],['Kufra',24.2,23.3],['Al Bardiyah',31.757,25.087],['Bordj Badji Mokhtar',21.328,.955],['In Guezzam',19.567,5.772]],
  ['west_africa',['Lagos',6.45,3.39],['Kano',12,8.52],['Akra',5.55,-.21],['Cape Coast',5.105,-1.245],['Abican',5.32,-4.02],['Harper',4.375,-7.72],['Monrovya',6.31,-10.8],['Freetown',8.485,-13.234],['Bissau',11.86,-15.6],['Dakar',14.67,-17.44],['Nuadibu',20.93,-17.035],['Bamako',12.65,-8],['Zinder',13.8,8.99],['Adré',13.47,22.2],['Bangui',4.36,18.56],['Duala',4.05,9.7],['Malabo',3.75,8.78],['São Tomé',.34,6.73],['Libreville',.39,9.45],['Kinşasa',-4.32,15.31],['Goma',-1.675,29.225],['Bukavu',-2.5,28.85],['Uvira',-3.4,29.14],['Lubumbaşi',-11.66,27.48],['Luanda',-8.82,13.23],['Ondjiva',-17.07,15.73],['Praia',14.92,-23.51],['Kipushi',-11.767,27.236],['Annobón',-1.43,5.63]],
  ['east_africa',['Nairobi',-1.28,36.82],['Mombasa',-4.06,39.67],['Zanzibar',-6.16,39.19],['Chake Chake',-5.245,39.77],['Darüsselam',-6.82,39.28],['Mtwara',-10.27,40.18],['Kampala',.31,32.58],['Gisenyi',-1.7,29.262],['Kigali',-1.95,30.06],['Kigoma',-4.88,29.63],['Tunduma',-9.29,32.77],['Juba',4.85,31.6],['Arua',3.02,30.91],['Addis Ababa',9.03,38.74],['Metema',12.95,36.16],['Asmara',15.34,38.93],['Massava',15.61,39.47],['Cibuti',11.59,43.15],['Mogadişu',2.04,45.34],['Antananarivo',-18.91,47.53],['Port Louis',-20.16,57.5],['Saint-Denis',-20.88,55.45],['Mamoudzou',-12.78,45.23],['Victoria SC',-4.62,55.45],['Um Hajer',14.3,36.63],['Rodrigues',-19.68,63.42]],
  ['south_africa',['Cape Town',-33.92,18.42],['Cape Point',-34.35,18.49],["L'Agulhas",-34.83,20],['Gqeberha',-33.96,25.61],['East London',-33.02,27.91],['Durban',-29.86,31.03],['Johannesburg',-26.2,28.05],['Maseru',-29.31,27.48],['Maputo',-25.97,32.58],['Beira',-19.84,34.84],['Ilha de Moçambique',-15.035,40.735],['Palma',-10.77,40.47],['Lilongwe',-13.97,33.79],['Nakonde',-9.34,32.75],['Mbala',-8.84,31.37],['Chililabombwe',-12.36,27.83],['Lusaka',-15.42,28.28],['Harare',-17.83,31.05],['Livingstone',-17.85,25.86],['Oshikango',-17.4,15.89],['Windhoek',-22.57,17.08],['Walvis Bay',-22.96,14.5],['Lüderitz',-26.65,15.155]],
  [undefined,['Ceuta',35.89,-5.31],['Melilla',35.292,-2.94],['Tarifa',36.01,-5.6],['Gibraltar',36.14,-5.35],['Almería',36.84,-2.46],['Puerto del Rosario',28.5,-13.86],['Arrecife',28.96,-13.55],['Las Palmas',28.12,-15.43],['Valletta',35.9,14.51],['Iraklio',35.34,25.13],['Gazze',31.5,34.46],['Eilat',29.55,34.95],['Akabe',29.53,35],['Cidde',21.5,39.17],['Moha',13.32,43.25],['Aden',12.8,45.03],['Funchal',32.65,-16.91]]])
  for(const [name,lat,lon] of places)assert.equal(at(lat,lon),id,name);

assert.ok(!leftRegion('italy',43.775,7.5)&&!leftRegion('italy',45.835,9.025),'the border strip belongs to both');
// The outlines of neighbours only touch: after a flight the set of the last
// country does not stay over the cities of the next.
for(const [name,lat,lon] of [['Toronto',43.65,-79.38],['Ottawa',45.42,-75.7],['Montréal',45.5,-73.57],['Vancouver',49.28,-123.12],['Winnipeg',49.9,-97.14],['New York',40.75,-73.99],['Boston',42.36,-71.06],['Washington',38.9,-77.03],['Philadelphia',39.95,-75.16],
  ['Miami',25.77,-80.19],['Orlando',28.54,-81.38],['Los Angeles',34.05,-118.25],['Las Vegas',36.17,-115.14],['Chicago',41.88,-87.63],['Atlanta',33.75,-84.39],['Seattle',47.61,-122.33],['Denver',39.74,-104.99],
  ['Kahire',30.05,31.24],['Hartum',15.6,32.53],['Kazablanka',33.59,-7.61],['Tunus',36.8,10.18],['Trablus',32.89,13.18],['Lagos',6.45,3.39],['Dakar',14.67,-17.44],['Kinşasa',-4.32,15.31],['Nairobi',-1.28,36.82],['Addis Ababa',9.03,38.74],['Cape Town',-33.92,18.42],['Johannesburg',-26.2,28.05],['Lusaka',-15.42,28.28]])
  for(const r of regions)assert.equal(leftRegion(r.id,lat,lon),r.id!==at(lat,lon),r.id+' over '+name);
assert.ok(leftRegion('italy',43.7,7.0)&&leftRegion('italy',48.86,2.35)&&leftRegion('nowhere',41.9,12.48));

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
  // A tower of a shared cell takes one of the towers' own colours.
  for(const list of r.towers?[r.towers.office,r.towers.flats]:[])assert.equal(common(list.length,r.towers.tints.length),1,r.id+' towers');
  for(const c of r.cells)assert.ok(c.tints.filter(t=>Math.max(...t)>=250&&Math.min(...t)<190).length<=1,c.name+' has a palette brighter than its ground');
}
// A district with heights of its own needs a core that reaches the centre of
// its cell, or its 5 m stay.
for(const id of ['egypt','maghreb','west_africa','east_africa','south_africa'])for(const [lat,lon,,,low] of by(id).quarters.filter(q=>q[4])) {
  const n=16384,x=(lon+180)/360*n,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*n/2,k=Math.cos(lat*Math.PI/180)*111195;
  const LON=(Math.floor(x)+.5)*360/n-180,LAT=Math.atan(Math.sinh(Math.PI*(1-2*(Math.floor(y)+.5)/n)))*180/Math.PI;
  const plan={area:200,perimeter:60,height:5,base:0,zone:'',cx:(lon-LON)*k,cz:(LAT-lat)*111195};
  const raised=Array.from({length:200},(_,seed)=>regionalHeight({...plan,seed},LAT,LON)).filter(h=>h!==5);
  assert.ok(low[0]>=4&&low[1]<=32&&low[1]<low[0]*3.5,id+' range at '+lat);
  assert.ok(raised.length>100&&raised.every(h=>h>=low[0]&&h<=low[1]),id+' heights at '+lat+','+lon+': '+raised.length);
}
// South of the Sahara the tall blocks of an old centre end in a terrace.
for(const [id,lat,lon] of [['west_africa',14.669,-17.434],['east_africa',-1.285,36.8215],['south_africa',-26.2045,28.043]]) {
  const sheets=height=>part(town(lat,lon,{height}),s=>s.roof===by(id).roof),limit=by(id).pitched[1];
  assert.ok(sheets(limit-1)>.45&&sheets(limit+6)<.35,id+' roofs '+sheets(limit-1)+' '+sheets(limit+6));
}
// No shops in the Bo-Kaap; the tombs of Giza are bare stone; coral on the coast.
assert.ok(town(-33.9205,18.4153).every(s=>!s.ground),'homes of the Bo-Kaap');
assert.ok(town(29.9765,31.1315,{height:5}).every(s=>s.wall.name==='blank_stucco'),'tombs of Giza');
assert.equal(part(town(-1.285,36.8215),s=>s.wall.name==='east_africa_swahili'),0);
assert.equal(part(town(.314,32.58),s=>s.wall.name==='east_africa_swahili'),0,'Kampala');
for(const [lat,lon] of [[29.8712,31.2166],[29.8693,31.2195],[25.7188,32.6573],[25.7168,32.6556],[25.6997,32.6391],[25.7382,32.6065]])
  assert.ok(town(lat,lon,{height:5}).every(s=>/^blank/.test(s.wall.name)&&!s.ground),'monument at '+lat+','+lon);
// Towers and podiums whose outline the map hides stand at their own height.
for(const [lat,lon,height] of [[30.05546,31.2299,120],[6.4373,3.42779,20],[6.43617,3.42779,60],[6.43415,3.42565,6],[6.43648,3.44002,50],[6.42369,3.46437,15],[9.0411,7.47679,16],[-4.05584,39.67293,8],[-26.17616,28.0464,12]])
  assert.equal(wholePalace({cx:0,cz:0},lat,lon),height,'outline at '+lat+','+lon);
// Every core and monument lies in its own country.
for(const r of regions)for(const [lat,lon] of [...r.cores,...r.places,...r.quarters])assert.equal(at(lat,lon),r.id,lat+','+lon);
// Districts of one kind, also for a building away from the centre of its cell.
for(const [lat,lon,plan,name,least,most] of [[51.4965,-.151,{},'uk_stucco',.7,.9],[51.4992,-.1535,{},'uk_stucco',.9,1],[51.4945,-.178,{},'uk_stucco',.6,.9],[48.8556,2.3655,{},'france_brick',.6,.8],[51.5135,-.14,{},'uk_stucco',.2,.45],[51.5135,-.14,{cx:-760,cz:1890},'uk_stucco',.7,.9],
  [40.692,-73.995,{},'us_northeast_brownstone',.6,.8],[40.721,-73.986,{},'us_northeast_tenement',.6,.8],[25.781,-80.132,{},'us_florida_deco',.6,.8],[25.787,-80.1335,{},'us_florida_mediterranean',.85,1],[25.75,-80.263,{},'us_florida_mediterranean',.6,.8],
  [34.0465,-118.25,{},'us_southwest_loft',.6,.8],[41.8815,-87.63,{},'us_central_loop',.6,.8],[41.92,-87.65,{},'us_central_greystone',.6,.8],[43.656,-79.4,{},'canada_bay_and_gable',.6,.8],[45.525,-73.59,{},'canada_plex',.65,.85],
  [55.9505,-3.1935,{},'uk_portland',.45,.7],[50.6372,3.0634,{},'france_brick',.45,.7],[48.8698,2.3338,{},'france_brick',0,.05],
  [30.0485,31.2395,{},'egypt_downtown',.6,.85],[33.6005,-7.6185,{},'maghreb_medina',.85,1],[33.592,-7.614,{},'maghreb_deco',.6,.85],[31.63,-7.99,{},'maghreb_earth',.6,.9],[36.768,3.056,{},'maghreb_front',.6,.85],[6.4555,3.3985,{},'west_africa_brazilian',.6,.85],
  [-6.1625,39.1895,{},'east_africa_swahili',.85,1],[-1.315,36.895,{},'east_africa_tenement',.6,.85],[-33.9205,18.4153,{},'south_africa_bokaap',.85,1],[-33.914,18.388,{},'south_africa_facebrick',.55,.8]]) {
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
  // The sides of a bay in Brooklyn show one window each.
  const slim=by('us_northeast').named.us_northeast_brownstone;
  assert.ok(tooNarrow(slim,1.1)&&!tooNarrow(slim,1.3)&&!tooNarrow(by('us_northeast').named.us_northeast_tenement,1.3));
  assert.deepEqual([1.3,2.5,2.6,5,9].map(l=>repeats(slim,l)),[.25,.25,.5,.5,1]);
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
// The cities of North America, their suburbs and their towers.
for(const [id,inner,outer,old,house,flat] of [['us_northeast',[40.727,-74],[40.9,-73.4],'us_northeast_tenement','us_northeast_frame','us_northeast_apartments'],['us_florida',[25.775,-80.195],[25.95,-80.3],'us_florida_deco','us_florida_block','us_florida_condominium'],
  ['us_southwest',[34.06,-118.28],[34.2,-118.5],'us_southwest_flats','us_southwest_ranch','glass_res'],['us_central',[41.905,-87.63],[41.75,-88.1],'us_central_brick','us_central_frame','us_central_international'],['canada',[43.65,-79.38],[43.8,-79.6],'canada_bay_and_gable','canada_house','glass_res']]) {
  const r=by(id),middle=town(...inner),suburb=town(...outer),homes=town(...outer,{area:120,height:6}),flats=town(...inner,{area:700,height:95,tags:{building:'apartments'}}),offices=town(...inner,{area:900,height:120,tags:{building:'office'}});
  for(const s of [...middle,...suburb,...homes])assert.ok(s.wall.regional&&s.wall.name.startsWith(id+'_'),s.wall.name);
  assert.ok(part(middle,s=>s.wall.name===old)>.35,id+' old town');
  assert.ok(part(homes,s=>s.wall.name===house)>.6&&part(homes,s=>s.roof===r.roof)>.8,id+' houses');
  assert.ok(part(flats,s=>s.wall.name===flat)>.3,id+' flats '+part(flats,s=>s.wall.name===flat));
  assert.ok(new Set(offices.map(s=>s.wall.name)).size>4&&offices.every(s=>s.tower&&s.ground===named.gf_lobby),id+' offices');
  for(const s of [...flats,...offices])assert.ok(s.wall.height>5&&s.tint.length===3);
}
// Flat roofs of screed in the north of Africa, sheets and tiles in the south.
for(const [id,inner,outer,house,flat] of [['egypt',[30.075,31.247],[30.3,31.5],'egypt_redbrick',1],['maghreb',[33.58,-7.63],[33.45,-7.5],'maghreb_medina',1],['west_africa',[6.53,3.355],[6.75,3.6],'west_africa_bungalow',0],
  ['east_africa',[-1.285,36.835],[-1.35,36.6],'east_africa_bungalow',0],['south_africa',[-33.93,18.43],[-33.9,18.65],'south_africa_suburb',0]]) {
  const r=by(id),middle=town(...inner),suburb=town(...outer),homes=town(...outer,{area:120,height:5}),flats=town(...inner,{area:700,height:95,tags:{building:'apartments'}});
  for(const s of [...middle,...suburb,...homes])assert.ok(s.wall.regional&&s.wall.name.startsWith(id+'_'),s.wall.name);
  assert.ok(part(homes,s=>s.wall.name===house)>.35&&part(homes,s=>s.roof===r.roof)>.85,id+' houses');
  assert.equal(part([...middle,...homes],s=>s.pitched)>0,!flat,id+' hips and gables');
  for(const w of new Set([...r.old,...r.modern,...r.houses]))
    assert.ok(new Set([...middle,...suburb,...homes].filter(s=>s.wall===w).map(s=>s.tint.join())).size>=w.tints.length-1,w.name);
  for(const s of flats)assert.ok(s.wall.height>5&&s.tint.length===3);
}
{
  // Ten metres are a house in the suburbs of New York, with its shingles. An
  // old row of that height keeps its flat roofs, other countries their 9 m.
  const r=by('us_northeast'),at=(lat,lon)=>town(lat,lon,{area:100,height:10}),shingled=s=>s.roof===r.roof;
  assert.ok(part(at(40.6714,-73.979),shingled)<.12,'flat roofs in Park Slope');
  assert.ok(part(at(40.9,-74.05),s=>s.wall.name==='us_northeast_frame')>.6&&part(at(40.9,-74.05),shingled)>.8,'wooden suburb');
  assert.ok(part(at(41.75,-88.1),s=>by('us_central').modern.includes(s.wall))>.8,'the limit of 9 m elsewhere');
}
for(const [lat,lon,height,wall] of [[48.8462,2.3459,75,'france_civic'],[48.872,2.3316,70,'france_civic'],[48.858,2.349,52,'france_civic'],[48.8764,2.3188,70,'france_civic'],[51.51877,-.12616,20,'uk_portland'],[51.4993,-.1273,43,'uk_portland'],[51.5009,-.1774,44,'uk_victorian'],[51.4962,-.1395,82,'uk_victorian'],[30.0478,31.2336,20,'egypt_mamluk'],[-33.9254,18.4237,30,'south_africa_sandstone'],[-1.2899,36.8198,30,'east_africa_civic'],[-33.9259,18.4276,9,'blank_stucco'],[31.62409,-7.99328,69,'blank_stucco']]) {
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
for(const [lat,lon] of [[41.8986,12.4768],[41.85,12.6],[45.2,10.5],[48.8698,2.3338],[48.93,2.49],[51.5135,-.15],[51.4985,-.153],[51.6,-.33],[40.75,-73.98],[40.9,-73.4],[25.785,-80.134],[34.05,-118.25],[34.2,-118.5],[41.88,-87.63],[43.65,-79.38],[45.525,-73.59],
  [30.05,31.25],[30.3,31.5],[33.59,-7.61],[6.455,3.393],[6.75,3.6],[-1.285,36.822],[-33.92,18.42],[-26.1,28.2]])for(let i=1;i<=600;i++) {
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
for(const [lat,lon] of [[41.8986,12.4768],[41.7,12.9],[48.8698,2.3338],[48.93,2.49],[51.5135,-.14],[51.6,-.33],[40.75,-73.98],[40.9,-73.4],[25.785,-80.134],[34.2,-118.5],[41.88,-87.63],[43.8,-79.6],[30.05,31.25],[33.45,-7.5],[6.455,3.393],[-1.35,36.6],[-33.92,18.42]])for(let i=1;i<=900;i++) {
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
// A region may name its own walls for towers. Italy borrows a list here.
{
  const tower=(key,o={},lat=41.9,lon=12.48,sets)=>styleFor({area:900,height:90,base:0,zone:'',tags:{},key,...o},lat,lon,sets);
  const look=s=>JSON.stringify([s.wall.name,s.side.name,s.roof.name,s.tint,s.ground?.name]);
  const uses=[{},{tags:{building:'apartments'}},{tags:{building:'office'},height:40}];
  const special=[{tags:{building:'apartments',colour:'#884422'}},{tags:{'building:material':'glass'}},{tags:{building:'tower'}},{zone:'industrial'}];
  const all=[...uses,...special],keys=Array.from({length:400},(_,i)=>rnd(i+1));
  const before=all.map(o=>keys.map(k=>look(tower(k,o)))),elsewhere=keys.map(k=>look(tower(k,{},37.79,-122.27)));
  const packed=uses.map(o=>keys.map(k=>tower(k,o,41.9,12.48,false)));
  const read=(s,k,height=90)=>regionalSkyline({wall:s.wall,side:s.wall,roof:s.roof,tint:s.tint.map((v,i)=>i===1?Math.round(Math.round(v*63/255)*255/63):Math.round(Math.round(v*31/255)*255/31)),roofTint:s.roofTint},
    41.9,12.48,{height,seed:k>>>24,area:900},named,mineral);
  packed[0].slice(0,50).forEach((s,i)=>assert.equal(read(s,keys[i]).wall,s.wall,'no list, no change'));
  italy.towers={office:['deco_stone','glass_dark',italy.named.italy_umbertino],flats:[italy.named.italy_brick_flats,'glass_res'],tints:[[200,180,160],[90,90,90]]};
  uses.forEach((o,n)=>keys.forEach((k,i)=>{
    const s=tower(k,o),far=read(packed[n][i],k,o.height);
    const flats=!/^(glass_(?!res)|office|piers|grid|ribbon|deco)/.test(packed[n][i].wall.name);
    assert.ok(italy.towers[flats?'flats':'office'].some(w=>(w.name||w)===s.wall.name),s.wall.name);
    assert.equal(far.wall,s.wall);assert.deepEqual(far.tint,s.tint);
    assert.equal(!!far.tower.home,!!s.tower.home);
  }));
  assert.ok(new Set(keys.map(k=>tower(k).wall.name)).size>2);
  // A recorded colour or material, a chimney or a hall keep their own.
  special.forEach((o,n)=>keys.forEach((k,i)=>{
    assert.equal(look(tower(k,o)),before[uses.length+n][i]);
    if(!o.tags?.['building:material']){const far=tower(k,o,41.9,12.48,false);assert.equal(read(far,k).wall,far.wall);}
  }));
  assert.deepEqual(keys.map(k=>look(tower(k,{},37.79,-122.27))),elsewhere);
  delete italy.towers;
  assert.deepEqual(all.map(o=>keys.map(k=>look(tower(k,o)))),before);
}
// Unmeasured blocks (5 m in the tiles) of an old town get its usual height,
// near and far alike. Measured ones, villages and other countries stay.
{
  const tall=(lat,lon,o)=>Array.from({length:256},(_,seed)=>regionalHeight({area:300,height:5,base:0,seed,cx:0,cz:0,...o},lat,lon));
  const rome=tall(41.8986,12.4768),raised=rome.filter(h=>h>5);
  assert.ok(raised.length>230&&raised.every(h=>h>=12&&h<=21.2));
  assert.ok(new Set(raised.map(Math.round)).size>7,'no flat top over the town');
  assert.ok(tall(41.8986,12.4768,{area:90}).every(h=>h===5||h>=8&&h<=13));
  for(const [lat,lon,o] of [[41.8986,12.4768,{height:5.1}],[41.8986,12.4768,{base:2}],[41.8986,12.4768,{area:40}],[41.7,12.9],[40.42,-3.7],[41.8922,12.4862]])
    assert.deepEqual(new Set(tall(lat,lon,o)).size,1,lat+' keeps its height');
  // The cities of North America have ranges of their own.
  for(const [lat,lon,id,low] of [[40.76,-73.978,'us_northeast'],[25.785,-80.134,'us_florida'],[34.055,-118.262,'us_southwest'],[41.885,-87.635,'us_central'],[43.655,-79.395,'canada'],[30.083,31.245,'egypt'],[33.58,-7.63,'maghreb'],[6.53,3.355,'west_africa'],[.314,32.58,'east_africa'],[-29.117,26.217,'south_africa'],[-33.9205,18.4153,'south_africa',[4,7.5]],[25.75,-80.263,'us_florida',[4.5,7]]]) {
    const [least,most]=low||by(id).rise,up=tall(lat,lon).filter(h=>h!==5),small=tall(lat,lon,{area:90}).filter(h=>h!==5);
    assert.ok(up.length>220&&[...up,...small].every(h=>h>=least&&h<=most),id+' heights at '+lat);
    assert.ok(Math.max(...up)>most-(most-least)*.05,id+' reaches its top');
  }
  // A district with a height range of its own, and only that district.
  {
    const italy=regionAt(41.8986,12.4768),q=[41.8986,12.4768,400,[italy.old[0]],[5.5,11.5]];
    const own=italy.quarters;italy.quarters=[...own,q];
    const blocks=tall(41.8986,12.4768).filter(h=>h!==5),small=tall(41.8986,12.4768,{area:90}).filter(h=>h!==5);
    assert.ok(blocks.length>200&&blocks.every(h=>h>7&&h<=11.5)&&small.every(h=>h>=5.5&&h<9.2));
    assert.ok(tall(41.8986,12.4768,{cx:900}).some(h=>h>11.5),'only inside the district');
    // The range of the whole country gives way to that of the district.
    italy.rise=[6,16];
    assert.ok(tall(41.8986,12.4768).every(h=>h<=11.5));
    const wide=tall(41.8986,12.4768,{cx:900}).filter(h=>h!==5);
    assert.ok(wide.length>200&&wide.every(h=>h>=10&&h<=16)&&wide.some(h=>h>14));
    delete italy.rise;
    italy.quarters=own;
    assert.deepEqual(tall(41.8986,12.4768),rome);
  }
  // A town wall: 900 m² in a strip four metres wide.
  assert.equal(new Set(tall(41.8986,12.4768,{area:900,perimeter:450})).size,1);
  assert.ok(new Set(tall(41.8986,12.4768,{area:900,perimeter:150})).size>7);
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
    m.visit(40.42,-3.7);await m.load();await settle();
    assert.equal(asked.length,0,'no set over Madrid yet');
    m.visit(41.9,12.48);await settle();
    assert.deepEqual(asked.sort(),['italy/128/albedo.webp','italy/128/mat.webp','italy/128/nrm.webp']);
    assert.equal(stats.cityRegion,'italy');
    assert.equal(copies.length,3);
    assert.ok(copies.every(([w,d,z])=>w===128&&d===8&&z===cells.length));
    for(let i=0;i<50;i++)m.visit(41.9,12.48);
    m.visit(40.42,-3.7);now+=1e6;m.visit(45.46,9.19);await settle();
    assert.equal(asked.length,3,'still resident after an excursion');
    // Across the Channel one set replaces the other.
    m.visit(48.86,2.35);await settle();assert.equal(stats.cityRegion,'france');
    now+=1e6;m.visit(51.51,-.12);await settle();assert.equal(stats.cityRegion,'uk');
    assert.equal(asked.length,9);assert.equal(copies.length,9);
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
  buildings.push([square(...palace,200),{render_height:11,render_min_height:4,hide_3d:true}],[square(...other,100),{render_height:19,hide_3d:true}]);
  const plans=footprints(layer(buildings),span,x,y,zones);
  assert.equal(plans.filter(p=>p.tags.hide_3d).length,1);
  assert.equal(plans.find(p=>p.tags.hide_3d).height,21);
  assert.equal(plans.find(p=>p.tags.hide_3d).base,0);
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
