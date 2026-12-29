import assert from 'node:assert/strict';
import { taxiDriver } from '../src/ground/taxi-driver.js';

const route={points:[{x:0,z:0,s:0},{x:0,z:-120,s:120}],hold:86,length:120};
function drive(x,h,base=27,speed=.15,mass=283000) {
  const nose={x,z:-20,h,nose:20};
  const f={mass,engines:[],groundSpeed:speed,spec:{mass:{typical:205000,mtow:283000},span:65,gear:{steerMax:70},contacts:[
    {kind:'nose',position:{x:0,z:-20}},{kind:'main',position:{x:0,z:base-20}},
  ]}};
  const driver=taxiDriver(f,route,{});
  let input,previous=0;
  for(let n=0;n<60;n++){
    input=driver.control(nose,1/60);
    assert.ok(Math.abs(input.yaw-previous)<=.03+1e-8,'steering slew rate');
    previous=input.yaw;
  }
  const demand=Math.abs(input.yaw)*70/(1+(speed/6)**2);
  return {driver,input,degrees:Math.round(demand*1000)/1000};
}
for (const sign of [-1,1]){
  for (const [x,demand] of [[6,58],[7,59.5],[8,61],[9,61]]) {
    const {degrees,driver}=drive(x*sign,35*sign);
    assert.equal(driver.blocked,false);
    assert.equal(degrees,demand);
  }
  assert.equal(drive(sign*8,sign*35,27,.15,205000).degrees,58,'typical load');
  assert.equal(drive(sign*8,sign*35,27,.15,244000).degrees,59.5,'intermediate load');
  assert.equal(drive(sign*8,sign*35,16).degrees,58,'short wheelbase');
  assert.equal(drive(sign*8,sign*116).degrees,58,'steering away from the line');
  for (const [x,v] of [[9.01,.15],[5,7.11]]){
    const {driver,input}=drive(sign*x,sign*35,27,v);
    assert.ok(driver.blocked);
    assert.equal(input.brake,1);
    assert.equal(input.throttle,0);
  }
}
console.log('PASS wide-body centreline recovery, mirrored turns, unchanged stops and slew rate');
