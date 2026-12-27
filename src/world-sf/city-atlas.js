// ?map=tr&cityExp=atlas. Spend the extra geometry close to the camera. In particular, leave the
// 8 / 26 km rings, speed scaling, concurrent downloads and per-frame upload budgets alone.
import { createRoads } from './city-atlas-roads.js';

function detailAllowed(q) {
  const medium = q?.id === 'medium';
  return q && ['medium', 'high', 'ultra'].includes(q.id) && !['phone', 'tablet', 'software', 'entry'].includes(q.deviceClass)
    && q.cityLodScale >= (medium ? 0.75 : 1) && q.treeDensity >= (medium ? 0.6 : 1);
}

export function atlasPolicy(opt) {
  const { r0, r1 } = opt;
  return (q) => {
    opt.r0 = r0;
    opt.r1 = r1;
    // Also honour a live step down (lighterScene reduces both distances and tree density).
    const medium = q?.id === 'medium';
    if (!detailAllowed(q)) return q;
    // L0 holds the roof profiles, façade bands and the detailed bridges. L2 already merges blocks.
    opt.r0 = Math.min(r0 * 1.45, 1800 / q.cityLodScale);
    opt.r1 = Math.min(r1 * 1.2, 4600 / q.cityLodScale);
    // Medium already has the short shadow cascade. Let nearby buildings cast into it. Use the
    // same tree files (density > 0.5), with a larger sample. No change to the shared preset.
    return { ...q, cityShadows: medium ? !!q.shadows : q.cityShadows,
      treeDensity: medium ? 0.9 : q.treeDensity, treeDistance: Math.min(1.3, q.treeDistance * 1.2) };
  };
}

// Install only on this city's day view. Keep the original update on small devices and on a live downgrade.
export function attachDetails(ctx, city) {
  if (ctx.nightK || !ctx.terrain?.levelAt) return;
  const { update, setQuality } = city;
  function withRoads(dt, camera) {
    update.call(city, dt, camera);
    if (ctx.playable) city.roads.update(dt, camera);
  }
  function apply(q) {
    if (detailAllowed(q)) {
      city.roads ??= createRoads(ctx, city.object);
      city.update = withRoads;
    } else {
      city.roads?.clear();
      city.update = update;
    }
  }
  city.setQuality = q => { setQuality.call(city, q); apply(q); };
  apply(ctx.quality);
}
