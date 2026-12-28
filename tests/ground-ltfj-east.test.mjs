// Verify the surveyed end of the original 06R/24L layout in both regional
// and world rendering. Optional local original airport pack.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { east } from '../src/world-sf/ltfj-east-data.js';
import { terrainSurface } from '../tools/geo/airport_refine.mjs';
import { LAYERS, readArrays } from '../src/world-sf/airports_ground.js';
import { restoreEast } from '../src/world-sf/ltfj-east.js';
import { loadField } from './ground-field.mjs';
import { pavement } from '../src/ground/guidance.js';

const file = new URL('../assets/ist/airports/ltfj.bin', import.meta.url);
if (!existsSync(file)) {
  console.log('SKIP missing Istanbul pack');
  process.exit(0);
}
const {apt} = loadField('ist','LTFJ',{paint:true});
const raw = JSON.parse(readFileSync(new URL('ltfj.json', file)));
const b = readFileSync(file);
const a = readArrays(raw, b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
const runway = a['surf.runway.i'];
const meta = restoreEast(raw,a);
assert.equal(restoreEast(meta,a),meta,'do not patch a complete pack again');
assert.equal(a['surf.runway.i'],runway);
assert.equal(a['marks.p'].length, 2*a['marks.c'].length);
assert.equal(a['marks.e16'].length, 4*a['marks.c'].length);
for (const key of ['hdg','mode','param']) assert.equal(a['lights.'+key].length,a['lights.type'].length);
assert.equal(a['lights.pos'].length,3*a['lights.type'].length);
for (const key of ['surf.taxiway','surf.shoulder','marks']) {
  assert.ok(a[key+'.i'].every(i => i*2<a[key+'.p'].length));
}
const paved = pavement(apt,{x:31070,z:13240},250);
const marks = apt.ground.getObjectByName('apt-marks');
const painted = pavement({meta,ground:{children:[{...marks,name:'apt-taxiway'}]}},{x:31070,z:13240},250);
// Actual holding position nodes on A10/A11. © OpenStreetMap contributors,
// ODbL. Coordinates on the original Galata UTM grid, independent of the delta.
for (const [ref,x,z,u,v] of [
  ['A10',30987.39,13249.02,31009.95,13292.55],
  ['A11',31074.11,13204.14,31096.63,13247.77],
]) {
  assert.equal(meta.signs.filter(s=>s.s==='loc' && s.t===ref).length,1);
  const length=Math.hypot(u-x,v-z),dx=(u-x)/length,dz=(v-z)/length;
  for(let d=0;d<length;d++){
    const p={x:x+d*dx,z:z+d*dz};
    for(const r of [-9,0,9]) assert.ok(paved({x:p.x-r*dz,z:p.z+r*dx}),ref+' lane '+d);
    assert.ok(painted(p),ref+' centre paint '+d);
  }
  const lamp=(t,radius)=>a['lights.type'].some((k,i)=>k===t &&
    Math.hypot(a['lights.pos'][3*i]+meta.origin[0]-u,a['lights.pos'][3*i+1]+meta.origin[1]-v)<radius);
  assert.ok(lamp(11,55) && lamp(12,35) && lamp(13,20),ref+' blue edge, green centre and guard lights');
}
// A valid 2D footprint can still disappear where a 40 m flat triangle
// straddles a terrain ridge. Probe the draped faces against the real DEM.
const terrain = new URL('../terrain/',file);
if (existsSync(new URL('index.json',terrain))) {
  const ground = terrainSurface(fileURLToPath(terrain));
  for (const key of ['taxiway','shoulder','marks']) {
    const {p,i} = east[key];
    const v = Array.from({length:p.length/2},(_,j) => {
      const x=meta.origin[0]+Math.fround(p[j*2]/100), z=meta.origin[1]+Math.fround(p[j*2+1]/100);
      return {x,z,y:ground(x,z)+LAYERS[key].off};
    });
    let clearance=Infinity;
    for (let j=0; j<i.length; j+=3) {
      const a=v[i[j]], b=v[i[j+1]], c=v[i[j+2]];
      const dx=b.x-a.x, dz=b.z-a.z, ux=c.x-a.x, uz=c.z-a.z;
      assert.ok(dz*ux > dx*uz, key+' reversed face '+j/3);
      const n=Math.max(3,Math.ceil(Math.max(Math.hypot(dx,dz),Math.hypot(ux,uz),Math.hypot(ux-dx,uz-dz))));
      for(let r=0; r<=n; r++) for(let s=0; s<=n-r; s++) {
        const y=a.y+(b.y-a.y)*r/n+(c.y-a.y)*s/n;
        clearance=Math.min(clearance,y-ground(a.x+(dx*r+ux*s)/n,a.z+(dz*r+uz*s)/n));
      }
    }
    assert.ok(clearance>0,key+' under terrain: '+clearance);
  }
}
// The grass island between the two real exits must remain grass.
assert.ok(!paved({x:31051,z:13258}));
console.log('PASS LTFJ original 06R/24L, A10 and A11 pavement, markings, signs and night lights');
