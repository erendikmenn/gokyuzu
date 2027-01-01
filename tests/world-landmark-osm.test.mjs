// Optional offline audit of the actual OpenMapTiles building anchors. Reads
// the packed OpenFreeMap extract (© OpenStreetMap contributors, ODbL 1.0)
// without writing, downloading, or committing any source tiles.
import assert from 'node:assert/strict';
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, ShapeUtils, Vector2, Vector3 } from 'three';
import { PbfReader } from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import { footprints } from '../src/maps/world/city-footprints.js';
import { cityZones } from '../src/maps/world/city-zones.js';
import { surfaceFrame } from '../src/maps/world/surface-frame.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { readPlanet } from '../src/maps/world/planet-index.js';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { reliefSampler } from '../src/maps/world/game-terrain.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { checkClearance } from './world-landmark-clearance.mjs';

// Rounded plan areas in square metres distinguish the surveyed parts even
// where several neighbours share a single render_height and MVT feature.
const surveyed={
  'empire-state':[56,143,768,1154,1294,1734,2070,2646,3267,3433,4253],
  chrysler:[13,14,14,14,19,21,29,32,32,32,32,34,52,59,59,75,92,92,165,178,186,199,
    238,272,279,282,283,369,378,379,379,382,383,384,390,459,461,468,488,566,705,872],
  'us-bank-tower':[77,78,81,84,167,172,175,188,201,204,867,1028],
  'wilshire-grand':[528,541,679,6455],
  'crypto-arena':[13952],
  'notre-dame':[12,12,24,84,84,100,151,192,205,512,658,1344,2427,2912,6248],
  'louvre-pyramid':[27,30,31,56,63,63,67,114,129,129,150,1342],
  montparnasse:[2020],
  invalides:[14,14,14,14,15,15,15,17,17,22,22,28,32,33,46,49,51,61,61,63,149,149,150,156,201,236,263,
    311,318,621,711,792,809,982,1475,2930],
  'white-tower':[14,18,19,19,25,25,34,59,355,432,1130],
  'tower-bridge':[13,14,18,22,31,31,41,44,54,54,79,81,138,138,139,147,158,207,211,283,299,570,581,1024,1036,2492,2501],
  'westminster-abbey':[13,15,17,19,20,21,22,26,27,27,28,30,31,32,32,34,34,34,34,35,35,36,36,36,36,36,37,38,38,40,48,48,48,48,50,55,56,60,61,67,68,75,77,142,149,155,164,178,180,181,225,267,298,305,311,355,361,388,394,468,697,766,876,921],
  westminster:[
    13,13,14,14,14,14,14,14,14,16,16,16,16,17,19,19,20,21,22,23,24,25,25,25,26,28,
    32,32,34,35,36,36,36,38,40,41,42,42,43,44,48,48,49,50,52,54,55,59,59,61,62,62,
    62,64,66,66,69,70,71,71,72,75,81,81,82,82,88,89,89,91,91,93,94,97,98,100,104,104,
    105,105,108,113,113,119,125,127,128,136,140,146,161,162,163,164,165,166,167,177,180,
    183,183,183,185,196,199,207,212,219,236,255,264,264,290,300,309,309,313,329,330,332,
    338,338,347,351,368,388,394,397,398,398,399,399,411,423,438,528,630,664,689,794,1676],
  buckingham:[23,25,75,107,126,152,170,184,307,366,390,399,525,750,924,1092,1625,1849,2287],
  'sacre-coeur':[24,70,82,82,82,85,94,96,97,99,105,126,128,128,130,166,335,489,598,1053,1063,1175,3646],
  faraglioni:[],
  'como-cathedral':[3928],
  'palacio-real':[21,21,22,26,28,30,34,35,39,41,42,43,55,57,59,60,60,65,69,71,80,83,98,100,101,104,107,109,109,
    123,127,139,171,171,172,174,177,185,189,193,203,236,240,278,283,291,304,463,515,559,655,669,702,831,839,1015,1022,
    1028,1035,1076,1103,1217,1339,1458],
  parthenon:[13,15,19,20,21,22,27,28,39,56,72,286,328,335,359,1272,1346,2179,2291,2427,2460],
  erechtheion:[216,431],
  propylaia:[29,32,319,343],
  hephaisteion:[12,15,16,139,160,403,403,422,436,475,475],
  'sagrada-familia':[36,36,36,36,37,37,40,41,49,50,51,51,57,58,77,107,176,192,232,240,274,312,409,509,845,1055,1230,6099],
  'catedral-da-se':[144,144,519,666,2507],
  masp:[180,207,2138],
  copan:[2648,2904],
  'altino-arantes':[17,30,210],
  'edificio-italia':[103,105,217,218,813,920],
  martinelli:[1678],
  'london-eye':[12,12,13,13,13,13,13,14,14,14,14,14,15,15,15,16,16,16,16,16,17,17,17,17,17,
    18,18,18,18,18,18,18,18,18,18,18,18,19,19,19,19,19,19,19,20,20,20,20,20,20,
    21,21,21,21,21,21,21,21,21,22,22,22,22,22,22,22,22,22,22,22,22,22,23,23,23,
    23,23,23,23,23,23,24,24,24,24,24,24,24,24,24,24,25,25,25,25,25,25,25,25,25,
    25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,25,
    26,26,26,26,26,27,27,27,27,27,28,28,28,28,29,29,29,29,29,29,30,30,30,31,31,
    31,31,31,31,31,31,31,31,32,32,32,33,36,36,36,38,38,39,39,39,39,45,46,57,57,
    57,57,59,60,60,62,63,63,63,63,64,73,73,84,85,86,103,127,143,149,162,166,167,174,179,
    184,192,309,365],
  'the-shard':[199,234,235,277,318,368,380,397,483],
  'gherkin':[1930,2113,2298,2426,2497,2509],
  'st-pauls':[12,12,12,26,30,31,31,37,38,39,41,50,86,87,92,94,96,100,102,134,149,159,166,169,172,
    173,173,174,253,298,319,332,333,575,787,854,1190,1297,1332,1922,2230,5521],
  'rockefeller':[1177,1361,2380,2464,2563,2563,2606,2682,2733,2805,2859,3022,3446,9044],
  'united-nations':[21,85,391,465,909,1867,4034,6279,6310],
  'hudson-yards':[62,129,223,316,460,532,814,877,1003,1220,1559,1619],
  'flatiron':[472,985],
  'cn-tower':[13,38,92,143,146,149,149,276,280,366,412,868,1143,1397,1672],
  'rogers-centre':[136,145,260,261,269,272,311,706,724,805,806,818,885,1101,1727,32316],
  'toronto-city-hall':[26,52,55,149,193,523,586,804,1749],
  'us-capitol':[19,20,25,26,27,36,36,36,36,38,38,81,350,356,374,413,524,538,546,554,560,668,819,1096,1515,3654,3655,
    7535,10437],
  'washington-monument':[99,279],
  'willis-tower':[15,16,54,56,56,57,299,533,539,539,544,544,554,570,1077,4910],
  'john-hancock':[643,683,687,710,739,1490],
  'marina-city':[75,76,855,860,1140,1141],
  'gateway-arch':[26,26,27,30,35,38,39,40,47,47,49,53,54,54,55,59,61,62,63,64,77,78,79,80,81,88,102,
    106,127,137,164,176],
  'space-needle':[44,125,126,126,127,169,239,271,289,380,577,727,851],
  'freedom-tower':[24,76,159,226,669,1890],
  'fontainebleau':[536,2800,21260],
  'los-angeles-city-hall':[218,403,633,641,2343,8789],
  'capitol-records':[728,896],
  'griffith-observatory':[2220],
  'hollywood-sign':[],
  colosseum:[13,15,16,16,17,17,18,20,20,22,23,24,26,28,29,31,37,50,54,56,59,62,64,67,74,75,76,118,173,333,499,
    701,917,2250,2571,3184,3201,6631],
  pantheon:[57,85,89,409,412,435,435,459,817,817,852,1004,1018,1171,1331,1501,1694,1873,2313,2597,2631,2631,2631],
  'st-peters':[61,61,63,63,65,94,119,189,298,299,315,334,459,672,1015,2932,3544,5009,13021,17512],
  'st-peters-square':[29,34,89,100,116,117,156,157,160,171,178,179,182,182,183,185,186,186,188,189,189,190,191,191,
    194,198,199,200,208,219,220,222,225,231,247,1175,1405,3917,4071],
  'brandenburg':[16,19,72,78,107,109,110,173,174,195,204,389,433],
  'reichstag':[75,77,77,77,208,208,211,211,1091,11312],
  'berlin-tv-tower':[24,95,127,148,151,705],
  'berliner-dom':[17,17,18,21,21,23,24,27,37,38,38,59,69,73,75,88,101,108,171,174,219,221,267,1154,1433,
    4465],
  'victory-column':[18,18,18,18,21,21,21,21,21,21,27,32,35,45,230,231,621,1512,1579,1653,1730,2746],
  'rijksmuseum':[15,19,29,31,45,45,47,54,58,97,100,104,113,133,143,149,151,161,204,215,250,265,341,352,364,
    365,377,424,432,469,787,861,1190,1210],
  'dam-palace':[82,153,156,158,158,201,207,258,271,335,345,533,533,539,541,566,780,794],
  'westerkerk':[22,53,77,85,100,124,287,292,305,692,1441],
  'amsterdam-centraal':[12,14,15,15,16,16,19,22,23,23,23,23,24,26,26,28,29,32,38,38,39,41,43,45,49,49,49,50,51,52,52,53,53,53,60,63,68,71,73,82,89,93,94,102,109,112,160,192,209,275,307,406,414,429,451,591,740,812,1183,1646,1881,2878,3267,3553,4365,6064,6165,6197,9212,9822,12214],
  'atomium':[12,12,12,12,12,12,12,12,12,12,12,12,12,12,13,13,13,13,18,19,21,27,27,27,27,27,27,27,27,27,27,
    28,28,28,28,29,29,29,29,46,46,46,46,46,46,47,47,47,47,48,48,48,48,49,49,49,49,75,75,75,75,75,75,75,75,
    75,75,75,75,76,76,76,76,76,76,104,104,111,111,111,111,111,111,111,111,111,111,111,111,111,111,112,112,
    112,112,143,143,143,143,143,143,145,145,145,145,145,145,145,145,145,145,146,146,178,178,178,178,178,
    178,178,178,178,178,180,180,180,180,180,180,181,181,210,210,210,210,210,210,210,210,211,211,211,211,
    211,211,212,212,212,212,240,240,241,241,241,241,241,241,242,242,243,243,243,243,243,243,244,244,273,
    273,273,273,273,273,275,275,276,387,487],
  'brussels-town-hall':[33,35,56,58,63,79,1060,1327],
  'cinquantenaire':[30,30,32,33,201,705,811,8126],
  'koekelberg':[7713],
  'justice-palace':[349,1670,5213,24153],
  'st-vitus':[12,12,12,12,12,12,12,13,15,18,18,39,44,44,59,61,62,62,63,63,66,67,67,70,72,72,73,74,74,74,76,
    76,76,76,76,83,90,90,96,110,112,144,196,307,446,600,606,661,701,1779],
  'charles-bridge':[14,17,17,23,24,39,50,79,86,90,91,98,122,123,140],
  'tyn-church':[17,43,44,86,91,95,103,618,1716],
  'prague-town-hall':[16,30,43,47,88,90,141,252,263,334],
  'zizkov-tower':[17,17,28,30,38,102,102,375,380,407],
  'stephansdom':[14,14,15,18,19,20,22,24,27,28,28,29,30,38,42,43,44,45,47,47,49,50,52,52,53,
    53,66,66,70,71,92,93,93,99,101,102,102,104,104,111,113,115,126,129,141,157,176,223,227,
    248,269,322,345,375,846,2022],
  'schonbrunn':[13,13,16,16,16,16,16,19,24,24,25,25,32,38,50,79,135,140,140,142,208,217,245,
    328,501,671,907,5159],
  'karlskirche':[13,13,17,20,20,29,34,79,82,93,98,109,114,777],
  'vienna-city-hall':[12,12,13,23,23,23,24,41,43,47,48,50,50,51,51,52,52,74,87,87,102,106,140,
    141,157,162,173,179,222,354,356,383,497,950,1556,14519],
  'riesenrad':[13,13,14,14,16,16,16,16,29,48,56,56],
  'hungarian-parliament':[15,15,15,15,15,15,15,15,16,16,16,16,16,16,17,17,21,22,26,29,30,30,30,
    30,30,30,30,30,31,33,34,50,53,53,53,53,53,53,54,56,57,59,59,59,59,59,60,60,60,60,60,
    60,60,60,61,61,61,61,61,61,61,61,61,61,61,61,61,61,61,61,61,61,63,63,63,63,63,63,63,
    63,63,64,65,65,65,65,65,65,65,65,65,65,65,66,66,66,66,66,66,66,66,66,66,66,67,67,67,
    69,69,69,69,71,79,80,99,100,100,100,272,276,289,291,420,511,560,875,875,1191,1411,1421,
    14245],
  'buda-castle':[2723,19863],
  'chain-bridge':[301,305],
  'st-stephens-basilica':[20,23,43,44,44,44,71,76,78,112,117,360,529,1579,1996,3560],
  'matthias-church':[27,29,30,39,42,47,61,62,63,64,68,75,75,93,114,114,114,116,135,179,189,348,
    841,950,1242],
  'palace-of-culture':[108,157,286,411,603,1325,1352,1358,1367,1378,1429,1751,2806,2881,17654,19734],
  'warsaw-royal-castle':[12,14,15,18,29,30,31,36,40,42,47,49,50,53,55,66,67,67,69,71,80,81,87,88,
    141,193,277,295,316,392,432,483,498,506,539,549,553,622,680,3140],
  'national-stadium-warsaw':[12,12,12,13,13,13,13,13,13,13,13,13,13,14,14,14,14,14,14,14,14,14,
    14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,15,15,15,15,15,15,15,15,15,15,15,15,15,
    15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,
    15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,
    15,15,15,15,15,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,
    16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,16,
    16,16,16,16,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,18,19,20,21,21,22,
    22,23,23,25,25,26,66,67,73,75,75,75,82,82,84,88,89,92,95,96,102,116,124,150,174,179,180,
    180,181,182,183,185,185,186,187,187,188,189,189,190,190,192,192,192,193,239,256,265,267,267,
    270,270,271,272,276,280,281,281,284,284,285,285,286,289,289,290,291,295,302,302,307,308,309,
    312,313,313,315,316,316,321,328,330,331,335,340,341,347,348,348,350,359,368,368,369,371,372,
    374,375,375,377,388,388,390,391,392,395,397,401,406,412,415,446,451,472,472,472,473,474,474,
    474,476,477,477,478,478,481,481,481,481,481,481,487,492,493,495,495,495,521,523,574,574,576,
    578,578,578,585,592,598,599,603,608,627,628,638,688,693,722,726,734,756,1600,2597,4252,9978,
    21218,23726,39987,53398,72563],
  'christiansborg':[17,33,45,45,56,70,191,226,278,290,329,7752],
  'marble-church-copenhagen':[14,21,21,22,22,25,26,37,47,50,59,66,66,68,68,73,98,301,525,1010,
    1674],
  'our-saviour-copenhagen':[75,110,133,830,871,1055,1576,1698],
  'rosenborg':[12,15,17,20,26,28,31,31,33,35,43,486,625],
  'stockholm-city-hall':[25,25,27,30,31,70,91,265,334,351,568,950,964,987,1281,1410,1514],
  'stockholm-palace':[18,187,209,269,338,346,363,465,467,502,510,514,548,798,799,817,7116],
  'riddarholmen-church':[27,31,36,41,46,47,52,56,67,96,113,196,259,538],
  'stockholm-globe':[5383,7940,8722,12504],
  'saint-basil':[12,12,12,12,12,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,14,14,14,14,
    14,14,14,14,14,14,14,14,14,14,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,16,16,16,
    16,16,16,16,16,16,16,16,16,16,17,17,17,17,17,17,17,17,17,17,17,17,17,17,17,18,18,18,
    18,18,18,18,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,20,20,20,20,20,20,20,
    20,20,20,21,21,21,21,21,21,21,22,22,22,22,22,23,23,23,23,23,23,23,23,23,23,23,24,24,
    24,24,24,24,24,24,24,24,24,24,24,25,25,25,25,25,25,26,26,26,26,26,27,27,27,27,27,27,
    27,27,27,27,27,28,29,29,29,29,30,30,30,30,30,30,31,31,31,31,31,31,32,32,33,34,34,36,
    36,36,36,36,36,37,37,37,38,38,39,39,39,39,40,40,40,41,42,42,42,42,42,43,43,43,43,43,
    44,44,44,44,44,45,45,46,48,49,50,50,50,50,51,51,51,52,52,52,52,52,53,54,55,56,56,56,
    56,57,58,58,58,59,60,60,60,61,61,62,62,63,63,63,65,65,65,65,66,67,67,67,68,68,71,77,
    77,78,78,96,134,142,144,149,157,195,275,530,783,831],
  'kremlin-wall':[13,18,20,21,21,24,27,29,30,31,31,33,35,43,45,46,50,52,53,53,58,58,68,68,71,72,
    74,83,94,99,105,107,117,117,149,149,151,179,191,206,223,228,230,313,452,633],
  'kremlin-cathedrals':[12,12,12,12,13,13,13,13,14,14,14,14,14,15,15,16,16,16,16,16,16,17,17,17,
    18,18,18,18,18,18,18,19,19,19,20,20,20,20,20,21,21,21,21,22,22,23,23,24,24,26,26,27,27,28,29,
    30,30,30,30,32,33,35,35,35,35,35,37,38,39,39,39,39,39,40,41,41,41,42,42,42,42,44,45,45,46,46,
    46,46,47,47,47,48,48,48,48,49,51,52,53,54,55,58,61,62,63,64,65,65,67,70,71,72,73,74,76,77,77,
    77,77,77,82,83,85,87,91,94,100,100,103,103,103,104,118,125,127,132,134,135,144,163,172,174,
    175,177,194,195,200,200,212,248,256,257,259,309,314,350,366,393,406,593,740,968,979,989],
  'christ-the-saviour':[13,13,13,13,14,15,15,15,15,16,17,17,17,18,18,19,19,19,19,21,21,21,21,21,
    21,21,21,21,21,21,22,23,23,23,23,23,23,23,23,24,24,24,24,24,24,24,24,24,24,24,25,25,25,26,26,
    26,26,26,26,26,26,26,27,28,28,34,34,34,36,42,44,44,47,55,55,57,57,59,60,61,61,62,63,68,68,68,
    68,68,68,69,70,72,73,74,75,76,76,76,76,77,77,78,78,80,80,81,81,85,86,86,86,86,86,86,87,87,87,
    88,89,89,89,91,91,94,95,99,101,102,102,102,104,110,112,115,115,118,118,118,118,118,118,118,
    118,120,120,121,121,121,122,122,122,123,123,123,124,125,125,126,128,133,134,134,134,193,194,
    196,200,203,212,218,219,223,224,224,226,228,260,261,262,268,279,303,305,308,309,366,372,372,
    377,510,842,844,881,915,938,959,1006,1175,1727,1803,26815],
  'bolshoi':[14,14,14,14,15,15,15,15,15,15,15,15,15,16,16,16,16,16,16,16,16,16,16,16,16,16,
    16,16,16,16,16,16,16,16,27,28,32,33,34,68,92,99,191,203,210,231,252,296,312,364,388,411,
    790,822,848,894,1203,3578],
  'moscow-university':[17,30,33,33,33,41,43,44,54,54,58,60,60,62,73,75,77,77,105,152,158,168,
    187,199,231,304,440,525,559,567,575,597,663,682,753,827,850,947,947,1198,1440,1560,1617,1623,
    1690,2082,2091,2242,2355,2362,2383,2445,2524,2697,2821,2916,3044,3044,3210,3251,3443,3464],
  'ostankino':[15,22,22,22,22,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,24,24,24,24,24,
    24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,24,25,25,25,25,25,25,25,25,25,25,25,
    25,25,25,25,25,25,26,26,32,50,50,109,109,109,195,195,195,195,195,195,224,224,237,257,269,
    274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,274,
    274,274,307,344,344,407,407,407,407,407,407,407,599,599,599,599,599,599,599,599,599,599,656,
    1601],
  'belem-tower':[13,21,21,69,73,142,193,610,1054],
  'jeronimos':[989,2707,4906,6557,6561,7618,7848],
  'praca-do-comercio':[23,27,29,29,106,300,541,570,1484,1494,1539,2555,2827,9061],
  'lisbon-cathedral':[25,46,78,87,96,119,142,151,158,163,182,201,201,290,374,431,701,711],
  'santa-justa':[27,79,131],
  'cristo-rei':[609],
  'abril-bridge':[37,41,148,191,201,357,952,970],
  'notre-dame-de-la-garde':[24,45,65,764],
  'la-major':[15,17,25,25,25,26,26,29,30,33,37,45,45,46,46,46,46,48,49,49,50,51,52,53,55,64,64,81,93,95,102,106,113,113,127,139,140,141,157,277,280,
    287,300,382,383,383,390,393,393,393,427,597,826,904],
  'chateau-dif':[1177],
  'velodrome':[6278,6295,11250,11447,41332],
  'negresco':[13,61,115,410,4065],
  'carlton-cannes':[39,78,177,1280,4853],
  'cristo-redentor':[22,25,33,35,105,127],
  'pao-de-acucar':[215,454],
  'maracana':[33,242,280,522,551,553,663,910,1482,1656,12961,13919,14278,14933,56077],
  'arcos-da-lapa':[50,50,77,77,982,982],
  'catedral-rio':{count:175,total:9594},
  'museu-do-amanha':[33,39,72,365,407,425,511,674,10488],
  'candelaria':[2741],
  'copacabana-palace':[50,52,61,73,101,184,189,244,367,372,443,1098,1183,2225,2867],
  'theatro-municipal-rio':[40,147,516,938,4108],
  'mac-niteroi':{count:110,total:3870},
  'ponte-estaiada':[],
  'theatro-municipal-sao-paulo':[1588],
  'obelisco':[16],
  'casa-rosada':[589,2152,7311],
  'congreso-argentina':[20,74,241,251,302,381,574,8266],
  'teatro-colon':[2684,5996],
  'palacio-barolo':[2532],
  'puente-de-la-mujer':[],
  'kavanagh':[1482],
  'bombonera':[1181,11199],
  'mexico-cathedral':[26,136,144,280,346,819,822,1028,1407,2389,8076,8076],
  'bellas-artes':[35,35,36,78,236,369,547,715,825,1098,2800,2915,5067,5558],
  'angel-independencia':[176],
  'torre-latinoamericana':[103,174,178,274,558,1599],
  'monumento-revolucion':[14,14,14,16,16,17,17,22,28,63,64,69,71,73,528,572,811,1119],
  'soumaya':[1513,1535,1698,1770,1837,2376,2933,3794],
  'azteca':[27947,39227],
  'basilica-guadalupe':[8018],
  'basilica-vieja':[2315],
  'palacio-nacional-mexico':[467,4669,19307],
  'chapultepec':[107,1128,6138],
  'burj-khalifa':[42,43,48,71,72,83,94,98,103,143,149,156,159,170,174,176,179,181,183,217,218,222,240,240,241,
    405,406,408,850,874,968],
  'burj-al-arab':[1261,4439],
  'dubai-frame':[45,270,273,845,1387],
  'masjid-al-haram':{count:332,total:275715},
  'makkah-clock':{count:102,total:33070},
  'masjid-an-nabawi':[20,21,28,29,31,35,39,39,41,50,70,124,139,159,165,171,179,205,215,231,483,98494],
  'sheikh-zayed-mosque':[15,17,70,70,70,71,71,71,71,72,72,72,72,72,72,72,72,73,73,73,73,73,73,73,73,73,73,73,73,74,74,74,74,74,75,75,135,138,148,149,150,150,188,513,518,1106,22074],
  'kingdom-centre':[48,54,2792],
  'al-faisaliah':[1685],
  'emirates-office':[1271],
  'emirates-hotel':[42,60,89,95,477,568,1050,1170,1250,1647],
  'doha-tower':[1986,4819],
  'tornado-tower':[2389],
  icc:[141,159,190,218,241,277,312,319,330,334,610],
  'bank-of-china':[705,705,714,714],
  'ifc-two':[2936],
  'central-plaza':[187,190,195,571,818,1479,2274],
  'hsbc-main':[34,41,41,42,43,43,43,43,77,80,87,653,933,933,933,933,981,981,981,1190,1190,1190,1190,1190],
  'marina-bay-sands':[1576,3018,3076,12549],
  'artscience-museum':[14,20,22,22,23,24,25,25,25,26,27,28,28,28,29,31,33,34,34,35,36,37,38,41,42,45,51,51,53,68,69,71,72,75,76,83,86,91,93,97,101,106,112,115,122,140,142,144,146,147,152,154,332,837],
  'supertree-grove':[17,22,22,23,24,27,28,33,34,34,34,38,39,40,44,50,50,57,59,60,63,63,64,66,69,70,80,102,107,107,119,146,164,220,246,412,513,597],
  'cooled-conservatories':[44,46,47,7370,8515,10078],
  esplanade:[5150,5878,10414],
  'singapore-flyer':[38,38,38,38,38,39,39,39,41,41,41,41,41,41,41,41,41,41,41,41,42,42,42,42,42,42,42,42,42,2693,4842,6391],
  'oriental-pearl':[20,26,29,29,29,29,30,30,30,30,30,30,30,30,30,30,30,30,30,31,31,31,31,31,31,31,31,32,32,32,33,33,62,64,64,65,93,105,105,127,358,358,358,358,
    358,358,419,419,493,815,815,992,1217,1488,1842],
  'shanghai-tower':[129,166,166,170,170,486,674,1817,2054,2307,2505,2877,3106,3434,4427,4460,5457,6534],
  'shanghai-wfc':[76,79,80,81,179,180,288,299,541,544,1240,1251,12545],
  'jin-mao':[212,296,300,300,1811,3193,6111],
  'n-seoul-tower':[22,73,73,215,432,473,513,3388,3392],
  'lotte-world-tower':[23,26,28,30,78,95,115,125,128,142,145,147,156,162,196,202,249,274,332,403,464,518,566,595,636,939,1227,2357,2663,4208,4463,4699],
  'building-63':[16,300,485,515,641,1604,4370],
  'cctv-headquarters':[3194,3415,8367,9296],
  'citic-tower':[6170],
  'birds-nest':[167,167,169,173,174,184,696,877,928,955,2293,2399,2496,2591,2684,3319,3912,4554,4790,6553,6576,6833,8577,9628,12820,14131],
  'grand-theatre':[27681],
  'forbidden-city':{count:85,total:73522},
  'meridian-gate':{count:80,total:25937},
  tiananmen:[60,68,72,73,117,125,153,164,180,180,371,371,940,1172,1396,4561],
  'temple-of-heaven':[274,504,647,695,698,699],
  gyeongbokgung:{count:64,total:27315},
  'wat-arun':[2697],
  'wat-phra-kaew':[66,66,67,67,68,68,69,70,70,70,186,194,579,702,1664],
  'chakri-maha-prasat':[442,1257],
  'maha-nakhon':{count:69,total:99167},
  'sydney-tower':[164,657],
  'queen-victoria':[17,26,27,27,27,28,28,28,29,30,30,31,31,31,32,32,32,32,33,33,36,366,553,609,5519],
  'st-marys-sydney':[3699],
  'crown-sydney':[670,1248,6580],
  'eureka-tower':[368,380,602,733,5491],
  'australia-108':[1268,1852],
  'arts-centre-melbourne':[38,453,4223],
  mcg:[21,65,6649,8330,10743,16241],
  'flinders-street':[43,71,238,242,346,763,1135,4137],
  'royal-exhibition':[81,83,114,117,117,120,252,304,874,935,1309,1332],
  'shrine-melbourne':[921],
  'sky-tower':[13,80,89,108,130,159,183,192,275,331,341,359,418,572,770,846],
  'auckland-museum':[126,147,198,281,632,1720,9034],
  'skyline-queenstown':[18,22,640,3462],
  'tokyo-government':[27,121,1198,1233,1291,1339,1531,1583],
  'cocoon-tower':[276,411,415,433,1171,1590],
  'senso-ji':[329,559,2322],
  'tokyo-station':[14,56,62,355,357,404,597,717,767,797,1116,1135,4237],
  'tokyo-tower':[46,48,49,49,117,134,150,160,181,381,577,819,1009,3653],
  'tokyo-skytree':[23,222,532,956,1875],
  'zojo-ji':[476,2803],
  'anitkabir':[13,18,19,22,24,45,52,126,126,133,174,178,978,1030,2554,3152,3152],
  'atakule':[76,401,5741],
  'kocatepe':[26,29,33,34,602,2546],
  'izmir-clock':[28,29,30,49,54,82,97],
  'konak-yali':[94],
  'konak-pier':[6390],
  'izmir-hilton':[1207],
  'folkart':[1547,1561,5561,5751],
  'yivli-minare':[27,375],
  'antalya-clock':[69],
  'hadrian-gate':[116,123,185],
  'hidirlik':[297],
  'sphinx':[57,193,838],
  'cairo-tower':[42,106,253,320,388,451,576,649],
  'muhammad-ali':[12,12,13,14,54,55,56,57,107,122,163,188,323,324,324,325,330,452,609,1706,2255],
  'hassan-ii':[63,194,226,239,271,285,307,339,623,2247,3899,4533,11663,15065,20952],
  'zaytuna':[80,3226],
  'djamaa-el-djazair':[721,735,10446,13198],
  'maqam-echahid':[1859],
  'necom-house':[751,2038],
  'national-theatre':[5659,20197],
  'kicc':[417,757,905,6894],
  'hillbrow-tower':[33,103,129,297,393,507,700,700,700],
  'ponte-city':[760,2413],
  'cape-town-stadium':[45130],
  'clock-tower':[65],
  'yamoussoukro':[81,212,213,213,214,1518,2657,3090,7486,19837],
  'renaissance-monument':[],
  'taj-mahal':{count:50,total:19467},
  'humayun':[21,22,22,25,66,66,66,66,66,70,71,72,463,2302,8797],
  'jama-masjid':[106,110,266,4780],
  'qutub-minar':[147],
  'india-gate':[54,55,57,58,216,344,490,490],
  'lotus-temple':{count:90,total:2909},
  'lahori-gate':[15,23,23,23,24,26,31,68,71,380,1026,2345],
  'rashtrapati':[14,15,16,16,18,23,25,25,25,25,25,26,26,54,54,54,54,54,54,56,56,259,387,434,489,530,579,1010,16101],
  'gateway-of-india':[83,85,154,176,373,700],
  'csmt':[6048],
  'taj-palace':[1056,7406],
  'antilia':[2885],
  'badshahi':[6048],
  'minar-e-pakistan':[],
  'mazar-e-quaid':[24,27,28,29,292,643,7579,15079],
  'faisal-mosque':[33,34,35,35,109,110,112,116,210,220,221,222,761,764,764,766,766,766,773,775,32605],
  'harmandir-sahib':[265],
  'charminar':[16,618,618,660],
  'victoria-memorial':[4886],
  'jatiya-sangsad':[23,23,25,25,25,25,26,26,26,27,27,27,182,934,1121,11771],
  'lotus-tower':[16,18,20,23,267,544,1495,5367],
  'boudhanath':[22,50,64,858,1102,2068,3315],
};
// Area, base and roof (metres) of the adjoining lots closest to the
// setbacks. Check their identity even if a different part has the same area.
const adjoining={
  'empire-state':[[428,0,24],[1065,0,23]],
  chrysler:[[330,0,11],[435,0,20],[807,0,22]],
};
// Parts that newer maps draw over the same outline. Older archives have none of them.
const newer={jeronimos:[6561,7618,7848]};
// LANDMARK_OSM names another archive, such as one of North America. It may
// index its tiles by the packed planet (planet53) instead of one by one.
const root=process.env.LANDMARK_OSM||'.cache/simge51/';
const manifest=existsSync(root+'map.json') && JSON.parse(readFileSync(root+'map.json','utf8'));
// A named archive that is not there is a mistake, such as a missing slash.
assert.ok(manifest||!process.env.LANDMARK_OSM,'no '+root+'map.json');
// Optional uncompressed reference tiles from the same provider cover
// buildings outside the airport test extract, also entirely offline.
const extra={
  'osm/10703-7009':root+'ref/burj-al-arab-osm.pbf',
  'osm/14554-6450':root+'ref/14554-6450.pbf',
  'osm/8334-6392':root+'ref/8334-6392.pbf',
  'osm/8840-6170':root+'ref/8840-6170.pbf',
  'osm/8605-5841':root+'ref/8605-5841.pbf',
  'osm/8799-5373':root+'ref/8799-5373.pbf',
  'osm/8389-5492':root+'ref/8389-5492.pbf',
  'osm/8391-5496':root+'ref/8391-5496.pbf',
  'osm/8388-5494':root+'ref/8388-5494.pbf',
  'osm/8847-5550':root+'ref/8847-5550.pbf',
  'osm/8848-5550':root+'ref/8848-5550.pbf',
  'osm/8934-5682':root+'ref/8934-5682.pbf',
  'osm/8938-5680':root+'ref/8938-5680.pbf',
  'osm/9058-5728':root+'ref/9058-5728.pbf',
  'osm/9058-5729':root+'ref/9058-5729.pbf',
  'osm/9149-5394':root+'ref/9149-5394.pbf',
  'osm/8765-5128':root+'ref/8765-5128.pbf',
  'osm/9013-4818':root+'ref/9013-4818.pbf',
  'osm/9014-4818':root+'ref/9014-4818.pbf',
  'osm/9014-4821':root+'ref/9014-4821.pbf',
  'osm/9900-5125':root+'ref/9900-5125.pbf',
  'osm/9903-5116':root+'ref/9903-5116.pbf',
  'osm/8436-6002':root+'ref/8436-6002.pbf',
  'osm/8436-6001':root+'ref/8436-6001.pbf',
  'osm/8434-6002':root+'ref/8434-6002.pbf',
  'osm/8437-6003':root+'ref/8437-6003.pbf',
  'osm/8522-5976':root+'ref/8522-5976.pbf',
  'osm/8511-5985':root+'ref/8511-5985.pbf',
  'osm/6227-9266':root+'ref/6227-9266.pbf',
  'osm/6229-9263':root+'ref/6229-9263.pbf',
  'osm/6066-9298':root+'ref/6066-9298.pbf',
  'osm/5535-9874':root+'ref/5535-9874.pbf',
  'osm/3678-7290':root+'ref/3678-7290.pbf',
  'osm/3676-7289':root+'ref/3676-7289.pbf',
  'osm/3677-7289':root+'ref/3677-7289.pbf',
  'osm/3679-7296':root+'ref/3679-7296.pbf',
  'osm/3680-7287':root+'ref/3680-7287.pbf',
  'osm/3681-7287':root+'ref/3681-7287.pbf',
  'osm/3677-7290':root+'ref/3677-7290.pbf',
};
// Extracts differ: some have no tile of Rome, others none of Los Angeles. A
// coordinate that is far off must not pass for a missing tile.
const optional={'us-bank-tower':'osm/2810-6542','wilshire-grand':'osm/2809-6542','crypto-arena':'osm/2809-6542',
  colosseum:'osm/8760-6088',pantheon:'osm/8759-6088','st-peters':'osm/8758-6088','st-peters-square':'osm/8758-6088'};
