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

export function applyRunwayUse(icao, a, b) {
  if (!Object.hasOwn(rules, icao)) return;
  for (const { arrivalsOnly, departuresOnly } of rules[icao]) {
    const [arrivals, departures] = a.ident === arrivalsOnly ? [a, b] : [b, a];
    if (arrivals.ident !== arrivalsOnly || departures.ident !== departuresOnly) continue;
    arrivals.departure = false;
    departures.landing = false;
  }
}
