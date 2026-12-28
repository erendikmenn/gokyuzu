// The same x/z projection and index as buildGround, using the optional local airport files.
import { readFileSync, existsSync } from 'node:fs';
import { Colliders } from '../src/world-sf/colliders.js';

export function loadField(map, icao, { paint=false }={}) {
  const base = new URL('../assets/' + map + '/airports/' + icao.toLowerCase(), import.meta.url);
  if (!existsSync(new URL(base + '.json')) || !existsSync(new URL(base + '.bin'))) return null;
  const meta = JSON.parse(readFileSync(new URL(base + '.json')));
  const buf = readFileSync(new URL(base + '.bin'));
  function array(k) {
    const [off, n, type] = meta.arrays[k];
    return new ({ u8: Uint8Array, u16: Uint16Array, u32: Uint32Array, f32: Float32Array }[type])(buf.buffer, buf.byteOffset + off, n);
  }
  const children = [];
  for (const key of ['taxiway', 'apron', 'pad']) {
    const k = 'surf.' + key;
    if (!meta.arrays[k + '.p']) continue;
    const src = array(k + '.p'), pos = new Float32Array(src.length / 2 * 3);
    for (let i = 0; i < src.length / 2; i++) { pos[3 * i] = src[2 * i]; pos[3 * i + 2] = src[2 * i + 1]; }
    children.push({ name: 'apt-' + key, geometry: { attributes: { position: { array: pos } }, index: { array: array(k + '.i') } } });
  }
  if (paint && meta.arrays['marks.p']) {
    const src=array('marks.p'),kind=array('marks.c'),pos=new Float32Array(kind.length*3),color=new Float32Array(pos.length);
    for(let i=0;i<kind.length;i++) {
      pos[3*i]=src[2*i];pos[3*i+2]=src[2*i+1];
      if(kind[i]===1)color.set([.92,.55,.035],i*3);
    }
    children.push({name:'apt-marks',geometry:{attributes:{position:{array:pos},color:{array:color}},index:{array:array('marks.i')}}});
  }
  const colliders = new Colliders();
  const world = { getGroundHeight: () => 3, isWater: () => false, isOnRunway: () => false, hitTest: (...args) => colliders.hitTest(...args) };
  colliders.addAirport(meta, { terrain: { getHeight: world.getGroundHeight } });
  return { apt: { meta, ground: { children,getObjectByName:name=>children.find(c=>c.name===name) } }, world };
}