// Every building these models replace has to be covered by them.
const latin=['cristo-redentor','pao-de-acucar','maracana','arcos-da-lapa','catedral-rio','museu-do-amanha','candelaria','copacabana-palace','theatro-municipal-rio','mac-niteroi','ponte-estaiada','theatro-municipal-sao-paulo','obelisco','casa-rosada','congreso-argentina','teatro-colon','palacio-barolo','puente-de-la-mujer','kavanagh','bombonera','mexico-cathedral','bellas-artes','angel-independencia','torre-latinoamericana','monumento-revolucion','soumaya','azteca','basilica-guadalupe','basilica-vieja','palacio-nacional-mexico','chapultepec'];
// Surveyed on the packed planet. The older archives have other revisions of
// these tiles, or none.
const eastAsia=['oriental-pearl','shanghai-tower','shanghai-wfc','jin-mao','n-seoul-tower','lotte-world-tower','building-63','gyeongbokgung',
  'cctv-headquarters','citic-tower','birds-nest','grand-theatre','forbidden-city','meridian-gate','tiananmen','temple-of-heaven',
  'wat-arun','wat-phra-kaew','chakri-maha-prasat','maha-nakhon'];
const america=['rockefeller','united-nations','hudson-yards','flatiron','cn-tower','rogers-centre','toronto-city-hall','us-capitol','washington-monument',
  'willis-tower','john-hancock','marina-city','gateway-arch','space-needle','freedom-tower','fontainebleau','los-angeles-city-hall','capitol-records',
  'griffith-observatory','hollywood-sign'];
