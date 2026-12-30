import assert from 'node:assert/strict';
import {BoxGeometry, Color, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Scene, Vector3} from 'three';
import a350 from '../src/aircraft/a350/spec.js';
import a320 from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';
import {atStand} from '../src/ground/stands.js';
import {serviceLayout, serviceMounts} from '../src/ground/ramp-traffic.js';
import {createRamp} from '../src/ground/ramp.js';

const position=new Vector3(851732.33,955.08348,-1155831.06);
let count=0;
for (const spec of [a350,a320,b737]) {
  const contact=spec.contacts.find(p=>p.kind==='nose').position;
  const layout=serviceLayout(spec.id);
  const before=JSON.stringify(layout);
  assert.equal(serviceMounts(layout,contact,null,null,0),layout);
  for(let h=0;h<360;h+=15)for(const tilt of [-.064,0,.035])for(const bank of [-.018,0,.023]){
    const quaternion=new Quaternion().setFromEuler(new Euler(tilt,-h*Math.PI/180,bank,'YXZ'));
    const guide={...atStand({...position,h},-contact.z),h};
    const datum=position.y+contact.y;
    const fitted=serviceMounts(layout,contact,{position,quaternion},guide,datum);
    for(const key of ['door','hold','fuel']){
      const [d,r,y]=layout[key], [along,side,dy]=fitted[key];
      const {x,z}=atStand(guide,along,side);
      const actual=new Vector3(x,datum+dy,z);
      const target=new Vector3(contact.x+r,contact.y+y,contact.z-d).applyQuaternion(quaternion).add(position);
      assert.ok(target.distanceTo(actual)<1e-6,[spec.id,h,tilt,bank,key]);
      count++;
    }
  }
  assert.equal(JSON.stringify(layout),before);
}

// Actual LTAC stand 116 aircraft and GLB poses. The gate's rear cargo
// roller used to sit 2.46 m above service_AFT under the open door.
const flight={
  position:new Vector3(-130.7878,955.083484,1250.7092),
  quaternion:new Quaternion(.004198908375704,-.9896110203188033,.030083724009419,.1405253257664),
  spec:a350,
};
const stop={x:-123.5746793865,z:1275.594921583,h:163.83574824,nose:25.91};
const world={getGroundHeight(x,z){return 951.103+.06*(z-stop.z)-.002*(x-stop.x);}};
const scene=new Scene(), library=new Group();
for(const name of ['tug','fuel_truck','stairs_truck','baggage_cart','baggage_tractor']){
  const mesh=new Mesh(new BoxGeometry(),new MeshStandardMaterial());
  mesh.name=name;library.add(mesh);
}
const ramp=createRamp({scene,world,spec:a350,loader:{async loadGLTF(){return {scene:library};}}},stop,null);
await ramp.ready;
const trip={phase:'empty',dock:1,carts:1,tanker:0,tug:0,guide:{p:stop}};
function checkBelt(marker){
  ramp.update(trip,flight);
  const steel=0x79838a,c=new Color(),m=new Matrix4();
  const mesh=scene.getObjectByName('hoses-and-hitches');
  mesh.updateWorldMatrix(true,false);
  let gap=Infinity;
  for(let i=0;i<mesh.count;i++){
    mesh.getColorAt(i,c);
    if(c.getHex()!==steel)continue;
    mesh.getMatrixAt(i,m);
    const p=new Vector3().setFromMatrixPosition(m.premultiply(mesh.matrixWorld));
    gap=Math.min(gap,p.distanceTo(marker));
  }
  assert.ok(gap<.002,'LTAC service_AFT gap in metres '+gap);
}
const marker=new Vector3(-136.7477,951.9531,1237.093);
checkBelt(marker);
flight.position.y+=.17;
marker.y+=.17;
checkBelt(marker);
flight.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),.022));
checkBelt(new Vector3(1.93329,-2.23,14.9).applyQuaternion(flight.quaternion).add(flight.position));
ramp.dispose();
console.log('PASS',count,'door, fuel and hold projections plus LTAC belt on the rendered aircraft at rest and after settling');
