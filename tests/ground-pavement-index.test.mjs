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

// Both pavement batches occur in native airport assets. Their actual
// outer edge can differ from the centreline projection by centimetres.
// Neither a shoulder nor a blast pad is a taxi or runway surface.
const strip=(name,offset)=>({name,geometry:{attributes:{position:{array:[
  offset,0,0, offset+10,0,0, offset,0,20, offset+10,0,20
]}},index:{array:[0,1,2,2,1,3]}}});
const strips={meta:{origin:[x,z]},ground:{children:[
  strip('apt-runway',0),strip('apt-runway2',10.01),strip('apt-shoulder',20.01),strip('apt-blast',30.01),
  ...Array.from({length:17},(_,i)=>strip('apt-runway',50+i*11))
]}};
for (const indexed of [false,true]) {
  const p=dx=>({x:x+dx,z:z+10});
  const gate=pavement(strips,{x,z},300,{indexed});
  const check=pavement(strips,{x,z},300,{indexed,includeRunway:true});
  for (const dx of [1,9.999,10.011,20]) {
    assert.equal(gate(p(dx)),false,'runway treated as apron at '+dx);
    assert.ok(check(p(dx)),'missing native runway at '+dx);
  }
  for (const dx of [-.003,10.005,20.014,25,35]) {
    assert.equal(check(p(dx)),false,'accepted an unpaved gap, shoulder or blast pad at '+dx);
  }
}
console.log('PASS native runway meshes only in wheel checks, no shoulder or gap expansion');
