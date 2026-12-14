import assert from 'node:assert/strict';
import { deckGeometry, followTargets } from '../src/aircraft/deck-trim.js';

const digits=Array.from({length:11},(_,i)=>[i*32,5,i*32+24,41]);
const atlas={ digits, badge:()=>digits[0], speaker:digits[0], bolt:digits[0] };
for (const b of [false,true]) {
  const g=deckGeometry(b,atlas);
  const {uv,position,color}=g.attributes;
  assert.equal(uv.count,position.count);
  assert.equal(color.count,position.count);
  assert.ok(position.array.every(Number.isFinite));
  assert.ok(g.index.count / 3 < 6000);
  assert.ok(g.index.array.every(i=>i<position.count));
  const update=followTargets(g,digits);
  const read=key=>{
    const {first,count}=g.userData.windows.find(w=>w.key===key);
    return Array.from({length:count},(_,i)=>'0123456789-'[uv.getX(first+4*i)*32]).join('');
  };
  update({},6.3);
  assert.equal(read('heading'),'---');
  const ap={on:true,heading:4.3,speed:128.61111,altitude:1524};
  update(ap,6.3);
  assert.equal(read('heading'),'358');
  assert.equal(read('speed'),'250');
  assert.equal(read('altitude'),'05000');
  const version=uv.version;
  update(ap,6.3);
  assert.equal(uv.version,version);
  update({...ap,heading:6.3},6.3);
  assert.equal(read('heading'),'000');
  assert.equal(uv.version,version+1);
  update(null,0);
  assert.equal(read('speed'),'---');
  console.log('PASS',b?'737':'A320','single deck mesh, triangles',g.index.count/3,'display units and change-only target digits');
}
