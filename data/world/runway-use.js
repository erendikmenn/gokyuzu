// Permanent end restrictions only. Keep physical runway geometry for
// traffic clearance, crossing and emergency handling. Do not extrapolate
// from a parallel runway, a different reciprocal or a temporary NOTAM.
const rules = {
  // Fraport, C2.1 Airport User Regulations, valid 23 APR 2026.
  // §§1.2 and 2.2. The west strip is published only as RWY 18.
  // https://www.fraport.com/content/dam/fraport-company/documents/geschaeftsfelder/service/richtlinien-und-zahlungsbedingungen/richtlinien/en/C2.1%20FBO%20v1.5%20EN%20in%20Vorbereitung%20f%C3%BCr%20Ver%C3%B6ffentlichung.pdf/_jcr_content/renditions/original.media_file.download_attachment.file/C2.1%20FBO%20v1.5%20EN%20in%20Vorbereitung%20f%C3%BCr%20Ver%C3%B6ffentlichung.pdf#page=6
  EDDF: [
    { '07L': 'arrival', '25R': 'arrival' },
    { '18': 'departure', '36': 'unused' },
  ],
  // LVNL AIP Netherlands, AIRAC AMDT 12/2026, 26 NOV 2026.
  // EHAM AD 2.21, 5.1 Runway availability, items 1 and 2.
  // https://eaip.lvnl.nl/AIRAC%20AMDT%2012-2026_2026_11_26/eAIP/EH-AD%202%20EHAM%201-en-GB.html
  EHAM: [
    { '18R': 'arrival', '36L': 'departure' },
    { '36R': 'arrival', '18L': 'departure' },
  ],
};

// Reduced departure distances in metres. LVNL EHAM AD 2.13 and
// EHAM AD 2.23, AIRAC AMDT 12/2026, 26 NOV 2026 (source above). Verify
// these actual lead-in curves as well as the airport and runway pair.
// © OpenStreetMap contributors, way 1459519240 (S1), 1459315406 (S10).
const intersections = {
  EHAM: [{
    ident: '06', reciprocal: '24', full: 3439, minLoss: 200,
    entries: [
      { name: 'S1', bend: [4.7442631,52.2926415], tora: 2596, lon: 4.7461757, lat: 52.2925463 },
      { name: 'S10', bend: [4.7452381,52.2916120], tora: 2596, lon: 4.7455944, lat: 52.2923230 },
    ],
  }],
};

export function applyRunwayUse(icao, a, b, grid) {
  if (grid?.fwd && Object.hasOwn(intersections, icao)) {
    for (const {ident,reciprocal,full,minLoss,entries} of intersections[icao]) {
      const [end,other]=a.ident===ident ? [a,b] : [b,a];
      if (end.ident!==ident || other.ident!==reciprocal) continue;
      end.intersections=entries.map(({name,lon,lat,bend,tora})=>{
        const [x,n]=grid.fwd(lon,lat);
        const [bx,bn]=grid.fwd(...bend);
        return {name,x,z:-n,bend:{x:bx,z:-bn},tora,full,minLoss};
      });
    }
  }
  if (!Object.hasOwn(rules, icao)) return;
  for (const pair of rules[icao]) {
    if (a.ident === b.ident || !Object.hasOwn(pair, a.ident) || !Object.hasOwn(pair, b.ident)) continue;
    for (const end of [a, b]) {
      const use = pair[end.ident];
      if (use === 'arrival' || use === 'unused') end.departure = false;
      if (use === 'departure' || use === 'unused') end.landing = false;
    }
  }
}
