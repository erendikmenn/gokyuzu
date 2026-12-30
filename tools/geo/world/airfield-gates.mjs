// Usage: node tools/geo/world/airfield-gates.mjs [assets] [--check]
// Convert the regional OSM/AIP parking positions (tools/geo/airports_build.py,
// tools/geo/tr/airfields_build.py) to a stop point and a point behind it.
// World reserves the matching regional lead-in before placing the static fleet.
import fs from 'node:fs';
import { standPosition } from './stand-position.mjs';
import { createUtm } from '../../../src/maps/utm.js';
import { freeGrid } from '../../../src/maps/world/free-grid.js';

const load = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const assets = process.argv.slice(2).find(arg => arg !== '--check') || 'assets';
// DHMİ PRKG. Require a single stop near the published INS reference
// with a paved lead-in. Stand numbers can repeat across aprons.
const preferred = {
  // TRNC AD 2 LCEN PRKG, 02 NOV 23. Apron 1 assigns 109 to A35K,
  // 109A/109B and 108 to B39M. Use 'ga' only to find the mark in
  // the regional mesh. The chart specifies the actual aircraft type.
  LCEN: ['109', 35 + 9 / 60 + .72 / 3600, 33 + 30 / 60 + 3.36 / 3600, .1,
    { ref: '109', cls: 'ga', bridge: false }],
  // LTAC PRKG-2 13/26, apron 1. The local bridge still says 16.
  // PRKG-1 now places 16 on a separate apron 1.6 km away.
  LTAC: ['116', 40 + 6 / 60 + 59.78 / 3600, 32 + 59 / 60 + 37.21 / 3600, 4,
    { ref: '16', cls: 'wide', bridge: true }],
  // LTAI PRKG-2A 08/25 + PRKG-2 13/26. Remote position 233 is on
  // apron 2's wide-body row. The old 219 lead-in crossed both arms
  // of the 219/219B combination and faced along the concourse.
  LTAI: ['233',36.8985444,30.79785,2,{ref:'233',cls:'remote',bridge:false}],
  // Konya PRKG 07/26. 9 backed towards the fire station. Use one
  // of the central stops, still on the published B737-800 row.
  LTAN: ['7',37.9859833,32.5758972,6],
  // Gazipaşa PRKG 03/26. Keep the swept wing away from the terminal
  // beside angled stand 2A and align with the straight B737-900 row.
  LTFG: ['6',36.2979861,32.3043306,2,{ref:'6',cls:'remote',bridge:false}],
  // LTAL 03/26. Two regional marks carry 2. Only one is on the INS point.
  LTAL: ['2', 41 + 19 / 60 + .44 / 3600, 33 + 47 / 60 + 58.34 / 3600, .1],
  // LTBH 06/26, apron 2. Stand 3 needs a turn and push-back to C (AD 2.20).
  LTBH: ['1', 40 + 8 / 60 + 18.61 / 3600, 26 + 25 / 60 + 25.87 / 3600, 7],
  // LTBJ PRKG-A 13/26, apron 1. The regional OSM marks have no number.
  LTBJ: ['42', 38 + 17 / 60 + 23.46 / 3600, 27 + 9 / 60 + 3.65 / 3600, 2,
    { ref: '', cls: 'wide', bridge: true }],
  // LTBR 06/26. 11–14 are C206 positions. Stand 5 is marked A321.
  LTBR: ['5', 40 + 15 / 60 + 21.07 / 3600, 29 + 32 / 60 + 38.20 / 3600, 6],
  // LTBU PRKG-1 12/26, apron 1. Wide position between 6 and 7.
  LTBU: ['6A', 41 + 7 / 60 + 41.34 / 3600, 27 + 54 / 60 + 33.94 / 3600, 3,
    { ref: '', cls: 'wide', bridge: false }],
  // LTCM 03/26. The interior B737-800 mark keeps the entry on the apron.
  LTCM: ['3', 42 + 1 / 60 + 8.80 / 3600, 35 + 4 / 60 + 42.78 / 3600, 3],
  // LTCU 03/26, apron A. There is another 2 on B without ground service.
  LTCU: ['2', 38 + 51 / 60 + 33.66 / 3600, 40 + 35 / 60 + 26.30 / 3600, 7],
};
const result = new Map();
for (const map of ['ist', 'sf', 'tr']) {
  const dir = assets + '/' + map + '/airports/';
  const { originUTM, crs } = load('data/' + map + '/region.json');
  const converter = createUtm(crs);
  for (const file of fs.readdirSync(dir).filter(s => /^[a-z]{4}\.json$/.test(s))) {
    const { icao, origin, stands, military } = load(dir + file);
    if (!stands || military || !origin || ['KNGZ', 'KSFO', 'LTFM'].includes(icao)) continue;
    const geo = (x, z) => {
      const { lon, lat } = converter.inv(originUTM[0] + origin[0] + x, originUTM[1] - origin[1] - z);
      return [+lon.toFixed(7), +lat.toFixed(7)];
    };
    const score = s => (s.cls === 'wide' ? 4 : s.cls === 'narrow' ? 2 : 0) + (s.jb ? 1 : 0);
    let stand = stands.filter(s => /^[A-Z0-9]{1,6}(-[A-Z0-9]{1,3})?$/.test(s.ref) &&
      ['wide', 'narrow', 'remote', 'small'].includes(s.cls)).sort((a, b) => score(b) - score(a))[0];
    if (map === 'tr' && preferred[icao]) {
      const [ref, lat, lon, tolerance, mark = { ref, cls: 'narrow', bridge: false }] = preferred[icao];
      const [e, n] = converter.fwd(lon, lat);
      const x = e - originUTM[0] - origin[0], z = originUTM[1] - n - origin[1];
      const matches = stands.filter(s => s.ref === mark.ref && !!s.jb === mark.bridge && s.cls === mark.cls &&
        Math.hypot(s.x - x, s.z - z) < tolerance);
      if (matches.length !== 1) throw Error('Check ' + icao + ' stand ' + ref + ' against the PRKG chart');
      stand = { ...matches[0], ref };
    }
    if (!stand) continue;
    const { x, z, jb, ref } = stand;
    if (map === 'tr' && icao === 'LCEN') {
      // OSM way 1301298736. The INS mark is 6.6 m beyond its endpoint.
      // Translate the final straight to the stop, retaining the inbound
      // bearing towards the southwest, not the terminal to the east.
      const [lon, lat] = geo(x, z);
      result.set(icao, [ref, false, lon, lat,
        +(lon + 33.5012352 - 33.5009206).toFixed(7),
        +(lat + 35.1509056 - 35.1502584).toFixed(7)]);
      continue;
    }
    if (map === 'tr' && icao === 'LTBJ') {
      // OSM way 739787824. Keep the measured straight segment into the
      // bridge. Its end is 1.78 m from the PRKG-A INS position.
      const [lon, lat] = geo(x, z);
      if (lon !== 27.1509973 || lat !== 38.2898407) throw Error('Check LTBJ 42 against way 739787824');
      result.set(icao, [ref, true, lon, lat, 27.1520996, 38.290062]);
      continue;
    }
    if (map === 'tr' && icao === 'LTCU') {
      // PRKG 03/26, yellow line into stand 2. From the regional stop
      // follow the last straight segment backwards (PDF points, 1:5000).
      // The generic terminal-facing direction misses the apron.
      const [lon, lat] = geo(x, z);
      const metres = 5000 * .0254 / 72;
      const back = freeGrid({ lon, lat }).inv(22.9 * metres, 6.2 * metres);
      result.set(icao, [ref, false, lon, lat, +back.lon.toFixed(7), +back.lat.toFixed(7)]);
      continue;
    }
    let heading = stand.h;
    if (map === 'tr' && icao === 'LTCL') {
      // DHMİ LTCL PRKG 03/26 requires parking parallel to 06/24,
      // entering from TWY A in the west and leaving via B. The regional
      // fallback points towards the terminal. Use the runway's grid angle.
      const [e, n] = converter.fwd(41 + 50 / 60 + 30.05 / 3600, 37 + 58 / 60 + 42.48 / 3600);
      if (ref !== '1' || Math.hypot(originUTM[0] + origin[0] + x - e, originUTM[1] - origin[1] - z - n) > .1)
        throw Error('Check LTCL stand 1 against the PRKG chart');
      const field = load('data/tr/runways.json').airports.find(f => f.icao === icao);
      heading = field.runways.find(r => r.id === '06/24').ends.find(end => end.ident === '06').headingTrue;
    }
    const a = heading * Math.PI / 180;
    result.set(icao, [ref, !!jb, ...geo(x, z), ...geo(x - 90 * Math.sin(a), z + 90 * Math.cos(a))]);
  }
}
// Retain the final straight segment of verified aeroway=parking_position
// ways or taxilanes ending at named parking positions. © OpenStreetMap contributors.
result.set('LTFM', ['D16', true, 28.7437026, 41.2679209, 28.7439668, 41.2679968]); // way 1333487844
result.set('KJFK', ['B47', true, -73.7803833, 40.6362086, -73.7789219, 40.6363419]); // way 1009805341
result.set('KSFO', ['A7', true, -122.388676, 37.6127366, -122.3880984, 37.6124172]); // way 735028755
// Los Angeles TBIT, OSM parking_position way 1096142985 v1 (19 Sep 2022).
// Nose stop and centreline behind it. LAWA lists 156 as an ADG VI/V contact
// gate, unlike the narrow-body-only 137/139/141/151 (Appendix 12, §1.4).
// https://www.lawa.org/sites/lawa/files/documents/Appendix%2012%20-%20TBIT%20Gate%20Assignment%20Protocols.pdf#page=6
result.set('KLAX', ['156', true, -118.4103558, 33.9394545, -118.4115676, 33.9393368]);
// Schiphol E-pier. LVNL EHAM APDC-1 (AIRAC 12/2026, 26 NOV 2026),
// E20 INS 52°18′46.73″N 004°46′08.10″E. OSM way 1344076939
// starts at the nose mark (within 1.4 m) and runs towards taxiway A13.
// https://eaip.lvnl.nl/AIRAC%20AMDT%2012-2026_2026_11_26/documents/Root_WePub/Charts/AD/EHAM/EHAM-APDC-CENTRE.pdf
result.set('EHAM', ['E20', true, 4.7689086, 52.3129702, 4.7703594, 52.3123987]);
result.set('EGLL', ['417', true, -.444432, 51.4617964, -.443169, 51.4614539]); // way 405711675
result.set('LFPG', ['A38', true, 2.5591042, 49.0017582, 2.558743, 49.0008286]); // way 179314456
result.set('LFPO', ['E42', false, 2.3651404, 48.7239272, 2.3648298, 48.7246933]); // way 964427851, parking ref only
result.set('RJTT', ['6', true, 139.7847953, 35.5449026, 139.7838986, 35.5444816]); // way 500718456
result.set('OMDB', ['B22', true, 55.3632107, 25.2467727, 55.3628286, 25.2462]); // way 264962196
result.set('YSSY', ['53', true, 151.1661499, -33.9389598, 151.166192, -33.9389499]); // way 641629825
// Guarulhos T3. Parking node https://www.openstreetmap.org/node/13328475688
// and approach from https://www.openstreetmap.org/way/1257306654.
result.set('SBGR', ['511', true, -46.4740038, -23.4282983, -46.4749565, -23.4285716]);
// Measured nose stop, inbound heading on final straight, simulated
// terminal contact, OSM parking_position way. Retain the source ID in
// data/world/stand-lines.json only. Never overwrite a regional/AIP stop.
const seen = new Set();
for (const [id, row] of Object.entries(load('data/world/stand-lines.json'))) {
  const [ref, , , , contact, way] = row;
  if (!/^[A-Z]{4}$/.test(id) || result.has(id) || row.length !== 6 ||
      typeof ref !== 'string' || !/^[A-Z0-9]+(-[A-Z0-9]+)?$/.test(ref) ||
      !Number.isSafeInteger(way) || way <= 0 || seen.has(way) || typeof contact !== 'boolean')
    throw Error('Invalid or duplicate stand for ' + id);
  seen.add(way);
  result.set(id, standPosition(row, contact));
}
const out = [
  '// Regional AIP + © OpenStreetMap contributors, ODbL 1.0. See NOTICE.',
  '// Generated by tools/geo/world/airfield-gates.mjs. Ref, contact gate, stop lon/lat, approach lon/lat.',
  'export const gatePositions = {',
  ...[...result.keys()].sort().map(id => '  ' + id + ': ' + JSON.stringify(result.get(id)) + ','),
  '};', '',
];
const file = 'data/world/airfield-gates.js';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(file, 'utf8') !== out.join('\n')) throw Error('Rebuild ' + file);
} else fs.writeFileSync(file, out.join('\n'));
