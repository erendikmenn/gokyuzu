// Country building sets: who gets one, what a building looks like there,
// and that the set of only one country is copied, whole or not at all.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {extrudeCity} from '../src/maps/world/city-extrusion.js';
import {footprints} from '../src/maps/world/city-footprints.js';
import {cityZones} from '../src/maps/world/city-zones.js';
import {cells,named,repeats,storeys,styleFor,tooNarrow,layerName} from '../src/maps/world/city-styles.js';
import {regions,regionAt,leftRegion,regionalHeight,regionalLayer,fallbacks,standIns,regionalSkyline,regionalStyle,regionalPlace,wholePalace,buried} from '../src/maps/world/city-regions.js';
import {spareLayers,sheetLayers,regionalFolder,fillRegion} from '../src/maps/world/city-regional.js';
import {mineral} from '../src/maps/world/city-facade-palette.js';
import {facadePlan} from '../src/maps/world/city-facade.js';
import {cityMaterials} from '../src/maps/world/city-materials.js';
import {side} from '../src/maps/world/city-preview-data.js';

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
    const f=named[standIns(r)[i]];
    // Gravel has no joints, so its size does not show.
    assert.ok(f.name==='roof_gravel'||Math.abs(c.width/f.width-1)<.3&&Math.abs(c.height/f.height-1)<.35,c.name+' repeats like '+f.name);
    assert.equal(c.floors,f.floors,c.name);
    // Pure white on layer 43 is the flag of a native map.
    for(const t of c.tints)assert.ok(t.length===3&&t.every(v=>Number.isInteger(v)&&v>=0&&v<=250),c.name);
  }
  // The red of a tiled roof is either in its picture or in its tints. A red
  // tint over red tiles is as wrong as slate over them.
  const roof=r.cells[7],neutral=roof.tints.every(t=>t[0]<1.5*t[2]);
  assert.equal(!!r.clay,neutral&&/_(tiles|pantiles|coppi|teja|terrat|azotea|clay|telha|canal)$/.test(roof.name),r.id+' says whether the picture of its roof is red');
  for(const use of ['old','modern','houses','commerce','civic'])
    assert.ok(r[use].length&&r[use].every(c=>c&&c.index<cells.length+6),r.id+' '+use);
  // A misspelt wall would leave a whole map cell without buildings.
  for(const [lat,lon,,walls] of r.quarters)assert.ok(walls.length&&walls.every(c=>c?.index>=cells.length&&c.index<cells.length+6),r.id+' walls of the district at '+lat+','+lon);
  for(const wall of r.towers?[...r.towers.office,...r.towers.flats]:[])assert.ok(wall.regional||named[wall],r.id+' tower wall '+wall);
  assert.ok(!r.deck||named[r.deck],r.id+' deck '+r.deck);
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
  ['Quimper',47.99,-4.1],['Cherbourg',49.64,-1.62],['Rennes',48.11,-1.68],['Nantes',47.22,-1.55],['Dijon',47.32,5.04],['Besançon',47.24,6.02],['Le Havre',49.49,.11],['Reims',49.25,4.03],['Poitiers',46.58,.34],['Saint-Benoît',46.553,.343],['Montluçon',46.33,2.6],['Forbach',49.19,6.9],['Saint-Louis',47.59,7.56],['Auderville',49.715,-1.935],['Longwy',49.52,5.76],['Delle',47.51,6.99]])
  assert.equal(at(lat,lon),'france',name);
for(const [name,lat,lon] of [['London',51.51,-.12],['Dover',51.13,1.31],['Brighton',50.82,-.14],['Plymouth',50.37,-4.14],['Penzance',50.12,-5.54],['Cardiff',51.48,-3.18],['Holyhead',53.31,-4.63],['Liverpool',53.41,-2.99],['Hull',53.74,-.34],
  ['Norwich',52.63,1.3],['Great Yarmouth',52.61,1.73],['Newcastle',54.97,-1.61],['Edinburgh',55.95,-3.19],['Glasgow',55.86,-4.25],['Aberdeen',57.15,-2.09],['Inverness',57.48,-4.22],['Stornoway',58.21,-6.39],['Kirkwall',58.98,-2.96],['Lerwick',60.15,-1.14],
  ['Belfast',54.6,-5.93],['Derry',55,-7.32],['Enniskillen',54.34,-7.64],['Newry',54.18,-6.34],['Armagh',54.35,-6.65],['Strabane',54.827,-7.465],['Aughnacloy',54.41,-6.97],['Newtownbutler',54.18,-7.36],['Belleek',54.48,-8.09],
  ['Castlederg',54.71,-7.59],['Crossmaglen',54.077,-6.61],['Warrenpoint',54.1,-6.25],['Kilkeel',54.06,-6]])
  assert.equal(at(lat,lon),'uk',name);
// The clay roofs of the south have a set of their own.
for(const [id,towns] of Object.entries({
  midi:[['Marseille',43.3,5.37],['Nice',43.7,7.26],['Cannes',43.55,7.015],['Monaco',43.74,7.42],['Menton',43.775,7.5],['Saint-Tropez',43.272,6.64],['Toulon',43.12,5.93],['Avignon',43.95,4.81],['Montpellier',43.61,3.88],['Perpignan',42.7,2.89],['Toulouse',43.6,1.44],['Bordeaux',44.84,-.58],
    ['Arcachon',44.66,-1.17],['La Rochelle',46.16,-1.15],['Limoges',45.83,1.26],['Clermont-Ferrand',45.78,3.08],['Lyon',45.76,4.84],['Grenoble',45.19,5.72],['Annecy',45.9,6.13],['Chamonix',45.923,6.87],['Briançon',44.9,6.64],['Ajaccio',41.92,8.74],['Bastia',42.7,9.45],['Bonifacio',41.387,9.16]],
  portugal:[['Lisboa',38.71,-9.14],['Almada',38.68,-9.16],['Cascais',38.697,-9.42],['Porto',41.15,-8.61],['Coimbra',40.21,-8.43],['Braga',41.55,-8.42],['Évora',38.57,-7.91],['Faro',37.016,-7.935],['Sagres',37.01,-8.94],['Bragança',41.806,-6.757],['Funchal',32.65,-16.91],['Porto Santo',33.06,-16.34],
    ['Ponta Delgada',37.74,-25.67],['Angra',38.655,-27.22],['Praia da Vitória',38.733,-27.067],['Graciosa',39.086,-28.003],['Horta',38.535,-28.63],['Santa Cruz das Flores',39.455,-31.13],['Corvo',39.67,-31.11],['Santa Maria',36.95,-25.1]],
}))for(const [name,lat,lon] of towns) {
  assert.equal(at(lat,lon),id,name);
  if(!['Menton','Briançon','Bragança'].includes(name))for(const r of regions)assert.ok(r.id===id||leftRegion(r.id,lat,lon),name+' keeps the set of '+r.id);
}
for(const [name,lat,lon] of [['Basel',47.555,7.59],['Lausanne',46.52,6.63],['Genève',46.2,6.14],
  ['Neuchâtel',46.99,6.93],['Saint Helier',49.19,-2.1],
  ['Dublin',53.35,-6.26],['Dundalk',54.0,-6.4],['Letterkenny',54.95,-7.73],['Sligo',54.27,-8.47],['Monaghan',54.25,-6.97],['Emyvale',54.34,-6.96],['Clones',54.18,-7.23],['Castleblayney',54.12,-6.74],
  ['Lifford',54.835,-7.48],['Pettigo',54.55,-7.83],['Muff',55.07,-7.27],['Moville',55.19,-7.04],['Ballybay',54.13,-6.9],['Porrentruy',47.415,7.075]])
  assert.equal(at(lat,lon),undefined,name);

// The middle of Europe. No two of the outlines may claim the same town.
for(const [id,towns] of Object.entries({
  germany:[['Berlin',52.52,13.4],['Hamburg',53.55,9.99],['München',48.14,11.58],['Köln',50.94,6.96],['Aachen',50.776,6.084],['Saarbrücken',49.235,7],['Freiburg',47.99,7.85],['Karlsruhe',49.01,8.4],['Konstanz',47.663,9.175],['Lindau',47.546,9.684],['Passau',48.574,13.46],
    ['Görlitz',51.155,14.985],['Frankfurt (Oder)',52.343,14.553],['Rostock',54.09,12.13],['Binz',54.4,13.61],['Westerland',54.91,8.31],['Flensburg',54.785,9.435],['Emden',53.367,7.206],['Borkum',53.588,6.67],['Kehl',48.572,7.81],['Trier',49.756,6.64],['Garmisch',47.49,11.09],
    ['Weil am Rhein',47.593,7.62],['Fehmarn',54.44,11.19],['Usedom',53.95,14.16],['Kleve',51.787,6.14],['Bad Schandau',50.918,14.155]],
  netherlands:[['Amsterdam',52.37,4.9],['Rotterdam',51.92,4.48],['Maastricht',50.849,5.69],['Groningen',53.22,6.57],['Vlissingen',51.443,3.573],['Texel',53.055,4.8],['Schiermonnikoog',53.48,6.16],['Delfzijl',53.33,6.92],['Enschede',52.22,6.89],['Venlo',51.37,6.17],
    ['Heerlen',50.888,5.98],['Sluis',51.308,3.386],['Terneuzen',51.335,3.828],['Den Haag',52.08,4.31],['Roosendaal',51.53,4.465]],
  belgium:[['Bruxelles',50.85,4.35],['Antwerpen',51.22,4.4],['Brugge',51.21,3.22],['Oostende',51.23,2.92],['Knokke',51.35,3.287],['Tournai',50.605,3.39],['De Panne',51.1,2.59],['Liège',50.64,5.57],['Eupen',50.63,6.03],['Arlon',49.683,5.815],['Luxembourg',49.61,6.13],
    ['Esch-sur-Alzette',49.495,5.98],['Dudelange',49.48,6.09],['Clervaux',50.055,6.03],['Mons',50.454,3.952],['Kortrijk',50.828,3.265],['Bouillon',49.795,5.067]],
  czechia:[['Praha',50.0875,14.42],['Brno',49.195,16.61],['Ostrava',49.835,18.29],['Cheb',50.08,12.37],['Děčín',50.78,14.21],['Znojmo',48.855,16.05],['Břeclav',48.759,16.88],['Český Krumlov',48.81,14.315],['Karlovy Vary',50.23,12.87],['Liberec',50.767,15.056],['Náchod',50.417,16.163],['Aš',50.224,12.195],['Mikulov',48.806,16.638]],
  austria:[['Wien',48.21,16.37],['Graz',47.07,15.44],['Innsbruck',47.2685,11.3935],['Klagenfurt',46.6245,14.308],['Linz',48.305,14.286]],
  hungary:[['Budapest',47.5,19.05],['Debrecen',47.531,21.625],['Szeged',46.2535,20.148],['Pécs',46.076,18.228]],
  poland:[['Warszawa',52.23,21.01],['Kraków',50.06,19.94],['Gdańsk',54.35,18.65],['Wrocław',51.11,17.03],['Szczecin',53.43,14.55],['Białystok',53.13,23.16]],
  denmark:[['København',55.68,12.57],['Aarhus',56.156,10.21],['Aalborg',57.048,9.92],['Esbjerg',55.4665,8.4525],['Rønne',55.1,14.7],['Tønder',54.94,8.86],['Gedser',54.575,11.93]],
  scandinavia:[['Stockholm',59.33,18.06],['Malmö',55.605,13],['Göteborg',57.7,11.97],['Oslo',59.91,10.74],['Bergen',60.39,5.32],['Tromsø',69.65,18.96],['Helsinki',60.17,24.94],['Mariehamn',60.1,19.94],['Visby',57.64,18.29]],
  baltics:[['Rīga',56.95,24.11],['Tallinn',59.437,24.745],['Vilnius',54.68,25.28],['Klaipėda',55.707,21.134],['Kuressaare',58.253,22.485]],
  russia:[['Moskva',55.75,37.62],['Sankt-Peterburg',59.93,30.33],['Kaliningrad',54.71,20.51],['Murmansk',68.97,33.075],['Sochi',43.585,39.72],['Novosibirsk',55.03,82.92],['Vladivostok',43.116,131.885],['Anadyr',64.735,177.51],['Provideniya',64.42,-173.23]],
}))for(const [name,lat,lon] of towns) {
  assert.equal(at(lat,lon),id,name);
  // Whatever set was there before, this city gets its own. The ones listed are within reach of a border.
  if(!['Kehl','Weil am Rhein','Sluis','Aš','Dudelange','Bouillon','Lindau','Passau','Frankfurt (Oder)','Flensburg','Usedom','Náchod','Mikulov'].includes(name))
    for(const r of regions)assert.ok(r.id===id||leftRegion(r.id,lat,lon),name+' keeps the set of '+r.id);
}
for(const [name,lat,lon] of [['Wrocław',51.11,17.03],['Szczecin',53.43,14.55],['Świnoujście',53.91,14.25],['Zgorzelec',51.15,15.01],['Słubice',52.35,14.565],['Tønder',54.94,8.86],['Sønderborg',54.91,9.79],['Gedser',54.575,11.93],['Rødbyhavn',54.655,11.35],
  ['Kreuzlingen',47.645,9.17],['Schaffhausen',47.697,8.634],['Bregenz',47.503,9.747],['Salzburg',47.8,13.045],['Braunau',48.257,13.035],['Schärding',48.457,13.43],['Kufstein',47.583,12.17],['Wien',48.21,16.37],['Bratislava',48.144,17.11],['Gmünd',48.768,14.985],['Cieszyn',49.75,18.635],['Kudowa',50.443,16.243],['Skalica',48.845,17.226]])
  assert.ok(!/^(germany|netherlands|belgium|czechia)$/.test(at(lat,lon)),name);

