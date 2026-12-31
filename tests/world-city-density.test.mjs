import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry } from 'three';
import { archived, cityPrefix, radialCoverage } from '../src/maps/world/city-density.js';

const n=800;
const anchors=new Float32Array(n*3),ends=new Uint32Array(n),faces=new Uint16Array(n*3);
for(let i=0;i<n;i++) {
  anchors[i*3]=i%2?970:-970;anchors[i*3+1]=4;
  for(let j=0;j<3;j++)faces[3*i+j]=3*i+j;
  ends[i]=(i+1)*3;
}
const geometry=new BufferGeometry().setIndex(new BufferAttribute(faces.slice(),1));
const entry={mesh:{geometry},source:{faces},anchors,ends,capacity:n,cameraX:1050,cameraZ:4};
assert.equal(cityPrefix(800,1200),800);
assert.equal(cityPrefix(800,7000),160);
const skipped=radialCoverage(entry,n,250,1);
assert.ok(skipped>0&&skipped<n/2);
const index=geometry.index;
function checkDraw(count) {
  const expected=[],{mask}=geometry.userData.visibility;
  for(let i=0;i<count;i++)if(!mask[i])expected.push(3*i,3*i+1,3*i+2);
  assert.equal(geometry.drawRange.count,expected.length);
  assert.deepEqual([...index.array.subarray(0,expected.length)],expected);
  assert.ok(expected.every((v,i)=>v===faces[v]&&v%3===i%3));
}
checkDraw(n);
assert.equal(geometry.drawRange.count,3*(n-skipped));
assert.equal(index.array[geometry.drawRange.count-1],2399);
const version=index.version;
assert.equal(radialCoverage(entry,n,250,1),skipped);
assert.equal(index.version,version);
entry.skylineRanks=new Uint8Array(512);
entry.skylineRanks[798>>>3]|=1<<(798&7);
assert.equal(radialCoverage(entry,n,250,1),skipped-1,'an arriving skyline restores its members in the close draw');
assert.deepEqual([...index.array.subarray(geometry.drawRange.count-6,geometry.drawRange.count)],
  [2394,2395,2396,2397,2398,2399]);
// A palace in front of the list is not in the archive, and three of its parts (behind building 9) are missing here.
entry.source.places=Uint32Array.from({length:n},(_,i)=>i<10?i:i+3);
entry.skylineRanks=new Uint8Array(512);
entry.skylineRanks[800>>>3]|=1<<(800&7);
assert.equal(radialCoverage(entry,n,250,1),skipped-1);
assert.deepEqual([...index.array.subarray(geometry.drawRange.count-6,geometry.drawRange.count)],
  [2394,2395,2396,2397,2398,2399]);
assert.deepEqual([0,1,10,11,n].map(k=>archived(entry.source,k)),[0,0,9,13,n+2]);
assert.equal(archived({},5),5);
delete entry.source.places;
entry.skylineRanks=null;
assert.equal(radialCoverage(entry,n,250,1),skipped);
entry.cameraX=-1050;
radialCoverage(entry,n,250,1);
checkDraw(n);
assert.equal(index.array[geometry.drawRange.count-1],2396);
assert.equal(index.updateRanges.length,1,'staged ranges merge before the next render');
assert.ok(index.updateRanges[0].start+index.updateRanges[0].count>=geometry.drawRange.count);
for(let i=0;i<60;i++) {
  entry.cameraX=1450*Math.sin(i);
  const count=[430,230,160,800,580,240][i%6];
  radialCoverage(entry,count,180+i*17,.7+.2*Math.sin(.4*i));
  checkDraw(count);
}
entry.cameraX=0;
assert.equal(radialCoverage(entry,n,250,1),0);
assert.deepEqual(index.array,faces);
assert.ok(radialCoverage(entry,n,250,.55)>0);
console.log('PASS per-footprint city coverage through both sides of a cell, immutable indices and quality changes');

// Reserved footprints have priority over the fixed prefix and distant
// towers, including when the aircraft hasn't moved since the last draw.
entry.hidden=new Set([0,1,57,159,799]);
entry.exclusionRevision=1;
assert.equal(radialCoverage(entry,n,250,1),5);
checkDraw(n);
assert.equal(index.array[0],6);
assert.equal(radialCoverage(entry,80,250,1),3);
checkDraw(80);
entry.hidden.clear();entry.exclusionRevision++;
assert.equal(radialCoverage(entry,80,250,1),0);
checkDraw(80);
assert.equal(radialCoverage(entry,n,250,1),0);
checkDraw(n);
entry.hidden=new Set(Array.from({length:n},(_,i)=>i));entry.exclusionRevision++;
assert.equal(radialCoverage(entry,n,250,1),n);
assert.equal(geometry.drawRange.count,0);
entry.hidden.delete(1);entry.exclusionRevision++;
assert.equal(radialCoverage(entry,n,250,1),n-1);
checkDraw(n);
assert.deepEqual([...index.array.subarray(0,3)],[3,4,5]);