const africa=['sphinx','cairo-tower','muhammad-ali','hassan-ii','zaytuna','djamaa-el-djazair','maqam-echahid','necom-house','national-theatre','kicc',
  'hillbrow-tower','ponte-city','cape-town-stadium','clock-tower','yamoussoukro','renaissance-monument'];
const oceania=['sydney-tower','queen-victoria','st-marys-sydney','crown-sydney','eureka-tower','australia-108','arts-centre-melbourne',
  'mcg','flinders-street','royal-exhibition','shrine-melbourne','sky-tower','auckland-museum','skyline-queenstown'];
const southAsia=['taj-mahal','humayun','jama-masjid','qutub-minar','india-gate','lotus-temple','lahori-gate','rashtrapati','gateway-of-india','csmt','taj-palace',
  'antilia','badshahi','minar-e-pakistan','mazar-e-quaid','faisal-mosque','harmandir-sahib','charminar','victoria-memorial','jatiya-sangsad','lotus-tower','boudhanath'];
// Cities whose tiles come from an archive of the whole planet.
const onPlanet=[...america,...africa,...eastAsia,...southAsia,...oceania];
// A tile this copy of the planet lacks may lie beside it, fetched from
// tiles.openfreemap.org/planet/20261220_080001_pt/14.
const spare=key=>extra[key]||root+'ref/'+key.slice(4)+'.pbf';
function range([hash,offset,length]) {
  assert.match(hash,/^[0-9a-f]{24}$/);
  assert.ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(length)&&length>0&&length<=24*1024*1024);
  const file=root+'map/'+hash+'.bin';
  if(!existsSync(file))return;
  const fd=openSync(file,'r'),bytes=Buffer.alloc(length);
  try { assert.equal(readSync(fd,bytes,0,length,offset),length); }
  finally { closeSync(fd); }
  return bytes;
}
const planet=manifest?.planet53&&await readPlanet(range(manifest.planet53),async r=>{
  const b=range(r);
  if(!b)throw Object.assign(Error('missing blob'),{retryAfterMs:1});
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
});
const packed=new Map();
async function unpack(key) {
  if(manifest[key]||packed.has(key)||!planet?.has(key))return;
  // An empty tile has no bytes.
  try { const b=await planet.bytes(key);if(b)packed.set(key,Buffer.from(b)); }
  catch(e) { if(e.message!=='missing blob')throw e; } // not in this copy
}
const cache=new Map(),audited=new Set();
function readTile(key) {
  if(packed.has(key)){const b=packed.get(key);return b[0]===31?gunzipSync(b):b;}
  if(!manifest[key]) {
    // A site near the edge of its tile needs the tile next door too.
    const file=spare(key);
    if(!file||!existsSync(file))return;
    assert.ok(statSync(file).size<6000000);
    return readFileSync(file);
  }
  const bytes=range(manifest[key]);
  return bytes&&gunzipSync(bytes);
}
function anchors(x,y) {
  const key='osm/'+x+'-'+y;
  if(cache.has(key))return cache.get(key);
  const bytes=readTile(key);
  if(!bytes)return [];
  const layers=new VectorTile(new PbfReader(bytes)).layers;
  const lat=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
  const span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
  const extent=layers.building?.extent;
  const result=footprints(layers.building,span,x,y,cityZones(layers,span))
    .map(({cx,cz,area,rings,height,base})=>({
      cx,cz,area:Math.round(area),rings,height,base,scale:span/extent,half:extent/2,
    }));
  cache.set(key,result);
  return result;
}