// The game asks with the middle of a map cell of up to 1.7 km, so a border
// town needs the outline to pass on the right side of its cell. Left out:
// Echternacherbrück, České Velenice and Halluin, which share a cell with the
// town across the border.
const middleOf=(lat,lon)=>{
  const n=16384,x=Math.floor((lon+180)/360*n),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n);
  return [Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/n)))*180/Math.PI,(x+.5)/n*360-180];
};
for(const [id,towns] of Object.entries({
  germany:`Kiefersfelden 47.613,12.19; Glücksburg 54.834,9.55; Aachen 50.776,6.084; Kehl 48.573,7.81; Breisach 48.029,7.58; Neuenburg 47.815,7.565; Weil 47.594,7.62; Rheinfelden 47.561,7.792; Waldshut 47.623,8.215; Konstanz 47.6603,9.1755;
    Meersburg 47.694,9.271; Lindau 47.546,9.684; Freilassing 47.837,12.98; Laufen 47.94,12.93; Burghausen 48.16,12.83; Passau 48.574,13.465; Simbach 48.266,13.023;
    Görlitz 51.156,14.988; BadMuskau 51.545,14.72; Guben 51.95,14.715; Frankfurt/O 52.343,14.552; Forst 51.735,14.64; Schwedt 53.06,14.283; Flensburg 54.785,9.435; List 55.018,8.43;
    Trier 49.756,6.641; Perl 49.473,6.387; Saarbrücken 49.234,6.996; Kleinblittersdorf 49.158,7.037; Bitburg 49.97,6.525; Wörth 49.05,8.27; BadBergzabern 49.103,7.999;
    Zweibrücken 49.248,7.361; Pirmasens 49.2,7.605; Emmerich 51.834,6.245; Kleve 51.789,6.138; Gronau 52.21,7.02; Bentheim 52.303,7.16; Nordhorn 52.433,7.07;
    Emden 53.367,7.206; Herzogenrath 50.87,6.095; Heinsberg 51.063,6.096; Furth 49.309,12.842; Waldsassen 50.003,12.305; Klingenthal 50.36,12.465; Oberwiesenthal 50.42,12.97;
    Zittau 50.896,14.807; Sebnitz 50.97,14.275; BadSchandau 50.917,14.155; Füssen 47.571,10.701; Garmisch 47.492,11.095; Mittenwald 47.442,11.262; Berchtesgaden 47.63,13.002;
    Monschau 50.554,6.24; Goch 51.678,6.16; Selb 50.17,12.13; BadSäckingen 47.554,7.946; Albbruck 47.591,8.12; Glücksburg 54.835,9.552; Kiefersfelden 47.614,12.191; Obernzell 48.555,13.637;
    Rothenburg 51.334,14.969; Ostritz 51.015,14.931; Hirschfelde 50.944,14.885`,
  netherlands:`Vaals 50.7705,6.017; Maastricht 50.849,5.689; Kerkrade 50.866,6.062; Heerlen 50.888,5.98; Venlo 51.37,6.17; Roermond 51.194,5.987; Sittard 50.999,5.87;
    Nijmegen 51.847,5.863; Enschede 52.221,6.896; Oldenzaal 52.313,6.929; Winschoten 53.144,7.037; Coevorden 52.661,6.741; Terneuzen 51.335,3.828; Sluis 51.309,3.386;
    Breda 51.589,4.776; Roosendaal 51.531,4.465; BaarleNassau 51.446,4.932; Weert 51.252,5.707; Dinxperlo 51.865,6.488; Winterswijk 51.972,6.719; SasvanGent 51.227,3.799;
    Hulst 51.28,4.053; Putte 51.361,4.394; Valkenburg 50.865,5.832`,
  belgium:`Antwerp 51.22,4.401; Liège 50.643,5.573; Lanaken 50.893,5.648; Visé 50.735,5.696; Eupen 50.628,6.036; Kelmis 50.712,6.01; SanktVith 50.281,6.127; Arlon 49.683,5.816;
    Bastogne 50.003,5.715; Mouscron 50.745,3.216; Tournai 50.606,3.389; Kortrijk 50.828,3.265; DePanne 51.098,2.594; Poperinge 50.855,2.726; Menen 50.796,3.121;
    Ieper 50.851,2.886; Mons 50.454,3.952; Chimay 50.048,4.317; Couvin 50.052,4.496; Bouillon 49.794,5.067; Essen 51.468,4.468; Turnhout 51.322,4.948; Knokke 51.348,3.288;
    Maaseik 51.097,5.785; Virton 49.568,5.533; Luxembourg 49.611,6.13; Esch 49.495,5.981; Echternach 49.812,6.421; Remich 49.545,6.367; Schengen 49.47,6.363;
    Vianden 49.935,6.208; Grevenmacher 49.68,6.441; Clervaux 50.055,6.03; Dudelange 49.48,6.087; Wasserbillig 49.714,6.5; Quiévrain 50.407,3.684; Comines 50.768,3.0`,
  czechia:`Cheb 50.08,12.371; Aš 50.224,12.195; Děčín 50.777,14.21; Varnsdorf 50.912,14.618; Hrádek 50.853,14.845; Náchod 50.417,16.163; ČeskýTěšín 49.746,18.617;
    Bohumín 49.904,18.357; Ostrava 49.835,18.29; Krnov 50.09,17.703; Mikulov 48.806,16.637; Břeclav 48.759,16.882; Znojmo 48.855,16.049; ČeskýKrumlov 48.811,14.315;
    Domažlice 49.44,12.93; ŽeleznáRuda 49.137,13.235; Hodonín 48.849,17.132; Jeseník 50.229,17.205; Harrachov 50.772,15.431; Frýdlant 50.921,15.08; Hřensko 50.875,14.243;
    Vejprty 50.491,13.03`,
  france:`Strasbourg 48.583,7.746; Wissembourg 49.037,7.945; Lauterbourg 48.974,8.178; Sarreguemines 49.11,7.067; Forbach 49.188,6.9; Colmar 48.077,7.356; NeufBrisach 48.017,7.529; Chalampé 47.819,7.541; Geiswasser 47.98,7.6;
    SaintLouis 47.59,7.56; Lille 50.637,3.063; Roubaix 50.69,3.174; Wattrelos 50.701,3.215; Roncq 50.754,3.12; Willems 50.632,3.238; CondéSurLEscaut 50.45,3.589; Cousolre 50.246,4.15; Rodemack 49.471,6.239; Apach 49.46,6.373; Spicheren 49.193,6.97; Rhinau 48.321,7.704; Tourcoing 50.723,3.161; Dunkerque 51.034,2.377; BrayDunes 51.078,2.524; Hondschoote 50.98,2.585;
    Maubeuge 50.278,3.972; Valenciennes 50.358,3.523; Givet 50.138,4.824; Sedan 49.702,4.94; Longwy 49.52,5.765; Thionville 49.358,6.168; Armentières 50.687,2.881;
    Bitche 49.053,7.43; Sierck 49.44,6.36; Fumay 49.99,4.706; Seltz 48.895,8.107; Bavay 50.298,3.794`,
  austria:`Heiligenkreuz 46.989,16.261; Salzburg 47.8,13.045; Braunau 48.257,13.035; Schärding 48.456,13.431; Kufstein 47.583,12.17; Bregenz 47.503,9.747; Gmünd 48.77,14.985; Retz 48.757,15.952;
    Reutte 47.488,10.718; Oberndorf 47.943,12.943; Hallein 47.683,13.095; Seefeld 47.33,11.188; Scharnitz 47.388,11.265; Dornbirn 47.413,9.742; Feldkirch 47.237,9.598;
    Lustenau 47.427,9.66; Nauders 46.888,10.503; Gries 47.038,11.482; Sillian 46.75,12.42; Lienz 46.829,12.769; Villach 46.614,13.849; Arnoldstein 46.548,13.71;
    Bleiburg 46.59,14.8; BadRadkersburg 46.688,15.988; Spielfeld 46.706,15.637; Jennersdorf 46.938,16.142; Güssing 47.058,16.324; Oberwart 47.289,16.206;
    Rechnitz 47.305,16.44; Mattersburg 47.738,16.397; Eisenstadt 47.846,16.523; Mörbisch 47.75,16.665; Nickelsdorf 47.94,17.07; Hainburg 48.147,16.944;
    Kittsee 48.092,17.063; Marchegg 48.262,16.909; Hohenau 48.603,16.904; Drasenhofen 48.757,16.648; Laa 48.717,16.387; Hardegg 48.853,15.86; Rohrbach 48.572,13.99;
    Freistadt 48.511,14.504; Deutschkreutz 47.6,16.627`,
  hungary:`Sopron 47.6855,16.59; Kőszeg 47.389,16.541; Szentgotthárd 46.953,16.274; Mosonmagyaróvár 47.868,17.27; Hegyeshalom 47.913,17.156; Rajka 47.996,17.2; Győr 47.687,17.634;
    Komárom 47.74,18.12; Esztergom 47.7935,18.74; Balassagyarmat 48.076,19.295; Salgótarján 48.098,19.803; Sátoraljaújhely 48.395,21.655; Záhony 48.41,22.175;
    Nyíregyháza 47.956,21.717; Debrecen 47.531,21.625; Biharkeresztes 47.13,21.72; Gyula 46.645,21.275; Makó 46.215,20.479; Szeged 46.253,20.148; Baja 46.18,18.955;
    Mohács 45.993,18.683; Siklós 45.855,18.298; Barcs 45.96,17.46; Nagykanizsa 46.453,16.99; Letenye 46.432,16.725; Lenti 46.622,16.54; Fertőd 47.62,16.87;
    Zemplénagárd 48.36,22.07; Kelebia 46.197,19.617`,
  poland:`Medyka 49.806,22.93; Zgorzelec 51.15,15.01; Słubice 52.35,14.56; Gubin 51.95,14.735; Bogatynia 50.907,14.957; Cieszyn 49.75,18.635; Kudowa 50.443,16.243; Żary 51.64,15.14;
    Racibórz 50.092,18.22; Szczecin 53.425,14.55; Świnoujście 53.91,14.247; Kostrzyn 52.588,14.65; Gryfino 53.253,14.488; Lubawka 50.704,16.0; Głuchołazy 50.313,17.383;
    Paczków 50.464,17.007; Zakopane 49.299,19.95; KrynicaZdrój 49.422,20.959; Przemyśl 49.784,22.767; Hrubieszów 50.805,23.892; Terespol 52.075,23.615;
    Białowieża 52.7,23.868; Sejny 54.108,23.347; Suwałki 54.1,22.93; Gołdap 54.306,22.304; Braniewo 54.38,19.82; Krynicamorska 54.38,19.444; Bartoszyce 54.253,20.808;
    Hel 54.608,18.801; Łęknica 51.54,14.74; Kłodzko 50.435,16.654; Jastrzębie 49.95,18.6; Chełmek 50.1,19.25; Władysławowo 54.79,18.41; Kuźnica 53.51,23.65`,
  denmark:`Padborg 54.82,9.36; Tønder 54.933,8.867; Broager 54.89,9.67; Kruså 54.85,9.4; Sønderborg 54.91,9.79; Helsingør 56.036,12.6135; København 55.68,12.57; Dragør 55.593,12.674;
    Skagen 57.725,10.585; Gedser 54.575,11.927; Rønne 55.1,14.7; Nexø 55.06,15.13; Rømø 55.13,8.54; Thisted 56.955,8.694; Læsø 57.27,11.0; Anholt 56.71,11.52`,
  scandinavia:`Helsingborg 56.0465,12.6955; Landskrona 55.87,12.83; Ven 55.906,12.69; Malmö 55.605,13.0; Trelleborg 55.375,13.157; Falsterbo 55.4,12.83; Ystad 55.43,13.82; Strömstad 58.936,11.17;
    Haparanda 65.835,24.137; Tornio 65.848,24.147; Kirkenes 69.727,30.045; Lappeenranta 61.058,28.189; Imatra 61.193,28.77; Hamina 60.57,27.198; Vaalimaa 60.602,27.87;
    Joensuu 62.601,29.763; Ivalo 68.658,27.54; Vardø 70.37,31.11; Hammerfest 70.663,23.682; Bodø 67.283,14.405; Svolvær 68.234,14.568; Bergen 60.393,5.324;
    Kristiansund 63.11,7.728; Hanko 59.823,22.97; Mariehamn 60.1,19.94; Visby 57.64,18.294; Kuusamo 65.965,29.188; Halden 59.133,11.388; Grebbestad 58.69,11.26`,
  baltics:`Narva 59.377,28.19; NarvaOldTown 59.3795,28.1994; NarvaNorth 59.3928,28.1899; Valga 57.777,26.047; Valka 57.775,26.01; Võru 57.834,27.019; Tartu 58.38,26.72; Kuressaare 58.253,22.485; Kärdla 59.0,22.75; Zilupe 56.386,28.12;
    Rēzekne 56.51,27.34; Daugavpils 55.871,26.515; Kapčiamiestis 54.0,23.65; Druskininkai 54.02,23.975; Marijampolė 54.56,23.35; Kybartai 54.64,22.76;
    Jurbarkas 55.077,22.77; Šilutė 55.35,21.48; Nida 55.303,21.0; Pagėgiai 55.135,21.91; Panemunė 55.09,21.9; Vilnius 54.682,25.282; Visaginas 55.6,26.43;
    Šalčininkai 54.31,25.387; Ventspils 57.39,21.56; Tallinn 59.437,24.745`,
  russia:`Ivangorod 59.373,28.22; Pskov 57.817,28.334; Pechory 57.815,27.61; Sovetsk 55.078,21.888; Kaliningrad 54.71,20.51; Bagrationovsk 54.387,20.64; Zelenogradsk 54.96,20.48; Baltiysk 54.65,19.89;
    Chernyakhovsk 54.63,21.82; Vyborg 60.714,28.734; Svetogorsk 61.108,28.86; Nikel 69.413,30.23; Murmansk 68.97,33.075; SaintPetersburg 59.934,30.325;
    Smolensk 54.78,32.045; Bryansk 53.24,34.37; Belgorod 50.6,36.58; Kursk 51.73,36.19; Taganrog 47.21,38.93; Rostov 47.222,39.718; Sochi 43.585,39.72; Adler 43.43,39.92;
    Vladikavkaz 43.025,44.68; Derbent 42.06,48.29; Astrakhan 46.35,48.04; Orenburg 51.77,55.1; Orsk 51.23,58.47; Omsk 54.985,73.37; Kyakhta 50.355,106.45;
    Blagoveshchensk 50.262,127.535; BlagoveshchenskWest 50.282,127.43; Verkhneblagoveshchenskoye 50.296,127.386; ArgunVillage 50.19,119.33; AmurVillage 51.11,126.925; Ushakovo 51.88,126.57; Khabarovsk 48.476,135.06; Vladivostok 43.117,131.886; Khasan 42.43,130.645; Yuzhno 46.96,142.73; Korsakov 46.63,142.78; Zabaikalsk 49.65,117.33; Petropavlovsk 53.02,158.65;
    Magadan 59.56,150.8; Anadyr 64.735,177.51; Provideniya 64.42,-173.23; Norilsk 69.35,88.2`,
  italy:`Cernobbio 45.843,9.072; Porlezza 46.037,9.129; PortoCeresio 45.913,8.897; Viggiù 45.871,8.909; Como 45.81,9.085; Luino 46,8.745; Tirano 46.216,10.169; Ventimiglia 43.79,7.608`,
  spain:`Tui 42.047,-8.644; Bera 43.282,-1.686; Irun 43.338,-1.789; LaLínea 36.168,-5.348; Portbou 42.427,3.159; Puigcerdà 42.432,1.928; Ayamonte 37.213,-7.404; Badajoz 38.879,-6.97; Verín 41.94,-7.44`,
  portugal:`Valença 42.029,-8.645; Caminha 41.875,-8.838; Monção 42.077,-8.481; Melgaço 42.114,-8.259; Chaves 41.74,-7.471; MirandaDoDouro 41.496,-6.273; VilarFormoso 40.612,-6.835; Elvas 38.881,-7.163; CampoMaior 39.013,-7.069;
    Mourão 38.384,-7.344; Barrancos 38.13,-6.976; Mértola 37.641,-7.662; CastroMarim 37.218,-7.443; VilaRealDeSantoAntónio 37.194,-7.416`,
  midi:`Hendaye 43.359,-1.774; Sare 43.312,-1.58; SaintJeanPiedDePort 43.163,-1.237; LePerthus 42.464,2.864; Cerbère 42.442,3.165; PratsDeMollo 42.405,2.479; AxLesThermes 42.72,1.838; Luchon 42.79,.594;
    Menton 43.775,7.5; BeausoleilMonaco 43.743,7.424; Tende 44.088,7.594; Sospel 43.878,7.449; Isola2000 44.187,7.156; Modane 45.202,6.665; Chamonix 45.923,6.87; Vallorcine 46.034,6.932;
    Annemasse 46.193,6.236; SaintJulien 46.144,6.082; FerneyVoltaire 46.256,6.109; Gex 46.333,6.058; Divonne 46.357,6.136; ThononLesBains 46.372,6.479; Évian 46.401,6.589; Châtel 46.266,6.841; Bellegarde 46.108,5.827; Oyonnax 46.257,5.655`,
  greece:`Kastanies 41.647,26.476; Orestiada 41.504,26.532; Kipoi 40.955,26.33; Kos 36.893,27.288; Symi 36.615,27.837; Kerkyra 39.62,19.92; Florina 40.782,21.41`,
  canada:`Windsor 42.3,-83.017; NiagaraOnTheLake 43.255,-79.072; FortErie 42.9,-78.933; SaultSteMarie 46.517,-84.333; FortFrances 48.617,-93.4; Edmundston 47.374,-68.325; Clair 47.254,-68.606; StStephen 45.18,-67.295;
    Stanstead 45.007,-72.096; SaintLéonard 47.163,-67.925; Douglas 49.002,-122.733; Sarnia 42.978,-82.405; Cornwall 45.018,-74.728; Prescott 44.713,-75.518`,
  us_northeast:`Eastport 44.904,-66.984; FortKent 47.259,-68.59; Ogdensburg 44.694,-75.486; Waddington 44.865,-75.204; NiagaraFallsNY 43.095,-79.056; Lewiston 43.173,-79.036; Buffalo 42.886,-78.878`,
  us_central:`ElPaso 31.759,-106.487; EaglePass 28.709,-100.5; EidsonRoad 28.677,-100.487; Brownsville 25.908,-97.52; Laredo 27.506,-99.508; Hidalgo 26.1,-98.263; Roma 26.405,-98.998; Presidio 29.561,-104.372; DelRio 29.363,-100.897;
    GrosseIle 42.129,-83.144; Detroit 42.331,-83.046; Trenton 42.139,-83.178; SaultSteMarieMI 46.495,-84.345; InternationalFalls 48.601,-93.411; Sumas 49,-122.265; PointRoberts 48.985,-123.078; Blaine 48.994,-122.747`,
  us_southwest:`SanLuis 32.487,-114.782; Nogales 31.34,-110.934; Douglas 31.345,-109.545; Naco 31.335,-109.948; Calexico 32.679,-115.499; SanYsidro 32.552,-117.043; ImperialBeach 32.584,-117.113; Yuma 32.693,-114.628`,
  himalaya:`Birgunj 27.01,84.877; Nepalgunj 28.05,81.617; Biratnagar 26.455,87.27; Bhairahawa 27.505,83.45; Janakpur 26.728,85.925; Dhangadhi 28.695,80.59; Mahendranagar 28.965,80.18; Gaur 26.77,85.277;
    Rajbiraj 26.54,86.75; Phuntsholing 26.87,89.395; Gelephu 26.87,90.49; Kathua 32.386,75.52; Haridwar 29.956,78.17; Kotdwar 29.75,78.53; Haldwani 29.22,79.52; Kalka 30.84,76.94;
    Una 31.468,76.27; Kalimpong 27.06,88.47; Muzaffarabad 34.37,73.47; Mirpur 33.148,73.75; Rishikesh 30.1,78.29; Rudrapur 28.98,79.4; Naharlagun 27.105,93.695`,
  north_india:`Raxaul 26.98,84.848; Rupaidiha 28.01,81.61; Jogbani 26.4,87.26; Sonauli 27.468,83.47; Jaynagar 26.59,86.137; Sitamarhi 26.59,85.49; Pathankot 32.27,75.65; Saharanpur 29.967,77.55;
    Bijnor 29.37,78.13; Bareilly 28.36,79.42; Panchkula 30.69,76.86; Ferozepur 30.93,74.61; Fazilka 30.403,74.025; Attari 31.6,74.61; DeraBabaNanak 32.034,75.03; Ganganagar 29.91,73.88;
    Sahibganj 25.24,87.64; Baleshwar 21.49,86.93; Jamshedpur 22.8,86.2; Dhanbad 23.795,86.43; Vapi 20.37,72.9; Silvassa 20.27,73.0; Berhampur 19.31,84.79; Burhanpur 21.31,76.23;
    Dahod 22.835,74.255; Jagdalpur 19.08,82.02`,
  south_india:`Srikakulam 18.3,83.9; Palghar 19.7,72.77; Dahanu 19.97,72.73; Nandurbar 21.37,74.24; Bhusawal 21.05,75.79; Gondia 21.46,80.19; Amravati 20.93,77.75; Ichchapuram 19.11,84.69;
    Dhule 20.9,74.77`,
  bengal:`Siliguri 26.71,88.43; Naxalbari 26.68,88.22; Jaigaon 26.845,89.375; Malda 25.01,88.14; Asansol 23.68,86.98; Purulia 23.33,86.36; Digha 21.627,87.51; Kharagpur 22.33,87.32;
    Raiganj 25.62,88.12; NorthLakhimpur 27.235,94.1; Dibrugarh 27.48,94.91; Tinsukia 27.49,95.36; Tezpur 26.63,92.8; Farakka 24.79,87.92; Teknaf 20.86,92.3`,
  indus:`Kasur 31.118,74.45; Sialkot 32.49,74.53; Narowal 32.1,74.87; GandaSingh 31.04,74.51; Bahawalnagar 29.99,73.25; Abbottabad 34.15,73.21; Mansehra 34.33,73.2; Jhelum 32.93,73.73;
    Murree 33.907,73.39; Chaman 30.92,66.45; SpinBoldak 31.0,66.4; Taftan 28.98,61.57; Islamqala 34.67,61.07; Hairatan 37.22,67.42; Badin 24.66,68.84; Gujrat 32.57,74.08`,
  none:`VillaO'Higgins -48.468,-72.561; LagoVerde -44.24,-71.85; Ocós 14.509,-92.193; Zabol 31.03,61.49; Tamu 24.22,94.31; Maungdaw 20.82,92.37; Khorog 37.49,71.55; Zhangmu 27.99,85.98;
    Kreuzlingen 47.65,9.175; Basel 47.557,7.59; Schaffhausen 47.696,8.635; Stein 47.66,8.86; Skalica 48.845,17.226; Bratislava 48.145,17.11; Petržalka 48.12,17.11;
    Vaduz 47.141,9.521; StMargrethen 47.452,9.638; Maribor 46.558,15.646; Šentilj 46.681,15.655; Dravograd 46.588,15.02; KranjskaGora 46.485,13.785; Komárno 47.763,18.128;
    Štúrovo 47.799,18.718; Diepoldsau 47.386,9.656; Šahy 48.073,18.95; Oradea 47.05,21.93; Arad 46.18,21.32; Subotica 46.1,19.665; Čakovec 46.384,16.434; Lendava 46.563,16.451; Brest 52.095,23.7;
    Grodno 53.68,23.83; Lviv 49.84,24.03; Chop 48.43,22.2; Kharkiv 49.99,36.23; Minsk 53.9,27.56; Orsha 54.51,30.42; Vitebsk 55.19,30.2; Mariupol 47.1,37.55;
    Sukhumi 43.0,41.02; Uralsk 51.23,51.37; Petropavl 54.87,69.15; Poprad 49.056,20.298; Ruzomberok 49.08,19.3;
    Uzhhorod 48.62,22.29; Osijek 45.555,18.695; Gagra 43.28,40.27;
    Chiasso 45.832,9.031; Stabio 45.85,8.937; Mendrisio 45.87,8.98; Lugano 46.005,8.95; Gibraltar 36.14,-5.353; Genève 46.204,6.143; Meyrin 46.234,6.08; Carouge 46.182,6.139; Thônex 46.195,6.2; Veyrier 46.165,6.185; Nyon 46.383,6.24; Versoix 46.284,6.166; Martigny 46.103,7.073; Montreux 46.433,6.911; Monthey 46.254,6.955;
    AndorraLaVella 42.507,1.522; PasDeLaCase 42.543,1.733; Ivaylovgrad 41.527,26.125; Edirne 41.677,26.556; İpsala 40.921,26.383; Bodrum 37.035,27.43; Çeşme 38.323,26.305; Datça 36.725,27.685; Sarandë 39.875,20.005; Bitola 41.03,21.335;
    CiudadDelEste -25.51,-54.611; Encarnación -27.33,-55.867; Asunción -25.283,-57.63; PedroJuan -22.55,-55.73; SaltoDelGuairá -24.06,-54.31; PuertoQuijarro -18.997,-57.72; Guayaramerín -10.815,-65.358; Iñapari -10.956,-69.58; Leticia -4.21,-69.945;
    SantaRosa -4.22,-69.96; Lethem 3.38,-59.8; SantaElena 4.602,-61.11; StGeorges 3.89,-51.8; Bermejo -22.735,-64.343; Santiago -33.45,-70.66; PuertoNatales -51.73,-72.5; PuntaArenas -53.16,-70.91; Porvenir -53.295,-70.37;
    PuertoWilliams -54.935,-67.61; Osorno -40.57,-73.13; Futaleufú -43.185,-71.868; ChileChico -46.54,-71.72; LosAndes -32.83,-70.6; CiudadTecúnUmán 14.677,-92.14; Malacatán 14.91,-92.06; LaMesilla 15.64,-91.98; CorozalBelize 18.39,-88.39;
    SanPedroBelize 17.92,-87.96; Flores 16.93,-89.89; LaHabana 23.13,-82.38; Nanawa -25.267,-57.68; Alberdi -26.185,-58.145; Stanley -51.7,-57.85`,
  brazil:`PlácidoDeCastro -10.3257,-67.1814; FozdoIguaçu -25.547,-54.588; Uruguaiana -29.76,-57.085; Livramento -30.89,-55.532; Jaguarão -32.566,-53.376; Quaraí -30.387,-56.451; Itaqui -29.125,-56.553; SãoBorja -28.66,-56.004; PortoXavier -27.906,-55.137; DionísioCerqueira -26.255,-53.64;
    Barracão -26.254,-53.632; Guaíra -24.08,-54.257; BelaVista -22.108,-56.521; PortoMurtinho -21.699,-57.883; Corumbá -19.009,-57.653; Cáceres -16.07,-57.68; GuajaráMirim -10.783,-65.339; Brasiléia -11.01,-68.748; Assis -10.941,-69.567;
    Tabatinga -4.24,-69.938; Bonfim 3.362,-59.833; Pacaraima 4.48,-61.148; Oiapoque 3.843,-51.835; Manaus -3.13,-60.02; Belém -1.455,-48.5; Noronha -3.84,-32.41; RioBranco -9.97,-67.81; SantaVitória -33.52,-53.368;
    Recife -8.06,-34.88; Rio -22.9,-43.18; Cabo -22.97,-42.02; Florianópolis -27.6,-48.55`,
  argentina:`ElSoberbio -27.3035,-54.1956; SanAntonio -26.0667,-53.7341; Yapeyú -29.4666,-56.8164; Itatí -27.2644,-58.2385; PuertoRico -26.8143,-55.0305; BuenosAires -34.61,-58.38; PuertoIguazú -25.598,-54.573; PasoDeLosLibres -29.713,-57.088; Rivera -30.905,-55.55; Chuy -33.697,-53.46; RíoBranco -32.598,-53.385; Artigas -30.4,-56.468; BellaUnión -30.26,-57.599; Alvear -29.1,-56.55;
    SantoTomé -28.55,-56.04; SanJavier -27.87,-55.137; Posadas -27.367,-55.896; Clorinda -25.284,-57.718; Formosa -26.185,-58.175; LaQuiaca -22.105,-65.6; AguasBlancas -22.725,-64.36; SalvadorMazza -22.05,-63.69; Mendoza -32.89,-68.845;
    Bariloche -41.134,-71.31; Esquel -42.91,-71.32; ElCalafate -50.338,-72.265; RíoTurbio -51.535,-72.338; RíoGallegos -51.623,-69.218; RíoGrande -53.787,-67.71; Ushuaia -54.806,-68.306; Montevideo -34.906,-56.19; PuntaDelEste -34.963,-54.944;
    Colonia -34.471,-57.85; MarDelPlata -38,-57.55; ComodoroRivadavia -45.865,-67.48; PuertoMadryn -42.77,-65.04; Salta -24.789,-65.41; SanMartínDeLosAndes -40.157,-71.353; VillaLaAngostura -40.762,-71.645; ElChaltén -49.331,-72.886; LosAntiguos -46.55,-71.625`,
  mexico:`Metapa 14.836,-92.1915; LópezRayón 14.6216,-92.1868; LaLibertad 14.5916,-92.1928; BrisasDelSuchiate 14.5359,-92.2236; PuertoBalleto 21.634,-106.536; Tijuana 32.532,-117.038; ZonaNorte 32.537,-117.04; PlayasDeTijuana 32.53,-117.118; Otay 32.549,-116.94; Ensenada 31.865,-116.6; Tecate 32.566,-116.632; Mexicali 32.652,-115.468; LosAlgodones 32.716,-114.729; SanLuisRíoColorado 32.456,-114.772; Sonoyta 31.861,-112.854; HeroicaNogales 31.319,-110.946; AguaPrieta 31.324,-109.549;
    CiudadJuárez 31.72,-106.461; Ojinaga 29.564,-104.416; CiudadAcuña 29.324,-100.93; PiedrasNegras 28.7,-100.523; NuevoLaredo 27.476,-99.516; CiudadMiguelAlemán 26.398,-99.029; Reynosa 26.081,-98.288; Matamoros 25.88,-97.504; Tapachula 14.905,-92.263;
    Talismán 14.963,-92.148; CiudadCuauhtémoc 15.66,-92.0; Comitán 16.25,-92.13; Tenosique 17.475,-91.425; Chetumal 18.5,-88.305; Cancún 21.16,-86.85; Cozumel 20.51,-86.95; Tulum 20.21,-87.46; LaPaz 24.14,-110.31;
    CaboSanLucas 22.89,-109.91; PuertoVallarta 20.61,-105.23; Mérida 20.97,-89.62; IslaMujeres 21.25,-86.75; CiudadDeMéxico 19.43,-99.13; Frontera 16.81,-90.89; Jiménez 29.066,-100.685`,
  // Chinese towns across the river from Russia.
  china:`Manzhouli 49.6,117.44; Heihe 50.245,127.49; Suifenhe 44.4,131.15; Hunchun 42.86,130.36; Huma 51.73,126.65`,
})){
  const list=[...towns.matchAll(/([^;\s]+) (-?[\d.]+),(-?[\d.]+)/g)];
  assert.equal(list.length,towns.split(';').filter(t=>t.trim()).length,id+': every town is read');
  for(const [,name,lat,lon] of list)assert.equal(at(...middleOf(+lat,+lon))||'none',id,name);
}
// A cell asks once, at its middle. An old town smaller than its own cell must
// still reach it, or its unmeasured houses stay 5 m flat.
for(const {id,cores} of regions.filter(r=>/^(portugal|midi|brazil|argentina|mexico)$/.test(r.id)))for(const [lat,lon] of cores) {
  const middle=middleOf(lat,lon);
  assert.equal(at(...middle),id);
  const raised=Array.from({length:64},(_,seed)=>regionalHeight({area:300,height:5,base:0,seed,cx:900,cz:-900},...middle)).filter(h=>h>5).length;
  assert.ok(raised>12,id+' old town at '+lat+','+lon+' raises '+raised+' of 64');
}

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
  ['mexico',['Tijuana',32.525,-117.02],['Mexicali',32.65,-115.47],['Nogales',31.31,-110.945],['Ciudad Juárez',31.735,-106.485],['Nuevo Laredo',27.485,-99.515],['Matamoros',25.87,-97.505]],
  // San Francisco Bay keeps the walls it lends to the world.
  [undefined,['San Francisco',37.77,-122.42],['Oakland',37.8,-122.27],['San Jose',37.34,-121.89],['Palo Alto',37.44,-122.14],['Half Moon Bay',37.46,-122.43],['San Rafael',37.97,-122.53],['Vallejo',38.1,-122.26],['Concord',37.98,-122.03],
    ['San Juan',18.45,-66.07],['La Habana',23.13,-82.38],['Nassau',25.05,-77.35],['Bimini',25.73,-79.3],['Freeport',26.53,-78.7],['Hamilton BM',32.29,-64.78],
    ['Saint-Pierre',46.78,-56.18],['Nuuk',64.18,-51.72],['Qaanaaq',77.47,-69.23]]])
  for(const [name,lat,lon] of places)assert.equal(at(lat,lon),id,name);

