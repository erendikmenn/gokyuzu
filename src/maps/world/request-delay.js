// Wait only while a caller still needs a map request. Clearing the last
// directory reader must release the same timer as a cancelled byte range.
export function requestDelay(ms,signal){
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      signal?.removeEventListener('abort',cancel);
      resolve();
    },Math.ceil(ms));
    function cancel(){clearTimeout(timer);reject(signal.reason);}
    signal?.addEventListener('abort',cancel,{once:true});
  });
}

// Translate one server wall-clock deadline into a bounded monotonic delay.
// Reject decimals and signed values before Date.parse can treat them as dates.
export function retryAfter(response){
  const value=response.headers.get('Retry-After')?.trim();
  if(!value)return 0;
  const ms=/^\d+$/.test(value)?Number(value)*1000:
    /^[A-Za-z]{3,9}[, ]/.test(value)?Date.parse(value)-Date.now():0;
  return ms>0?Math.min(ms,86400000):0;
}
