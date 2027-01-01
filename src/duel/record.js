// Per-rival, local-only progress. Existing v1 scores have no honours field.
import { $t } from '../i18n/index.js';
export const HONOURS=[
  {name:$t('İlk zafer'),test:r=>r.winner==='you'},
  {name:$t('Seri'),test:r=>r.bestCombo>=3},
  {name:$t('Çevik'),test:r=>r.evades>0},
  {name:$t('Çifte kaçış'),test:r=>r.saves>=2},
  {name:$t('Kusursuz'),test:r=>r.winner==='you' && !r.rivalScore && (r.reason==='down' || r.reason==='points')}
];
const valid=v=>Number.isSafeInteger(v)&&v>=0?v:0;
export function readRecord(key) {
  let saved;
  try { saved=JSON.parse(window.localStorage.getItem(key)); } catch { /* local storage is optional */ }
  const played=valid(saved?.played),wins=Math.min(played,valid(saved?.wins)),best=valid(saved?.best);
  const honours=valid(saved?.honours) | (wins ? 1 : 0) | (best>=3 ? 2 : 0);
  return {played,wins,best,honours};
}

// Return only the awards from this match. No record is sent to a leaderboard.
export function finishRecord(record,result) {
  record.played++;
  if(result.winner==='you') record.wins++;
  record.best=Math.max(record.best,result.bestCombo);
  const awards=[];
  HONOURS.forEach(({name,test},index)=>{
    const flag=1<<index;
    if(!test(result)) return;
    awards.push({name,fresh:!(record.honours&flag)});
    record.honours|=flag;
  });
  return awards;
}