// The same 1° half-float page and interpolation as a fully resident flight
// tile. A corner-only check misses changes of grade along 33rd/34th Street.
function reliefPage(x,y) {
  const bytes=readTile('v1/dem/'+x+'/'+y+'.gz');
  assert.equal(bytes?.byteLength,1200*1200*2,'relief page');
  const tiles=[],cells=[],slot=x%3+3*(y%3);
  tiles[slot]=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2);
  cells[slot]={x,y,z:1};
  return reliefSampler({uRelief:{value:cells},uRegional:{value:new Uint8Array(9)},
    uHeadroom:{value:10000},uGlobalFade:{value:0},uPeakArea:{value:{w:0}}},{tiles});
}
const relief=manifest&&manifest['v1/dem/106/49.gz']&&reliefPage(106,49);

// The city seats the outline of the Louvre by the highest ground along its
// walls. The slates of the model must lie on it, in plan and in height.
function checkPalace(site,grid,rings) {
  const ground=reliefPage(182,41),height=(x,z)=>ground(grid.inv(x,-z));
  const root=new Group(),layer=gameLandmarks(root,grid,0,height),a=site.bearing*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const inside=(x,z)=>rings.reduce((hit,r)=>r.slice(1).reduce((h,q,i)=>{
    const p=r[i];
    return p[2]>z!==q[2]>z&&x<(q[0]-p[0])*(z-p[2])/(q[2]-p[2])+p[0]?!h:h;
  },hit),false);
  const xs=rings[0].map(p=>p[0]),zs=rings[0].map(p=>p[2]);
  const mid=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...zs)+Math.max(...zs))/2];
  const level=Math.max(height(...mid),...rings.flat().map(p=>height(p[0],p[2])+1.65-21));
  for(const altitudeM of [150,3000]) {
    layer.update({x:0,z:0,altitudeM});
    const mesh=root.getObjectByName('world-landmark-'+site.id),g=mesh.geometry,pos=g.attributes.position;
    const seat=g.userData.footings.find(f=>f.walls);
    assert.ok(Math.abs(mesh.position.y+seat.offset-level)<.4,'palace level '+(mesh.position.y+seat.offset)+' for '+level);
    let out=0,all=0;
    for(let i=seat.first/3;i<seat.end/3;i++) {
      const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i)-seat.offset;
      // Cornices project by .7 m, the walls of the far model stand back.
      if(y<20.7&&altitudeM<1000)continue;
      all++;
      const near=[[0,0],[1.2,0],[-1.2,0],[0,1.2],[0,-1.2]].some(([u,v])=>inside(x+u,z+v));
      if(!near)out++;
    }
    assert.ok(all>300&&out<all*.01,'slates beside the walls '+out+' of '+all);
  }
  layer.dispose();
}

