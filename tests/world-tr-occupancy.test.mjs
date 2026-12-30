import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three';
import { decodeOccupancy, outsideInset, regionalDetails, steepTree } from '../src/maps/world/tr-occupancy.js';

function sample() {
  const data=new ArrayBuffer(8+2*132),v=new DataView(data);
  v.setUint32(0,1,true);v.setUint32(4,1,true);
  v.setInt16(8,-101,true);v.setInt16(10,2,true);
  v.setUint8(12,1);
  v.setInt16(140,-51,true);v.setInt16(142,1,true);
  v.setUint8(146,2);
  return decodeOccupancy(data,[{x:-101900,z:2170,heading:Math.PI/2,s0:-320,s1:420,bend:[]}]);
}

test('regional occupancy uses independent grids and signed metre coordinates',()=>{
  const mask=sample();
  assert.ok(mask.building(-101000,2000));
  assert.ok(mask.building(-100969,2031));
  assert.equal(mask.building(-100968.75,2000),false);
  assert.equal(mask.tree(-101000,2000),false);
  assert.ok(mask.tree(-100930,2000));
  assert.equal(mask.building(-100930,2000),false);
  assert.throws(()=>decodeOccupancy(new ArrayBuffer(10)),/Invalid district/);
});

test('survey ownership, local water, monuments and bridge approaches survive a grid change',()=>{
  const view=new Matrix4(),landmarks=[{x:-90000,z:3600,kind:'building'}];
  const terrain={isWater:(x,z)=>z>10000,getHeight:(x,z)=>x+z};
  const detail=regionalDetails({view,local:{landmarks:{landmarks}},terrain},sample());
  assert.equal(outsideInset(0,0,5000),false);
  assert.equal(outsideInset(67583,0),false);
  assert.equal(outsideInset(67583,0,5000),true);
  assert.ok(detail.excludes(0,0));
  assert.ok(detail.excludes(-101000,2002));
  assert.ok(detail.excludes(-100930,2000,true));
  assert.equal(detail.excludes(-100930,2000,false),false);
  assert.ok(detail.excludes(-97000,10500));
  assert.ok(detail.excludes(-89991,3580));
  assert.ok(detail.bridge(-101650,2170));
  assert.equal(detail.bridge(-101650,2370),false);
  view.makeTranslation(-101000,0,2000);
  assert.ok(detail.excludes(12,0));
  assert.equal(detail.excludes(70,0,false),false);
  assert.equal(detail.height(5,12),-98983);
});

test('sloped tree thinning follows elevation, not altitude or flight coordinates',()=>{
  const gentle={getHeight:(x,z)=>3150+.14*x+.16*z};
  const cliff={getHeight:(x,z)=>12+.81*x+.72*z};
  const hillside={getHeight:(x,z)=>640+.71*z};
  let skipped=0;
  for(let i=-500;i<500;i++) {
    assert.equal(steepTree(gentle,i,12),false);
    assert.equal(steepTree(cliff,i,12),true);
    const skip=steepTree(hillside,i,12);
    assert.equal(steepTree(hillside,i,12),skip);
    if(skip)skipped++;
  }
  assert.ok(skipped>350&&skipped<510);
});
