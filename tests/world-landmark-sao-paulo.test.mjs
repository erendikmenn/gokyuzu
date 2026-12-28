import assert from 'node:assert/strict';
import { close, measure } from './world-landmark-measure.mjs';

for(const detail of [false,true]) {
  function survey(id,x,y,bearing,top) {
    const m=measure(id,detail);
    close(m.site.lon,x,.000002);
    close(m.site.lat,y,.000002);
    close(m.site.bearing,bearing,.1);
    close(m.max.y,top,.05,id+' height');
    return m;
  }

  const se=survey('catedral-da-se',-46.634364,-23.551256,203.7,92);
  close(se.max.x-se.min.x,46,.2);
  close(se.max.z-se.min.z,111,1.4,'main church including mouldings');
  for(const s of [-1,1]) {
    close(se.roof(14.95*s,46.25),92,.01,'copper steeple and cross');
    assert.ok(se.roof(19*s,46.25)<70,'spire narrows towards the top');
  }
  close(se.roof(0,46),43.25,.1,'gable between the belfries');
  close(se.roof(0,-1.6),65,.01,'lantern');
  close(se.roof(9,-1.6),56,.5,'curvature of the octagonal dome');
  assert.ok(se.count(p=>Math.abs(p.y-44)<.01&&Math.abs(Math.hypot(p.x,p.z+1.6)-13.5)<.01)>=8,'27 m cupola');
  assert.ok(se.count(p=>p.z>49.35&&Math.abs(Math.hypot(p.x,p.y-24.7)-4.42)<.01)>10,'rose window');
  assert.ok(se.roof(0,-58)>14&&!se.roof(13,-58),'apse narrows');
  se.dispose();

  const masp=survey('masp',-46.6559635,-23.5614993,44,25);
  for(const x of [-37,37])for(const z of [-8.3,9.3]) {
    close(masp.roof(x,z),25,.01,'red portico');
    close(masp.hit([x,4,z+5],[0,0,-1]).z,z+1.42,.01,'pier');
  }
  close(masp.hit([-2,0,0],[0,1,0]).y,8,.01,'soffit');
  for(const x of [-34,-2,28,34])assert.equal(masp.hit([x,4,20],[0,0,-1]),undefined,'vão livre');
  close(masp.hit([0,13,20],[0,0,-1]).z,15,.25,'30 m deep curtain wall');
  masp.dispose();

  const copan=survey('copan',-46.6444673,-23.5465969,0,115);
  for(const [x,z] of [[-52,30],[-40,3],[-18,-13],[0,-10],[8,-9],[32,-20],[46,-36]])
    close(copan.roof(x,z),110,.1,'S ribbon');
  for(const [x,z] of [[22,-23],[-53,-6]])assert.equal(copan.roof(x,z),undefined,'outside S curve');
  close(copan.roof(47,11),20,.1,'arcade behind the tower');
  if(detail)assert.ok(copan.count(p=>p.z<-13&&p.y>15&&p.y<108)>3000,'sun-breaker slabs');
  copan.dispose();

  const farol=survey('altino-arantes',-46.6341119,-23.5458002,42,161.22);
  for(const [x,z,y] of [[-6,18,48],[0,13,94.4],[0,8,131],[4.4,6,135],[0,4.7,140.52],[0,0,161.22]])
    close(farol.roof(x,z),y,.04,'stepped tower and flagpole');
  assert.ok(farol.count(p=>p.y>155&&p.x>6)>3,'projecting flag');
  farol.dispose();

  const italia=survey('edificio-italia',-46.6435714,-23.5455273,15,165);
  close(italia.roof(-1.3,0),165,.05,'restaurant');
  close(italia.roof(-1.3,25),158,.1,'rounded terraces');
  close(italia.roof(8,0),158,.1,'wide waist');
  close(italia.roof(8,20),14.8,.1,'podium');
  assert.equal(italia.roof(-13,10),undefined,'adjacent lot');
  italia.dispose();

  const mart=survey('martinelli',-46.6352222,-23.5455273,30,105);
  for(const x of [-31,-11,7,24])close(mart.roof(x,-12),87.9,.1,'projecting bays');
  for(const x of [-21,-2,16])assert.equal(mart.roof(x,-12),undefined,'north light well');
  assert.equal(mart.roof(16,12),undefined,'south light well');
  close(mart.roof(-8,0),105,.01,'rooftop villa');
  mart.dispose();
}
console.log('PASS São Paulo twin spires and cupola, MASP span, Copan ribbon, Farol, Itália and Martinelli sections');