function checkSkirt(site,grid,angle) {
  const height=(x,z)=>relief(grid.inv(x,-z));
  const root=new Group(),layer=gameLandmarks(root,grid,0,height);
  assert.equal(relief(site,true),2,site.id+' fully resident DEM');
  for(const altitudeM of [150,6100]) {
    layer.update({x:0,z:0,altitudeM});
    const mesh=root.getObjectByName('world-landmark-'+site.id),g=mesh.geometry;
    assert.ok(Math.abs(mesh.position.y-relief(site))<.001);
    const curb=new Set(g.userData.footings.flatMap(f=>f.indices||[]).map(i=>(i-1)/3));
    const pos=g.attributes.position,idx=g.index.array,c=Math.cos(angle),s=Math.sin(angle);
    const at=(i,j,t)=>{
      const x=pos.getX(i)*(1-t)+pos.getX(j)*t,z=pos.getZ(i)*(1-t)+pos.getZ(j)*t;
      const y=pos.getY(i)*(1-t)+pos.getY(j)*t+mesh.position.y;
      return y-height(c*x+s*z,c*z-s*x);
    };
    let bottom=0,top=0;
    for(let i=0;i<idx.length;i+=3) {
      if(!curb.has(idx[i]))continue;
      for(let k=0;k<3;k++) {
        const a=idx[i+k],b=idx[i+(k+1)%3];
        const side=Math.sign(at(a,b,0));
        if(side!==Math.sign(at(a,b,1)))continue; // vertical or diagonal
        if(side<0)bottom++;else top++;
        const steps=Math.ceil(Math.hypot(pos.getX(a)-pos.getX(b),pos.getZ(a)-pos.getZ(b)));
        for(let j=0;j<=steps;j++)
          assert.ok(side*at(a,b,j/steps)>.15,site.id+' curb misses the DEM at edge '+i/3+' sample '+j);
      }
    }
    assert.equal(bottom+top,curb.size/2);
    assert.equal(bottom,top);
  }
  layer.dispose();
}

