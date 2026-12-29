// Each map archive contains many independent slices. A good response for
// a neighbour must not hide an outstanding failure, even with the same URL.
// Observe Playwright events only. No routing, retries or response body reads.
export function trackPairRequests(page, report, onIssue) {
  const failed=new Set(), received=new WeakMap();
  const history=report.responses??={}, events=report.requestEvents??=[];
  function describe(request) {
    const path=new URL(request.url()).pathname;
    const method=request.method();
    const range=(request.headers().range || '').replace(/\s/g,'').toLowerCase();
    return {path,range,key:(method==='GET'?'':method+' ')+path+(range?' '+range:'')};
  }
  function note(row,status,done=false) {
    (history[row.key]??=[]).push(status);
    if(done)failed.delete(row.key);
    else failed.add(row.key);
    const event={time:Date.now(),path:row.path,range:row.range,status,resolved:done};
    events.push(event);
    onIssue?.(event);
  }
  page.on('response',response=>{
    const request=response.request(), status=response.status();
    const row=describe(request);
    if(status>=400)return note(row,status);
    if(status!==304 && (status<200 || status>=300))return;
    const slice=/^bytes=(\d+)-(\d+)$/.exec(row.range);
    if(slice) {
      const h=response.headers();
      const lo=Number(slice[1]),hi=Number(slice[2]);
      const length=Number(h['content-length']);
      if(status===206) {
        if(!h['content-range']?.startsWith('bytes '+lo+'-'+hi+'/'))return note(row,'Invalid Content-Range');
        if(!h['content-encoding'] && Number.isFinite(length) && length!==hi-lo+1)return note(row,'Incomplete range');
      } else if(status===200 && !h['content-encoding'] && length<=hi) {
        return note(row,'Incomplete archive');
      }
    }
    // Headers can be followed by a cancelled or truncated body.
    received.set(request,{row,status});
  });
  page.on('requestfinished',request=>{
    const ok=received.get(request);
    received.delete(request);
    if(ok && Object.hasOwn(history,ok.row.key))note(ok.row,ok.status,true);
  });
  page.on('requestfailed',request=>{
    received.delete(request);
    const code=request.failure()?.errorText || 'requestfailed';
    if(!/ERR_ABORTED|cancelled|canceled/i.test(code))note(describe(request),code);
  });
  return failed;
}
