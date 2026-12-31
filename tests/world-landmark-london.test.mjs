import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { unclaimed } from '../src/maps/world/bridge-sites.js';
import { checkFacade, close, facing, measure } from './world-landmark-measure.mjs';

for(const detail of [false,true]) {
  const tb=measure('tower-bridge',detail);
  close(tb.site.lon,-.0753419,.000002);
  close(tb.site.lat,51.5055426,.000002);
  close(tb.site.bearing,22.65,.1);
  for(const z of [-37.9,44.6]) {
    assert.ok(tb.count(p=>Math.hypot(p.x,p.z-z)<.2&&Math.abs(p.y-71.8)<.05)>0,'crest 63 m above the road');
    // Traffic passes through both towers.
    assert.ok((tb.hit([2,12,z-20],[0,0,1])?.z??999)>z+20,'open carriageway arch');
    assert.ok(tb.hit([0,30,z-20],[0,0,1]).z<z,'solid upper tower');
    assert.ok(tb.roof(24,z)<14&&tb.roof(24,z)>7,'river pier');
  }
  for(const z of [-134.8,142.3]) {
    assert.ok(tb.roof(0,z)>27&&tb.roof(0,z)<31,'shore tower');
    close(tb.hit([3,12,z],[0,-1,0]).y,8.6,.4,'road through the shore tower');
  }
  for(const s of [-1,1]) {
    close(tb.hit([s*7.1,30,3],[0,1,0]).y,42,.1,'walkway floor');
    close(tb.roof(s*7.1,12),46.85,.1,'walkway roof');
  }
  close(tb.roof(1.5,3.35),9.6,.05,'closed bascules');
  close(tb.roof(2,-181+.5),4.8,.15,'north road joint');
  close(tb.roof(2,192.4-.5),5.5,.15,'south road joint');
  assert.ok(tb.hit([4,-2,3.35],[0,1,0]).y>6.5,'navigation opening');
  facing(tb,'tower-bridge');
  tb.dispose();
  checkFacade('tower-bridge',detail,8);

  const pw=measure('westminster',detail), low=3;
  close(pw.site.lon,-.12456,.000002);
  close(pw.site.lat,51.49945,.000002);
  assert.equal(pw.site.sinkM,low,'level with the clock tower');
  // Published heights, measured from the palace ground.
  for(const [x,z,top] of [[-49.05,121.45,98.5],[-29.95,140.55,98.5],[-10.5,8.5,91.4]])
    assert.ok(pw.count(p=>Math.hypot(p.x-x,p.z-z)<.2&&Math.abs(p.y+low-top)<.05)>0,'spire '+top);
  assert.ok(pw.count(p=>Math.hypot(p.x+39.5,p.z-131)<1&&p.y>115)>0,'flagstaff');
  close(pw.hit([80,8,6],[-1,0,0]).x,36.5,.4,'river front');
  close(pw.hit([80,20,-120.5],[-1,0,0]).x,47.2,.6,'north pavilion');
  close(pw.hit([80,20,137],[-1,0,0]).x,47.2,.6,'south pavilion');
  close(pw.hit([10,10,200],[0,0,-1]).z-pw.hit([10,10,-200],[0,0,1]).z,265.6,1.2,'length between the end fronts');
  assert.ok(pw.roof(-62,-40)>23&&pw.roof(-62,-40)<27,'Westminster Hall roof');
  assert.ok(pw.roof(-40,-10)<8,'cloister beside the hall');
  for(const [x,z] of [[5,-100],[8,-55],[7,70],[-28,65]])assert.equal(pw.roof(x,z),undefined,'open court '+x);
  // The clock tower keeps its own model and ground.
  assert.equal(pw.roof(-18.3,-138),undefined,'Elizabeth Tower footprint');
  facing(pw,'westminster');
  pw.dispose();
  checkFacade('westminster',detail,8);

  const wa=measure('westminster-abbey',detail);
  close(wa.site.lon,-.1273231,.000002);
  close(wa.site.lat,51.4994016,.000002);
  // Published: towers 68 m, turrets of the Lady Chapel 30.9 m, 161.5 m over all.
  for(const s of [-1,1])assert.ok(wa.count(p=>Math.abs(p.x-s*10.1)<5&&p.z>70&&Math.abs(p.y-68.6)<.1)>0,'west tower');
  assert.ok(wa.count(p=>p.z<-40&&Math.abs(p.y-30.9)<.05)>0,'Lady Chapel turret');
  close(wa.hit([0,8,120],[0,0,-1]).z-wa.hit([0,8,-120],[0,0,1]).z,154,3,'length');
  close(wa.roof(.2,40),42.9,.5,'nave ridge');
  close(wa.roof(9.6,40),23.2,.4,'aisle roof');
  close(wa.roof(41,-21.2),35.4,1,'chapter house');
  assert.equal(wa.roof(25,40),undefined,'open cloister');
  // St Margaret's beside it, with its tower at the north-west corner.
  close(wa.roof(-57,-38),16.2,.4,'nave of St Margaret’s');
  assert.ok(wa.count(p=>p.x<-60&&Math.abs(p.y-33)<.1)>0,'its pinnacles');
  facing(wa,'westminster-abbey');
  wa.dispose();
  checkFacade('westminster-abbey',detail,60);

  const wt=measure('white-tower',detail);
  // Published: 36 by 32 m, 27 m to the battlements.
  close(wt.hit([0,12,60],[0,0,-1]).z-wt.hit([0,12,-60],[0,0,1]).z,35.6,.8,'north to south');
  close(wt.hit([-60,12,1],[1,0,0]).x,-16.4,.5,'west wall');
  assert.ok(wt.hit([60,12,11],[-1,0,0]).x>20.5,'apse of the chapel');
  close(wt.max.y,42.9,.2,'gilt vanes');
  facing(wt,'white-tower');
  wt.dispose();
  checkFacade('white-tower',detail,detail?17:-20);

  const bp=measure('buckingham',detail);
  close(bp.site.lon,-.1419107,.000002);
  close(bp.site.lat,51.5013036,.000002);
  // Published size of the palace: 108 m of front, 120 m deep, 24 m high.
  close(bp.hit([80,15,0],[-1,0,0]).x+bp.hit([-80,15,0],[1,0,0]).x*-1,107.5,1.2,'east front');
  close(bp.hit([0,15,60],[0,0,-1]).z-bp.hit([0,15,-160],[0,0,1]).z,127.5,2,'depth over the garden bow');
  close(bp.hit([25,23.6,60],[0,0,-1]).z,9.8,.3,'parapet');
  assert.ok(bp.roof(25,4)<24,'leads behind the parapet');
  if(detail)for(const s of [-1,1])close(bp.roof(s*27.1,109.5+.5),.9,.05,'rim of the basin');
  assert.equal(bp.roof(20,-40),undefined,'open quadrangle');
  assert.equal(bp.roof(-20,-40),undefined,'open quadrangle');
  assert.ok(bp.roof(0,-68)>22,'quadrangle portico');
  assert.ok(bp.hit([0,13,-30],[0,0,-1]).z<-72,'open upper portico');
  close(bp.roof(0,-112),25.4,.9,'garden bow');
  assert.ok(bp.count(p=>Math.hypot(p.x,p.z-4.5)<1&&p.y>39)>0,'flagstaff');
  assert.ok(bp.count(p=>p.z>100&&p.y>24.8&&p.y<25.4)>0,'25 m Victoria Memorial');
  assert.equal(bp.roof(0,60),undefined,'open forecourt');
  facing(bp,'buckingham');
  // The memorial stands on its own ground in front of the palace.
  const [own]=landmarkGeometry({...bp.site,bearing:0},0,detail).userData.footings;
  close(own.x,0,.01);close(own.z,109.5,.01);
  bp.dispose();
  checkFacade('buckingham',detail,8);

  const eye=measure('london-eye',detail);
  close(eye.site.bearing,277.3,.05);
  close(eye.site.lat,51.50334,.000002);
  close(eye.site.lon,-.1196748,.000002);
  close(eye.max.y,135,.01);
  for(let i=0;i<32;i++) {
    const a=i*Math.PI/16;
    const p=eye.hit([63.7*Math.sin(a),69+63.7*Math.cos(a),-12],[0,0,1]);
    close(p.z,detail?-4.24:-3.54,.04,'level passenger capsule '+i);
  }
  close(eye.hit([2,69,-20],[0,0,1]).z,-5.15,.02,'spindle');
  assert.equal(eye.hit([12,83,-10],[0,0,1]),undefined,'open spoke field');
  for(const s of [-1,1]) {
    assert.ok(eye.roof(12.6*s,36.5)>3,'A frame footing');
    assert.ok(eye.roof(s*6,52)>4,'backstay anchor');
    assert.ok(eye.count(p=>Math.abs(p.x-60*s)<1.2&&Math.abs(p.y-69)<1.25)>1,'120 m rim');
  }
  eye.dispose();

  const sh=measure('the-shard',detail);
  close(sh.site.lat,51.5044653,.000002);
  close(sh.site.lon,-.0865085,.000002);
  close(sh.max.y,309.6,.03);
  close(sh.max.z-sh.min.z,72.8,.5);
  close(sh.hit([86,20,0],[-1,0,0]).x,27.82,.5,'office section');
  close(sh.hit([86,240,0],[-1,0,0]).x,8.78,.35,'observation platform');
  for(const [x,z] of [[19.07,-23.9],[30.73,-3.64],[30.15,-2.54]])
    assert.equal(sh.roof(x,z),undefined,'station roof outside northeast fold');
  close(sh.hit([19.07,6,-29],[0,0,1]).z,-19.8,.1,'recessed lobby glass');
  assert.ok(sh.hit([16.8,.06,55],[0,0,-1]).z<27.8,'lobby clear of southern block at grade');
  assert.ok(sh.hit([70,.05,-2.91],[-1,0,0]).x<30.05,'station party wall at grade');
  assert.ok(sh.roof(0,0)<290,'open spire');
  for(const [x,z] of [[.18,3.29],[1.69,-2.42],[-2.31,-1.58]])
    assert.ok(sh.count(p=>p.y>309.5&&Math.hypot(p.x-x,p.z-z)<.35),'three separate tips');
  sh.dispose();

  const g=measure('gherkin',detail);
  close(g.site.lon,-.0803321,.000002);
  close(g.site.lat,51.514475,.000002);
  close(g.max.y,180);
  close(g.max.z-g.min.z,56.6,.31);
  for(const [y,r] of [[7,25.56],[66.4,27.77],[160,15.31]])
    close(g.hit([40,y,0],[-1,0,0]).x,r,.3,'convex glass elevation');
  for(let k=0;k<6;k++)for(let j=1;j<4;j++) {
    const a=(60*k+10*j)*Math.PI/180;
    assert.ok(g.count(p=>Math.abs(p.y-j*8.3)<.01&&Math.abs(p.x*Math.cos(a)-p.z*Math.sin(a))<.01&&
      p.z*Math.cos(a)+p.x*Math.sin(a)>25),'rotating light wells');
  }
  g.dispose();

  const sp=measure('st-pauls',detail);
  close(sp.site.lon,-.098311,.000002);
  close(sp.site.lat,51.5137871,.000002);
  close(sp.site.bearing,84,.1);
  close(sp.max.z-sp.min.z,169.2,.2,'length over steps');
  close(sp.max.y,111.6);
  close(sp.roof(0,0),111.6,.05,'cross');
  close(sp.roof(0,39),36,.02,'nave');
  close(sp.roof(33,0),36,.02,'transept');
  assert.ok(sp.count(p=>Math.abs(p.y-65.5)<.001&&Math.abs(Math.hypot(p.x,p.z)-17.31)<.01)>=32,'dome springing');
  assert.ok(sp.count(p=>Math.abs(p.y-84.8)<.001)>12,'Golden Gallery');
  for(let i=0;i<32;i++) {
    const a=i*Math.PI/16;
    assert.ok(sp.count(p=>Math.abs(p.y-42)<.01&&Math.hypot(p.x-19.12*Math.sin(a),p.z-19.12*Math.cos(a))<.75),'peristyle column '+i);
  }
  for(const s of [-1,1])close(sp.roof(s*20.28,77.22),65.96,.01,'west tower');
  assert.ok(sp.count(p=>p.z>83.6&&Math.abs(Math.hypot(p.x-20.28,p.y-36.48)-2.7)<.01)>=12,'5.4 m clock');
  sp.dispose();
}
{
  // The model carries the road. No second one is generated through it, and
  // the streets on both shores stay.
  const job={x:8188,y:5448},span=40030228.88*Math.cos(51.5055*Math.PI/180)/16384;
  const lon=-.0753419,lat=51.5055426,a=22.65*Math.PI/180;
  const x=((180+lon)*16384/360-job.x-.5)*span;
  const z=(8192*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)-job.y-.5)*span;
  const along=(d,side=0)=>({x:x-d*Math.sin(a)+side*Math.cos(a),z:z+d*Math.cos(a)+side*Math.sin(a)});
  const road=(...points)=>({kind:'road',level:1,width:18,points,length:900,start:{},end:{}});
  const left=unclaimed([road(along(-400),along(0),along(500))],job,span);
  assert.equal(left.length,2,'an approach on each shore');
  close(left.reduce((n,r)=>n+r.length,0),900-373.4,1);
  assert.equal(unclaimed([road(along(-400,90),along(500,90))],job,span)[0].length,900,'the next street');
}
console.log('PASS Tower Bridge crossing, Westminster and Buckingham palaces, London Eye pods and truss, Shard crown, Gherkin spiral, St Paul’s galleries and clock');
