// The room server's address for a build (src/online/where.js), from the deploy settings: ROOMS_STAGING or ROOMS_PRODUCTION in
// ~/.config/gokyuzu/deploy.env. It is never in the repository. Left out: that build has no online rooms.
import { optional } from './config.mjs';

export function roomsFor(target) {
  const at = target === 'staging' || target === 'production' ? optional(`ROOMS_${target.toUpperCase()}`) : '';
  if (at && !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(at)) throw new Error(`ROOMS_${target.toUpperCase()}: an https address without a path is wanted`);
  return at;
}