// Parts that a model leaves out, by area: the skylights of the Capitol's
// visitor centre lie in the pavement. The thin rim around the crown of the
// Chrysler Building and the last sections of the CN Tower's mast are drawn
// more slender than their outlines. The steps round the open crown of
// Shanghai Tower are a thin parapet, a canopy is missing at the foot of Lotte
// World Tower, and low rooms around the National Stadium are not drawn.
const bare={'us-capitol':[19,20,36,36,36,36,524,538],chrysler:[19,21],'cn-tower':[38,92],
  'shanghai-tower':[129,166,170],'lotte-world-tower':[518],'birds-nest':[167,169,173,174,184],
  // The lantern over the shaft of the minaret, narrower than its part.
  'hassan-ii':[285],
  // The survey lets the two ramps of the Maracanã hang at roof height, and
  // gives the Torre Latinoamericana too many floors. Small porches besides.
  // The museum behind the Casa Rosada is underground. Its glass roof, 1 m high,
  // is not drawn.
  maracana:[33,1482,1656],'torre-latinoamericana':[103,274],'bellas-artes':[35,36],'casa-rosada':[2152],
  // Three metres taller on the map than the published heights.
  'india-gate':[216,344],boudhanath:[22],
  // Domes of the side halls, which the model sinks behind the parapets.
  'gateway-of-india':[83,85]};
