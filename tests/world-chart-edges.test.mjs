import assert from 'node:assert/strict';
import { screenEdges } from '../src/ui/chart-pages.js';

const fixed=screenEdges({a:1,b:0,c:0,d:1,e:0,f:0},1000,630);
assert.equal(fixed(15,-400,-450,1900,1300,43),0);
assert.equal(fixed(15,-300,-12,414,400,24),14);
assert.equal(fixed(15,1004,-12,414,400,24),-1);
assert.equal(fixed(15,-10,1,1010,628,24),15);
assert.equal(fixed(0,-400,10,600,600,24),0);

let checked=0;
for(const angle of [0,.112,.7,1.2,Math.PI/2,2.45,3.8,5.1]){
  for(const ratio of [1,1.25,2]){
    const a=ratio*Math.cos(angle),b=ratio*Math.sin(angle),c=-b,d=a,e=512,f=338;
    const visible=screenEdges({a,b,c,d,e,f},1024,676);
    for(let x=-900;x<=900;x+=97)for(let y=-900;y<=900;y+=89){
      for(const [w,h] of [[512,512],[181,302],[1611,2400]]){
        const mask=visible(15,x,y,w,h,24);
        for(let i=0;i<=10;i++)for(const depth of [0,12,24]){
          for(const [bit,u,v] of [[1,x+depth,y+h*i/10],[2,x+w-depth,y+h*i/10],
                                   [4,x+w*i/10,y+depth],[8,x+w*i/10,y+h-depth]]){
            const left=a*u+c*v+e,top=b*u+d*v+f;
            if(left<0||left>1024||top<0||top>676)continue;
            assert(mask>=0 && (mask&bit),'a visible edge must never be omitted');
            checked++;
          }
        }
      }
    }
  }
}
assert(checked>10000);
console.log('PASS retained',checked,'visible chart-edge samples under rotation and device scaling');
