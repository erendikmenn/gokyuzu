import {inflateLimited} from './deflate.js';

// tools/geo/world/survey_index.py. Three high bits identify the type. Store
// only the code and a reference into a dictionary of immutable range files.
const limits=[[16384,16384],[360,180],[1440,720],[7200,3600],[18000,9000],[360,180],[2048,2048]];
const layers=['osm','s2/1','s2/4','s2/20','s2/50','h52','skyline52'];
const maxRows=500000,maxFiles=32768,maxPage=24*1024**2;
const invalid=()=>{ throw Error('Invalid World survey index'); };
const hex=n=>n.toString(16).padStart(2,'0');
const idOf=key=>{
  const m=/^(osm|h52|skyline52)\/(0|[1-9]\d{0,4})-(0|[1-9]\d{0,4})$/.exec(key) ||
    /^(s2\/(?:1|4|20|50))\/(0|[1-9]\d{0,4})\/(0|[1-9]\d{0,4})\.webp$/.exec(key);
  if (!m) return -1;
  const k=layers.indexOf(m[1]),x=+m[2],y=+m[3];
  if (x>=limits[k][0] || y>=limits[k][1]) return -1;
  return (k<<29 | x<<14 | y)>>>0;
};

export async function readSurveys(data) {
  if (!data?.byteLength || data.byteLength>maxPage) invalid();
  const block=await inflateLimited(data,12+maxRows*16+maxFiles*12);
  if(block.byteLength<12) invalid();
  const dv=new DataView(block);
  const n=dv.getUint32(4,true),m=dv.getUint32(8,true);
  if(dv.getUint32(0)!==0x49575332 || !n || n>maxRows || !m || m>maxFiles ||
      block.byteLength!==12+m*12+n*16) invalid();
  const hashes=[];
  for(let i=0;i<m;i++){
    let h='';
    for(let j=0;j<12;j++) h+=hex(dv.getUint8(12+12*i+j));
    if (i && h<=hashes[i-1]) invalid();
    hashes.push(h);
  }
  const start=12+12*m;
  const cols=new Uint32Array(block,start);
  if(new Uint8Array(new Uint32Array([1]).buffer)[0]!==1){
    for(let i=0;i<cols.length;i++) cols[i]=dv.getUint32(start+i*4,true);
  }
  let key=0;
  for(let i=0;i<n;i++){
    const delta=cols[i];
    key+=delta;
    const t=key>>>29, x=(key>>>14)&32767, y=key&16383;
    if ((i && !delta) || key>0xffffffff || !limits[t] || x>=limits[t][0] || y>=limits[t][1] ||
        cols[n+i]>=m || !cols[n*3+i] || cols[n*2+i]+cols[n*3+i]>maxPage) invalid();
    cols[i]=key;
  }
  function ordinal(id) {
    const wanted=idOf(id);
    if(wanted<0)return -1;
    let lo=0,hi=n-1;
    while(lo<=hi) {
      const mid=(lo+hi)>>>1,cmp=cols[mid]-wanted;
      if(!cmp)return mid;
      if(cmp<0)lo=mid+1;else hi=mid-1;
    }
    return -1;
  }
  return {
    count:n,has:id=>ordinal(id)>=0,
    range(id) {
      const i=ordinal(id);
      return i<0 ? null : [hashes[cols[n+i]],cols[2*n+i],cols[3*n+i]];
    },
  };
}
