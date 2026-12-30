import {inflateLimited} from './deflate.js';

const side=1200, count=side*side;
let lookup;
// Half-metre integer heights. A small table keeps the worker independent
// of Three and avoids over a million per-sample floating point conversions.
function halfMetres() {
  const t=new Uint16Array(65536);
  for (let q=-900;q<=17800;q++) {
    const abs=Math.abs(q);
    if(!abs)continue;
    const e=31-Math.clz32(abs);
    const x=abs*1024/2**e, i=Math.floor(x);
    const rounded=x-i===.5 ? i+(i&1) : Math.round(x);
    t[q&65535]=(q<0 ? 0x8000 : 0)+(13+e)*1024+rounded;
  }
  return t;
}

export async function decodeHeights(compressed) {
  const delta=new Uint8Array(await inflateLimited(compressed,count*2,true));
  const pixels=new Uint16Array(count), previous=new Int16Array(side);
  const table=lookup??=halfMetres();
  for(let y=0,i=0;y<side;y++){
    let across=0;
    for(let x=0;x<side;x++,i++) {
      const d=delta[i] | delta[i+count]<<8;
      across+=(d>>>1)^-(d&1);
      const height=(previous[x]+across)&65535;
      if (height>17800 && height<65536-900) throw Error('Elevation out of range');
      previous[x]=height;
      pixels[i]=table[height];
    }
  }
  return pixels.buffer;
}
