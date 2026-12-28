import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {DataUtils} from 'three';
import {decodeHeights} from '../src/maps/world/survey-heights.js';

const n=1200**2, delta=new Uint8Array(n*2), table=new Int16Array(n);
const values=[-900,0,1,2,8,13,1023,2048,3333,14222,17800];
for(let i=0;i<n;i++) {
  const q=table[i]=values[((i%1200)>>5)+Math.floor(i/9600) < 4 ? 1 : (i*17+Math.floor(i/1200))%values.length];
  const d=(q-(i%1200?table[i-1]:0)-(i>=1200?table[i-1200]:0)+(i>=1200 && i%1200?table[i-1201]:0))<<16>>16;
  const word=(d<<1)^(d>>15);
  delta[i]=word;delta[i+n]=word>>>8;
}
const encoded=gzipSync(delta);
const height=new Uint16Array(await decodeHeights(encoded));
for(let i=0;i<n;i++){
  const q=table[i]/2, h=DataUtils.fromHalfFloat(height[i]);
  const tolerance=Math.max(.0, Math.abs(q)>8192 ? 4 : Math.abs(q)>4096 ? 2 : Math.abs(q)>2048 ? 1 : Math.abs(q)>1024 ? .5 : 0);
  if(Math.abs(q-h)>tolerance)assert.fail('bad elevation at '+i+' wanted '+q+' got '+h);
}
await assert.rejects(decodeHeights(gzipSync(new Uint8Array(30))));
await assert.rejects(decodeHeights(gzipSync(new Uint8Array(n*2+1))));
const bogus=new Uint8Array(n*2);
bogus[n]=145;
await assert.rejects(decodeHeights(gzipSync(bogus)),/range/);
console.log('PASS 1,440,000 signed DEM samples, wrap, half-float precision, byte bounds');
