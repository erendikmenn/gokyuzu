import assert from 'node:assert/strict';
import { Group, BoxGeometry, Mesh, MeshStandardMaterial } from 'three';
import { buildProps, prefetchProps } from '../src/world-sf/airports_props.js';
import { airportFiles } from '../src/world-sf/airports_ground.js';

function source(){
  const scene = new Group(), tag = new Group();
  tag.name = 'tug';
  const lens = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  lens.name = 'tug_lamp';
  tag.add(lens,new Mesh(new BoxGeometry(),new MeshStandardMaterial()));
  scene.add(tag);
  let calls = 0;
  const cached = new Map();
  return { lens, requests: () => calls, loadGLTF(url) {
    if (!cached.has(url)) {
      calls++;
      cached.set(url,Promise.resolve({scene}));
    }
    return cached.get(url);
  }};
}
const meta = {icao:'KSFO', origin:[0,0], props:[{t:'tug', x:0, z:100}]};
const region = host => ({
  loader: {loadGLTF(){assert.fail('shared props must bypass the landmark scene cache');}},
  airportPropsLoader: host, terrain:{getHeight:()=>4}
});
const host = source(), a = region(host);
const url = new URL('../' + airportFiles.props,import.meta.url).href;
await host.loadGLTF(url);
prefetchProps(a);
const [one, two] = await Promise.all([buildProps(meta,a), buildProps(meta,a)]);
assert.equal(host.requests(),1);
assert.equal(one.batch.material,two.batch.material);
assert.equal(one.lamps.length,1);
assert.notEqual(one.lamps[0],host.lens.material);
assert.notEqual(one.lampMeshes[0].geometry,host.lens.geometry);
let disposed = 0;
host.lens.material.addEventListener('dispose',()=>disposed++);
one.lamps[0].emissiveIntensity = 5;
one.lamps[0].dispose();
assert.equal(disposed,0);
assert.equal(host.lens.material.emissiveIntensity,1);
const next = await buildProps(meta,region(host));
assert.notEqual(next.lamps[0],one.lamps[0]);
assert.notEqual(next.batch.material,one.batch.material);
assert.equal(host.requests(),1);
const replacement = source();
await buildProps(meta,region(replacement));
assert.equal(replacement.requests(),1);
console.log('PASS ground vehicles share an immutable source and release only region-local lamps and batch materials');
const stable = source();
let fail = true;
const flaky = region({loadGLTF(url){
  if(fail) { fail = false; return Promise.reject(new TypeError('Failed to fetch')); }
  return stable.loadGLTF(url);
}});
await assert.rejects(buildProps(meta,flaky),/Failed to fetch/);
assert.ok(await buildProps(meta,flaky));
assert.equal(stable.requests(),1);
console.log('PASS interrupted reads retry through the same host without keeping the rejection');
