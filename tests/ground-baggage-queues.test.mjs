import assert from 'node:assert/strict';
import * as T from 'three';
import { baggageRun } from '../src/ground/baggage-transfer.js';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceRoads } from '../src/ground/ramp-traffic.js';

// Short manifests exercise different leading forks. In particular the
// single remaining case on the highest rear shelf has the longest route.
const queues=[[1,0],[2,0],[3,0],[4,0],[8,0],[12,0],[13,0],[16,0],[17,0],
  [30,0],[31,0],[3,2],[9,8],[30,29],[52,51],[60,59]];
const nose={x:0,y:0,z:0,h:0}, pose=new T.Matrix4(), p=new T.Vector3();
for(const id of ['a350','a320neo','b737']){
  const root=new T.Group(),gear=equipment(root,undefined,id);
  const trim=root.getObjectByName('baggage-fittings');
  const roads=serviceRoads(nose,id), hold=roads.layout.hold;
  const train=roads.approach(nose).train(1).map(q=>({...q,y:0}));
  const lip=new T.Vector3(hold[1],hold[2]+.107,-hold[0]);
  let frames=0,peak=0,longest=0;
  function frame(count,loading,bags,transfer) {
    gear.begin();
    gear.train(train,nose,hold,1,{phase:loading?'loading':'unloading',count,bags,transfer});
    gear.finish();
    assert.ok(trim.count<=count);
    let aboard=count-trim.count;
    for(let i=0;i<trim.count;i++){
      trim.getMatrixAt(i,pose);
      p.setFromMatrixPosition(pose);
      if(loading ? p.x<=lip.x-.34+1e-6 : p.x<=lip.x || p.distanceTo(lip)<.34-1e-6)aboard++;
    }
    assert.equal(aboard,bags,[id,count,loading,transfer.clock,transfer.rewind].join(' '));
    frames++;
  }
  for(const [count,first] of queues)for(const loading of first?[false]:[false,true]){
    const run=baggageRun(id,count,first), steps=run.duration*100;
    const previous=[],lastMoved=[],crossings=new Set();
    for(let n=0;n<=steps;n++){
      frame(count,loading,run.seek(loading,n/steps),run);
      for(let i=first;i<trim.count;i++){
        trim.getMatrixAt(i,pose);
        p.setFromMatrixPosition(pose);
        if(previous[i]){
          const delta=p.distanceTo(previous[i]);
          peak=Math.max(peak,delta);
          assert.ok(delta<.04,'more than 4 cm in 10 ms');
          if(delta>.00001){
            if(lastMoved[i])longest=Math.max(longest,n-lastMoved[i]-1);
            lastMoved[i]=n;
          }
          if((p.x<lip.x)!==(previous[i].x<lip.x)){
            assert.ok(!crossings.has(i) && (p.x<lip.x)===loading);
            crossings.add(i);
          }
        }else{
          if(!loading)assert.ok(p.x<lip.x-.36,'emerged behind the guard');
          previous[i]=new T.Vector3();
        }
        previous[i].copy(p);
      }
      if(loading && trim.count<previous.length){
        assert.equal(previous.length,trim.count+1);
        assert.ok(previous.pop().x<lip.x-.36,'retired behind the guard');
      }
    }
    assert.equal(crossings.size,count-first);
    assert.equal(trim.count,loading?0:count);
  }
  assert.ok(longest<5,'stalled in transit for 50 ms');

  // Split the stream on either side of the door. Compare every returning
  // instance with the corresponding pose on an uninterrupted run at
  // exactly the same displacement, even while both branches are moving.
  for(const count of [1,4,13,60])for(const loading of [false,true]){
    const run=baggageRun(id,count),ref=baggageRun(id,count);
    const length=run.duration*run.rate;
    const sample=Array.from({length:count},()=>new T.Matrix4());
    for(const fraction of [.03,.49,.93]){
      run.rewind=0;
      const bags=run.seek(loading,fraction), wait=run.clear(bags);
      const cut=count-bags;
      for(let n=0;n<=Math.ceil(wait*100);n++){
        run.rewind=Math.min(n/100,wait);
        frame(count,loading,bags,run);
        const shown=trim.count;
        for(let i=0;i<shown;i++)trim.getMatrixAt(i,sample[i]);
        for(const apron of [true,false]){
          const clock=run.clock+(apron?run.rewind:-run.rewind);
          const left=ref.seek(false,Math.max(0,Math.min(1,clock/length)));
          frame(count,false,left,ref);
          if(apron)assert.ok(trim.count>=cut);
          else assert.equal(shown,Math.max(cut,trim.count));
          for(let i=apron?0:cut;i<(apron?cut:shown);i++){
            trim.getMatrixAt(i,pose);
            assert.ok(pose.elements.every((v,k)=>Math.abs(v-sample[i].elements[k])<.00001),
              'case '+i+' left its original path during cancellation');
          }
        }
      }
      frame(count,loading,bags,run);
      assert.equal(trim.count,cut);
    }
  }
  console.log('PASS',id,frames,'queue and reversal frames, peak step',peak.toFixed(5),'m, longest pause',longest*10,'ms');
  gear.dispose();
}