// Of these large parts more stays open: the 1 m terrace of the Capitol, the
// deck around the pools of the Fontainebleau and the Edge, whose floor lies
// at the foot of its part. A rim of the stadium of Cape Town.
const open=[10437,21260,1003,45130,
  // Edges of the three stadiums, the palace of Bellas Artes and the Congress.
  13919,14278,56077,27947,39227,5067,8266];
// Large parts of one site with the square metres which may stay open, a little
// more than today. Shanghai Tower turns where the map has straight steps, and
// its crown is open. The bowl of the stadium, the podium round the World
// Financial Center, the yards of two palaces, the neck of the main roof of the
// Meridian Gate, the lake side of the opera, the sloping roof of CCTV and the
// seams of Lotte differ by some metres. The splayed legs of the mast next to
// N Seoul Tower are an open lattice below its first landing.
const loose={'shanghai-tower':{486:310,1817:1120,2877:320,6534:440},'birds-nest':{8577:380,12820:390},
  'shanghai-wfc':{12545:465},'forbidden-city':{1787:430},'meridian-gate':{1628:420},gyeongbokgung:{4641:450},'grand-theatre':{27681:3080},
  'cctv-headquarters':{9296:3420},'n-seoul-tower':{473:225},'lotte-world-tower':{4208:445,4463:635},
  // The open lattice of the spire, and stairs and gates outside the oval.
  'arts-centre-melbourne':{453:240},mcg:{8330:900}};
// Parts of a palace of less than 130 m² are left out: ramps, guard rooms, side
// gates, and the small pieces into which the map cuts eaves and roofs. The map
// has the Meridian Gate at 45 m in place of 38 and the Hall of Supreme Harmony
// at 41 in place of 35, so three quarters of a height will do.
const palaces=['forbidden-city','meridian-gate','tiananmen','gyeongbokgung'];
// Less for the rims of roofs, and for the main roof of the gate, 1009. Those of the galleries over the Meridian Gate are
// 4.5 m wide on the map and 1.9 m in the model, which shows the wall there.
// 325, 173 and 136 are the eaves of the next gate to the north.
const rims={'meridian-gate':{1009:.7,335:.7,344:.7,482:.7,521:.7,301:.5,422:.5,316:.5,373:.5,325:.6,173:.65,136:.6},tiananmen:{371:.65}};
function checkReplacement(site,parts) {
  // A close neighbour of the site may be the one that stands on a part.
  const grid=freeGrid(site);
  const near=landmarkSites.map(s=>[s,...grid.fwd(s.lon,s.lat)]).filter(([s,x,n])=>s===site||Math.hypot(x,n)<450);
  // A bounding-box centre can lie outside a concave footprint. Probe only
  // inside actual plan triangles, including the small corner ornaments.
  const samples=parts.filter(p=>!bare[site.id]?.includes(p.area)&&!(palaces.includes(site.id)&&p.area<130)).map(({area,base,rings})=>{
    const [outer,...holes]=rings.map(r=>r.map(([x,,z])=>new Vector2(x,z)));
    const faces=ShapeUtils.triangulateShape(outer,holes);
    const vertices=[outer,...holes].flat();
    // Weigh every triangle by its area, at the centres of four pieces or, of a
    // large one, up to 64: four points miss a strip along a long side.
    const points=[];
    for(const face of faces) {
      const [a,b,c]=face.map(i=>vertices[i]);
      const size=Math.abs((b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y))/2;
      const n=Math.min(8,Math.max(2,Math.ceil(Math.sqrt(size)/4)));
      for(let i=0;i<n;i++)for(let j=0;i+j<n;j++)for(const t of i+j<n-1?[1/3,2/3]:[1/3]) {
        const u=(i+t)/n,v=(j+t)/n,w=1-u-v;
        points.push([a.x*u+b.x*v+c.x*w,a.y*u+b.y*v+c.y*w,size/n/n]);
      }
    }
    const total=points.reduce((sum,p)=>sum+p[2],0);
    assert.ok(Math.abs(total-area)<=1+.05*area,site.id+' '+area+' m² part measures '+total);
    return {area,base,points,total};
  });
  const share=area=>rims[site.id]?.[area]||(palaces.includes(site.id)?.75:1);
  const ray=new Raycaster(new Vector3(0,1500,0),new Vector3(0,-1,0));
  const material=new MeshBasicMaterial({side:DoubleSide});
  for(const detail of [false,true]) {
    const models=near.map(([s,x,n])=>{
      const mesh=new Mesh(landmarkGeometry(s,0,detail),material);
      // A model that stands in the ground of the height data is measured from
      // its own foot, like the parts of the map. The map's rooms on Corcovado
      // lie inside the rock of the model, which is measured from its top.
      mesh.position.set(x,s.id==='cristo-redentor'?0:s.sinkM||0,-n);
      mesh.updateMatrixWorld();
      return mesh;
    });
    for(const {area,base,points,total} of samples) {
      let covered=0;
      for(const [x,z,weight] of points) {
        ray.ray.origin.set(x,1500,z);
        if(ray.intersectObjects(models,false)[0]?.point.y>base*share(area)+.1)covered+=weight;
      }
      // Slender parts are drawn more slender still. A large one is a building.
      const gap=loose[site.id]?.[area];
      const least=gap?0:area>250&&!open.includes(area)?.6:.35;
      const whole=open.includes(area)||total-covered<=(gap||300);
      assert.ok(covered>=total*least&&whole,site.id+' '+(detail?'near':'far')+' missed '+area+' m² part above '+base+' m');
    }
    for(const mesh of models)mesh.geometry.dispose();
  }
  material.dispose();
}

