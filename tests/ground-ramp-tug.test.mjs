import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as T from 'three';
import { vehicle } from '../src/ground/ramp-vehicles.js';
import { station } from '../src/ground/ramp-traffic.js';
import { airportFiles } from '../src/world-sf/airports_ground.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { gatePositions } from '../data/world/airfield-gates.js';
import { loadProps } from './ground-vehicles.mjs';
import { loadRegionalTerrain } from './tr-data.mjs';

const file=new URL('../'+airportFiles.props,import.meta.url);
const library=existsSync(file)?await loadProps(file):new T.Group();
if(!library.children.length)library.name='tug';
const source=library.getObjectByName('tug_body')?.geometry.attributes.position;
const original=source?.array.slice();
const root=new T.Group();
const v=new T.Vector3(),matrix=new T.Matrix4();
let floor,samples=0;
const tractor=vehicle(library,root,'tug',p=>{samples++;return floor(p);},null,'a350');
const close=root.getObjectByName('tug-close'),[,wheels,shadow]=close.children;
const tread=wheels.geometry.attributes.position;
const far=root.getObjectByName('tug_body');
const point=p=>new T.Vector3(p.x,floor(p),p.z);
const peak=[-Infinity,-Infinity,-Infinity,-Infinity];
function check(p,tolerance){
  const reads=samples;
  tractor.move(p);
  root.updateMatrixWorld(true);
  assert.ok(samples-reads<=5,'one chassis datum and four contacts');
  const gaps=[];
  for(let i=0;i<4;i++){
    wheels.getMatrixAt(i,matrix);
    matrix.premultiply(wheels.matrixWorld);
    assert.ok(Math.abs(matrix.determinant()-1)<1e-5,'no stretching or shear');
    let low=Infinity;
    for(let j=0;j<tread.count;j++){
      v.fromBufferAttribute(tread,j).applyMatrix4(matrix);
      if(v.y>matrix.elements[13]-.43)continue;
      low=Math.min(low,v.y-floor(v));
    }
    peak[i]=Math.max(peak[i],Math.abs(low));
    gaps.push(low);
    assert.ok(low>=-tolerance && low<.005+tolerance,'tread '+i+' gap '+low+' m at '+JSON.stringify(p));
    // Verify the actual dark core, excluding the higher glass in this draw.
    const pos=shadow.geometry.attributes.position;
    let x=0,y=0,z=0,n=0;
    for(let j=0;j<pos.count;j++){
      if(shadow.geometry.attributes.color.getW(j)<.9)continue;
      v.fromBufferAttribute(pos,j);
      if(Math.hypot(v.x-(i%2?1:-1)*1.237,v.z-(i<2?-2:2))>.4)continue;
      v.applyMatrix4(shadow.matrixWorld);
      x+=v.x;y+=v.y;z+=v.z;n++;
    }
    assert.ok(n>10);
    v.set(x/n,y/n,z/n);
    assert.ok(Math.abs(v.y-floor(v)-.014)<.001+tolerance,'shadow follows suspension');
  }
  if(far){
    const pos=far.geometry.attributes.position;
    const low=[Infinity,Infinity,Infinity,Infinity];
    for(let j=0;j<pos.count;j++){
      if(source.getY(j)>1.11 || Math.abs(source.getX(j))<1)continue;
      const i=2*Number(source.getZ(j)>0)+Number(source.getX(j)>0);
      v.fromBufferAttribute(pos,j).applyMatrix4(far.matrixWorld);
      low[i]=Math.min(low[i],v.y-floor(v));
    }
    for(const d of low)assert.ok(d>=-.003-tolerance && d<.05+tolerance,'distant wheel '+d);
  }
  return gaps;
}

const asset=path=>existsSync(new URL('../assets/'+path,import.meta.url));
if(asset('tr/terrain/index.bin') && asset('ist/terrain/index.json')){
  const grid=regionalGrid(JSON.parse(readFileSync(new URL('../data/tr/region.json',import.meta.url))));
  const [ref,,lon,lat,bx,by]=gatePositions.LTAC;
  assert.equal(ref,'116');
  const mark=grid.position({lon,lat}),back=grid.position({lon:bx,lat:by});
  const stop={...mark,h:Math.atan2(mark.x-back.x,back.z-mark.z)*180/Math.PI};
  const {fly}=loadRegionalTerrain();
  floor=p=>fly(p.x,p.z)+.05;
  const pose=station(stop,5.4,0,180);
  const previous=[2,-2].flatMap(d=>[-1.237,1.237].map(x=>floor(pose)-floor(station(pose,d,x))));
  assert.ok(previous[0]>.18 && previous[2]<-.18,'LTAC grade exercises both axles');
  const gaps=check(pose,.006);
  console.log('LTAC 116 mm, old centre datum',previous.map(d=>Math.round(d*1000)),
    'lowest tread',gaps.map(d=>Math.round(d*1000)));
  // Sweep the native height tiles with a changing heading. This is a
  // contact fixture, independent of the navigation system's exit choice.
  for(let i=1;i<=120;i++){
    const axis=station(stop,-.75*i,.69*Math.sin(i*.05),Math.min(80,Math.max(0,(i-60)*2)));
    check(station(axis,5.4,0,180),.006);
  }
}else console.log('SKIP regional terrain for LTAC 116');

for(const base of [{x:0,z:0},{x:-9435262.23,z:6012519.11}]){
  for(const [sx,sz] of [[0,0],[.021,-.032],[-.097,.064],[.123,.02]]){
    floor=p=>951.1+sx*(p.x-base.x)+sz*(p.z-base.z);
    for(let i=0;i<72;i++){
      const p=station({...base,h:i*5},0,7);
      check(p,.0001);
      const normal=new T.Vector3(0,1,0).transformDirection(close.matrixWorld);
      assert.ok(normal.distanceTo(v.set(-sx,1,-sz).normalize())<1e-6);
      assert.ok(point(p).distanceTo(close.getWorldPosition(v))<1e-5);
    }
  }
}
const parked={x:-7,z:13,h:97};
let level=3;
floor=p=>level+.017*p.x+.009*p.z+.002*p.x*p.z;
check(parked,.003);
tractor.move(parked);
const count=samples, version=wheels.instanceMatrix.version;
for(let i=0;i<120;i++)tractor.move({...parked});
assert.equal(samples-count,120,'only refresh the centre while stationary');
assert.equal(wheels.instanceMatrix.version,version);
level+=.18;
check(parked,.003);
if(source)assert.deepEqual(source.array,original);
else console.log('SKIP distant wheel GLB');
tractor.dispose();
assert.equal(root.children.length,0);
console.log('PASS 576 turning poses, uneven slab, idle cost, maximum gap per wheel (mm)',
  peak.map(d=>(d*1000).toFixed(2)));
