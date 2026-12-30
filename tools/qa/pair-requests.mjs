// Each map archive contains many independent slices. A good response for
// a neighbour must not hide an outstanding failure, even with the same URL.
// Only ask Playwright for a size after a range finishes without a reliable length or would clear a failure.

function validSize(value) {
  return Number.isSafeInteger(value) && value>=0;
}

function sizeIssue(status,expected,length) {
  if(!validSize(length))return 'Body size unavailable';
  if(status===206 && length!==expected)return 'Incomplete range';
  if(status===200 && length<expected)return 'Incomplete archive';
}

// Chromium transfer counters can include HTTP chunk framing. Ask only
// for uncertain bodies and actual retries, after the response finishes.
async function measure(response) {
  try {
    return (await response.body()).byteLength;
  } catch {
    // A discarded body cannot prove success. Keep Playwright errors (URLs) out of the report.
    return undefined;
  }
}

export function trackPairRequests(page, report, onIssue) {
  const failed=new Map(), inflight=new WeakMap(), pending=new Map(), unresolved=new Set();
  const history=report.responses??={}, events=report.requestEvents??=[];
  // Only a request started after a failure can resolve it. A previous
  // response may deliver *both* its headers and its body much later.
  let generation=0;
  page.on('request',request=>{
    const row=describe(request);
    inflight.set(request,{row,started:generation});
    pending.set(row.key,(pending.get(row.key)||0)+1);
    update(row.key);
  });
  function describe(request) {
    const path=new URL(request.url()).pathname;
    const method=request.method();
    const range=(request.headers().range || '').replace(/\s/g,'').toLowerCase();
    return {path,range,key:(method==='GET'?'':method+' ')+path+(range?' '+range:'')};
  }
  function update(key) {
    if(failed.has(key) || pending.has(key))unresolved.add(key);
    else unresolved.delete(key);
  }
  function finish(request,entry=inflight.get(request)) {
    if(!entry || !inflight.delete(request))return;
    const key=entry.row.key, left=pending.get(key)-1;
    if(left)pending.set(key,left);
    else pending.delete(key);
    update(key);
    return true;
  }
  function note(row,status,done=false) {
    (history[row.key]??=[]).push(status);
    if(done)failed.delete(row.key);
    else failed.set(row.key,++generation);
    update(row.key);
    const event={time:Date.now(),path:row.path,range:row.range,status,resolved:done};
    events.push(event);
    onIssue?.(event);
  }
  page.on('response',response=>{
    const request=response.request(), status=response.status();
    const entry=inflight.get(request);
    if(!entry)return;
    const {row}=entry;
    if(status>=400)return note(row,status);
    if(status!==304 && (status<200 || status>=300))return;
    const slice=/^bytes=(\d+)-(\d+)$/.exec(row.range);
    let check;
    if(slice) {
      if(status!==206 && status!==200)return note(row,status);
      const h=response.headers();
      const lo=Number(slice[1]),hi=Number(slice[2]);
      if(status===206 && !h['content-range']?.startsWith('bytes '+lo+'-'+hi+'/'))return note(row,'Invalid Content-Range');
      const expected=status===206 ? hi-lo+1 : hi+1;
      const encoding=h['content-encoding']?.trim().toLowerCase();
      const encoded=encoding && encoding!=='identity';
      const length=Number(h['content-length']);
      // Chromium synthesizes Content-Length from Content-Range even when
      // fewer bytes arrived. A chunked transfer has no usable length.
      const known=!h['transfer-encoding'] && !encoded && validSize(length) && /^\s*\d+\s*$/.test(h['content-length']);
      if(known) {
        const issue=sizeIssue(status,expected,length);
        if(issue)return note(row,issue);
      }
      if(request.method()==='GET')check={response,expected,known};
    }
    // Headers can be followed by a cancelled or truncated body.
    entry.status=status;
    entry.check=check;
  });
  function complete(request,entry,issue) {
    if(!finish(request,entry))return;
    if(issue)note(entry.row,issue);
    else {
      const failure=failed.get(entry.row.key);
      if(failure && entry.started>=failure)note(entry.row,entry.status,true);
    }
  }
  page.on('requestfinished',request=>{
    const entry=inflight.get(request);
    if(!entry)return;
    // Redirects and invalid responses do not establish a recovery.
    if(entry.status===undefined)return finish(request,entry);
    // A failure can race with another copy already downloading. Validate
    // that copy at completion, without decoding normal first-time ranges.
    if(!entry.check || (entry.check.known && !failed.has(entry.row.key)))return complete(request,entry);
    // Keep this copy pending until measurement settles, even across a retry.
    const {check,status}=entry;
    measure(check.response).then(length=>complete(request,entry,sizeIssue(status,check.expected,length)));
  });
  page.on('requestfailed',request=>{
    finish(request);
    const code=request.failure()?.errorText || 'requestfailed';
    if(!/ERR_ABORTED|cancelled|canceled/i.test(code))note(describe(request),code);
  });
  return unresolved;
}
