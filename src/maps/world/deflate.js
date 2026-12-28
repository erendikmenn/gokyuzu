// Bound untrusted output during inflation, before allocating the result.
export async function inflateLimited(bytes, limit, exact=false) {
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader=stream.getReader();
  let total=0;
  const blocks=[];
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    total+=value.byteLength;
    if (total>limit) {
      await reader.cancel();
      throw Error('Oversize geographic data');
    }
    blocks.push(value);
  }
  if (!total || (exact && total!==limit)) throw Error('Short geographic data');
  const result=new Uint8Array(total);
  let start=0;
  for(const block of blocks) { result.set(block,start); start+=block.byteLength; }
  return result.buffer;
}
