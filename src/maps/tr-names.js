// What the Türkiye map calls the ground: chart labels and the readout "over …" anywhere in the country, Cyprus and across
// the borders. Data: tr-places.js (tools/geo/tr/names.py). Local names of the hand-made cities come from tr.js.
import { grid, land, landNames, labels as survey, regions, steps, water, waterNames } from './tr-places.js';
import { $t, tr } from '../i18n/index.js';

const unpack = (runs) => {
  const out = new Uint8Array(grid.w * grid.h);
  for (let k = 0, o = 0; k < runs.length; k += 4) {
    const n = parseInt(runs.slice(k + 2, k + 4), 36);
    out.fill(parseInt(runs.slice(k, k + 2), 36), o, o += n);
  }
  return out;
};
let cells = null;
function at(x, z) {
  cells ||= { land: unpack(land), water: unpack(water) };
  const i = Math.max(0, Math.min(grid.w - 1, Math.round((x - grid.x) / grid.cell))), j = Math.max(0, Math.min(grid.h - 1, Math.round((z - grid.z) / grid.cell)));
  return j * grid.w + i;
}

/** { t, x, z, k: 'hub' | 'city' | 'peak' | 'water', min: px a metre from which it shows, major } */
export const places = survey.map(([k, t, x, z, step]) => ({ t, x, z, k, min: steps[step], major: step < 3 }));
const REACH = { hub: 14000, city: 9000, peak: 5000 };

export function overName(x, z, wet, labels) {
  const cell = at(x, z);
  if (wet) return $t`${tr(waterNames[cells.water[cell]])} üzeri`;
  let best = 1, name = '';
  for (const l of labels) {
    const reach = l.reach || (REACH[l.k] || 0) * (l.major ? 1 : 0.7);
    const d = reach ? Math.hypot(l.x - x, l.z - z) / reach : 1;
    if (d < best) { best = d; name = l.t; }
  }
  if (name) return $t`${tr(name.replace(/ [\d.]+ m$/, ''))} üzeri`;
  const p = landNames[cells.land[cell]];
  return regions[p] ? `${tr(p)}, ${tr(regions[p])}` : tr(p);
}

/** Is this ground across the border? (the neighbours of the table, on the grid's 2 km; for places inland: a sea cell has its nearest land) */
const HOME = landNames.indexOf('Adana');
export function abroad(x, z) { const cell = at(x, z), n = cells.land[cell]; return n > 0 && n < HOME; }

const FONT = 'px system-ui, sans-serif';
/** Chart labels: seas in blue italics, heights in sand, the large cities a size up. */
export function drawLabels(labels, X, Y, label, zoom, big) {
  const scale = 0.012 * zoom;
  for (const l of labels) {
    if (l.min && scale < l.min) continue;
    const hub = l.k === 'hub';
    if (l.k === 'water') label(tr(l.t), X(l.x), Y(l.z), '#90bdd9', `italic 600 ${big ? 11 : 9}${FONT}`);
    else if (l.k === 'peak') label(tr(l.t), X(l.x), Y(l.z), '#d3c6a4', `600 ${big ? 10.5 : 8.5}${FONT}`);
    else label(tr(l.t), X(l.x), Y(l.z), hub ? '#fafcff' : '#c3cedd', `700 ${hub ? big ? 14 : 10 : big ? 11 : 9}${FONT}`);
  }
}
