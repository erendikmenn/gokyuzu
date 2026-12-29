// Complete a surveyed strip only in the exact source release checked against
// its aeronautical publication. The directory's reference point and aliases
// stay unchanged. A refresh must be reviewed before applying corrections.
const revision = 'f97cfec47c17f59994b6d01bd597bfda99e2de1461895af9f2face54b0847067';
const charts = {
  // Airservices Australia ERSA FAC YSWS p.2, 26 NOV 2026, RWY 05/23.
  // Australian DITRDCA, WSI EIS technical paper 4, Table B.1 (MGA zone 56):
  // THR 05 286914.061 6247443.790, THR 23 290067.115 6249379.830.
  // https://www.airservicesaustralia.com/aip/current/ersa/FAC_YSWS_26NOV2026.pdf#page=2
  // https://www.infrastructure.gov.au/sites/default/files/documents/technical_paper_4-hazard_and_risk.pdf#page=100
  'AU-0539': {
    icao:'YSWS', country:'AU', sourceId:'507237', strip:'507238',
    ends:'05/23', previous:[-33.89057,150.69862,-33.87534,150.72984,3699.967,'ASPHALT'],
    a:{lat:-33.891863147,lon:150.695725229}, b:{lat:-33.875048444,lon:150.730260501},
    lengthM:3700, widthM:45, surface:'ASPHALT/CONCRETE', source:'ERSA FAC YSWS, 26 NOV 2026 / WSI EIS TP4 Table B.1',
  },
  // Israel AIP LLER AD 2.12, AIRAC 26 NOV 2026. Both thresholds in WGS84.
  // https://e-aip.azurefd.net/2026-11-26-AIRAC/html/eAIP/LL-AD-2.LLER-en-GB.html
  LLER: {
    icao:'LLER', country:'IL', sourceId:'330388', strip:'330389',
    ends:'01/19', previous:[29.711388,35.00964,29.742928,35.018459,3599.993,null],
    a:{lat:29.711397222,lon:35.009658333}, b:{lat:29.742947222,lon:35.018486111},
    lengthM:3600, widthM:45, surface:'ASPHALT', source:'AIP Israel LLER AD 2.12, 26 NOV 2026',
  },
  // Korea AIP RKJB AD 2.12 and 2.13, 12 NOV 2026. The 2,800 m intersection
  // departure from C2 is not the full runway. The new 19 end is further north.
  // https://aim.koca.go.kr/eaipPub/Package/2026-11-12/html/eAIP/KR-AD-2.RKJB-en-GB.html
  RKJB: {
    icao:'RKJB', country:'KR', sourceId:'302303', strip:'302304',
    ends:'01/19', previous:[34.978824615478516,126.3829116821289,35.004005432128906,126.38270568847656,2799.893,'CONCRETE'],
    a:{lat:34.978788889,lon:126.382902778}, b:{lat:35.007272222,lon:126.382702778},
    lengthM:3160, widthM:45, surface:'ASPHALT/CONCRETE', source:'AIP Korea RKJB AD 2.12/13, 12 NOV 2026',
  },
};

// A measured width may already be present while the chart omits its
// material. Patch only this end pair, even on a multi-runway airfield.
// Keep the existing metre values (round-tripped through whole feet).
const pavements = {
  // Indonesian DGCA, WICA 14/32, verified 3000 x 60 m, hot-mix asphalt.
  // https://hubud.kemenhub.go.id/bandara/460
  WICA: {
    country:'ID', type:'medium_airport', sourceId:'333068', strip:'509431', ends:'14/32',
    previous:[-6.636989,108.15683,-6.657753,108.174294,3000.146,60.046],
    surface:'ASPHALT', source:'Indonesia DGCA, Kertajati runway facilities, checked 29 DEC 2026',
  },
  // AIP China ZGDY AD 2.12, 15 JUN 2022, CONC 2600 x 45 m.
  // https://www.scribd.com/document/652975977/ZGDY
  // https://www.universalweather.com/airports/ZGDY-DYG-HEHUA-AIRPORT-ZHANGJIAJIE-HUNAN-CHINA/
  ZGDY: {
    country:'CN', type:'large_airport', sourceId:'30958', strip:'348941', ends:'08/26',
    previous:[29.100069,110.430656,29.105837,110.45652,2599.944,45.11],
    surface:'CONCRETE', source:'AIP China ZGDY AD 2.12, EFF 15 JUN 2022',
  },
  // AIP China ZHCC AD 2.12, 01 OCT 2025. 12L/30R is concrete.
  // 12R/30L is separately surveyed asphalt and must remain unchanged.
  // https://yinlei.org/x-plane10/doc/ZHCC.pdf#page=12
  ZHCC: {
    country:'CN', type:'large_airport', sourceId:'27199', strip:'347965', ends:'12L/30R',
    previous:[34.53950119018555,113.84100341796875,34.527198791503906,113.87699890136719,3599.993,60.046],
    surface:'CONCRETE', source:'AIP China ZHCC AD 2.12, EFF 01 OCT 2025',
  },
};

function completePavement(field, chart) {
  if (field.sourceId!==chart.sourceId || field.icao!==field.id || field.country!==chart.country ||
      field.type!==chart.type) return field;
  const r=field.runways.find(s=>s.id===chart.strip);
  if (!r || r.aIdent+'/'+r.bIdent!==chart.ends || r.geometry!=='precise' ||
      r.estimatedEnd || r.lengthSource!=='reported' || r.surface!==null) return field;
  const original=[r.a?.lat,r.a?.lon,r.b?.lat,r.b?.lon,r.lengthM,r.widthM];
  if (!chart.previous.every((v,i)=>original[i]===v)) return field;
  const {surface,source}=chart;
  return {...field,runways:field.runways.map(s=>s===r ? {...s,surface,surfaceSource:source} : s),
    provenance:{source,catalog:field.provenance}};
}

export function completeRunway(field, version) {
  if (version !== revision) return field;
  if (Object.hasOwn(pavements,field.id)) return completePavement(field,pavements[field.id]);
  if (!Object.hasOwn(charts,field.id)) return field;
  const chart=charts[field.id];
  if (field.sourceId!==chart.sourceId || field.icao!==chart.icao || field.country!==chart.country ||
      field.type!=='large_airport' || field.runways.length!==1) return field;
  const [r]=field.runways;
  if (r.id!==chart.strip || r.aIdent+'/'+r.bIdent!==chart.ends || r.geometry!=='precise' ||
      r.estimatedEnd || r.lengthSource!=='reported' || r.widthM!==null) return field;
  const original=[r.a?.lat,r.a?.lon,r.b?.lat,r.b?.lon,r.lengthM,r.surface];
  if (!chart.previous.every((v,i)=>original[i]===v)) return field;
  const {lengthM,widthM,surface,source,a,b}=chart;
  const strip={...r,a:{...r.a,...a},b:{...r.b,...b},lengthM,widthM,surface,source,widthSource:source};
  return {...field,runways:[strip],provenance:{source,catalog:field.provenance}};
}