// Africa: five sets side by side, and the neighbours over the sea.
for(const [id,...places] of [
  ['egypt',['Kahire',30.05,31.24],['İskenderiye',31.2,29.9],['Port Said',31.265,32.3],['Rafah',31.28,34.23],['Taba',29.48,34.88],['Sharm el-Sheikh',27.91,34.33],['Asvan',24.09,32.9],['Abu Simbel',22.34,31.62],['Salloum',31.55,25.16],['Siva',29.2,25.52],['Hartum',15.6,32.53],['Port Sudan',19.62,37.22],['Kassala',15.45,36.4],['Tiné SD',15.043,22.83],['Gallabat',12.97,36.14],['Geneina',13.45,22.45]],
  ['maghreb',['Kazablanka',33.59,-7.61],['Tanca',35.78,-5.81],['Tétouan',35.57,-5.37],['Nador',35.17,-2.93],['Marakeş',31.63,-7.99],['Agadir',30.42,-9.6],['El Ayun',27.15,-13.2],['Dahla',23.7,-15.93],['Cezayir',36.77,3.06],['Oran',35.7,-.65],['Annaba',36.9,7.77],['Tamanrasset',22.79,5.53],['Tunus',36.8,10.18],['Kelibia',36.85,11.09],['Bizerte',37.27,9.87],['Houmt Souk',33.88,10.86],['Trablus',32.89,13.18],['Bingazi',32.12,20.07],['Tobruk',32.08,23.96],['Kufra',24.2,23.3],['Al Bardiyah',31.757,25.087],['Bordj Badji Mokhtar',21.328,.955],['In Guezzam',19.567,5.772]],
  ['west_africa',['Lagos',6.45,3.39],['Kano',12,8.52],['Akra',5.55,-.21],['Cape Coast',5.105,-1.245],['Abican',5.32,-4.02],['Harper',4.375,-7.72],['Monrovya',6.31,-10.8],['Freetown',8.485,-13.234],['Bissau',11.86,-15.6],['Dakar',14.67,-17.44],['Nuadibu',20.93,-17.035],['Bamako',12.65,-8],['Zinder',13.8,8.99],['Adré',13.47,22.2],['Bangui',4.36,18.56],['Duala',4.05,9.7],['Malabo',3.75,8.78],['São Tomé',.34,6.73],['Libreville',.39,9.45],['Kinşasa',-4.32,15.31],['Goma',-1.675,29.225],['Bukavu',-2.5,28.85],['Uvira',-3.4,29.14],['Lubumbaşi',-11.66,27.48],['Luanda',-8.82,13.23],['Ondjiva',-17.07,15.73],['Praia',14.92,-23.51],['Kipushi',-11.767,27.236],['Annobón',-1.43,5.63]],
  ['east_africa',['Nairobi',-1.28,36.82],['Mombasa',-4.06,39.67],['Zanzibar',-6.16,39.19],['Chake Chake',-5.245,39.77],['Darüsselam',-6.82,39.28],['Mtwara',-10.27,40.18],['Kampala',.31,32.58],['Gisenyi',-1.7,29.262],['Kigali',-1.95,30.06],['Kigoma',-4.88,29.63],['Tunduma',-9.29,32.77],['Juba',4.85,31.6],['Arua',3.02,30.91],['Addis Ababa',9.03,38.74],['Metema',12.95,36.16],['Asmara',15.34,38.93],['Massava',15.61,39.47],['Cibuti',11.59,43.15],['Mogadişu',2.04,45.34],['Antananarivo',-18.91,47.53],['Port Louis',-20.16,57.5],['Saint-Denis',-20.88,55.45],['Mamoudzou',-12.78,45.23],['Victoria SC',-4.62,55.45],['Um Hajer',14.3,36.63],['Rodrigues',-19.68,63.42]],
  ['south_africa',['Cape Town',-33.92,18.42],['Cape Point',-34.35,18.49],["L'Agulhas",-34.83,20],['Gqeberha',-33.96,25.61],['East London',-33.02,27.91],['Durban',-29.86,31.03],['Johannesburg',-26.2,28.05],['Maseru',-29.31,27.48],['Maputo',-25.97,32.58],['Beira',-19.84,34.84],['Ilha de Moçambique',-15.035,40.735],['Palma',-10.77,40.47],['Lilongwe',-13.97,33.79],['Nakonde',-9.34,32.75],['Mbala',-8.84,31.37],['Chililabombwe',-12.36,27.83],['Lusaka',-15.42,28.28],['Harare',-17.83,31.05],['Livingstone',-17.85,25.86],['Oshikango',-17.4,15.89],['Windhoek',-22.57,17.08],['Walvis Bay',-22.96,14.5],['Lüderitz',-26.65,15.155]],
  ['spain',['Ceuta',35.89,-5.31],['Melilla',35.292,-2.94],['Tarifa',36.01,-5.6],['Almería',36.84,-2.46],['Puerto del Rosario',28.5,-13.86],['Arrecife',28.96,-13.55],['Las Palmas',28.12,-15.43]],
  ['greece',['Iraklio',35.34,25.13]],
  ['arabia',['Cidde',21.5,39.17],['Moha',13.32,43.25],['Aden',12.8,45.03]],
  [undefined,['Gibraltar',36.14,-5.35],['Valletta',35.9,14.51],['Gazze',31.5,34.46],['Eilat',29.55,34.95],['Akabe',29.53,35]]])
  for(const [name,lat,lon] of places)assert.equal(at(lat,lon),id,name);

// South Asia: six sets, whose borders run between neighbouring towns.
for(const [id,...places] of [
  ['indus',['Karaçi',24.86,67.01],['Gwadar',25.12,62.33],['Lahor',31.55,74.34],['Batapur',31.59,74.48],['Sialkot',32.5,74.53],['İslamabad',33.7,73.05],['Peşaver',34.01,71.57],['Ketta',30.19,67.01],['Kabil',34.52,69.18],['Herat',34.35,62.2],['Kandahar',31.62,65.71],['Mezar-ı Şerif',36.71,67.11]],
  ['himalaya',['Katmandu',27.7,85.31],['Pokhara',28.21,83.98],['Birgunj',27.02,84.87],['Lumbini',27.48,83.276],['Thimphu',27.47,89.64],['Phuntsholing',26.87,89.4],['Srinagar',34.09,74.8],['Cammu',32.73,74.86],['Leh',34.16,77.58],['Şimla',31.1,77.17],['Dehradun',30.32,78.04],['Gangtok',27.33,88.61],['Darjeeling',27.04,88.26],['Itanagar',27.09,93.62],['Gilgit',35.92,74.31]],
  ['bengal',['Kalküta',22.57,88.36],['Howrah',22.59,88.31],['Digha',21.63,87.52],['Dakka',23.73,90.4],['Çatgam',22.34,91.82],["Cox's Bazar",21.44,91.98],['Sylhet',24.9,91.87],['Siliguri',26.71,88.43],['Guwahati',26.18,91.75],['Shillong',25.57,91.88],['Agartala',23.83,91.28],['Imphal',24.81,93.94]],
  ['south_india',['Mumbai',18.94,72.83],['Pune',18.52,73.86],['Nagpur',21.15,79.09],['Panaji',15.49,73.83],['Haydarabad',17.37,78.48],['Bengaluru',12.97,77.59],['Çennai',13.08,80.27],['Kochi',9.97,76.24],['Kanyakumari',8.09,77.54],['Rameswaram',9.285,79.31],['Visakhapatnam',17.7,83.3],['Port Blair',11.67,92.74]],
  ['north_india',['Delhi',28.65,77.23],['Agra',27.18,78.02],['Jaipur',26.92,75.82],['Jaisalmer',26.91,70.92],['Amritsar',31.63,74.87],['Attari',31.6,74.61],['Chandigarh',30.73,76.78],['Lucknow',26.85,80.95],['Varanasi',25.31,83.01],['Patna',25.61,85.14],['Raxaul',26.98,84.85],['Ahmedabad',23.02,72.57],['Surat',21.19,72.83],['Bhuj',23.25,69.67],['Bhopal',23.26,77.41],['Puri',19.81,85.83]],
  ['sri_lanka',['Kolombo',6.93,79.85],['Kandy',7.29,80.64],['Galle',6.03,80.22],['Jaffna',9.67,80.02],['Trincomalee',8.57,81.23],['Male',4.175,73.51],['Addu',-.63,73.1]],
  [undefined,['Tahran',35.69,51.39],['Meşhed',36.3,59.6],['Zahidan',29.5,60.86],['Tirmiz',37.22,67.28],['Duşanbe',38.56,68.77],['Kaşgar',39.47,75.99],['Lhasa',29.65,91.12],['Yangon',16.84,96.17],['Mandalay',21.96,96.09],['Sittwe',20.146,92.9]]])
  for(const [name,lat,lon] of places)assert.equal(at(lat,lon),id,name);

