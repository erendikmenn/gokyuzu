// Night look switches (docs/visual/gece.md). Every part of the night look can be turned off from the URL, so a part can
// be rolled back or compared without a build:
//   ?nightfx=0            all parts off: the night of commit a079b0f (sun at −10°, moon light, window / lamp switches)
//   ?nightfx=-sky,-water  everything except the named parts
//   ?nightfx=sky,city     only the named parts
// Day pages never read these (every part runs only when the environment's night factor is > 0).
export const NIGHT_PARTS = ['moon', 'tone', 'sky', 'city', 'ground', 'water', 'apt', 'bridge', 'cockpit', 'air', 'streets'];

export function parseNightFx(search) {
  const raw = (new URLSearchParams(search).get('nightfx') || '').trim();
  const on = Object.fromEntries(NIGHT_PARTS.map((k) => [k, true]));
  if (raw === '') return on;
  if (raw === '0' || raw === 'off') { for (const k of NIGHT_PARTS) on[k] = false; return on; }
  const items = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const only = items.filter((s) => !s.startsWith('-'));
  if (only.length) for (const k of NIGHT_PARTS) on[k] = only.includes(k);
  for (const s of items) if (s.startsWith('-')) on[s.slice(1)] = false;
  return on;
}

/** The page's switches (read once). */
export const NIGHTFX = parseNightFx(typeof location !== 'undefined' ? location.search : '');
