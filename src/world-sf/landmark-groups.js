// Landmark groups (?lm=, CONTRACTS-IST.md "Landmark groups"): which index_<g>.json files a map loads on top of its
// index.json, and how one group's entries are merged in. No three.js / DOM, so tests/landmark-groups.test.mjs runs in node.
//
// - LM_DEFAULT[map]: groups every load of that map gets without a flag. İstanbul: 'ty' (the mosque kit: semi-dome tympana
//   + exedra_fit variants sultanahmet_ty / suleymaniye_ty / yeni_cami_ty / camlica_camii_ty, each "replaces" its live id).
// - ?lm=old: fallback to the old models, i.e. none of the map's default groups (it wins over a default group named next to
//   it, ?lm=old,ty loads no 'ty'); other listed groups still load (?lm=old,a).
// - ?lm=ty is the same as no flag (kept so older links keep working); ?lm=a adds the A group next to the defaults.

export const LM_OLD = 'old';
export const LM_DEFAULT = Object.freeze({ ist: Object.freeze(['ty']) });

/** `params`: URLSearchParams; `mapId`: the active map's id (null → no default groups). → the group names to load, in order
 *  (defaults first, then the listed ones; names outside [a-z0-9_] dropped, no duplicates, never 'old'). */
export function landmarkGroups(params, mapId = null) {
  const listed = ((params && params.get('lm')) || '').split(',').map((g) => g.trim()).filter((g) => /^[a-z0-9_]+$/.test(g));
  const defaults = (mapId && Object.prototype.hasOwnProperty.call(LM_DEFAULT, mapId)) ? LM_DEFAULT[mapId] : [];
  const old = listed.includes(LM_OLD);
  const out = [];
  for (const g of old ? listed : [...defaults, ...listed]) {
    if (g === LM_OLD || (old && defaults.includes(g)) || out.includes(g)) continue;
    out.push(g);
  }
  return out;
}

/** Merge one group's index (`extra`, an index_<g>.json) into `index` (in place). Ids already in index win (that group
 *  entry is skipped); only the entries actually added may replace a live landmark ("replaces": "<id>"), so a skipped
 *  entry never deletes a live model without its substitute. → { added: [ids], removed: [ids] }. */
export function mergeLandmarkGroup(index, extra) {
  const live = index.landmarks || [];
  const have = new Set(live.map((d) => d.id));
  const add = ((extra && extra.landmarks) || []).filter((d) => d && d.id && !have.has(d.id));
  const repl = new Set(add.map((d) => d.replaces).filter(Boolean));
  const removed = [];
  const kept = repl.size ? live.filter((d) => {
    if (!repl.has(d.id)) return true;
    removed.push(d.id);
    return false;
  }) : live;
  index.landmarks = kept.concat(add);
  return { added: add.map((d) => d.id), removed };
}
