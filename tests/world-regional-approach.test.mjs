import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group,Vector3,Vector4 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { approachHandoff,drawnGround } from '../src/maps/world/regional-approach.js';
import { regionalGrade,uploadGrade } from '../src/maps/world/regional-grade.js';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';

globalThis.document={createElement:()=>({getContext:()=>({
  translate(){},scale(){},rotate(){},save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},
  stroke(){},fillRect(){},fillText(){},measureText:text=>({width:text.length*43}),
})})};
const data=region=>readFile('data/'+region+'/runways.json','utf8').then(x=>JSON.parse(x).airports);
const vec=()=>Array.from({length:6},()=>new Vector4());
const u={uGradeBend:{value:new Vector3()},uGradeCount:{value:0},uGradeAxis:{value:vec()},uGradeBase:{value:vec()}};
const dx=12005000,dz=-4571000;
const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,a+' != '+b);
for(const region of ['tr','ist','sf'])for(const a of await data(region)){
  const frames=a.runways.map(r=>stripFrame({...r,ends:r.ends.map(e=>({...e,
    x:e.x+dx,z:e.z+dz,elevation:e.endElevation??e.elevation??r.elevation??a.elevation}))}));
  assert.ok(frames.length<=u.uGradeBase.value.length);
  const grade=regionalGrade(frames,a.elevation);
  uploadGrade(u,grade,dx,dz);
  assert.equal(u.uGradeCount.value,grade?frames.length:0);
  assert.equal(u.uGradeBend.value.x,grade?.bend?.i??-1);
  if(!grade)continue;
  for(const [i,f] of frames.entries()){
    const b=u.uGradeBase.value[i],ax=u.uGradeAxis.value[i];
    close(b.x+dx,f.ends[0].x);close(b.y+dz,f.ends[0].z);
    close(ax.x,f.length);close(ax.y,f.width/2+24);
    for(const [k,e] of f.ends.entries()){
      close(ax.z+ax.w*ax.x*k,e.elevation);
      if(!grade.bend)close(grade.height(e.x,e.z),e.elevation);
    }
  }
}
// Independent samples from the deepest published terrain height packets.
// On short strips the baked 450 m easing can extend to a runway end.
const baked={
  LTBP:['18',3.66,5.7189,6.9058,10.7355,11.9019],
  LTFN:['13',875.9787,872.2291,870.548,865.8564,863.0184],
  LTBX:['04',126.4764,126.0025,125.6557,125.2227,124.9565],
};
for(const apt of await data('tr')){
  const ref=baked[apt.icao];
  if(!ref)continue;
  for(const renderer of [null,{isWebGPURenderer:true}]){
    const world=new Group();
    const site=gameAirfield(world,{id:apt.icao,regional:'tr'},[structuredClone(apt)],null,1,{renderer});
    const frames=apt.runways.map(stripFrame);
    const f=frames.find(a=>a.ends[0].ident===ref[0]);
    for(const [i,k] of [0,.26,.41,.78,1].entries()){
      const {x,z}=f.at(0,k*f.length);
      close(site.grade.height(x,z),ref[i+1],.06);
    }
    const reverse=regionalGrade(apt.runways.map(r=>stripFrame({...r,ends:[...r.ends].reverse()})).reverse(),apt.elevation);
    site.approach.show(100);
    for(const f of frames){
      const strip=world.getObjectByName(apt.icao+' '+f.ends.map(e=>e.ident).join('/'));
      const course=strip.children[1],paint=course.getObjectByName('runway-markings');
      for(const mesh of [course,paint]){
        const pos=mesh.geometry.attributes.position;
        assert.ok(pos.count>100);
        for(let i=0;i<pos.count;i++){
          const p=mesh.localToWorld(new Vector3().fromBufferAttribute(pos,i));
          const {x,z}=f.at(0,f.along(p.x,p.z));
          const h=site.grade.height(x,z);
          close(h,reverse.height(x,z),.0001);
          close(p.y,h+(mesh===paint ? .014 : 0),.0002);
        }
      }
    }
    site.dispose();
  }
}
console.log('PASS short regional crossings follow baked terrain, paint and real sloped pavement');
console.log('PASS all surveyed grades survive camera rebasing and both threshold elevations');
for(const [region,code,id] of [['ist','LTFM','tr'],['sf','KSFO','sf']]){
  const a=(await data(region)).find(f=>f.icao===code);
  const airport={...a,runways:a.runways.map(r=>({...r,ends:r.ends.map(e=>({...e,
    x:e.x+dx,z:e.z+dz,elevation:e.elevation??r.elevation??a.elevation}))}))};
  const original=structuredClone(airport),world=new Group();
  const field=gameAirfield(world,{id:code,regional:region},[airport],null,1);
  const start=airport.runways[0].ends[0],feet={x:start.x,y:start.elevation+2,z:start.z};
  const approach=approachHandoff();
  const pack={root:new Group(),grounds:new Map()},terminal=new Group(),ground=new Group();
  const interim=()=>world.getObjectByName('arrival-strips-'+code);
  const step=(p=feet,loaded=false,blend=0)=>approach.update([field],p,id,id==='tr',pack,loaded,blend);
  assert.equal(interim(),undefined,'no duplicate during in-region start');
  assert.equal(step({...feet,y:6000}),null);
  assert.equal(step({...feet,x:feet.x+50000}),null);
  assert.equal(step(),code);
  const first=interim();
  assert.ok(first);
  assert.equal(first.children.length,airport.runways.length+1);
  for(const r of airport.runways){
    const [a,b]=r.ends, strip=first.getObjectByName(code+' '+a.ident+'/'+b.ident);
    const course=strip.children[1], size=course.geometry.parameters;
    close(size.width,r.width);
    assert.ok(strip.getObjectByName('runway-markings'));
    for(const [k,end] of r.ends.entries()){
      const p=course.localToWorld(new Vector3(0,0,(.5-k)*size.height));
      close(p.x,end.x);close(p.z,end.z);close(p.y,end.elevation);
    }
  }
  const lights=first.getObjectByName('apt-lights-'+code);
  const instances=lights.geometry.attributes.iPos,offsets=lights.userData.heights;
  assert.ok(instances.count>100);
  for(let i=0;i<instances.count;i++){
    const p=lights.localToWorld(new Vector3().fromBufferAttribute(instances,i));
    const y=field.grade?.height(p.x,p.z)??field.elevation;
    close(p.y,y+offsets[i],.002);
  }
  let freed=0;
  first.children[0].children[1].geometry.addEventListener('dispose',()=>freed++);
  pack.grounds.set(code,ground);
  terminal.add(ground);
  assert.equal(step(),code,'detached shader warm-up cannot take ownership');
  assert.equal(interim(),first);
  terminal.visible=false;
  pack.root.add(terminal);
  assert.equal(drawnGround(pack,code),false);
  assert.equal(step(),code);
  terminal.visible=true;
  pack.root.visible=false;
  assert.equal(step(),code);
  pack.root.visible=true;
  assert.equal(drawnGround(pack,code),true);
  assert.equal(step(feet,true,.001),null,'actual first visible frame');
  assert.equal(interim(),undefined);
  assert.equal(freed,1);
  const actual=start.elevation+2,pre=()=>start.elevation;
  let previous=start.elevation;
  for(let i=0;i<=96;i++){
    const t=i/96,k=t*t*(3-2*t);
    assert.equal(step(feet,true,k),null);
    const h=approach.height(feet.x,feet.z,pre,actual,k);
    assert.ok(h>=previous&&h-previous<.032);
    previous=h;
  }
  close(previous,actual);
  pack.grounds.delete(code);
  assert.equal(step(),code,'return after unloading');
  assert.notEqual(interim(),first);
  assert.equal(step({...feet,x:feet.x+50000}),null,'go around and leave');
  assert.equal(interim(),undefined);
  assert.equal(step(),code);
  field.dispose();approach.close();
  assert.equal(freed,1);
  assert.equal(interim(),undefined);
  assert.deepEqual(airport,original);
  console.log('PASS '+code+' interim geometry, markings, light heights, contact, single-owner hand-off and withdrawal');
}
