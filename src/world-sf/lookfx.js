// Switches of the day look (docs/visual/world.md). Every part can be turned off from the URL, so a part can be compared or
// rolled back without a build; same syntax as ?nightfx= (night.js):
//   ?lookfx=0             all parts off: the picture of commit b90817d (WebGL; the node path had no day look then; San Francisco's fog bank: &fogbank=1)
//   ?lookfx=-far,-water   everything except the named parts
//   ?lookfx=grade         only the named parts
export const LOOK_PARTS = ['grade', 'far', 'water', 'ground', 'snow', 'ships'];

export function parseSwitches(search, key, parts) {
  const raw = (new URLSearchParams(search).get(key) || '').trim();
  const items = raw.split(',').map((s) => s.trim()).filter(Boolean), only = items.filter((s) => !s.startsWith('-'));
  const off = raw === '0' || raw === 'off';
  return Object.fromEntries(parts.map((k) => [k, !off && (!only.length || only.includes(k)) && !items.includes('-' + k)]));
}

/** The page's switches (read once). */
export const LOOKFX = parseSwitches(typeof location !== 'undefined' ? location.search : '', 'lookfx', LOOK_PARTS);
