// Display-team liveries in the public asset pack (tools/assets/pack_public.mjs).
//
// The owner publishes two real display-team liveries with the game and in the pack (decision 2026-12-09): SoloTürk on
// the F-16C and Türk Yıldızları on the NF-5A. They are built from blender/aircraft/<id>/liveries/<name>.py (git) and
// are NOT under CC BY-NC 4.0: ASSETS-LICENSE.md, "Display-team liveries". Every other livery package or index entry
// (local brand files, blender/common/brand.py) stays out of the pack, and the trademark scan still applies to them.
//
// Paths are relative to assets/ (posix), e.g. 'aircraft/f16/f16_livery_soloturk.phone.glb'.

/** aircraft id -> livery ids that go into the pack. */
export const PUBLIC_LIVERIES = Object.freeze({ f16: Object.freeze(['soloturk']), nf5: Object.freeze(['turkishstars']) });

const PACKAGE = /^aircraft\/([^/]+)\/([^/]+)_livery_([^/.]+)(\.phone)?\.glb$/;
const INDEX = /^aircraft\/([^/]+)\/liveries\.json$/;

const allowed = (aircraft, id) => Object.prototype.hasOwnProperty.call(PUBLIC_LIVERIES, aircraft) && PUBLIC_LIVERIES[aircraft].includes(id);

/** The published display livery a file belongs to: { aircraft, id } for a package GLB (or its phone copy), { aircraft }
 *  for a livery index of an aircraft that has published liveries; null otherwise. */
export function publicLiveryOf(rel) {
  const m = PACKAGE.exec(rel);
  if (m) return m[1] === m[2] && allowed(m[1], m[3]) ? { aircraft: m[1], id: m[3] } : null;
  const i = INDEX.exec(rel);
  return i && Object.prototype.hasOwnProperty.call(PUBLIC_LIVERIES, i[1]) ? { aircraft: i[1] } : null;
}

/** True for a livery file that stays out of the pack: any livery package or index that is not a published one. */
export function withheldLivery(rel) {
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  const isLivery = /_livery_[^/]*\.glb$/i.test(name) || /^liveries\.json$/i.test(name);
  return isLivery && !publicLiveryOf(rel);
}

/** A livery index (parsed liveries.json of `aircraft`) reduced to its published entries. */
export function publicLiveryIndex(aircraft, index) {
  const out = {};
  for (const [id, e] of Object.entries(index || {})) if (allowed(aircraft, id)) out[id] = e;
  return out;
}

// Names a published display livery carries by design (menu name, lettering): the Turkish Air Force and the team names.
// Allowed in those files only; every other trademark pattern of the scan still applies to them.
const DISPLAY_TERMS = [/turkish/i, /t[üu]rk hava/i, /solo.?t[üu]rk/i, /y[ıi]ld[ıi]zlar/i];
const DISPLAY_BYTES = new Set(['Turkish', 'TURKISH']);

/** Whether the trademark scan may let `pattern` (a BRAND_TERMS regex, or a raw-byte word) through in file `rel`
 *  (pack path, 'assets/...'). */
export function scanAllows(rel, pattern) {
  if (!rel.startsWith('assets/') || !publicLiveryOf(rel.slice(7))) return false;
  return allowsTerm(pattern);
}

const allowsTerm = (pattern) => {
  if (typeof pattern === 'string') return DISPLAY_BYTES.has(pattern);
  return DISPLAY_TERMS.some((re) => re.source === pattern.source);
};

/** Text of a file the scan checks with the published livery package paths cut out: assets/phone-variants.json names
 *  them (the team names are in their file names), nothing else may carry a team name. */
export function withoutPublicLiveryPaths(text) {
  return text.replace(/(?:assets\/)?aircraft\/[^/"\s]+\/[^/"\s]+_livery_[^/".\s]+(?:\.phone)?\.glb/g, (m) => (publicLiveryOf(m.replace(/^assets\//, '')) ? '' : m));
}


// The air force / team names are allowed in the published livery files, an airline's full name is not.
const AIRLINE_TERMS = [/airlines?/i, /hava yollar/i, /cargo/i];

/** Extra patterns the scan checks in file `rel` (pack path): the airline names for the published livery files. */
export function extraScanTerms(rel) {
  return rel.startsWith('assets/') && publicLiveryOf(rel.slice(7)) ? AIRLINE_TERMS : [];
}
