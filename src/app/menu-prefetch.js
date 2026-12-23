// The menu is read for some seconds, during which the line does nothing. On a desktop with a measured slow line the files
// that every flight on this map starts with (small depth map and facade atlas, tree index, packs: 1.4 to 1.9 MB, whatever
// aircraft and place are chosen) come then, at low priority and after the menu's own pictures; the start finds them in the
// browser's cache. Not on a fast line (the start takes a second or two there), a phone or tablet (mobile data), or with
// the browser's data saver on.
import { assetUrl } from '../core/assets.js';

/** The files, by packs.json entry as terrain.js and city.js choose them on a slow line (tests/menu-prefetch.test.mjs). */
export function startFiles(assets, packs) {
  const t = packs.terrain || {}, c = packs.city || {}, depth = (t.depthWebp && t.depthWebp.small) || t.waterDepthSmall;
  return [
    assets + 'terrain/index.bin', assets + 'terrain/waves_lo.png', assets + 'city/index.json',
    depth && assets + depth, packs.prewarm && assets + packs.prewarm,
    ...(c.atlasSmall ? ['atlas.json', 'atlas_albedo.webp', 'atlas_nrm.webp', 'atlas_mat.webp'].map((f) => assets + c.atlasSmall + f) : []),
  ].filter(Boolean);
}

/** @returns {() => void} stops what has not begun and drops what is under way (another map was chosen). */
export function prefetchStart(map, { delay = 1500 } = {}) {
  const stop = new AbortController(), { signal } = stop;
  const get = async (path, as) => { const r = await fetch(assetUrl(path), { priority: 'low', signal }); return r.ok ? r[as]() : null; };
  (async () => {
    await new Promise((r) => setTimeout(r, delay));
    if (signal.aborted) return;
    const packs = await get(map.assets + 'packs.json', 'json');
    if (!packs) return;
    const files = startFiles(map.assets, packs);
    // (two at a time: the menu's pictures and a click's downloads get the line first)
    await Promise.all([0, 1].map(async () => { while (files.length && !signal.aborted) await get(files.shift(), 'arrayBuffer').catch(() => {}); }));
  })().catch(() => { /* only a head start: the flight's own requests report and repeat */ });
  return () => stop.abort();
}