assert.ok(!leftRegion('italy',43.86,7.54)&&!leftRegion('italy',45.835,9.025),'the border strip belongs to both');
assert.ok(leftRegion('italy',43.775,7.5),'the old town of Menton does not wait for its set');
// The outlines of neighbours only touch: after a flight the set of the last
// country does not stay over the cities of the next.
for(const [name,lat,lon] of [['Toronto',43.65,-79.38],['Ottawa',45.42,-75.7],['Montréal',45.5,-73.57],['Vancouver',49.28,-123.12],['Winnipeg',49.9,-97.14],['New York',40.75,-73.99],['Boston',42.36,-71.06],['Washington',38.9,-77.03],['Philadelphia',39.95,-75.16],
  ['Miami',25.77,-80.19],['Orlando',28.54,-81.38],['Los Angeles',34.05,-118.25],['Las Vegas',36.17,-115.14],['Chicago',41.88,-87.63],['Atlanta',33.75,-84.39],['Seattle',47.61,-122.33],['Denver',39.74,-104.99],
  ['Delhi',28.65,77.23],['Agra',27.18,78.02],['Mumbai',18.94,72.83],['Bengaluru',12.97,77.59],['Çennai',13.08,80.27],['Karaçi',24.86,67.01],['Lahor',31.55,74.34],['Kabil',34.52,69.18],['Kalküta',22.57,88.36],['Dakka',23.73,90.4],['Katmandu',27.7,85.31],['Srinagar',34.09,74.8],['Kolombo',6.93,79.85],
  ['Kahire',30.05,31.24],['Hartum',15.6,32.53],['Kazablanka',33.59,-7.61],['Tunus',36.8,10.18],['Trablus',32.89,13.18],['Lagos',6.45,3.39],['Dakar',14.67,-17.44],['Kinşasa',-4.32,15.31],['Nairobi',-1.28,36.82],['Addis Ababa',9.03,38.74],['Cape Town',-33.92,18.42],['Johannesburg',-26.2,28.05],['Lusaka',-15.42,28.28]])
  for(const r of regions)assert.equal(leftRegion(r.id,lat,lon),r.id!==at(lat,lon),r.id+' over '+name);
assert.ok(leftRegion('italy',43.7,7.0)&&leftRegion('italy',48.86,2.35)&&leftRegion('nowhere',41.9,12.48));
{
  // The sets a flight along these points would load, as the game asks.
  const flight=(...points)=>{
    let id=null;const seen=[];
    for(let i=1;i<points.length;i++)for(let [a,b]=[points[i-1],points[i]],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.0006),k=0;k<=n;k++) {
      const lat=a[0]+(b[0]-a[0])*k/n,lon=a[1]+(b[1]-a[1])*k/n,next=at(lat,lon);
      if(next&&next!==id&&(!id||leftRegion(id,lat,lon)))seen.push(id=next);
    }
    return seen;
  };
  const zigzag=(a,b,n,w)=>Array.from({length:n+1},(_,i)=>[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n+(i%2?w:-w)]);
  // An old town next to the border gets its own set at once,
  assert.deepEqual(flight([52.21,7.1],[52.221,6.896]),['germany','netherlands']);
  assert.deepEqual(flight([50.776,6.084],[50.849,5.689],[50.643,5.573]),['germany','netherlands','belgium']);
  assert.deepEqual(flight([48.573,7.84],[48.583,7.746]),['germany','france']);
  // The north and the east: over the Inn, the Thaya, the Oder and the Sound.
  assert.deepEqual(flight([48.14,11.58],[47.8,13.045],[48.21,16.37]),['germany','austria']);
  assert.deepEqual(flight([48.21,16.37],[49.195,16.61]),['austria','czechia']);
  assert.deepEqual(flight([48.21,16.37],[47.92,17.0],[47.5,19.05]),['austria','hungary']);
  assert.deepEqual(flight([52.52,13.4],[52.41,16.93]),['germany','poland']);
  assert.deepEqual(flight([55.68,12.57],[55.605,13]),['denmark','scandinavia']);
  assert.deepEqual(flight([60.17,24.94],[59.437,24.745],[56.95,24.11]),['scandinavia','baltics']);
  assert.deepEqual(flight([60.17,24.94],[60.6,28],[59.93,30.33]),['scandinavia','russia']);
  // and keeps it on short trips across the river.
  assert.equal(flight(...Array.from({length:10},(_,i)=>i%2?[48.583,7.746]:[48.573,7.84])).length,2,'Strasbourg and Kehl');
  // Turns of 2.5 km to both sides of the Rhine and of the Dutch border.
  assert.equal(flight(...zigzag([48.65,7.85],[48.86,8.13],12,.034)).length,1,'along the Rhine');
  assert.ok(flight(...zigzag([51.85,6.72],[52.1,6.75],10,.036)).length<=2,'along the Dutch border');
  // The Channel and the borders of Italy.
  assert.deepEqual(flight([51.13,1.31],[50.95,1.85]),['uk','france']);
  assert.deepEqual(flight([41.9,12.48],[43.9,10],[44.4,8.93],[43.79,7.61],[43.7,7.26]),['italy','midi']);
  assert.deepEqual(flight([48.86,2.35],[45.76,4.84],[43.3,5.37]),['france','midi']);
  assert.deepEqual(flight([40.42,-3.7],[38.72,-9.14]),['spain','portugal']);
  assert.ok(leftRegion('uk',50.95,1.86)&&leftRegion('france',51.13,1.31)&&!leftRegion('uk',51.13,1.31));
}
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
for(const [id,list] of [['portugal',[['Lisboa',38.72,-9.14],['Porto',41.15,-8.61],['Valença',42.025,-8.645],['Chaves',41.74,-7.47],['Bragança',41.81,-6.76],['Miranda do Douro',41.495,-6.275],['Guarda',40.54,-7.27],['Castelo Branco',39.82,-7.49],['Elvas',38.88,-7.165],['Vila Real de Santo António',37.19,-7.425]]],
  ['midi',[['Hendaye',43.36,-1.77],['Biarritz',43.48,-1.56],['Perpignan',42.7,2.9],['Cerbère',42.442,3.165],['Le Perthus',42.465,2.865]]]])
  for(const [name,lat,lon] of list)assert.equal(at(lat,lon),id,name);
