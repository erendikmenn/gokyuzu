// Run the real cover worker in Node. Canvas paint is a no-op here, while
// gzip decoding, geometry, transfer lists and worker reuse are all real.
import { parentPort } from 'node:worker_threads';

globalThis.fetch=()=>{throw Error('Unexpected network read');};
globalThis.Path2D=class {moveTo(){} lineTo(){} closePath(){}};
globalThis.OffscreenCanvas=class {
  constructor(width,height) { this.width=width;this.height=height; }
  getContext() {
    return new Proxy({getImageData:()=>({data:new Uint8ClampedArray(this.width*this.height*4)})},
      {get:(o,k)=>o[k]??(()=>{})});
  }
};
globalThis.self={postMessage(packet,transfer) {
  const arrays=Object.values(packet.bridges||{});
  const transferred=arrays.length>0 && arrays.every(a=>transfer.includes(a.buffer));
  parentPort.postMessage({...packet,transferred},transfer);
  for(const a of arrays)if(a.byteLength)throw Error('Worker retained a bridge buffer');
}};
await import('../src/maps/world/cover-worker.js');
parentPort.on('message',data=>self.onmessage({data}));