function audit(site,moving,angle=0) {
  const grid=freeGrid(site);
  if(moving)assert.ok(grid.restore({...site,x:0,z:0,angle},{...site,x:0,z:0}));
  const c=Math.cos(angle),s=Math.sin(angle);
  const layer=gameLandmarks(new Group(),grid);
  const x=(site.lon+180)*16384/360, y=8192*(1-Math.asinh(Math.tan(site.lat*Math.PI/180))/Math.PI);
  const key='osm/'+Math.floor(x)+'-'+Math.floor(y);
  if(optional[site.id])assert.equal(key,optional[site.id],site.id);
  const absent=process.env.LANDMARK_OSM ? !readTile(key) :
    onPlanet.includes(site.id) || !manifest[key]&&(extra[key]?!existsSync(extra[key]):optional[site.id]);
  if(absent) {
    // An archive with one American city has the tiles of all, and so for the
    // other continents.
    const peers=[america,africa,eastAsia,southAsia,oceania].find(list=>list.includes(site.id));
    assert.ok(!process.env.LANDMARK_OSM||!peers?.some(id=>audited.has(id)),site.id+': no surveyed tile '+key);
    layer.dispose();
    if(!moving)console.log('SKIP',site.id,'without its surveyed tile',key);
    return;
  }
  assert.ok(manifest[key]||existsSync(spare(key))||packed.has(key),site.id+': the map in '+root+' has no tile '+key+
    '. Use the full test extract, or move map.json away to skip this test');
  // Include both distant entrance towers at the end of the Road of Lions.
  const radius=Math.max(240,...(site.parts||[]).map(([x,z,w,d])=>Math.hypot(Math.abs(x)+w,Math.abs(z)+d)));
  const margin=(radius+60)*16384/(40030228.88*Math.cos(site.lat*Math.PI/180));
  const masked=[];
  // Close landmarks share a search disc. Charge a replaced footprint only
  // to its nearest site, retaining at least 240 m for neighbouring lots.
  const nearby=landmarkSites.filter(s=>s!==site).map(s=>grid.fwd(s.lon,s.lat))
    .filter(([x,n])=>Math.hypot(x,n)<2*radius);
  const kept=[],replaced=[];
  for(let i=Math.floor(x-margin);i<=x+margin;i++)for(let j=Math.floor(y-margin);j<=y+margin;j++) {
    const lon=(i+.5)*360/16384-180,lat=Math.atan(Math.sinh(Math.PI*(1-(j+.5)/8192)))*180/Math.PI;
    const [X,N]=grid.fwd(lon,lat),[a,b,k,d]=surfaceFrame(grid,lon,lat);
    for(const {cx:u,cz:v,area,rings,height,base,scale,half} of anchors(i,j)) {
      const east=X+a*u+k*v, south=-N+b*u+d*v;
      const distance=Math.hypot(east,south);
      if(distance>radius)continue;
      const covered=layer.excludes(east,south);
      if(covered) {
        if(nearby.some(([x,n])=>Math.hypot(east-x,south+n)<distance))continue;
        masked.push(area);
        if(!adjoining[site.id]&&!onPlanet.includes(site.id)&&!latin.includes(site.id))continue;
      }
      const project=p=>{
        const u=(p.x-half)*scale,v=(p.y-half)*scale;
        // The mask was tested in the flight grid. Now undo only grid
        // convergence to clip against the bearing baked into the mesh.
        const x=X+a*u+k*v,z=-N+b*u+d*v;
        return [c*x-s*z,0,s*x+c*z];
      };
      (covered?replaced:kept).push({area,height,base,rings:rings.map(r=>r.map(project))});
    }
  }
  layer.dispose();
  masked.sort((a,b)=>a-b);
  const late=newer[site.id]?.some(area=>masked.includes(area))?[]:newer[site.id]||[];
  const plan=late.length?surveyed[site.id].filter(area=>!late.includes(area)):surveyed[site.id];
  assert.deepEqual(plan.count?{count:masked.length,total:masked.reduce((a,b)=>a+b,0)}:masked,plan,site.id+' replaced polygons');
  for(const [area,base,height] of adjoining[site.id]||[])
    assert.ok(kept.some(p=>p.area===area&&p.base===base&&p.height===height),
      site.id+' retained '+area+' m² lot at '+height+' m');
    // The university stands alone in its park, the mosque of Hassan II on its
    // platform in the sea, the rocks off Capri in the open sea, the
    // Sugarloaf and the museum at the head of their rock and pier; the
    // India Gate and the Victoria Memorial have wide lawns.
    assert.equal(kept.length>0,!['faraglioni','moscow-university','hassan-ii','india-gate','victoria-memorial','pao-de-acucar','museu-do-amanha'].includes(site.id),site.id+' neighbouring buildings');
  // The roofs of the Louvre belong on the walls of its own outline.
  const own=site.id==='louvre-pyramid'?kept.filter(p=>p.area===46994&&p.height===21):[];
  assert.equal(own.length,site.id==='louvre-pyramid'?1:0);
  if(own.length&&!moving)checkPalace(site,grid,own[0].rings);
  checkClearance(site,kept.filter(p=>!own.includes(p)));
  if(adjoining[site.id]||onPlanet.includes(site.id)||latin.includes(site.id))checkReplacement(site,replaced);
  if(adjoining[site.id]&&relief) {
    checkSkirt(site,grid,angle);
  }
  else if(adjoining[site.id]&&!moving)console.log('SKIP',site.id,'skirt without its relief page');
  audited.add(site.id);
  if(!moving)console.log('PASS',site.id,masked.length,'OSM parts replaced,',kept.length,'neighbours retained');
}
const sites=landmarkSites.filter(s=>s.detailM);
assert.deepEqual(Object.keys(surveyed).sort(),sites.map(s=>s.id).sort());
if(manifest)for(const site of sites) {
  if(planet) {
    const x=(site.lon+180)*16384/360,y=8192*(1-Math.asinh(Math.tan(site.lat*Math.PI/180))/Math.PI);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)await unpack('osm/'+(Math.floor(x)+i)+'-'+(Math.floor(y)+j));
  }
  audit(site,true);
  audit(site,false);
  if(adjoining[site.id]&&relief)audit(site,true,1.21);
}
else console.log('SKIP no local landmark OSM archive');
