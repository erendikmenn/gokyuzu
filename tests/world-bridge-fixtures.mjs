// Small real MVT streams, including buffered lines and multi-part ways.
import { PbfWriter } from 'pbf';

export const tile={x:8192,y:8192,z:14,lat:-.010986328,slot:0,size:768};
export const road={class:'primary',brunnel:'bridge',layer:1};
export const footway={class:'path',subclass:'footway',brunnel:'bridge',layer:1};

export function vectors(roads,other={},extent=4096) {
  const writer=new PbfWriter();
  for(const [name,items] of Object.entries({transportation:roads,...other})) {
    writer.writeMessage(3,(_,l)=>{
      l.writeVarintField(15,2);
      l.writeStringField(1,name);
      l.writeVarintField(5,extent);
      const keys=[...new Set(items.flatMap(([props])=>Object.keys(props)))];
      for(const key of keys)l.writeStringField(3,key);
      let id=0;
      for(const [props,points,type=2] of items) {
        const tags=[];
        for(const [k,v] of Object.entries(props)) {
          tags.push(keys.indexOf(k),id++);
          l.writeMessage(4,(_,a)=>typeof v==='number'?a.writeSVarintField(6,v):a.writeStringField(1,v));
        }
        l.writeMessage(2,(_,f)=>{
          f.writePackedVarint(2,tags);
          f.writeVarintField(3,type);
          const commands=[],zig=v=>(v<<1)^(v>>31);
          let x=0,y=0;
          for(const line of Array.isArray(points[0][0])?points:[points]) {
            for(let i=0;i<line.length;i++) {
              const [u,v]=line[i];
              if(!i)commands.push(9);
              if(i===1)commands.push(((line.length-1)<<3)|2);
              commands.push(zig(u-x),zig(v-y));
              x=u;y=v;
            }
            if(type===3)commands.push(15);
          }
          f.writePackedVarint(4,commands);
        });
      }
    });
  }
  return writer.finish();
}
