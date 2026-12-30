// Gate surroundings and the opening camera share the live survey queue.
// Never wait for the destination or the complete city window. The original
// airborne relief budget remains the upper bound, even on a slow connection.
import {coverPlan} from './cover.js';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function openingSurvey(position,fields,point,stats,tick,level,closed,
    {prepare,now=()=>performance.now(),wait=delay,has=globalThis.irtifaHasAsset,
     live=globalThis.irtifaWorldLive&&globalThis.navigator?.onLine!==false}={}) {
  const air=!!position.airborne;
  const stand=!air && fields.find(f=>f.gate &&
    Math.hypot(f.gate.x-position.x,f.gate.z-position.z)<2);
  if(!stand&&!air)return;
  // A pending resume only needs enough relief to validate the saved
  // altitude. Do not wait for buildings, or weaken the aircraft checks.
  const resuming=air && Number.isFinite(position.resumeUntil);
  const visible=!resuming && (position.y??0)-(stats.meanHeight||0)<4750;
  const local=visible && coverPlan(point,3).filter(c=>live||has?.('osm/'+c.key));
  const target=local && Math.min(5,local.length);
  // A packed skyline confirms surveyed buildings in this neighbourhood.
  // Start the same atlas in parallel with their vector tiles, and avoid
  // an extra transfer over open water or when an offline area is empty.
  if(target&&local.some(t=>has?.('skyline52/'+(t.x>>3)+'-'+(t.y>>3))))prepare?.();
  if(stand&&(!target||!stand.needsTiles||stand.surveyReady))return;
  const start=now(),coverEnd=start+460;
  const limit=resuming?position.resumeUntil:air?start+(position.final?4200:1600):coverEnd;
  do {
    if(closed())return;
    tick();
    const time=now();
    const mapped=!target||time>=coverEnd||(stand?stand.surveyReady:stats.cover&&stats.coverTiles>=target);
    if(mapped&&(!air||level()>=(resuming?0:1)))return;
    if(time>=limit)return;
    await wait(Math.min(20,limit-time));
  } while(now()<limit);
}