for(const [name,lat,lon] of [['Andorra la Vella',42.507,1.52],['Gibraltar',36.135,-5.35],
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
  for(const [name,lat,lon] of list) {
    assert.equal(at(lat,lon),id,name);
    for(const r of regions)assert.equal(leftRegion(r.id,lat,lon),r.id!==id,r.id+' over '+name);
  }
for(const [name,lat,lon] of [['Aqaba',29.53,35],['Eilat',29.56,34.95],["Ma'an",30.19,35.73],['Basra',30.51,47.78],['Umm Qasr',30.036,47.92],['Abadan',30.34,48.3],['Bushehr',28.97,50.84],
  ['Bandar Abbas',27.18,56.28],['Qeshm',26.95,56.27],['Kish',26.55,53.98]])
  assert.equal(at(lat,lon),undefined,name);
// The African shore of the Red Sea and the Gulf of Aqaba.
for(const [id,...places] of [['egypt',['Nuweiba',29.03,34.66],['Dahab',28.5,34.52],['Sharm El Sheikh',27.91,34.33],['Hurghada',27.26,33.81],['Port Sudan',19.62,37.22]],
  ['east_africa',['Massawa',15.61,39.45],['Assab',13.01,42.74],['Djibouti',11.59,43.15]]])
  for(const [name,lat,lon] of places)for(const r of regions)assert.equal(leftRegion(r.id,lat,lon),r.id!==id,r.id+' over '+name);

// East Asia: Japan without Busan, the Pearl River, Singapore
// without Batam. Tsushima lies fifty kilometres off Busan.
for(const [id,list] of [
  ['japan',[['Tokyo',35.68,139.76],['Osaka',34.69,135.5],['Kyoto',35.01,135.77],['Sapporo',43.06,141.35],['Wakkanai',45.41,141.68],['Nemuro',43.33,145.58],['Hakodate',41.77,140.73],['Aomori',40.82,140.74],['Sendai',38.27,140.87],['Choshi',35.73,140.83],['Niigata',37.92,139.04],['Sado',38.02,138.37],
    ['Wajima',37.39,136.9],['Kanazawa',36.56,136.66],['Nagoya',35.17,136.9],['Hamamatsu',34.71,137.73],['Shimoda',34.68,138.94],['Shionomisaki',33.45,135.76],['Kochi',33.56,133.53],['Hiroshima',34.4,132.46],['Matsue',35.47,133.05],['Fukuoka',33.59,130.4],['Nagasaki',32.75,129.88],['Fukue',32.7,128.84],['Kagoshima',31.6,130.56],
    ['Yakushima',30.38,130.66],['Tsushima',34.2,129.29],['Naze',28.38,129.49],['Naha',26.21,127.68],['Miyakojima',24.8,125.28],['Ishigaki',24.34,124.16],['Yonaguni',24.47,122.99]]],
  ['hongkong',[['Hong Kong',22.28,114.16],['Kowloon',22.32,114.17],['Sai Kung',22.38,114.27],['Lantau',22.25,113.86],['Macau',22.19,113.54],['Zhuhai',22.27,113.57],['Shenzhen',22.54,114.06],['Dongguan',23.02,113.75],['Guangzhou',23.13,113.26],['Foshan',23.02,113.12]]],
  ['singapore',[['Singapore',1.285,103.85],['Changi',1.36,103.99],['Tuas',1.3,103.64],['Sentosa',1.25,103.83],['Woodlands',1.44,103.79],['Johor Bahru',1.46,103.76]]],
  ['korea',[['Seoul',37.57,126.98],['Incheon',37.47,126.62],['Paju',37.76,126.78],['Sokcho',38.2,128.59],['Gangneung',37.75,128.9],['Daejeon',36.33,127.43],['Daegu',35.87,128.6],['Gwangju',35.15,126.92],['Mokpo',34.79,126.39],['Yeosu',34.76,127.66],['Ulsan',35.54,129.31],['Busan',35.1,129.04],['Jeju',33.5,126.53]]],
  ['china',[['Beijing',39.9,116.4],['Tianjin',39.12,117.2],['Harbin',45.75,126.65],['Shenyang',41.8,123.43],['Dandong',40.13,124.38],['Hunchun',42.87,130.36],['Dalian',38.92,121.63],['Qingdao',36.07,120.38],['Yantai',37.54,121.39],['Hohhot',40.84,111.75],['Lanzhou',36.06,103.83],['Xining',36.62,101.78],['Xi’an',34.26,108.95],['Chengdu',30.66,104.07],['Chongqing',29.56,106.55],['Kunming',25.04,102.71],
    ['Ruili',24.02,97.86],['Nanning',22.82,108.32],['Pingxiang',22.1,106.76],['Guilin',25.27,110.29],['Wuhan',30.58,114.29],['Shanghai',31.23,121.47],['Hangzhou',30.25,120.17],['Ningbo',29.87,121.55],['Fuzhou',26.08,119.3],['Xiamen',24.46,118.09],['Shantou',23.35,116.68],['Haikou',20.03,110.33],['Sanya',18.25,109.5],['Ürümqi',43.82,87.6]]],
  ['thailand',[['Bangkok',13.75,100.5],['Nonthaburi',13.86,100.51],['Pattaya',12.93,100.88],['Trat',12.24,102.52],['Aranyaprathet',13.69,102.5],['Korat',14.97,102.1],['Ubon',15.24,104.86],['Mukdahan',16.54,104.71],['Nakhon Phanom',17.4,104.77],['Nong Khai',17.875,102.74],['Chiang Rai',19.91,99.83],['Mae Sai',20.42,99.885],['Chiang Mai',18.79,98.99],['Mae Sot',16.71,98.57],['Hua Hin',12.57,99.95],['Ranong',9.96,98.63],['Phuket',7.88,98.39],['Samui',9.53,100.06],['Hat Yai',7,100.47],['Sungai Kolok',6.03,101.965]]],
  ['australia',[['Sydney',-33.87,151.2],['Melbourne',-37.81,144.96],['Brisbane',-27.47,153.03],['Byron Bay',-28.64,153.61],['Cairns',-16.92,145.77],['Thursday Island',-10.58,142.22],['Nhulunbuy',-12.19,136.78],['Darwin',-12.46,130.84],['Broome',-17.96,122.24],['Exmouth',-21.93,114.13],['Denham',-25.93,113.53],['Perth',-31.95,115.86],['Rottnest',-32,115.52],['Augusta',-34.31,115.16],['Esperance',-33.86,121.89],['Kingscote',-35.66,137.64],['Adelaide',-34.93,138.6],['Alice Springs',-23.7,133.88],['Canberra',-35.28,149.13],['Mallacoota',-37.56,149.76],['King Island',-39.93,143.85],['Flinders Island',-40.12,148.01],['Hobart',-42.88,147.33]]],
  ['new_zealand',[['Auckland',-36.85,174.76],['Cape Reinga',-34.43,172.68],['Great Barrier',-36.2,175.4],['Te Araroa',-37.63,178.37],['Gisborne',-38.66,178.02],['New Plymouth',-39.06,174.07],['Opunake',-39.455,173.85],['Wellington',-41.29,174.78],['Collingwood',-40.68,172.68],['Westport',-41.75,171.6],['Kaikoura',-42.4,173.68],['Christchurch',-43.53,172.64],['Akaroa',-43.8,172.97],['Haast',-43.88,169.04],['Milford Sound',-44.67,167.92],['Queenstown',-45.03,168.66],['Dunedin',-45.88,170.5],['Oban',-46.9,168.13]]]])
  for(const [name,lat,lon] of list)assert.equal(at(lat,lon),id,name);
for(const [name,lat,lon] of [['Busan',35.1,129.04],['Ulsan',35.54,129.31],['Seoul',37.57,126.98],['Jeju',33.5,126.53],['Taipei',25.04,121.56],['Hualien',23.98,121.6],['Shantou',23.35,116.68],['Batam',1.13,104.05],['Malacca',2.19,102.25],['Kuala Lumpur',3.15,101.7]])
  assert.ok(!['japan','hongkong','singapore'].includes(at(lat,lon)),name);
// Across the borders of the three later ones, some of them a river wide.
for(const [name,lat,lon] of [['Kaesong',37.97,126.56],['Kosong',38.67,128.32],['Pyongyang',39.03,125.75],['Sinuiju',40.095,124.4],['Rason',42.25,130.3],['Zamyn-Üüd',43.72,111.9],['Ulaanbaatar',47.92,106.9],['Taipei',25.04,121.56],['Kinmen',24.44,118.33],
  ['Hanoi',21.03,105.85],['Lào Cai',22.485,103.97],['Móng Cái',21.525,107.965],['Đồng Đăng',21.94,106.7],['Muse',23.98,97.9],['Lhasa',29.65,91.1],['Vientiane',17.965,102.61],['Thakhek',17.4,104.82],['Savannakhet',16.555,104.76],['Poipet',13.655,102.565],['Myawaddy',16.69,98.5],['Tachileik',20.46,99.88],['Kawthaung',9.985,98.545],['Kota Bharu',6.12,102.24],['Alor Setar',6.12,100.37],['Langkawi',6.33,99.84],
  ['Port Moresby',-9.44,147.18],['Daru',-9.08,143.2],['Dili',-8.56,125.57],['Kupang',-10.17,123.6],['Nouméa',-22.27,166.44]])
  assert.equal(at(lat,lon),undefined,name);
// Timber stops at three storeys, a shophouse at four, a tong lau at nine: a
// taller block of the same street wears a wall of the modern list and its
// roof. The far skyline is compared with this below.
for(const [id,cell,lat,lon,low,high] of [['japan','japan_machiya',35.0037,135.7755,7,14],['japan','japan_house',35.75,139.63,8,15],
  ['hongkong','hongkong_tonglau',22.3305,114.1625,20,34],['singapore','singapore_shophouse',1.2815,103.8445,10,20],
  ['korea','korea_hanok',37.5832,126.9852,5.5,13],['china','china_courtyard',39.9385,116.4,5.5,16],['china','china_lane',31.2215,121.4735,11,21],['thailand','thailand_oldrow',13.7455,100.4915,9,20],['thailand','thailand_house',18.6,98.8,7,15],
  ['australia','australia_terrace',-37.7985,144.9705,7,15],['new_zealand','new_zealand_villa',-36.853,174.743,6,13]]) {
  const r=regions.find(q=>q.id===id),wears=h=>Array.from({length:400},(_,i)=>styleFor({area:200,height:h,base:0,zone:'residential',tags:{},key:(i+1)*2654435761>>>0},lat,lon).wall);
  assert.ok(wears(low).some(w=>w.name===cell),cell);
  assert.ok(wears(high).every(w=>w.name!==cell&&w.regional),cell+' on a tall block');
  const roofs=Array.from({length:400},(_,i)=>styleFor({area:200,height:high,base:0,zone:'residential',tags:{},key:(i+1)*2654435761>>>0},lat,lon));
  if(id!=='hongkong')assert.ok(roofs.filter(s=>s.roof===r.roof).length<80,id+' flat roofs on tall blocks');
  assert.ok(r.deck&&!/concrete/.test(r.deck),id+' has no parking bays on its roofs');
  for(const name of Object.keys(r.most))assert.ok(r.cells.some(c=>c.name===name)&&!r.modern.some(c=>c.name===name),name);
}
// Courtyards line both sides of the Forbidden City as far as the blocks of
// Wangfujing in the east.
for(const [lat,lon,lane] of [[39.909,116.3985,1],[39.9125,116.3982,1],[39.918,116.3978,1],[39.9186,116.4022,1],[39.9125,116.3846,1],[39.9175,116.3845,1],[39.9125,116.4057,0],[39.9112,116.4036,0],[39.9148,116.4057,0]]) {
  const share=Array.from({length:400},(_,i)=>styleFor({area:900,height:8,base:0,zone:'residential',tags:{},key:(i+1)*2654435761>>>0},lat,lon)).filter(s=>s.wall.name==='china_courtyard').length/400;
  assert.ok(lane?share>.8:share<.3,'courtyards at '+lat+' '+lon+': '+share);
}

// Without `most` a wall has no limit: the other countries keep theirs.
for(const [id,lat,lon] of [['italy',41.8986,12.4768],['france',48.8698,2.3338],['uk',51.5135,-.14],['gulf',25.268,55.31]]) {
  const r=regions.find(q=>q.id===id),walls=h=>Array.from({length:255},(_,i)=>regionalStyle(regionAt(lat,lon),{area:900,height:h,key:i<<24>>>0,cx:0,cz:0},{}).wall.name);
  assert.ok(!r.most,id);
  assert.deepEqual(walls(37),walls(12),id+' at 12 and 37 m');
}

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
for(const [lat,lon] of [[37.77,-122.42],[4.6,-74.08],[-9.44,147.18]])assert.ok(town(lat,lon).every(shared));

// Each wall of a list gets all its colours, and none loses its hue at the upper limit.
for(const r of regions.filter(r=>r.id!=='italy')) {
  const common=(a,b)=>b?common(b,a%b):a;
  for(const c of r.cells.filter(c=>c.floors))for(const list of [r.old,r.modern,r.houses,r.commerce,...r.quarters.map(q=>q[3])])
    if(list.includes(c)&&new Set(list).size>1&&c.tints.length>3)assert.equal(common(list.length,c.tints.length),1,c.name);
  // A tower of a shared cell takes one of the towers' own colours.
  for(const list of r.towers?[r.towers.office,r.towers.flats]:[])assert.equal(common(list.length,r.towers.tints.length),1,r.id+' towers');
  for(const c of r.cells)assert.ok(c.tints.filter(t=>Math.max(...t)>=250&&Math.min(...t)<190).length<=1,c.name+' has a palette brighter than its ground');
  // Nor do the colours of a district lose their hue: a blue wall at the limit turns grey.
  for(const [lat,lon,,walls] of r.quarters)for(const c of walls)if(c.tints!==r.named[c.name].tints)
    assert.ok(c.tints.filter(t=>t[2]>=250&&t[0]<200).length<=1,c.name+' at '+lat+','+lon+' has a palette brighter than its ground '+JSON.stringify(c.tints));
}
// A district with heights of its own needs a core that reaches the centre of
// its cell, or its 5 m stay.
for(const id of ['egypt','maghreb','west_africa','east_africa','south_africa','australia','new_zealand','indus','himalaya','bengal','south_india','north_india','sri_lanka'])for(const [lat,lon,,,low] of by(id).quarters.filter(q=>q[4])) {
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
  // Outside the centres the share of the new blocks holds at any height.
  const plan={area:900,key:0,cx:0,cz:0},r=regionAt(lat+.4,lon+.4),newer=height=>Array.from({length:256},(_,i)=>regionalStyle(r,{...plan,height,key:i*2**24},{})).filter(s=>s.roof).length;
  assert.ok(r===by(id)&&Math.abs(newer(limit-1)-newer(limit+6))<40,id+' new roofs '+newer(limit-1)+' '+newer(limit+6));
}
// No shops in the Bo-Kaap; the tombs of Giza are bare stone; coral on the coast.
assert.ok(town(-33.9205,18.4153).every(s=>!s.ground),'homes of the Bo-Kaap');
assert.ok(town(29.9765,31.1315,{height:5}).every(s=>s.wall.name==='blank_stucco'),'tombs of Giza');
assert.equal(part(town(-1.285,36.8215),s=>s.wall.name==='east_africa_swahili'),0);
assert.equal(part(town(.314,32.58),s=>s.wall.name==='east_africa_swahili'),0,'Kampala');
for(const [lat,lon] of [[29.8712,31.2166],[29.8693,31.2195],[25.7188,32.6573],[25.7168,32.6556],[25.6997,32.6391],[25.7382,32.6065]])
  assert.ok(town(lat,lon,{height:5}).every(s=>/^blank/.test(s.wall.name)&&!s.ground),'monument at '+lat+','+lon);
// South Asia. The wall of a monument in the middle of its real outline, far from
// the centre of the cell; the forts have bare walls up to their last pavilion.
{
  const here=(lat,lon)=>{const [LAT,LON]=middleOf(lat,lon);return [LAT,LON,{cx:(lon-LON)*Math.cos(LAT*Math.PI/180)*111195,cz:(LAT-lat)*111195}];};
  const wallOf=(lat,lon,plan)=>{const [LAT,LON,o]=here(lat,lon);return styleFor({area:900,height:15,base:0,key:5,zone:'',tags:{},...o,...plan},LAT,LON).wall.name;};
  for(const [name,lat,lon,wall] of [['Mysore Palace',12.3053,76.6543,'south_india_gothic'],['Municipal Corporation',18.9407,72.8341,'south_india_gothic'],['High Court, Chennai',13.0869,80.2879,'south_india_gothic'],['Vidhana Soudha',12.9796,77.5907,'south_india_gothic'],
    ['Bara Imambara',26.8692,80.9131,'north_india_raisina'],['North Block',28.6153,77.2055,'north_india_raisina'],['Empress Market',24.8625,67.0295,'indus_gizri'],['Mohatta Palace',24.8143,67.0327,'indus_mall'],['Kaiser Mahal',27.7146,85.3143,'himalaya_rana'],
    ['Old Parliament',6.931,79.843,'sri_lanka_colonnade'],["Writers' Buildings",22.5738,88.3493,'bengal_writers'],['Howrah Station',22.5828,88.3423,'bengal_writers'],
    ['Islamia College',33.9999,71.476,'indus_mall'],['High Court, Allahabad',25.4534,81.8203,'north_india_raisina'],['Hawa Mahal',26.92374,75.82656,'north_india_haveli'],['Mehrangarh',26.29868,73.0193,'blank_stucco'],['its south wing',26.29793,73.01918,'blank_stucco'],['Jaipur Column',28.61425,77.2018,'blank_stucco'],['The 42',22.54839,88.34976,'glass_blue']])
    assert.equal(wallOf(lat,lon),wall,name);
  for(const [name,lat,lon] of [['Lahore Fort',31.5882,74.3149],['its Akbari Gate',31.5875,74.3172],['Red Fort',28.6562,77.241],['Red Fort, south',28.6525,77.241],['Red Fort, north',28.6595,77.241],['Agra Fort',27.1798,78.021],['Jahangiri Mahal',27.1774,78.0227]])
    assert.equal(wallOf(lat,lon,{height:5}),'blank_stucco',name);
  // Storeys of houses nobody measured, the tiles, and the commonest wall.
  for(const [name,lat,lon,wall,low,high,least,most] of [['Girgaum',18.954,72.828,'south_india_chawl',11,19,.5,.75],['Marine Drive',18.9425,72.8235,'south_india_deco',15,20,0,.1],['Fontainhas',15.498,73.828,'south_india_painted',4.5,8.5,.8,1],['Malé',4.1755,73.509,'sri_lanka_male',12,30,0,.1],['Galle',6.0265,80.217,'sri_lanka_galle',5,7.9,.8,1],
    ['old Dhaka',23.712,90.408,'bengal_puran',8,18,0,.12],['north Kolkata',22.588,88.363,'bengal_kolkata',7.5,15,0,.1],['Kathmandu',27.704,85.3075,'himalaya_newar',8,12.5,.25,.55],['Thimphu',27.472,89.639,'himalaya_rabsel',7,15,.8,1],['Leh',34.164,77.585,'himalaya_rabsel',5,9,0,.1],
    ['Lahore',31.5815,74.3225,'indus_walled',8,14,.55,.85],['Kabul',34.515,69.15,'indus_mud',4,8,.9,1],['Connaught Place',28.6325,77.2195,'north_india_colonnade',7.6,9.9,.55,.85],['Jaipur',26.9225,75.822,'north_india_haveli',8,13,.55,.85]]) {
    const [LAT,LON,o]=here(lat,lon),all=town(LAT,LON,{area:200,height:low,...o}),count={};
    for(const s of all)count[s.wall.name]=(count[s.wall.name]||0)+1;
    assert.equal(Object.keys(count).sort((a,b)=>count[b]-count[a])[0],wall,name);
    const tiles=part(all,s=>s.roof===regionAt(LAT,LON).roof||s.roof.name===regionAt(LAT,LON).roof.name);
    assert.ok(tiles>=least&&tiles<=most,name+' roofs '+tiles);
    const up=Array.from({length:256},(_,seed)=>regionalHeight({area:200,height:5,base:0,seed,zone:'',...o},LAT,LON)).filter(h=>h!==5);
    assert.ok(up.length>200&&up.every(h=>h>=low&&h<=high)&&Math.max(...up)>high-(high-low)*.1,name+' heights');
  }
  // The chawls are pitched, pink is Jaipur, blue is Jodhpur.
  const [LAT,LON,o]=here(18.954,72.828);
  assert.ok(part(town(LAT,LON,{height:15,area:300,...o}),s=>s.pitched)>.45,'roofs of Girgaum');
  const mean=(lat,lon)=>{const [LAT,LON,o]=here(lat,lon),l=town(LAT,LON,o).filter(s=>s.wall.name==='north_india_haveli');return [0,1,2].map(i=>l.reduce((n,s)=>n+s.tint[i],0)/l.length);};
  const pink=mean(26.9225,75.822),blue=mean(26.296,73.022);
  assert.ok(pink[0]>pink[2]*1.6,'Jaipur '+pink);assert.ok(blue[2]>blue[0]*1.25,'Jodhpur '+blue);
  // The blocks of the ring at Connaught Place are 11 m high; the bungalows,
  // Karol Bagh and the Post Office of Kolkata keep their kind; blocks of five floors have flat roofs.
  for(const [name,lat,lon,height,wall,least] of [['ring',28.6325,77.2195,11,'north_india_colonnade',.85],['bungalows',28.6,77.212,6,'north_india_colonnade',.6],['Karol Bagh',28.652,77.187,12,'north_india_boards',.5],['arcades of the Golden Temple',31.61996,74.87652,8.5,'north_india_colonnade',.8],
    ['General Post Office, Kolkata',22.57299,88.34747,18,'bengal_kolkata',.8]]) {
    const [LAT,LON,o]=here(lat,lon),p=part(town(LAT,LON,{height,...o}),s=>s.wall.name===wall);
    assert.ok(p>least,name+' '+p);
  }
  for(const [lat,lon] of [[13.04,80.234],[17.44,78.5],[21.147,79.104],[11,76.965]]) {
    const [LAT,LON,o]=here(lat,lon),p=part(town(LAT,LON,{height:15,area:300,...o}),s=>s.pitched);
    assert.ok(p<.08,'pitched blocks at '+lat+': '+p);
  }
  // The taller blocks of the white ring are white too, without signs; no carved
  // windows of Kathmandu on a tower; no painted parking bays on any roof.
  {
    const [LAT,LON,o]=here(28.6345,77.2204),all=town(LAT,LON,{height:15,...o});
    assert.ok(part(all,s=>s.wall.name==='north_india_floors'&&Math.min(...s.tint)>190)>.8&&all.every(s=>!s.ground),'tall blocks of the ring');
    const [lat,lon,p]=here(27.704,85.3075);
    for(const [height,least,most] of [[12,.5,1],[17,0,0]]){const n=part(town(lat,lon,{height,...p}),s=>s.wall.name==='himalaya_newar');assert.ok(n>=least&&n<=most,'Newar fronts at '+height+' m: '+n);}
    for(const use of ['commercial','residential','retail'])for(const height of [11,15]) {
      const ring=town(LAT,LON,{height,zone:use,...o});
      assert.ok(ring.every(s=>/^north_india_(colonnade|floors)$/.test(s.wall.name)&&Math.min(...s.tint)>=180),use+' of the ring at '+height+' m');
    }
    for(const r of regions) {
      const [lat,lon]=r.cores[0],{id}=r;
      assert.notEqual(r.deck,'roof_concrete',id);
      for(const height of [8,20,34,45,90])assert.ok(town(lat,lon,{height,zone:'commercial'}).every(s=>s.roof.name!=='roof_concrete'),id+' parking bays at '+height);
      assert.equal(town(lat,lon,{height:12,tags:{building:'parking'}})[0].roof.name,'roof_concrete',id+' car park');
      assert.ok(town(lat,lon,{height:29,tags:{building:'commercial','roof:material':'concrete'}}).every(s=>s.roof.name!=='roof_concrete'),id+' stated concrete');
      // Nor on a monument: the National Theatre, the opera of Oslo.
      for(const [lat,lon] of r.places||[]) {
        const [a,b,o]=here(lat,lon);
        for(const height of [8,20,45])assert.notEqual(styleFor({area:900,height,base:0,key:5,zone:'',tags:{},...o},a,b).roof.name,'roof_concrete',id+' parking bays on the place at '+lat+','+lon);
      }
    }
    // Temples keep their carved wood above 16 m, the barracks of the Red Fort their windows.
    for(const [name,lat,lon,height,wall] of [['Taleju',27.7049,85.30796,30,'himalaya_newar'],['Patan',27.6732,85.32522,20,'himalaya_newar'],['Patan, Degutale',27.67371,85.32513,20,'himalaya_newar'],['Gaddi Baithak',27.70402,85.30672,18,'himalaya_rana'],
      ['barracks',28.65739,77.24205,11,'north_india_haveli'],['drum house',28.65579,77.24099,16,'north_india_haveli'],['Diwan-i-Khas',28.65647,77.24357,5,'north_india_colonnade'],['Red Fort, south gate side',28.65447,77.24296,5,'blank_stucco'],['Mazar-e-Quaid, corner',24.87472,67.04027,5,'blank_stucco'],['Mehrangarh, inside',26.29791,73.01876,5,'blank_stucco']]) {
      const [a,b,c]=here(lat,lon);assert.ok(town(a,b,{height,...c}).every(s=>s.wall.name===wall),name);
    }
    // The ruins beside the Qutub Minar are no blocks of flats.
    {const [a,b,c]=here(28.52474,77.18514);assert.ok(town(a,b,{height:5,...c}).every(s=>s.wall.name==='blank_stucco'),'Quwwat-ul-Islam');}
  }
  // A monument with a height of its own has it where nobody measured it, and only there.
  for(const [name,lat,lon,height,want] of [['Hawa Mahal',26.92374,75.82656,4,15],['Mehrangarh',26.29868,73.0193,5,20],['Mehrangarh, measured',26.29868,73.0193,9,9],['Red Fort',28.6562,77.241,5,5]]) {
    const [LAT,LON,o]=here(lat,lon);
    assert.equal(regionalHeight({area:3000,perimeter:260,height,base:0,seed:9,zone:'',...o},LAT,LON),want,name);
  }
  // A kiosk in the yard is not raised above the walls of the fort.
  for(const [lat,lon] of [[28.6562,77.241],[31.5882,74.3149],[26.29868,73.0193]]) {
    const [LAT,LON,o]=here(lat,lon);
    for(let seed=0;seed<256;seed++)assert.equal(regionalHeight({area:80,perimeter:36,height:5,base:0,seed,zone:'',...o},LAT,LON),5,'kiosk at '+lat);
  }
  // Suburbs whose blocks nobody measured stand as high as they really do.
  for(const [name,lat,lon,low,high] of [['Ghatkopar',19.078,72.893,9,19],['Nepalgunj',28.05,81.617,6,11],['Gulshan',23.79,90.4145,9,20]]) {
    const [LAT,LON,o]=here(lat,lon),up=Array.from({length:256},(_,seed)=>regionalHeight({area:200,height:5,base:0,seed,zone:'',...o},LAT,LON));
    assert.ok(up.filter(h=>h!==5).length>200&&up.every(h=>h===5||h>=low&&h<=high)&&Math.max(...up)>high-1,name+' heights');
  }
  // Tall blocks wear the walls of their country.
  for(const [lat,lon] of [[24.82,67.03],[28.5,77.1],[19.1,72.87],[6.9,79.86],[27.7,85.32],[23.79,90.41]])assert.ok(part(town(lat,lon,{height:60}),s=>s.wall.regional)>.15,'towers at '+lat);
  for(const [lat,lon] of [[26.85,81],[30.74,76.78],[22.3,70.8],[31.2,73],[7,80.3],[27.6,85.6],[22.75,88.5],[13.5,77.1]])assert.ok(town(lat,lon,{area:2600,height:5}).every(s=>s.wall.regional),'no brick halls at '+lat);
}
// Towers and podiums whose outline the map hides stand at their own height.
for(const [lat,lon,height] of [[30.05546,31.2299,120],[6.4373,3.42779,20],[6.43617,3.42779,60],[6.43415,3.42565,6],[6.43648,3.44002,50],[6.42369,3.46437,15],[9.0411,7.47679,16],[-4.05584,39.67293,8],[-26.17616,28.0464,12]])
  assert.equal(wholePalace({cx:0,cz:0},lat,lon),height,'outline at '+lat+','+lon);
// The map draws only the crown of the A'DAM tower.
assert.equal(wholePalace({cx:0,cz:0},52.38385,4.9021),65);
// Of eleven walls of the Kremlin only the battlements, which would hang in the air.
for(const [lat,lon,height] of [[55.74903,37.61637,9],[55.7493,37.61728,9],[55.74942,37.61842,9],[55.74956,37.61963,9],[55.74967,37.62116,9],[55.75134,37.61412,14],[55.75192,37.61449,14],
  [55.75442,37.61657,12],[55.75235,37.62148,12],[55.75204,37.6217,12],[55.75149,37.62202,12]]) {
  assert.equal(wholePalace({cx:0,cz:0},lat,lon),height);
  assert.equal(regionalPlace(regionAt(lat,lon),{height,cx:0,cz:0},lat,lon)?.wall,'blank_brick',lat+','+lon);
}
// The Saviour Tower beside them has all its parts.
assert.equal(wholePalace({cx:0,cz:0},55.75253,37.62138),undefined);
// The gates around the National Stadium in Warsaw stay low, the houses beyond do not.
for(const [lat,lon,low] of [[52.23943,21.04323,true],[52.23886,21.04827,true],[52.2365,21.0385,false]])
  assert.equal(Array.from({length:256},(_,seed)=>regionalHeight({area:300,perimeter:80,height:5,base:0,seed,zone:'',cx:0,cz:0},lat,lon)).every(h=>h===5),low,lat+','+lon);
// The beach of Rio rises shoulder to shoulder, the hillsides behind it stay low.
for(const [lat,lon,least,most] of [[-22.9665,-43.1795,26,37],[-22.9885,-43.2485,6,12],[-22.9954,-43.2402,6,12],[-22.9815,-43.1968,6,12],[-22.979,-43.195,6,12],[-22.985,-43.198,12,22],[-22.9815,-43.1929,26,37],[-22.9785,-43.192,26,37],[-34.5905,-58.3955,20,36],[-34.6365,-58.3625,5,9],[19.4335,-99.133,10,18]]) {
  const middle=middleOf(lat,lon),k=Math.cos(lat*Math.PI/180)*111195,cx=(lon-middle[1])*k,cz=(middle[0]-lat)*111195;
  const raised=Array.from({length:256},(_,seed)=>regionalHeight({area:300,perimeter:80,height:5,base:0,seed,zone:'',cx,cz},...middle)).filter(h=>h!==5);
  assert.ok(raised.length>90&&raised.every(h=>h>=least&&h<=most),lat+','+lon+': '+raised.length);
}
// Churches and palaces at the middle of their outline in OpenStreetMap: São
// Bento, La Profesa, the basilica of Guanajuato, the church of Colonia,
// Palacio Errázuriz and the hall of Constitución.
for(const [lat,lon] of [[-22.89682,-43.17791],[19.43385,-99.13651],[21.01653,-101.25336],[-34.4711,-57.85073],[-34.58263,-58.40105],[-34.62835,-58.38058]])
  assert.equal(regionalPlace(regionAt(lat,lon),{height:12,cx:0,cz:0},lat,lon)?.wall.name,regionAt(lat,lon).civic[0].name,lat+','+lon);
assert.equal(wholePalace({cx:0,cz:0},-23.5351,-46.6353),19,'Estação da Luz');
// Ouro Preto and Taxco are white, Salvador is not.
for(const [lat,lon,white] of [[-20.386,-43.504,true],[18.5565,-99.605,true],[-12.9715,-38.5085,false]]) {
  const tints=regionAt(lat,lon).quarters.find(q=>Math.hypot(q[0]-lat,q[1]-lon)<.001)[3][0].tints;
  assert.equal(tints.every(t=>Math.min(...t)>170),white,lat+','+lon);
}
// Nothing is drawn over the metro below Connaught Place. Carnegie Hall has no
// height on the map either and stands all the same.
for(const [lat,lon,drawn,five=1] of [[28.63317,77.21932,0],[28.6414,77.22053,0],[12.97539,77.57229,0],[40.76534,-73.97997,1],[28.63316,77.21943,0,0],[12.98395,77.60227,1,0]]) {
  const fx=(lon+180)/360*16384,fy=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192,x=Math.floor(fx),y=Math.floor(fy);
  const span=40030228.88*Math.cos(lat*Math.PI/180)/16384,u=(fx-x)*4096,v=(fy-y)*4096;
  const ring=[[-30,-30],[30,-30],[30,30],[-30,30],[-30,-30]].map(([a,b])=>({x:u+a,y:v+b}));
  const plans=(height,sets)=>footprints({length:1,extent:4096,feature:()=>({type:3,properties:{render_height:height,render_min_height:0},loadGeometry:()=>[ring]})},span,x,y,cityZones({},span),sets).length;
  assert.deepEqual([plans(0),plans(0,false),plans(5)],[drawn,1,five],'outline without a height at '+lat);
  // The skyline archive keeps the station, so the others keep their ranks.
  const beside=[[300,9],[500,30],[-400,12]].map(([a,height])=>[ring.map(p=>({x:p.x+a,y:p.y+200})),height]);
  for(const list of [[[ring,0],...beside],beside]) {
    const layer={length:list.length,extent:4096,feature:i=>({type:3,properties:{render_height:list[i][1],render_min_height:0},loadGeometry:()=>[list[i][0]]})};
    const shown=footprints(layer,span,x,y,cityZones({},span)),packed=footprints(layer,span,x,y,cityZones({},span),false);
    assert.equal(packed.length-shown.length,list.length>3&&!drawn?1:0);
    shown.forEach((p,i)=>assert.equal(packed[(p.place??i+1)-1].key,p.key,'rank of a building beside '+lat));
  }
}
// The far layer leaves the same stations out. It knows only the height given there.
for(const [name,lat,lon,height,gone] of [['Rajiv Chowk',28.63317,77.21932,10.5,true],['a tower there',28.63317,77.21932,14,false],['Majestic',12.97539,77.57229,7.2,true],['a house at the platform',12.98395,77.60227,9,false],['Carnegie Hall',40.76534,-73.97997,10.5,false]])
  assert.equal(buried({cx:0,cz:0,height},lat,lon),gone,name);
// A house under an elevated road does not grow through it, its neighbours do.
{
  const lat=6.9345,lon=79.847,fx=(lon+180)/360*16384,fy=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192,x=Math.floor(fx),y=Math.floor(fy);
  const span=40030228.88*Math.cos(lat*Math.PI/180)/16384,u=(fx-x)*4096,v=(fy-y)*4096,box=(a,b)=>[[0,0],[28,0],[28,28],[0,28],[0,0]].map(([i,j])=>({x:u+a+i,y:v+b+j}));
  const houses=[box(0,0),box(32,0),box(64,0),box(0,90),box(32,90),box(64,90)];
  const layer=(...list)=>({length:list.length,extent:4096,feature:i=>({type:3,properties:{render_height:5},loadGeometry:()=>[list[i]]})});
  const heights=(kind,far=14,size=4096,plan=layer(...houses))=>footprints(plan,span,x,y,cityZones({transportation:{length:1,extent:size,feature:()=>({type:2,properties:{class:'motorway',...kind},loadGeometry:()=>[[-200,300].map(a=>({x:(u+a)*size/4096,y:(v+far)*size/4096}))]})}},span))
    .map(p=>[p.cz<(v+50-2048)*span/4096,p.height]);
  const under=heights({brunnel:'bridge'}).filter(p=>p[0]).map(p=>p[1]),beside=heights({brunnel:'bridge'}).filter(p=>!p[0]).map(p=>p[1]);
  assert.deepEqual(under,[5,5,5],'houses under the road');
  assert.ok(beside.some(h=>h>9)&&heights({}).filter(p=>p[0]).some(p=>p[1]>9),'houses elsewhere '+beside);
  // The houses end at 28. A motorway is 14 m wide, so what stands 7 m from its
  // middle would touch the deck; a lane is narrower. A foot bridge holds nobody down.
  const low=(...at)=>heights(...at).filter(p=>p[0]).every(p=>p[1]===5),m=4096/span,bridge='bridge';
  assert.ok(low({brunnel:bridge},14,2048),'another extent');
  assert.deepEqual([4,8,10].map(d=>low({brunnel:bridge},28+d*m)),[true,true,false]);
  assert.deepEqual([4,6,8].map(d=>low({brunnel:bridge,class:'minor'},28+d*m)),[true,false,false]);
  assert.deepEqual([4,6].map(d=>low({brunnel:bridge,ramp:1},28+d*m)),[true,false],'ramp of a motorway');
  assert.ok(!low({brunnel:bridge,class:'path'}),'foot bridge');
  // Tracks and ramps end inside the hall of a large station. 97 metres square
  // is a house under the road, 103 metres square is such a hall.
  const hall=(side,kind)=>heights(kind,14,4096,layer([[0,0],[1,0],[1,1],[0,1],[0,0]].map(([i,j])=>({x:u+i*side*m,y:v+j*side*m}))))[0][1];
  for(const side of [97,103])assert.ok(hall(side,{})>9,'hall of '+side+' metres');
  assert.equal(hall(97,{brunnel:bridge}),5);
  assert.equal(hall(103,{brunnel:bridge}),hall(103,{}),'hall with tracks inside');
}
// Every core and monument lies in its own country.
for(const r of regions)for(const [lat,lon] of [...r.cores,...r.places,...r.quarters,...r.under])assert.equal(at(lat,lon),r.id,lat+','+lon);
// The platform roofs of Flinders Street are sheds lower than the station, the
// houses across the street are not.
for(const [lat,lon,low] of [[-37.81824,144.96626,1],[-37.81837,144.96632,1],[-37.81853,144.96641,1],[-37.81866,144.96645,1],[-37.81888,144.96627,1],[-37.81861,144.96552,1],[-37.81912,144.96528,1],[-37.81809,144.96681,1],[-37.81848,144.96549,1],[-37.81884,144.96562,1],[-37.8176,144.96574,0]]) {
  const [LAT,LON]=middleOf(lat,lon),plan={area:950,perimeter:140,height:5,base:0,zone:'',cx:(lon-LON)*Math.cos(LAT*Math.PI/180)*111195,cz:(LAT-lat)*111195};
  const heights=Array.from({length:64},(_,seed)=>regionalHeight({...plan,seed},LAT,LON));
  assert.equal(heights.every(h=>h===5),!!low,'platform roof '+lat);
  if(low)assert.equal(styleFor({...plan,tags:{},key:5},LAT,LON).wall.name,'industrial_metal');
}
// Streets of shops keep their shop floors: no quiet circle reaches them.
for(const [id,lat,lon] of [['australia',-33.8846,151.2262],['australia',-33.8579,151.1795],['australia',-37.8335,144.9605],['australia',-27.4606,153.0035],
  ['new_zealand',-36.848,174.744],['new_zealand',-36.853,174.7453],['new_zealand',-36.8577,174.7595],['new_zealand',-36.8302,174.7978],['new_zealand',-41.2936,174.7816]])
  for(const [y,x,m] of by(id).quiet)assert.ok(Math.hypot(lat-y,(lon-x)*Math.cos(lat*Math.PI/180))*111195>m+80,'shops at '+lat+','+lon);
// Districts of one kind, also for a building away from the centre of its cell.
for(const [lat,lon,plan,name,least,most] of [[51.4965,-.151,{},'uk_stucco',.7,.9],[51.4992,-.1535,{},'uk_stucco',.9,1],[51.4945,-.178,{},'uk_stucco',.6,.9],[48.8556,2.3655,{},'france_brick',.6,.8],[51.5135,-.14,{},'uk_stucco',.2,.45],[51.5135,-.14,{cx:-760,cz:1890},'uk_stucco',.7,.9],
  [40.692,-73.995,{},'us_northeast_brownstone',.6,.8],[40.721,-73.986,{},'us_northeast_tenement',.6,.8],[25.781,-80.132,{},'us_florida_deco',.6,.8],[25.787,-80.1335,{},'us_florida_mediterranean',.85,1],[25.75,-80.263,{},'us_florida_mediterranean',.6,.8],
  [34.0465,-118.25,{},'us_southwest_loft',.6,.8],[41.8815,-87.63,{},'us_central_loop',.6,.8],[41.92,-87.65,{},'us_central_greystone',.6,.8],[43.656,-79.4,{},'canada_bay_and_gable',.6,.8],[45.525,-73.59,{},'canada_plex',.65,.85],
  [55.9505,-3.1935,{},'uk_portland',.45,.7],[50.6372,3.0634,{},'france_brick',.45,.7],[48.8698,2.3338,{},'france_brick',0,.05],
  [52.3715,4.8915,{},'netherlands_canal',.7,.9],[52.3465,4.884,{},'netherlands_school',.5,.75],[50.0885,14.4015,{},'czechia_baroque',.5,.75],[49.377,10.179,{},'germany_fachwerk',.6,.9],
  [48.2085,16.3725,{},'austria_baroque',.5,.8],[46.2535,20.148,{},'hungary_secession',.3,.5],[54.3485,18.6535,{},'poland_painted',.6,.85],[50.2437,19.0815,{},'poland_brick',.5,.8],
  [55.6798,12.5905,{},'denmark_harbour',.9,1],[59.325,18.0707,{},'scandinavia_ochre',.9,1],[56.9495,24.1055,{},'baltics_lime',.9,1],[56.959,24.109,{},'baltics_nouveau',.9,1],[59.437,24.745,{},'baltics_dolomite',.9,1],[59.935,30.325,{},'russia_classic',.6,.85],[56.42,40.445,{height:8},'russia_logs',.5,.9],[60.397,5.3235,{height:8},'scandinavia_boards',.6,.95],
  [-22.9665,-43.1795,{height:32},'brazil_pastilha',.5,.75],[-22.9885,-43.2485,{},'brazil_tijolo',.85,1],[-22.9954,-43.2402,{},'brazil_tijolo',.85,1],[-22.9815,-43.1968,{},'brazil_tijolo',.85,1],[-22.979,-43.195,{},'brazil_tijolo',.85,1],[-22.985,-43.198,{},'brazil_tijolo',0,.05],[-22.9815,-43.1929,{height:32},'brazil_tijolo',0,.05],[-22.9785,-43.192,{height:32},'brazil_tijolo',0,.05],[-12.9715,-38.5085,{},'brazil_sobrado',.85,1],[-34.5905,-58.3955,{height:28},'argentina_paris',.4,.65],[-34.6205,-58.3715,{},'argentina_italiana',.6,.85],
  [19.4335,-99.133,{},'mexico_tezontle',.12,.3],[25.68,-100.31,{},'mexico_tezontle',0,0],[19.383,-99.165,{height:25},'mexico_funcional',1,1],[-15.79,-47.89,{height:20},'brazil_tijolo',0,0],[-34.618,-58.44,{height:22},'argentina_italiana',0,0],[17.0615,-96.7245,{height:8},'mexico_pintada',.65,.9],
  [30.0485,31.2395,{},'egypt_downtown',.6,.85],[33.6005,-7.6185,{},'maghreb_medina',.85,1],[33.592,-7.614,{},'maghreb_deco',.6,.85],[31.63,-7.99,{},'maghreb_earth',.6,.9],[36.768,3.056,{},'maghreb_front',.6,.85],[6.4555,3.3985,{},'west_africa_brazilian',.6,.85],
  [-6.1625,39.1895,{},'east_africa_swahili',.85,1],[-1.315,36.895,{},'east_africa_tenement',.6,.85],[-33.9205,18.4153,{},'south_africa_bokaap',.85,1],[-33.914,18.388,{},'south_africa_facebrick',.55,.8],
  [28.6325,77.2195,{height:11},'north_india_colonnade',.85,1],[28.656,77.231,{},'north_india_haveli',.4,.65],[28.72,77.1,{},'north_india_boards',.6,.85],[18.9425,72.8235,{},'south_india_deco',.85,1],[18.954,72.828,{},'south_india_chawl',.6,.85],
  [22.588,88.363,{},'bengal_kolkata',.45,.75],[23.712,90.408,{},'bengal_puran',.4,.65],[27.704,85.3075,{},'himalaya_newar',.6,.85],[27.472,89.639,{},'himalaya_rabsel',.85,1],[31.583,74.32,{},'indus_walled',.6,.85],[6.0265,80.217,{},'sri_lanka_galle',.6,1],[4.1755,73.509,{},'sri_lanka_male',.6,1]]) {
  const p=part(town(lat,lon,plan),s=>s.wall.name===name);
  assert.ok(p>=least&&p<=most,name+' at '+lat+': '+p);
}
// A front of two whole storeys is never cut off on a third.
for(const r of regions)for(const name of r.lowRise??[])assert.ok(r.named[name]&&!r.modern.some(w=>w.name===name),name);
for(const [lat,lon,name] of [[24.805,67.06,'indus_kothi'],[33.71,73.06,'indus_kothi'],[28.6,77.212,'north_india_colonnade'],[7.293,80.637,'sri_lanka_bungalow']]) {
  assert.ok(part(town(lat,lon,{height:name==='indus_kothi'?8:6}),s=>s.wall.name===name)>.2,name+' on two storeys');
  // Most measured villas of Pakistan are 8 m high.
  for(let height=6;height<38;height+=.5)for(const s of town(lat,lon,{height}))if(s.wall.name===name)assert.equal(storeys(s.wall,height),1,name+' cut off at '+height+' m');
  for(const use of [{},{zone:'commercial'},{tags:{building:'school'}}])for(const height of [12,16,28])assert.equal(part(town(lat,lon,{height,...use}),s=>s.wall.name===name),0,name+' at '+height+' m');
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
for(const [id,inner,outer,wall] of [['france',[48.8698,2.3338],[48.93,2.49],'france_haussmann'],['uk',[51.5135,-.15],[51.6,-.33],'uk_georgian'],
  ['germany',[52.496,13.42],[52.45,13.62],'germany_altbau'],['netherlands',[52.3785,4.879],[52.3,4.85],null],['belgium',[50.832,4.36],[50.93,4.43],'belgium_maitre'],['czechia',[50.0755,14.443],[50.03,14.53],'czechia_tenement'],
  ['austria',[48.199,16.348],[48.24,16.47],'austria_zinshaus'],['hungary',[47.499,19.072],[47.44,19.17],'hungary_eclectic'],['poland',[52.222,21.006],[52.13,21.06],'poland_tenement'],['denmark',[55.697,12.55],[55.64,12.4],'denmark_blocks'],
  ['scandinavia',[59.343,18.05],[59.38,17.87],'scandinavia_heavy'],['baltics',[56.946,24.13],[56.93,24.22],'baltics_nouveau'],['russia',[55.73,37.64],[55.65,37.75],'russia_classic']]) {
  const r=by(id),middle=town(...inner),suburb=town(...outer),semis=town(...outer,{area:90,height:6});
  for(const s of [...middle,...suburb,...semis])assert.ok(s.wall.regional&&s.wall.name.startsWith(id+'_'),s.wall.name);
  assert.ok(part(middle,s=>r.old.includes(s.wall))>.95&&(!wall||part(middle,s=>s.wall===r.named[wall])>.4),id+' old town');
  assert.ok(part(suburb,s=>r.modern.includes(s.wall))>.65,id+' suburb');
  assert.ok(part(semis,s=>r.houses.includes(s.wall))>.65,id+' houses');
  assert.ok(part(semis,s=>s.roof===r.roof)>.8&&part(middle,s=>s.roof===r.roof)>.55,id+' roofs');
  for(const w of new Set([...r.old,...r.modern,...r.houses]))
    assert.ok(new Set([...middle,...suburb,...semis].filter(s=>s.wall===w).map(s=>s.tint.join())).size>=w.tints.length-1,w.name);
  for(const s of middle.slice(0,300))assert.ok(s.wall.height>5&&!s.tower);
}
// The great mosques are places of striped stone.
for(const [lat,lon] of [[21.42367,39.82485],[24.46865,39.61118]])
  assert.equal(styleFor({area:9000,height:21,base:0,key:5,zone:'',tags:{},cx:0,cz:0},lat,lon).wall.name,'arabia_ablaq');
// So is its northern extension. The hotels before it, the palaces of Abu Dhabi, the museums and Atlantis have walls of their own.
for(const [lat,lon,wall,cz=0,height=21] of [[21.42367,39.82485,'arabia_ablaq',-300],[21.4183,39.8258,'arabia_limestone',0,240],[24.4617,54.3173,'gulf_majlis'],[24.4633,54.3045,'gulf_majlis'],[24.5338,54.3984,'industrial_metal'],
  [25.29554,51.5394,'gulf_majlis'],[25.1305,55.1171,'gulf_majlis',0,90],[23.5838,58.3893,'gulf_majlis'],[26.2187,50.598,'gulf_majlis']])
  assert.equal(styleFor({area:900,height,base:0,key:5,zone:'',tags:{},cx:0,cz},lat,lon).wall.name,wall,lat+','+lon);
assert.equal(styleFor({area:900,height:15,base:0,key:5,zone:'',tags:{building:'public'}},25.1,55.2).wall.name,'gulf_majlis');
// The old quarters: their walls, the height of a house nobody measured, and
// roofs of earth in the mud ones alone.
for(const [name,lat,lon,wall,low,high,mud] of [['Al Fahidi',25.2637,55.2995,'gulf_creek',5.5,8.5],['Deira',25.2685,55.297,'gulf_creek',5.5,8.5],['Sharjah',25.3575,55.3835,'gulf_creek',5.5,8.5],['Souq Waqif',25.2874,51.5333,'gulf_creek',5.5,8.5],
  ['Muharraq',26.2555,50.612,'gulf_creek',5.5,8.5],['Muttrah',23.6185,58.5655,'gulf_creek',5.5,8.5],['Muscat',23.6145,58.594,'gulf_creek',5.5,8.5],['Nizwa',22.933,57.53,'gulf_creek',5.5,8.5],
  ['Masmak',24.6312,46.7133,'arabia_najd',5,8,true],['Diriyah',24.7337,46.5755,'arabia_najd',5,9,true],['Shibam',15.927,48.627,'arabia_najd',16,28,true],["Sana'a",15.355,44.214,'arabia_najd',12,22,true],['Jeddah',21.484,39.187,'arabia_roshan',9,20]]) {
  const r=regionAt(lat,lon),houses=town(lat,lon,{area:240,height:7,cx:0,cz:0});
  assert.ok(part(houses,s=>s.wall.name===wall)>.6,name+' in '+wall);
  assert.ok(part(houses,s=>s.roof.regional&&s.roof.tints!==r.roof.tints)===(mud?part(houses,s=>s.roof.regional):0),name+' roofs');
  for(let seed=0;seed<256;seed++) {
    const h=regionalHeight({area:300,height:5,base:0,seed,zone:'',cx:0,cz:0},lat,lon);
    assert.ok(h===5||h>=low&&h<=high,name+' house of '+h+' m');
  }
}
// Mud quarters: brown towers in Shibam, earth on the flat roofs near and far,
// no shops on the main road. Elsewhere in the set all three are different.
{
  const r=by('arabia'),shibam=[15.927,48.627],plain=[24.8,46.8],o={area:240,height:20,cx:0,cz:0};
  const tall=at=>Array.from({length:200},(_,seed)=>regionalHeight({area:300,height:5,base:0,seed,zone:'',cx:0,cz:0},...at));
  // A share of the houses keeps the 5 m of the source.
  const risen=tall(shibam).filter(h=>h!==5);
  assert.ok(risen.length>100&&Math.min(...risen)>=16&&Math.max(...risen)>24,'towers of mud');
  const mud=town(...shibam,o),away=town(...plain,o);
  assert.ok(part(mud,s=>s.wall.name==='arabia_najd'&&!r.named.arabia_najd.tints.includes(s.tint))>.9,'browner than Najd');
  const earth=mud.find(s=>s.roof.regional).roof.tints;
  assert.ok(earth!==r.roof.tints&&part(mud,s=>earth.includes(s.roofTint))>.9&&away.every(s=>!earth.includes(s.roofTint)),'roofs of earth');
  const distant=regionalSkyline({wall:named.house_siding,side:named.house_siding,roof:named.roof_gravel,tint:[1,2,3],roofTint:[4,5,6]},...shibam,{area:240,height:20,seed:9,cx:0,cz:0},named);
  assert.ok(earth.includes(distant.roofTint),'and from afar');
  for(const at of [shibam,[24.6312,46.7133],[24.7337,46.5755]])assert.ok(town(...at,o).every(s=>s.ground!==r.ground),'no shops at '+at);
  assert.ok(part(away,s=>s.ground===r.ground)>.4,'shops in the streets of Riyadh');
  // A wide low block is a warehouse only where the map says industry.
  for(const at of [[25.08,55.2],plain]) {
    const id=regionAt(...at).id,wide=zone=>town(...at,{area:4000,height:9,zone});
    assert.ok(wide('').every(s=>s.wall.name.startsWith(id+'_')),id+' has no brick halls');
    assert.ok(part(wide('industrial'),s=>!s.wall.regional)>.9,id+' keeps its works');
    // The archive says brick. The far block has the walls of the near one.
    for(let seed=0;seed<256;seed++) {
      const o={area:4000,height:9,cx:0,cz:0},close=styleFor({...o,base:0,key:seed<<24>>>0,zone:'',tags:{}},...at);
      const far=regionalSkyline({wall:named.brick_warehouse,side:named.brick_warehouse,roof:named.roof_metal,tint:[1,2,3],roofTint:[4,5,6]},...at,{...o,seed},named);
      assert.ok(far.wall===close.wall&&far.tint===close.tint,id+' hall from afar');
    }
  }
}
// Most flat roofs of Seoul are painted green, near and far. A roof with a
// material of its own, a monument and a country without `decks` stay as they are.
{
  const green=t=>t[1]>t[0]*1.25,o={area:260,height:12,base:0,zone:'residential',tags:{}},seoul=[37.5,127.06];
  const list=Array.from({length:256},(_,i)=>styleFor({...o,key:i<<24>>>0},...seoul)),flat=list.filter(s=>s.roof===named.roof_membrane);
  assert.ok(flat.length>200&&flat.filter(s=>green(s.roofTint)).length/flat.length>.4,'green roofs of Seoul');
  assert.ok(Array.from({length:256},(_,i)=>styleFor({...o,key:i<<24>>>0,tags:{'roof:material':'gravel'}},...seoul)).every(s=>s.roof===named.roof_gravel&&!green(s.roofTint)),'stated gravel');
  assert.ok(Array.from({length:256},(_,i)=>styleFor({...o,key:i<<24>>>0},35.69,139.7)).every(s=>s.roof.regional||!green(s.roofTint)),'Tokyo');
  for(let seed=0;seed<256;seed++) {
    const near=list[seed],far=regionalSkyline({wall:named.apartment_brick,side:named.apartment_brick,roof:named.roof_gravel,tint:[1,2,3],roofTint:[4,5,6]},...seoul,{...o,seed},named);
    assert.ok(far.roof===near.roof&&String(far.roofTint)===String(near.roofTint),'roof from afar '+seed);
  }
}
// Halls round the palaces of Seoul, the Temple of Heaven and the temples of
// Bangkok stay low and wear tiles. A monument has no painted deck.
for(const [id,lat,lon,wall] of [['korea',37.5794,126.991,'korea_hanok'],['china',39.8818,116.4066,'china_courtyard'],['thailand',13.7465,100.493,'thailand_royal']]) {
  const r=by(id),plan={cx:0,cz:0,height:5,area:300},look=regionalPlace(r,plan,lat,lon);
  assert.equal(look.wall.name,wall);assert.equal(look.roof.name,r.roof.name);
  for(let seed=0;seed<40;seed++)assert.equal(regionalHeight({...plan,perimeter:70,base:0,seed,zone:''},lat,lon),5,id+' low halls');
}
assert.ok(regionalPlace(by('china'),{cx:0,cz:0,height:5},39.8818,116.4066).roof.tints.every(t=>t[0]<t[2]),'blue tiles round the Temple of Heaven');
assert.equal(regionalPlace(by('china'),{cx:0,cz:0,height:38},39.90318,116.39139).wall,'blank_stucco','the monument has no windows');
// The halls of the Forbidden City which are no landmark: red walls under
// yellow tiles, near and far, as high as the source says.
{
  const at=[39.9185,116.3905],r=by('china'),plan={cx:0,cz:0,height:6,area:200},{wall,roof}=regionalPlace(r,plan,...at);
  assert.equal(wall.name,'china_courtyard');assert.equal(roof.name,'china_wa');
  assert.ok(wall.tints.every(t=>t[0]>5*t[1])&&roof.tints.every(t=>t[0]>5*t[2]&&t[1]>5*t[2]),'imperial colours');
  assert.ok(r.roof.tints.every(t=>t[0]<1.3*t[2])&&r.named.china_courtyard.tints.every(t=>t[0]<1.3*t[2]),'grey hutongs stay grey');
  const far=regionalSkyline({wall:named.apartment_brick,side:named.apartment_brick,roof:named.roof_gravel,tint:[1,2,3],roofTint:[4,5,6]},...at,{...plan,seed:9},named);
  assert.ok(far.wall===wall&&far.roof===roof,'palace from afar');
  for(let seed=0;seed<256;seed++)assert.equal(regionalHeight({area:200,perimeter:60,height:5,base:0,seed,zone:'',cx:0,cz:0},...at),5,'height of the source');
}
// Glass and cream balconies over Dubai, limestone and glass over Riyadh.
for(const [id,at,flat,office] of [['japan',[35.69,139.7],'japan_mansion','japan_office'],['hongkong',[22.3,114.17],'hongkong_tower','hongkong_tower'],['singapore',[1.35,103.85],'singapore_housing','singapore_condominium'],
  ['korea',[37.5,127.06],'korea_apartment','korea_office'],['china',[39.98,116.45],'china_tower','china_office'],['thailand',[13.73,100.58],'thailand_condominium','thailand_office'],
  ['australia',[-33.865,151.208],'australia_apartment','australia_apartment'],['new_zealand',[-36.847,174.765],'new_zealand_apartment','new_zealand_apartment'],
  ['gulf',[25.08,55.14],'gulf_marina','gulf_strip'],['arabia',[24.7,46.68],'arabia_limestone','arabia_limestone']]) {
  const r=by(id),flats=town(...at,{area:700,height:95,tags:{building:'apartments'}}),offices=town(...at,{area:900,height:120,tags:{building:'office'}});
  assert.ok(part(flats,s=>s.wall.name===flat)>.3&&part(offices,s=>s.wall.name===office)>.08,id+' towers');
  assert.ok(new Set(offices.map(s=>s.wall.name)).size>4,id+' offices');
  if(id==='korea')assert.ok(flats.every(s=>s.wall.name===flat),'blocks of flats in painted concrete, none in a curtain wall');
  for(const s of [...flats,...offices])assert.ok(s.wall.regional?s.wall.name.startsWith(id+'_'):r.towers.tints.includes(s.tint),id+' tower in the colour of everywhere');
}
// Spain and Greece: brown brick around Madrid, tile only on old roofs in
// Athens, flat terraces in Barcelona, white cubes of two floors in Oia.
for(const [id,inner,outer,wall,tiles] of [['spain',[40.428,-3.69],[40.36,-3.76],'spain_madrid',[.7,.95]],['barcelona',[41.392,2.158],[41.54,2.2],'barcelona_eixample',[.7,.9]],
  ['greece',[37.987,23.737],[38.06,23.85],'greece_polykatoikia',[.04,.2]],['aegean',[36.46,25.376],[36.4,25.45],'aegean_cubes',[.9,1]],
  ['japan',[35.7135,139.7945],[35.75,139.63],'japan_zakkyo',[.1,.35]],['hongkong',[22.316,114.17],[22.54,114.06],'hongkong_composite',[.85,1]],['korea',[37.5705,126.9985],[37.65,127.06],'korea_shopblock',[.02,.15]],['china',[31.2215,121.4735],[31.1,121.4],'china_lane',[.7,.98]],['thailand',[13.741,100.509],[13.8,100.6],'thailand_rowshop',[.05,.25]],
  ['australia',[-33.874,151.206],[-33.92,151.05],'australia_warehouse',[.02,.15]],['new_zealand',[-36.848,174.766],[-36.95,174.85],'new_zealand_commercial',[.02,.15]],
  ['singapore',[1.2815,103.8445],[1.35,103.85],'singapore_shophouse',[.6,.96]],
  ['gulf',[25.268,55.31],[25.1,55.2],'gulf_block',[.9,1]],['arabia',[24.64,46.712],[24.8,46.75],'arabia_flats',[.9,1]]]) {
  const r=by(id),middle=town(...inner),suburb=town(...outer),small=town(...outer,{area:90,height:6}),all=[...middle,...suburb,...small];
  for(const s of all)assert.ok(s.wall.regional&&s.wall.name.startsWith(id+'_'),s.wall.name);
  assert.ok(part(middle,s=>s.wall===r.named[wall])>.3,id+' centre');
  assert.ok(part(suburb,s=>r.modern.includes(s.wall))>.6&&part(small,s=>r.houses.includes(s.wall))>.6,id+' suburb');
  const share=part(middle,s=>s.roof===r.roof);
  assert.ok(share>tiles[0]&&share<=tiles[1],id+' roofs '+share);
  if(/^(barcelona|aegean|gulf|arabia)$/.test(id))assert.ok(all.every(s=>!s.pitched&&s.roof!==named.roof_tar),id+' has terraces');
  for(const w of new Set([...r.old,...r.modern,...r.houses]))
    assert.ok(new Set(all.filter(s=>s.wall===w).map(s=>s.tint.join())).size>=w.tints.length-1,w.name);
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
  // A shared cell takes the colours of the towers of this country. A front of
  // the country runs up to the roof, with the floors of a block of flats.
  for(const s of [...flats,...offices])if(!s.wall.regional)assert.ok(r.towers.tints.includes(s.tint),id+' tower in the colour of everywhere');
  for(const s of [...flats,...offices].filter(s=>s.wall.regional).slice(0,60)) {
    const plan=facadePlan({height:120,base:0,area:900,key:0x5a000000,tags:{}},null,s,[0,0,30,0,30,30,0,30],4,{length:30},4000,false);
    assert.ok(plan.bands.some(b=>b.role==='crown')&&plan.bands.every(b=>!/crown|transfer/.test(b.role)||b.cell===s.wall),id+' crown of '+s.wall.name);
  }
}
// Old towns of the Maghreb lie in the belt whose shared style has red tiles.
// Whatever a house is tagged, near or far, they keep level roofs.
for(const [lat,lon] of [[34.0645,-4.975],[31.63,-7.985],[33.8935,-5.566],[34.027,-6.836],[34.04,-6.818],[35.169,-5.263],[35.787,-5.811],[31.513,-9.77],[33.6005,-7.6185],[36.785,3.0605],[36.7985,10.1705]])
  for(const tags of [{},{building:'house'},{building:'house','roof:shape':'flat'},{building:'house','roof:shape':'gabled'},{'roof:material':'tiles'}])for(let i=0;i<256;i++) {
    const o={area:40+i,height:4+i%14,cx:0,cz:0},s=styleFor({...o,base:0,key:i*2**24+i*7919,zone:'residential',tags},lat,lon);
    assert.ok(!s.pitched&&!/^roof_(tile|shingle)$/.test(s.roof.name),lat+','+lon+' '+s.roof.name);
    const far=regionalSkyline({wall:named.victorian,side:named.victorian,roof:named.roof_tile,tint:[255,255,255],roofTint:[255,255,255]},lat,lon,{...o,seed:i},named);
    assert.ok(!/^roof_(tile|shingle)$/.test(far.roof.name),lat+','+lon+' far '+far.roof.name);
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
// Districts of their own, and a monument in each country.
for(const [lat,lon,name,least] of [[40.6714,-73.979,'us_northeast_brownstone',.6],[40.721,-73.986,'us_northeast_tenement',.6],[38.8935,-77.0275,'us_northeast_limestone',.6],[25.784,-80.132,'us_florida_deco',.7],[25.753,-80.263,'us_florida_mediterranean',.6],
  [34.0465,-118.25,'us_southwest_loft',.6],[34.079,-118.411,'us_southwest_spanish',.6],[41.8845,-87.63,'us_central_loop',.6],[41.923,-87.65,'us_central_greystone',.6],[45.525,-73.59,'canada_plex',.65],[43.656,-79.4,'canada_bay_and_gable',.6]])
  assert.ok(part(town(lat,lon),s=>s.wall.name===name)>least,name+' '+part(town(lat,lon),s=>s.wall.name===name));
// The same in Australia and New Zealand, whose terraces and villas are low.
for(const [lat,lon,name,least] of [[-37.7985,144.9705,'australia_terrace',.55],[-33.8865,151.2145,'australia_terrace',.55],[-37.8165,144.967,'australia_warehouse',.5],[-33.849,151.216,'australia_flats',.5],[-36.853,174.743,'new_zealand_villa',.5],[-36.8577,174.7595,'new_zealand_commercial',.5],[-45.0315,168.662,'new_zealand_lodge',.5]])
  assert.ok(part(town(lat,lon,{height:9}),s=>s.wall.name===name)>least,name+' at '+lat);
for(const [lat,lon,wall] of [[-33.8732,151.2062,'australia_sandstone'],[-37.811,144.9738,'australia_sandstone'],[-36.853,174.7632,'new_zealand_oamaru']])
  assert.equal(styleFor({area:900,height:30,base:0,key:9,zone:'',tags:{},cx:3,cz:-3},lat,lon).wall.name,wall);
assert.equal(part(town(-36.95,174.85,{height:9}),s=>s.wall.name==='new_zealand_lodge'),0,'no alpine lodge in Auckland');
for(const [lat,lon,wall] of [[38.8976,-77.0366,'us_northeast_limestone'],[25.7444,-80.2105,'us_florida_keystone'],[34.0503,-118.255,'us_southwest_moderne'],[41.8796,-87.6226,'us_central_courthouse'],[45.4246,-75.6995,'canada_sandstone']])
  assert.equal(styleFor({area:900,height:60,base:0,key:9,zone:'',tags:{},cx:3,cz:-3},lat,lon).wall.name,wall);
{
  // Ten metres are a house in the suburbs of New York, with its shingles. An
  // old row of that height keeps its flat roofs, other countries their 9 m.
  const r=by('us_northeast'),at=(lat,lon)=>town(lat,lon,{area:100,height:10}),shingled=s=>s.roof===r.roof;
  assert.ok(part(at(40.6714,-73.979),shingled)<.12,'flat roofs in Park Slope');
  assert.ok(part(at(40.9,-74.05),s=>s.wall.name==='us_northeast_frame')>.6&&part(at(40.9,-74.05),shingled)>.8,'wooden suburb');
  assert.ok(part(at(41.75,-88.1),s=>by('us_central').modern.includes(s.wall))>.8,'the limit of 9 m elsewhere');
}
for(const [lat,lon,height,wall] of [[48.8462,2.3459,75,'france_civic'],[48.85627,2.3127,30,'france_civic'],[48.85531,2.31377,15,'france_civic'],[48.85981,2.34098,50,'france_civic'],[48.872,2.3316,70,'france_civic'],[48.858,2.349,52,'france_civic'],[48.8764,2.3188,70,'france_civic'],[51.51877,-.12616,20,'uk_portland'],[51.4993,-.1273,43,'uk_portland'],[51.5009,-.1774,44,'uk_victorian'],[51.4962,-.1395,82,'uk_victorian'],
  [52.5172,13.4016,32,'germany_sandstone'],[52.5186,13.4083,74,'germany_klinker'],[52.375,4.8963,40,'netherlands_school'],[50.8478,4.3601,64,'belgium_civic'],[50.0902,14.4003,25,'czechia_civic'],
  // Churches: St Mary's in Lübeck, Leipzig, Delft, Ghent, Pilsen.
  [53.8677,10.6848,60,'germany_klinker'],[51.3393,12.3727,60,'germany_sandstone'],[52.0121,4.3602,60,'netherlands_school'],[51.053,3.7273,60,'belgium_civic'],[49.7476,13.3774,60,'czechia_civic'],
  // Votive Church, opera of Budapest, Gdańsk, Aarhus, Storkyrkan, cathedral of Helsinki,
  // a tower of Stalin's Moscow, St Peter in Riga.
  [48.2154,16.3593,60,'austria_ring'],[47.5029,19.0583,50,'hungary_stone'],[54.3498,18.6532,60,'poland_brick'],[56.157,10.21,60,'denmark_blocks'],[59.3258,18.0704,60,'scandinavia_granite'],[60.1704,24.9522,55,'scandinavia_granite'],[55.7471,37.6428,110,'russia_stone'],[56.9475,24.1093,60,'brick_warehouse'],
  // Telefónica and the Gran Vía, cathedral towers of Toledo, Segovia, Salamanca and Málaga.
  [40.42026,-3.70194,89,'spain_granite'],[40.42046,-3.70206,53,'spain_granite'],[40.42137,-3.70825,44,'spain_granite'],[40.42406,-3.71108,117,'spain_brick'],[39.85728,-4.02438,90,'spain_granite'],[40.95021,-4.12609,88,'spain_granite'],[40.96067,-5.66687,57,'spain_granite'],[36.72034,-4.41997,84,'spain_granite'],
  // Torre de Madrid, a corner tower of El Pilar, Córdoba, Plaza de España in Sevilla, the Clerecía, Valladolid, San Sebastián, Girona.
  [40.42444,-3.71227,142,'spain_granite'],[41.6574,-.87885,90,'spain_granite'],[37.87954,-4.78033,54,'spain_granite'],[37.37787,-5.98805,74,'spain_brick'],[40.96269,-5.66618,50,'spain_granite'],[41.65237,-4.72332,65,'spain_granite'],[43.31704,-1.98179,72,'spain_granite'],[41.9873,2.82615,41,'spain_granite'],
  // The town wall of Ávila has no windows, the civic tower of Como is stone.
  [40.65679,-4.70473,12,'blank_stucco'],[45.81193,9.08294,40,'italy_travertine'],
  // The clock tower of Old City Hall and a turret of the Legislature in Toronto, Château Laurier, the spires of St Patrick's, Trinity Church in Boston.
  [43.65228,-79.38175,104,'canada_sandstone'],[43.66217,-79.39211,43,'canada_sandstone'],[45.42511,-75.69509,58,'canada_sandstone'],[40.75885,-73.97661,101,'us_northeast_limestone'],[40.75861,-73.97678,101,'us_northeast_limestone'],[42.34978,-71.07569,45,'us_northeast_limestone'],
  // Cairo, Cape Town, Nairobi and Marrakesh.
  [30.0478,31.2336,20,'egypt_mamluk'],[-33.9254,18.4237,30,'south_africa_sandstone'],[-1.2899,36.8198,30,'east_africa_civic'],[-33.9259,18.4276,9,'blank_stucco'],[31.62409,-7.99328,69,'blank_stucco']]) {
  const s=styleFor({area:900,height,base:0,key:9,zone:'',tags:{},cx:3,cz:-3},lat,lon);
  assert.equal(s.wall.name,wall);assert.ok(!s.tower&&!s.ground,'no glass tower at '+lat);
}

// Archives and reports know the shared cells only.
for(let i=1;i<300;i++) {
  const s=styleFor({area:240,height:15,base:0,zone:'residential',tags:{},key:rnd(i)},41.9,12.48,false);
  assert.ok(shared(s),'no regional layer in an archive');
}
assert.deepEqual([0,41,42,48,49].map(layerName),['glass_blue','pier_shed','apartment_stucco','gf_storefront','roof_gravel']);

// The keep of a castle is a light wall with small windows under grey tiles, no block of granite.
for(const [lat,lon] of [[34.68733,135.52586],[35.1856,136.8991],[34.8394,134.6939]]) {
  const s=styleFor({area:700,height:46,base:0,key:9,zone:'',tags:{},cx:0,cz:0},lat,lon);
  assert.ok(s.wall.name==='japan_house'&&s.roof===by('japan').roof,'keep at '+lat);
  assert.deepEqual(s.tint,by('japan').houses[0].tints[0],'light keep at '+lat);
}
// Platform roofs, canopies, stalls and a floating stage keep their one storey.
for(const [lat,lon] of [[35.681041,139.76665],[35.681267,139.76725],[35.681198,139.767624],[35.682113,139.765851],[35.680985,139.765561],[35.680928,139.765309],[35.680633,139.765296],[35.680673,139.764693],[35.680418,139.767836],[35.681466,139.768246],[35.681222,139.76834],[35.682673,139.766754],[35.680725,139.767761],[35.714167,139.796793],[35.714355,139.796809],[35.714364,139.7966],[35.714185,139.796572],[35.714059,139.796117],[1.288658,103.858942]])
  assert.equal(regionalHeight({area:300,perimeter:80,height:5,base:0,seed:9,zone:'',cx:0,cz:0},lat,lon),5,'low at '+lat);
// Every kind of place and every wall of a tower exists.
for(const r of regions) {
  for(const [lat,lon,,kind] of r.places||[])assert.ok(regionalPlace(r,{cx:0,cz:0,height:9,area:300},lat,lon)?.wall,r.id+' '+kind+' at '+lat);
  for(const w of [...(r.towers?.office||[]),...(r.towers?.flats||[])])assert.ok(w?.name||w in named,r.id+' tower '+w);
}
// The far layer carries indices of the shared atlas only.
const far=(wall,roof,height,lat,lon,seed=77,area=240,at={})=>regionalSkyline({wall:named[wall],side:named[wall],roof:named[roof],tint:[1,2,3],roofTint:[4,5,6]},lat,lon,{height,seed,area,...at},named);
assert.ok(far('house_siding','roof_tile',12,41.9,12.48).wall.regional);
assert.equal(far('house_siding','roof_tile',12,41.9,12.48).roof,italy.roof);
assert.equal(far('glass_blue','roof_membrane',60,41.9,12.48).wall,named.glass_blue);
assert.equal(far('house_siding','roof_tile',12,37.8,-122.4).wall,named.house_siding);
// A fort has its own colours, the same near and far, and no roof has parking bays.
for(const [lat,lon,colours] of [[28.6562,77.241,3],[31.5882,74.3149,3],[26.29868,73.0193,3]]) {
  const [LAT,LON]=middleOf(lat,lon),at={cx:(lon-LON)*Math.cos(LAT*Math.PI/180)*111195,cz:(LAT-lat)*111195},tints=regionalPlace(regionAt(LAT,LON),{height:9,...at},LAT,LON).tints,seen=new Set();
  for(let i=1;i<=300;i++) {
    const key=rnd(i),near=styleFor({area:900,height:9,base:0,key,zone:'',tags:{},...at},LAT,LON),away=far('civic_stone','roof_gravel',9,LAT,LON,key>>>24,900,at);
    assert.ok(tints.includes(near.tint)&&near.tint===away.tint&&near.wall===away.wall,'fort near and far at '+lat);
    seen.add(near.tint);
  }
  assert.ok(seen.size>=Math.min(colours,tints.length));
}
for(const r of regions) {
  const [lat,lon]=r.cores[0];
  for(const height of [8,20,60])assert.equal(far('glass_blue','roof_concrete',height,lat,lon).roof.name==='roof_concrete',false,r.id+' from afar at '+height);
  assert.equal(far('parking','roof_concrete',12,lat,lon).roof.name,'roof_concrete',r.id+' car park from afar');
}
// The building which replaces a far block has its wall, roof and colours.
for(const [lat,lon] of [[41.8986,12.4768],[41.85,12.6],[45.2,10.5],[48.8698,2.3338],[48.93,2.49],[51.5135,-.15],[51.4985,-.153],[51.6,-.33],[52.496,13.42],[52.45,13.62],[52.3715,4.8915],[52.3,4.85],[50.832,4.36],[50.93,4.43],[50.0865,14.4185],[50.03,14.53],
  [35.7135,139.7945],[35.0037,135.7755],[35.75,139.63],[22.3305,114.1625],[22.54,114.06],[1.2815,103.8445],[1.35,103.85],
  [40.42,-3.7],[37.181,-3.593],[41.3825,2.1765],[37.98,23.73],[36.417,25.432],
  [40.75,-73.98],[40.9,-73.4],[25.785,-80.134],[34.05,-118.25],[34.2,-118.5],[41.88,-87.63],[43.65,-79.38],[45.525,-73.59],
  [30.05,31.25],[30.3,31.5],[33.59,-7.61],[6.455,3.393],[6.75,3.6],[-1.285,36.822],[-33.92,18.42],[-26.1,28.2],
  [28.65,77.23],[27.5,78.4],[18.95,72.83],[12.8,77.2],[31.58,74.32],[30.7,73.5],[22.58,88.36],[24.1,90],[27.7,85.31],[28,84.6],[6.93,79.85],[7.4,80.5]])for(let i=1;i<=600;i++) {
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
for(const [lat,lon] of [[41.8986,12.4768],[41.7,12.9],[48.8698,2.3338],[48.93,2.49],[51.5135,-.14],[51.6,-.33],
  [52.496,13.42],[52.45,13.62],[52.3715,4.8915],[52.3,4.85],[50.832,4.36],[50.93,4.43],[50.0865,14.4185],[50.03,14.53],
  [35.7135,139.7945],[35.75,139.63],[22.3305,114.1625],[22.54,114.06],[1.2815,103.8445],[1.35,103.85],
  [40.75,-73.98],[40.9,-73.4],[25.785,-80.134],[34.2,-118.5],[41.88,-87.63],[43.8,-79.6],
  [30.05,31.25],[33.45,-7.5],[6.455,3.393],[-1.35,36.6],[-33.92,18.42],
  [28.65,77.23],[27.5,78.4],[18.95,72.83],[12.8,77.2],[31.58,74.32],[30.7,73.5],[22.58,88.36],[24.1,90],[27.7,85.31],[28,84.6],[6.93,79.85],[7.4,80.5]])for(let i=1;i<=900;i++) {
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
  for(const [lat,lon,o] of [[41.8986,12.4768,{height:5.1}],[41.8986,12.4768,{base:2}],[41.8986,12.4768,{area:40}],[41.7,12.9],[46.05,14.5],[41.8922,12.4862]])
    assert.deepEqual(new Set(tall(lat,lon,o)).size,1,lat+' keeps its height');
  // Outside its old towns a country keeps its low villages, barns and halls.
  for(const [lat,lon] of [[41.7,12.9],[47.6,2.2],[52.7,-2.7],[52.9,12.2],[52.55,5.6],[50.2,5.3],[49.4,15.3],[40.3,-7.9],[44.4,2.2]]) {
    assert.ok(at(lat,lon),lat+' has a set');
    assert.ok(tall(lat,lon).every(h=>h===5),at(lat,lon)+': a village keeps its heights');
    assert.ok(town(lat,lon,{area:2600,height:5}).every(s=>!s.wall.regional),at(lat,lon)+': a hall is a hall');
  }
  // On the Cyclades a wide low block is no factory. Salamanca is golden, Santiago of the same stone grey.
  assert.ok(town(36.417,25.432,{area:2600,height:5}).every(s=>s.wall.regional));
  {
    const warm=(lat,lon)=>{const l=town(lat,lon).filter(s=>s.wall.name==='spain_granite');return l.reduce((n,s)=>n+s.tint[0]-s.tint[2],0)/l.length;};
    assert.ok(warm(40.9635,-5.6645)>warm(42.8795,-8.5445)+15,'golden stone '+warm(40.9635,-5.6645)+' '+warm(42.8795,-8.5445));
  }
  // The low blocks of central Athens rise, the cubes of Santorini do not.
  assert.ok(tall(37.985,23.734).filter(h=>h>=12).length>230&&tall(36.417,25.432).every(h=>h===5));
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
  [51.5066,-.0813,8,'industrial_metal','roof_metal'],[51.5048,-.0787,30,'glass_blue','roof_membrane'],[51.5072,-.1139,22,'industrial_concrete','roof_membrane']]) {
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
    getContext(){return {drawImage(){},getImageData:(x,y,w,h)=>{
      // Every cell of a real sheet has its number as its colour.
      const data=new Uint8ClampedArray(4*w*h),{grid,cell}=sheet;
      if(grid>1&&w===sheet.size)for(let i=0;i<w*h;i++)data[4*i]=(i/w/cell|0)*grid+(i%w/cell|0);
      return {data};
    }};}
  });
  const layers=cells.map(()=>({}));
  let sheet={size:128,grid:1,cell:128};
  swap('fetch',async url=>{
    const p=String(url);
    if(p.endsWith('build.json'))return Response.json({});
    if(p.endsWith('atlas.json'))return Response.json({...sheet,layers,images:{albedo:'a',mat:'m',nrm:'n'}});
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
    m.visit(46.05,14.5);await m.load();await settle();
    assert.equal(asked.length,0,'no set over Ljubljana yet');
    m.visit(41.9,12.48);await settle();
    assert.deepEqual(asked.sort(),['italy/128/albedo.webp','italy/128/mat.webp','italy/128/nrm.webp']);
    assert.equal(stats.cityRegion,'italy');
    assert.equal(copies.length,3);
    assert.ok(copies.every(([w,d,z])=>w===128&&d===8&&z===cells.length));
    for(let i=0;i<50;i++)m.visit(41.9,12.48);
    m.visit(46.05,14.5);now+=1e6;m.visit(45.46,9.19);await settle();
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
  // Over Strasbourg before anything is loaded, then to Kehl across the Rhine, inside the strip that keeps a set which is there.
  {
    const {m,stats}=await make(true);
    m.visit(48.584,7.745);m.visit(48.573,7.815);await m.load();await settle();
    m.visit(48.573,7.815);await settle();assert.equal(stats.cityRegion,'germany','a set that never came is not kept');
    now+=1e6;m.visit(48.58,7.785);await settle();assert.equal(stats.cityRegion,'germany','one that is there is');
    m.dispose();
  }
  // What a new atlas shows in the place of the roof until the set arrives.
  for(const [lat,lon,name] of [[48.86,2.35,'roof_gravel'],[51.51,-.12,'roof_gravel'],[41.9,12.48,'roof_tile'],[40.42,-3.7,'roof_tile'],[50.94,6.96,'roof_gravel'],[50.85,4.35,'roof_gravel'],[36.417,25.432,'roof_gravel'],[40,-35,'roof_gravel']]) {
    const {m}=await make(true);
    m.visit(lat,lon);
    const t=m.select(true).userData.uniforms,shown=Object.values(t).map(u=>u.value).find(v=>v?.isDataArrayTexture&&v.colorSpace==='srgb');
    const n=side*side*4,at=i=>[...shown.image.data.subarray(i*n,(i+1)*n)];
    assert.deepEqual(at(cells.length+7),at(named[name].index),'roof at '+lat);
    m.dispose();
  }
  // The same in the downloaded atlas.
  sheet={size:112,grid:7,cell:16};fail=503;
  for(const [lat,lon,names] of [[48.86,2.35,fallbacks],[50.94,6.96,fallbacks],[41.9,12.48,[...fallbacks.slice(0,7),'roof_tile']]]) {
    const {m,stats}=await make(true);
    m.visit(lat,lon);m.select(true);await m.load();await settle();
    assert.equal(stats.cityRegion,undefined,'the set is not there');
    const t=m.select(true).userData.uniforms.tCityAlbedo.value;
    assert.equal(t.image.width,16);
    assert.deepEqual(names.map((_,i)=>t.image.data[(cells.length+i)*16*16*4]),names.map(n=>named[n].index),'atlas at '+lat);
    m.dispose();
  }
  sheet={size:128,grid:1,cell:128};fail=0;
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
  const other={...italy,id:'elsewhere',lands:[[[66,46],[70,46],[70,50],[66,50]]],boxes:[[[66,70],[46,50]]]};
  regions.push(other);
  asked.length=copies.length=0;
  try {
    const {m,stats}=await make(true);
    m.visit(41.9,12.48);await m.load();
    m.visit(41.9,12.48);m.visit(48,68);          // gone while the set is on its way
    await settle();
    assert.notEqual(stats.cityRegion,'italy','a late set is dropped');
    assert.equal(copies.length,0);
    m.visit(48,68);await settle();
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
  // The towers beside a listed church, the wall of the Kremlin at any height,
  // and brick monuments with windows.
  for(const [lat,lon,height,wall] of [[54.3499,18.6524,78,'poland_brick'],[56.9475,24.1088,90,'brick_warehouse'],[47.7979,13.046,69,'austria_ring'],[60.4524,22.2778,85,'scandinavia_brick'],
    [55.75042,37.62273,8,'blank_brick'],[52.21933,21.01787,76,'poland_limestone'],[48.23247,16.37116,55,'brick_warehouse'],[55.77415,37.65499,75,'brick_warehouse'],[48.19317,16.3378,51,'brick_warehouse'],[55.75,37.61316,15,'blank_brick'],[55.7523,37.6146,80,'blank_brick'],[55.75317,37.61524,12,'blank_brick'],[55.75376,37.61573,24,'russia_stone'],[56.4167,40.4429,22,'russia_stone'],[55.75224,37.62155,16,'blank_brick'],[55.75236,37.63288,10,'blank_brick'],[52.2506,21.0102,12,'blank_brick'],[59.9405,30.3138,22,'russia_stone'],[55.7735,37.6563,20,'brick_warehouse'],[47.4866,19.0589,20,'brick_warehouse']]) {
    const w=regionalPlace(regionAt(lat,lon),{height,cx:0,cz:0},lat,lon)?.wall;
    assert.equal(w?.name||w,wall,lat+','+lon);
  }
  // A low piece of the wall stays as low as the map draws it.
  for(let seed=0;seed<256;seed++)assert.equal(regionalHeight({area:300,perimeter:80,height:5,base:0,seed,zone:'',cx:0,cz:0},55.75042,37.62273),5);
  // Unmeasured houses rise in the old towns of the big cities.
  for(const at of [[59.935,30.325],[59.9127,10.7461]])
    assert.ok(Array.from({length:256},(_,seed)=>regionalHeight({area:300,height:5,base:0,seed,cx:0,cz:0},...at)).filter(h=>h>11).length>230,'old town '+at);
  // Wooden houses have one to three storeys, whatever the map says, and a
  // small town does not grow like a capital.
  for(const [lat,lon,wood] of [[52.279,104.297,'russia_logs'],[60.397,5.3235,'scandinavia_boards'],[55.3285,8.763,'denmark_timber'],[59.4445,24.7345,'baltics_wood'],[47.17,11.87,'austria_alpine']]) {
    const r=regionAt(lat,lon),walls=height=>new Set(Array.from({length:256},(_,k)=>regionalStyle(r,{area:200,height,key:k<<24,cx:0,cz:0},{}).wall.name));
    assert.ok(walls(8).has(wood),wood);assert.ok(!walls(14).has(wood),wood+' at 14 m');
  }
  for(const at of [[52.279,104.297],[56.4195,40.449],[47.6675,19.0765]])
    for(let seed=0;seed<256;seed++)assert.ok(regionalHeight({area:300,height:5,base:0,seed,cx:0,cz:0},...at)<10,'low town '+at);
  assert.equal(regionalPlace(regionAt(48.86604,2.31497),{height:13,cx:0,cz:0},48.86604,2.31497)?.wall.name,'france_civic');
  const low=(...at)=>regionalHeight({area:820,perimeter:120,height:5,base:0,seed:7,zone:'',cx:0,cz:0},...at);
  assert.equal(low(51.5046,-.16955),5);assert.ok(low(51.5046,-.1665)>5);
  // So do the walls of the Tower, whose tile lies in the old town.
  for(const at of [[51.508,-.0759],[51.5066,-.0813],[51.5048,-.0787]])for(let seed=0;seed<256;seed++)
    assert.equal(regionalHeight({area:300,perimeter:80,height:5,base:0,seed,zone:'',cx:0,cz:0},...at),5);
}
console.log('PASS regional building sets: outlines, styles, files, stand-ins, one resident set, retry and disposal');
