// Dense airport meshes must use the same wheel-test predicate with or
// without a spatial index, even at cell boundaries and a large origin.
import assert from 'node:assert/strict';
import { pavement } from '../src/ground/guidance.js';
const x=-456712.54, z=841355.849;
const pos=[], ix=[];
for (let i=-4;i<=4;i++) for(let k=-4;k<=4;k++) {
  const a=i*48, b=k*48, n=pos.length/3;
  pos.push(a,0,b,a+36,0,b,a+5,0,b+39);
  ix.push(n,n+1,n+2);
}
const apt={meta:{origin:[x,z]},ground:{children:[{name:'apt-apron',geometry:{
  attributes:{position:{array:pos}},index:{array:ix}}}]}};
const reference=pavement(apt,{x,z},520);
const indexed=pavement(apt,{x,z},520,{indexed:true});
for (let i=-220;i<=220;i+=2) for (let k=-225;k<=225;k+=3) {
  for(const delta of [0,.000001,-.000001]) {
    const p={x:x+i+delta,z:z+k-delta};
    assert.equal(indexed(p),reference(p),'wheel '+i+','+k+' ± '+delta);
  }
}
console.log('PASS indexed apron matches continuous mesh at',221*151*3,'wheel samples');
