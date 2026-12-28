// Attach the fleet to its own chart frame. Its motion and distance culling
// always use the corresponding camera, even on a transcontinental leg.
import { isNetworkError } from '../core/assets.js';
import { loadCode } from '../core/load-code.js';
import { LOOKFX } from './lookfx.js';
import { G3 } from './mapexp.js';

export function shipTraffic(ctx, parent) {
  if (!LOOKFX.ships || G3 || ctx.quality?.deviceClass === 'phone' ||
      !(ctx.daylight || ctx.nightK > 0)) return null;
  let delay = 2, stopped = false, fleet;
  async function start() {
    delay = Infinity;
    let next;
    try {
      const { createShips } = await loadCode(() => import('./ships.js'));
      if (stopped) return;
      next = createShips({ map: ctx.map, regional: !!ctx.regionView, quality: ctx.quality, nightK: ctx.renderer?.isWebGPURenderer ? 0 : ctx.nightK });
      if (!next) return;
      await ctx.precompile?.(next.object);
      if (stopped) return;
      if (ctx.quality) next.setQuality(ctx.quality);
      parent.add(next.object);
      fleet = next;
    } catch (e) {
      if (isNetworkError(e)) delay = 60;
      console.warn('[world] no ships', e && e.message);
    } finally {
      // An aircraft can leave the region while a shader is compiling.
      if (next && next !== fleet) next.dispose();
    }
  }
  return {
    update(dt, camera) {
      if (stopped) return;
      if (fleet) fleet.update(dt, camera);
      else if (ctx.playable && (delay -= dt) <= 0) start();
    },
    setQuality(q) { fleet?.setQuality(q); },
    dispose() {
      stopped = true;
      fleet?.dispose();
      fleet = null;
    },
  };
}
