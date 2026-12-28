import assert from 'node:assert/strict';
import { Group } from 'three';
import { groundGame } from './ground-game.mjs';

// Use the runtime's actual service equipment and door state with a small
// in-memory vehicle library. The bridge comes from the native airport.
const library=new Group();
for(const name of ['stairs_truck','baggage_tractor','baggage_cart','tug','fuel_truck']){
  const model=new Group();model.name=name;library.add(model);
}
const loader={loadGLTF:async()=>({scene:library})};
for(const id of ['LTFM','KSFO']){
  const g=groundGame(id,{loader});
  const {f,gate,scene,press,until,step,document}=g;
  const caption=()=>document.querySelector('.gk-apron').textContent;
  const door=()=>f.visual.doors['1L'];
  const stairs=()=>scene.getObjectByName('stairs_truck');
  assert.ok(g.request());
  await Promise.resolve();
  press('next');until('connect');press('next');until('unload');
  assert.equal(door(),1);
  assert.ok(f.parkingBrake && f.engines.every(e=>e.out));
  if(id==='KSFO'){
    assert.ok(!stairs() && /Köprü bağlandı/.test(caption()));
    const head=gate.regionalCab;
    gate.regionalCab=null;
    step(.15);step(.15);
    assert.equal(door(),0,'close the passenger door when the terminal disappears');
    assert.ok(stairs() && !/bağlandı/.test(caption()));
    gate.regionalCab=head;
    for(let i=0;i<100;i++){step(.1);assert.ok(stairs() && !door());}
    for(let i=0;i<25;i++)step(.1);
  }
  assert.ok(stairs() && door() && /Merdiven bağlandı/.test(caption()));
  press('next');until('empty');press('noFuel');until('load');press('next');until('loaded');
  press('next');step();
  assert.equal(door(),0);
  until('push');
  assert.ok(!door() && f.parkingBrake);
  g.dispose();
  console.log('PASS',id,'door interlock, real stand contact and stairs');
}
