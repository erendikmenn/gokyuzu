import assert from 'node:assert/strict';
import { close, facing, measure, checkThresholds, checkFacade } from './world-landmark-measure.mjs';

for(const detail of [false,true]) {
  const nd=measure('notre-dame',detail);
  close(nd.site.lon,2.349912,.000002);
  close(nd.site.lat,48.853004,.000002);
  close(nd.site.bearing,114.65,.1);
  close(nd.max.x-nd.min.x,48);
  close(nd.max.z-nd.min.z,127);
  close(nd.max.y,96);
  for(const x of [-14.1,13.2])close(nd.roof(x,55),69,.12,'flat west tower');
  close(nd.roof(0,60),45,.2,'open gap above gallery');
  close(nd.roof(0,-3.1),96,.01,'crossing fleche');
  close(nd.roof(0,28),45,.4,'long ridge');
  close(nd.roof(14,-3.1),45,.14,'transverse ridge');
  assert.ok(nd.roof(6,28)<37,'pitched lead roof');
  assert.ok(nd.roof(0,-61)>10 && !nd.roof(17,-61),'round chevet');
  assert.ok(nd.count(p=>p.z>=61.55 && Math.abs(Math.hypot(p.x,p.y-27.64)-4.85)<.01)>=12,'9.7 m west rose');
  for(const s of [-1,1]) {
    assert.ok(nd.count(p=>p.x*s>23.55 && Math.abs(Math.hypot(p.z+3.1,p.y-25.25)-6.55)<.01)>=10,'13.1 m transept rose');
    // Far geometry must retain the smaller openings as well as the big
    // massing. Check on the walls themselves, between successive flyers.
    for(let j=0;j<7;j++) {
      const z=4.9+(48-4.9)*(j+.5)/7;
      close(nd.hit([s*25,4,z+1.17],[-s,0,0]).x,22.065*s,.01,'paired aisle windows');
      assert.ok(Math.abs(nd.hit([s*12,24.2,z],[-s,0,0]).x)>7.51,'clerestory');
    }
    assert.ok(nd.hit([s*14,17.2,66],[0,0,-1]).z>62.75,'gallery of kings');
    assert.ok(nd.hit([s*11.82,24.2,66],[0,0,-1]).z>61.55,'paired lancets');
    const beneath=nd.hit([s*17,19,48],[0,0,-1]);
    assert.ok(beneath && beneath.z<6,'open passage under nave flyers');
    assert.ok(nd.roof(s*17,23.37)>22,'stone flyer above aisle roof');
  }
  if(detail) {
    for(const x of [-13.86,-1.58,0,1.58,13.86])
      assert.ok(nd.hit([x,23.36,67],[0,0,-1]).z>62.58,'statue in front of the rose gallery');
    assert.ok(nd.count(p=>p.y>50&&p.y<63&&p.z>61.52)>90,'high recessed belfry openings');
    for(const x of [-14,0,13.7])assert.ok(nd.count(p=>Math.abs(p.x-x)<4 && p.z>61.6 && p.y>5 && p.y<14)>28,'carved portal');
    for(const [x,w,n] of [[-14,8.3,4],[0,10.7,6],[13.7,8.3,4]]) {
      const throat=w*(x===0?.216:.247);
      for(const s of [-1,1]) {
        let prev=61.5;
        for(let i=0;i<n;i++) {
          const u=x+s*(throat+(w/2-throat)*(i+.5)/n);
          const front=y=>nd.hit([u,y,66],[0,0,-1]).z;
          assert.ok(front(3.3)>front(1.48)+.07,'projecting jamb figure');
          assert.ok(front(3.3)>prev+.08,'splayed row of statues');
          prev=front(3.3);
        }
      }
    }
  }
  nd.dispose();
  checkFacade('notre-dame',detail,60);

  const lp=measure('louvre-pyramid',detail);
  close(lp.site.lon,2.3358551,.000002);
  close(lp.site.lat,48.8610129,.000002);
  close(lp.site.bearing,20.55,.1);
  close(lp.max.y,45.7,.01,'Pavillon de l’Horloge');
  close(lp.roof(0,0),21.65,.01,'glass apex');
  for(const s of [-1,1]) {
    close(lp.roof(s*8.75,0),11,.2,'35 m glass base');
    close(lp.roof(0,s*8.75),11,.2);
  }
  for(const [x,z] of [[.4,-45.4],[.1,45.6],[46,.2]]) {
    close(lp.roof(x,z),5,.01,'satellite pyramid');
    assert.ok(!lp.roof(x+4,z+4),'diagonal footprint');
  }
  for(const [x,z] of [[28,0],[0,26],[0,-26],[27,29],[27,-29],[-21,31],[-21,-31]])
    close(lp.roof(x,z),.46,.01,'triangular basin');
  // The roofs stand on the walls of the city, which end at 21 m.
  for(const [x,z,y] of [[-290,-153,28.9],[50,-73,28.7],[282,20,28.4],[0,75,42.7],[138,0,45.7],[-363,137,43.7]])close(lp.roof(x,z),y,.1,'palace '+x);
  assert.equal(lp.hit([50,10,0],[0,0,-1])===undefined,detail,'walls only until the city draws them');
  assert.equal(lp.roof(205,0),undefined,'Cour Carrée');
  assert.equal(lp.hit([-260,3,1.2],[1,0,0]).x>-200,true,'open middle arch of the Carrousel');
  assert.equal(lp.roof(-32,0),undefined,'approach kept clear');
  assert.ok(lp.count(p=>p.y>3 && p.y<19 && Math.abs(p.z)<18 && Math.abs(p.x)<18)>(detail?2000:340),'diamond glazing and steel ribs');
  close(lp.roof(-18.15,0),4.25,.25,'west entry canopy');
  lp.dispose();

  const tm=measure('montparnasse',detail);
  close(tm.max.y,210,.1);
  close(tm.max.x-tm.min.x,39,1.2,'bowed long sides');
  close(tm.max.z-tm.min.z,61.7,1.2);
  for(const s of [-1,1]) {
    // Both long curtain walls bow outwards. Each end folds into a slot.
    const at=z=>Math.abs(tm.hit([s*30,100.6,z],[-s,0,0]).x);
    assert.ok(at(1)>at(12.6)+.6 && at(12.6)>at(20)+.9,'convex curtain wall');
    const end=x=>Math.abs(tm.hit([x,100.6,s*40],[0,0,-s]).z);
    assert.ok(end(11)>end(5)+1.8 && end(5)>end(0)+1.3,'folded end wall and slot');
    close(end(0),26.1,.05);
  }
  close(tm.roof(16,3),206.3,.01,'viewing terrace');
  assert.ok(tm.count(p=>p.y===15*3.5)>8 && tm.count(p=>p.y===203)>40,'storeys to the crown');
  facing(tm,'montparnasse');
  tm.dispose();

  // Heights are above the crypt moat, which lies 10 m below the relief.
  const sc=measure('sacre-coeur',detail), moat=-10;
  close(sc.site.lon,2.3430318,.000002);
  close(sc.site.lat,48.8866703,.000002);
  assert.equal(sc.site.sinkM,-moat);
  close(sc.max.y,moat+90.2,.05,'bell tower cross');
  close(sc.max.x-sc.min.x,49.7,.8,'transepts');
  assert.ok(sc.count(p=>Math.hypot(p.x,p.z)<1&&Math.abs(p.y-moat-89)<.05)>2,'main dome cross');
  // Medians of the IGN LiDAR HD surface, in metres above the same moat.
  close(sc.roof(0,10.2),moat+60.5,1.2,'ovoid dome');
  close(sc.roof(0,24),moat+37,1.2,'nave ridge');
  close(sc.roof(7,24),moat+31,1.2,'nave eaves');
  close(sc.roof(20,0),moat+36,1.2,'transept ridge');
  close(sc.roof(16,23),moat+22,1.2,'south aisle');
  close(sc.roof(0,36),moat+18,1.2,'portico terrace');
  close(sc.roof(0,-34),moat+31,1.2,'choir dome');
  for(const s of [-1,1])for(const z of [-13.9,13.7]) {
    assert.ok(sc.roof(s*14.2,z)>moat+55,'corner lantern');
    close(sc.roof(s*18.6,z),moat+39.4,2.2,'corner dome');
  }
  close(sc.roof(3.4,-49.4),moat+66.3,.2,'square bell tower');
  assert.ok(sc.roof(0,-54.9)>moat+89,'bell tower lantern');
  for(const x of [-5.28,0,5.28]) {
    assert.ok(sc.hit([x,moat+9,60],[0,0,-1]).z<34.2,'open portico arch');
    assert.ok(sc.hit([x+2.65,moat+9,60],[0,0,-1]).z>38.9,'portico pier');
  }
  for(const s of [-1,1])assert.ok(sc.roof(s*9.35,36.9)>moat+20.5,'bronze rider');
  assert.ok(sc.roof(0,45.5)<moat+6.4,'steps down the hill');
  facing(sc,'sacre-coeur');
  sc.dispose();
  checkFacade('sacre-coeur',detail,15);

  const iv=measure('invalides',detail);
  close(iv.site.lon,2.31254,.000002);
  close(iv.site.lat,48.855027,.000002);
  close(iv.max.y,107,.05,'dome cross');
  close(iv.max.z-iv.min.z,139,2,'both churches');
  // Medians of the IGN LiDAR HD height above ground.
  for(const [r,y] of [[7,69.4],[10,66.1],[12,62.5]])close(iv.roof(r*Math.sin(.26),r*Math.cos(.26)),y,.9,'dome shell');
  close(iv.roof(17,.2),28,5.5,'drum foot');
  close(iv.roof(20,16),27,.8,'church terrace');
  close(iv.roof(0,31.9),31.5,.8,'entrance pediment');
  close(iv.roof(0,-28.4),32,.8,'sanctuary dome');
  close(iv.roof(-.2,-75),34.8,.6,"soldiers' church ridge");
  close(iv.roof(7,-75),26,.8,"soldiers' church eaves");
  assert.ok(iv.roof(10.5,-70)<17,'low aisles');
  for(const s of [-1,1])close(iv.roof(s*12.2,-37.5),15.2,.6,'side chapel');
  // Eight buttresses stand forward of the twelve paired columns.
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6, r=17.3, y=iv.roof(r*Math.sin(a),r*Math.cos(a));
    assert.ok(i%3?y>46:y<34,'drum buttress '+i);
  }
  assert.ok(iv.hit([0,20,60],[0,0,-1]).z<29.7,'open upper portico');
  assert.ok(iv.hit([2.95,20,60],[0,0,-1]).z>31.5,'portico column');
  if(detail)assert.equal(iv.hit([.65,77,60],[0,0,-1]),undefined,'open lantern arches');
  facing(iv,'invalides');
  iv.dispose();
  checkFacade('invalides',detail,5);
}
checkThresholds('notre-dame',[[-14,62,8.3],[0,62,10.7],[13.7,62,8.3]]);
console.log('PASS Paris cathedral dimensions, openings, roses and roofs, Louvre glazing, entrance and seven basins, Montparnasse plan and terrace, Sacré-Cœur domes and portico, Invalides dome, drum and churches');
