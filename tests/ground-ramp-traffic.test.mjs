import assert from 'node:assert/strict';
import { station, serviceRoads, towVehicle, rad } from '../src/ground/ramp-traffic.js';
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const same = (a,b) => assert.ok(distance(a,b) < 1e-6, JSON.stringify({a,b}));
const heading = (a,b) => assert.ok(Math.cos((a.h-b.h)*rad) > .99999);

for (const h of [0, 45, 90, 179, 277, 359]) {
  const stop = { x: 1478, z: -692, h };
  for (const id of ['a320neo', 'a350', 'b737']) {
    const roads = serviceRoads(stop,id);
    const { bays, layout } = roads;
    for (const p of [stop, station(stop, .92, -.8, 2), station(stop, -.4, .42, -1.6)]) {
      const path = roads.approach(p);
      const [d, r] = layout.door;
      same(path.stairs(0), bays.stairs);
      same(path.tanker(0), bays.tanker);
      same(path.train(0)[0], bays.train);
      same(station(path.stairs(1), -4.34), station(p, d, r));
      const [tractor, first, last] = path.train(1);
      same(first, station(p, layout.hold[0], id === 'a350' ? 8 : 6.6));
      heading(first, p);
      same(last, station(first, -3.85));
      same(tractor, station(first, 3.85));
      let prev, articulated = false;
      for (let i = 0; i <= 200; i++) {
        const k = i / 200;
        const train = path.train(k);
        const poses = [...train, path.stairs(k), path.tanker(k)];
        for (let j = 1; j < train.length; j++) {
          const d = distance(train[j], train[j-1]);
          assert.ok(d > 3.5 && d < 3.86, 'trailer spacing ' + d);
          articulated ||= Math.cos((train[j].h-train[j-1].h)*rad) < .98;
        }
        if (prev) {
          poses.forEach((q,j) => assert.ok(distance(q,prev[j]) < .34, 'vehicle jump'));
        }
        prev = poses;
      }
      assert.ok(articulated, 'each trailer follows the bend');
    }
    for (const exit of [station(stop,-52), station(stop,-89,-28,-90), station(stop,-105,18,78)]) {
      const tow = towVehicle(bays.tug);
      same(tow(null,.1).pose,bays.tug);
      let prev;
      for (let i=0;i<=80;i++) {
        const {pose,bar} = tow({phase:'hook',tug:i/80,guide:{p:stop}}, .1);
        if (bar) same(pose, station(stop,5.4));
        if (prev) assert.ok(distance(pose,prev)<.4);
        prev=pose;
      }
      for (const a of [-.59,-.12,0,.42,.76,0]) {
        const {pose,bar} = tow({phase:'towing',tug:1,towAngle:a,guide:{p:exit}}, .1);
        assert.equal(bar,1);
        same(pose, station({...exit,h:exit.h+a/rad},5.4));
        same(station(pose,5.4),exit);
        prev=pose;
      }
      for (let i=1;i<=90;i++) {
        const {pose,bar} = tow({phase:'unhook',tug:1-i/90,guide:{p:stop}}, .1);
        if (bar) same(pose,station(exit,5.4));
        assert.ok(distance(pose,prev)<.38);
        prev=pose;
      }
      const side = (prev.x-exit.x)*Math.cos(exit.h*rad)+(prev.z-exit.z)*Math.sin(exit.h*rad);
      assert.ok(Math.abs(side)>11.9,'tug must clear the taxi axis');
      for(let i=0;i<700;i++) {
        const {pose} = tow(null,.1);
        assert.ok(distance(pose,prev)<.34,'no teleport when the panel closes');
        const delta=Math.abs(Math.atan2(Math.sin((pose.h-prev.h)*rad),Math.cos((pose.h-prev.h)*rad)));
        assert(delta < .054, 'no pivot on return to bay');
        prev=pose;
      }
      same(prev,bays.tug);
      heading(prev,bays.tug);
    }
  }
}
console.log('PASS ramp paths: 3 airframes, 6 headings, off-centre stops, articulated train, curved tow and return');
