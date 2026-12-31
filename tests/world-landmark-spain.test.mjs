import assert from 'node:assert/strict';
import { close, facing, lifted, measure } from './world-landmark-measure.mjs';

for(const detail of [false,true]) {
  // Fourteen of eighteen towers, at the heights the basilica publishes.
  const sf=measure('sagrada-familia',detail);
  close(sf.site.lon,2.1743474,.000002);
  close(sf.site.lat,41.4035886,.000002);
  close(sf.site.bearing,315);
  close(sf.max.y,172.5,.05,'cross of the tower of Jesus Christ');
  assert.ok(sf.count(p=>Math.hypot(p.x,p.z)<8&&p.y>172)>3,'the cross stands on the crossing');
  close(Math.max(...sf.points.filter(p=>p.y>160&&p.y<168).map(p=>p.x)),6.75,.01,'arms 13.5 m across');
  close(Math.max(...sf.points.filter(p=>Math.hypot(p.x,p.z+23.3)<5).map(p=>p.y)),138,1.1,'star of the Virgin Mary');
  for(const [x,z] of [[-11,-11.1],[-11.1,10.6],[10.9,10.7],[11.2,-11.1]])
    close(Math.max(...sf.points.filter(p=>Math.hypot(p.x-x,p.z-z)<1.5).map(p=>p.y)),135,.1,'evangelist');
  for(const [x,z,h] of [[34.2,-15.2,98],[34.2,-7.4,107],[34.2,7.7,107],[34.2,15.2,98],[-36.2,-13.9,107],[-36.2,-6.8,112],[-36.2,7.3,112],[-36.2,14.5,107]])
    close(Math.max(...sf.points.filter(p=>Math.hypot(p.x-x,p.z-z)<1.5).map(p=>p.y)),h,.1,'bell tower');
  assert.ok(sf.points.every(p=>p.z<46||p.y<57),'no tower over the Glory front yet');
  close(sf.roof(0,40),45.5,.6,'roof of the nave');
  assert.ok(sf.roof(-31,-43.2)>36,'west sacristy');
  // The leaning porch of the Passion is open, the Nativity front is deep.
  assert.ok(sf.hit([-80,9,0],[1,0,0]).x>-38,'between the leaning columns');
  assert.ok(sf.hit([80,20,0],[-1,0,0]).x<37,'porch of Charity');
  // From the street one looks up at the lit side of the Passion porch.
  close(sf.hit([-38,14,0],[0,1,0]).y,20.8,.01,'roof of the Passion porch');
  assert.ok(sf.face([-43,14,0],[0,1,0])<0,'its underside is turned down');
  facing(sf,'sagrada-familia');
  sf.dispose();

  // Four ranges of 130 m around a square court, 33 m to the balustrade.
  const pr=measure('palacio-real',detail,false);
  close(pr.site.lon,-3.7142379,.000002);
  close(pr.site.lat,40.4185228,.000002);
  close(pr.site.bearing,4.6);
  close(pr.roof(-64.4,60),33,.05,'balustrade');
  close(pr.hit([0,20,100],[0,0,-1]).z,67.6,.9,'parade front');
  close(pr.hit([-100,20,0],[1,0,0]).x,-57.8,.9,'garden front');
  // Seventeen bays, five of them with a gate below the window.
  for(let i=-8;i<=8;i++)
    assert.equal(pr.hit([.25+i*82.9/17,1,100],[0,0,-1]).z>67.8,[-3,-1,0,1,3].includes(i),'gate in bay '+i);
  close(pr.hit([0,16,0],[1,0,0]).x,25.3,.3,'court');
  close(pr.roof(5,5),.3,.01,'open court');
  close(pr.roof(0,-47.5),29.4+17.6,.05,'lantern of the chapel');
  close(pr.roof(0,140),.25,.01,'level parade ground');
  close(pr.roof(-57.6,140),9.4,.05,'terrace over the western arcade');
  close(pr.roof(70,90),33-1.6,.05,'wing of San Gil under the same cornice');
  facing(pr,'palacio-real');
  lifted('palacio-real',detail,3.4);
  pr.dispose();
}
console.log('PASS landmarks of Spain: towers, fronts and roofs');
