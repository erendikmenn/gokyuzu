import assert from 'node:assert/strict';
import * as T from 'three';
import { baggage } from '../src/ground/ramp-bags.js';
import { PITCH, slots, shelves } from '../src/ground/baggage-transfer.js';

// Check the drawn instances, including the stowed rollers and routing labels.
// A change in how a suitcase is turned must not alter its support normal.
function manifest(pitch,roll) {
  const scene=new T.Group(), bags=baggage(scene);
  const shells=['baggage-shell','baggage-fabric'].map(n=>scene.getObjectByName(n));
  const trim=scene.getObjectByName('baggage-fittings');
  const count=[0,0], matrix=new T.Matrix4(), shell=new T.Matrix4(), tint=new T.Color();
  const yaw=.61;
  const up=new T.Vector3(0,1,0).applyEuler(new T.Euler(pitch,yaw,roll,'YXZ'));
  const forward=new T.Vector3(0,0,1).applyEuler(new T.Euler(pitch,yaw,roll,'YXZ'));
  bags.begin();
  for(let i=0;i<bags.capacity;i++)bags.place(i,new T.Vector3(i,0,0),yaw,pitch,roll);
  bags.finish();
  const items=[];
  for(let i=0;i<trim.count;i++){
    const j=Number(i%3===1), index=count[j]++;
    trim.getMatrixAt(i,matrix);
    shells[j].getMatrixAt(index,shell);
    assert.ok(matrix.equals(shell),'handle lost its case');
    shells[j].getColorAt(index,tint);
    const axis=n=>new T.Vector3().setFromMatrixColumn(matrix,n);
    const w=axis(0).length(),h=axis(1).length(),d=axis(2).length();
    assert.ok(w*.178>.14 && d*.251>.205 && w<=1.00001 && d<=1.00001 && h*.215<.223,
      'must fit the same shelf and rest across both runners');
    assert.ok(axis(1).normalize().dot(up)>.999999,'tilt must follow the roller deck');
    const side=axis(2).normalize().dot(forward);
    assert.ok(Math.abs(side)>.999999,'keep the case square to the conveyor');
    items.push([tint.getHex(),Math.sign(side),...[w,h,d].map(n=>Math.round(n*10000))]);
  }
  bags.dispose();
  assert.equal(scene.children.length,0);
  return items;
}
const drawn=manifest(0,0);
assert.deepEqual(drawn,manifest(.28,-.13),'identity retained from rack to inclined belt');
assert.equal(drawn.length,60);
const reversed=drawn.filter(a=>a[1]<0).length;
assert.ok(reversed>=15 && reversed<=45,'vary the direction of the stowed handles');
const colors=drawn.map(a=>a[0]);
const subdued=colors.filter(c=>{
  const {s,l}=new T.Color(c).getHSL({},T.SRGBColorSpace);
  return s<.4 && l<.5;
}).length;
assert.ok(subdued>=30 && subdued<=51,'mix muted and easy-to-spot cases');
assert.ok(new Set(colors).size>=16,'varied material swatches');
// Below this range a shadowed case disappears into the roller bed.
const rgb=colors.map(c=>new T.Color(c).convertLinearToSRGB().toArray());
const luma=rgb.map(([r,g,b])=>.2126*r+.7152*g+.0722*b);
assert.ok(Math.min(...luma)>.23,'keep the darkest case above the rollers');
for(const a of slots){
  const row=slots.filter(b=>a.shelf===b.shelf && a.rear===b.rear);
  assert.ok(row.some(b=>luma[b.id]>.45),'each shelf has a light case');
  for(const b of slots){
    if(b.id<=a.id || a.rear!==b.rear)continue;
    if(a.shelf===b.shelf ? Math.abs(a.d-b.d)>PITCH+.001 : a.d!==b.d || shelves.indexOf(b.shelf)-shelves.indexOf(a.shelf)!==1)continue;
    const distance=Math.hypot(...rgb[a.id].map((v,i)=>v-rgb[b.id][i]));
    assert.ok(distance>.075,'separate adjacent colours on the rack');
  }
}
for(let i=2;i<=4;i++){
  const a=drawn.map(item=>item[i]);
  assert.ok(Math.max(...a)-Math.min(...a)>=1160,'vary the suitcase proportions');
}
console.log('PASS case construction at two deck angles',subdued,'muted,',reversed,'turned');
