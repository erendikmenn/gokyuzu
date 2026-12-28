// Permanent end restrictions only. Keep physical runway geometry for
// traffic clearance, crossing and emergency handling. Do not extrapolate
// from a parallel runway, a different reciprocal or a temporary NOTAM.
const rules = {
  // LVNL AIP Netherlands, AIRAC AMDT 12/2026, 26 NOV 2026.
  // EHAM AD 2.21, 5.1 Runway availability, items 1 and 2.
  // https://eaip.lvnl.nl/AIRAC%20AMDT%2012-2026_2026_11_26/eAIP/EH-AD%202%20EHAM%201-en-GB.html
  EHAM: [
    { arrivalsOnly: '18R', departuresOnly: '36L' },
    { arrivalsOnly: '36R', departuresOnly: '18L' },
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
  for (const { arrivalsOnly, departuresOnly } of rules[icao]) {
    const [arrivals, departures] = a.ident === arrivalsOnly ? [a, b] : [b, a];
    if (arrivals.ident !== arrivalsOnly || departures.ident !== departuresOnly) continue;
    arrivals.departure = false;
    departures.landing = false;
  }
}
