import assert from 'node:assert/strict';
import { openTaxiPaths, reserveArrival } from '../src/ground/stands.js';

const origin = [100, -7800];
const local = p => ({x: p.z - 2100, z: -p.x + 6200});
const at = (x,z = 0) => ({x:6200-z-origin[1],z:2100+x+origin[0]});
const occupied = x => ({x,z:-13,h:0,cls:'narrow',occ:true});
const field = {origin,stands:[occupied(165),occupied(100),occupied(133),{...occupied(-80),occ:false}]};
const saved = structuredClone(field);
const lane = [at(-200),at(0),at(109),at(300)];
const outside = [at(-200,60),at(300,60)];
const corner = [at(100),at(100,110),at(260,110)];
const connector = [at(160),at(300)];
connector.apronExit = true;
const chart = [lane,outside,corner,connector];
const routes = openTaxiPaths(field,chart,local,65);
assert.deepEqual(field,saved,'the park and colliders are unchanged');
assert.equal(lane.length,4);
assert.equal(routes.length,4,'drop a clipped apron link and keep only connected fragments');
assert.deepEqual(routes[0],[lane[0],lane[1],at(80)]);
assert.deepEqual(routes[1],[at(185),lane[3]]);
assert.equal(routes[2],outside,'do not modify a neighbouring open lane');
assert.deepEqual(routes[3],[at(100,24),corner[1],corner[2]]);
assert.equal(openTaxiPaths({...field,stands:[]},chart,local,65),chart);
const near = [[at(-200,49),at(300,49)]];
assert.equal(openTaxiPaths(field,near,local,36)[0],near[0]);
assert.equal(openTaxiPaths(field,near,local,65).length,2);
console.log('PASS plan around occupied stands in the native grid, preserve the free lane and parked fleet');

// A non-contact decoration was positioned on the A7 alley itself. Assign
// it before spawning props, keeping numbered and neighbouring stands intact.
const stop = {x:500,z:800,h:0};
const ramp = {origin:[500,800],stands:[
  {...occupied(70),z:146}, {...occupied(-80),z:146,ref:'N5'},
  {...occupied(300),z:146,occ:false}, {...occupied(450),z:420,occ:false},
]};
const before = structuredClone(ramp);
const survey = () => [[{x:300,z:959},{x:1150,z:959}]];
const assigned = reserveArrival(ramp,stop,survey);
assert.deepEqual(assigned.stands.map(s=>s.occ),[false,true,false,true]);
assert.deepEqual(ramp,before);
assert.deepEqual(reserveArrival(ramp,stop).stands,ramp.stands);
assert.deepEqual(reserveArrival({...ramp,stands:ramp.stands.slice(0,3)},stop,survey).stands,ramp.stands.slice(0,3));
console.log('PASS only the unnamed stand on a known centre line moves, and only to an empty compatible bay');
