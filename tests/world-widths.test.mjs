import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {regionalWidths} from '../src/maps/world/widths.js';
import {createWorldAirports} from '../src/maps/world-airports/index.js';
import {createContinuous} from '../src/maps/world/continuous.js';
const loadJSON=async p=>JSON.parse(await readFile(p,'utf8'));
const tr=(await loadJSON('data/tr/airfields.json')).airfields;
const adjust=regionalWidths(tr);
const local=tr.find(f=>f.icao==='LTBJ').runways[0];
const [a,b]=local.ends;
const im={id:'LTBJ',country:'TR',runways:[{a,b,aIdent:a.ident,bIdent:b.ident,widthM:44.806,lengthM:local.length}]};
assert.equal(adjust(im).runways[0].widthM,45);
for (const bad of [{widthM:42},{aIdent:'99'},{lengthM:2010},{a:{...a,lat:a.lat+.05}}])
  assert.equal(adjust({...im,runways:[{...im.runways[0],...bad}]}).runways[0].widthSource,undefined);
if (process.argv.includes('--snapshot')) {
  const db=createWorldAirports({baseURL:'.cache/world-airports',loadJSON});
  const pair=await Promise.all(['LTAC','LTBJ'].map(async id=>adjust(await db.get(id))));
  for (const mode of ['full','arrival']) {
    const t=createContinuous(pair,mode);
    assert.ok(!t.error,t.error);
    t.step(86400);
    assert.equal(t.phase,'complete');
  }
}
console.log('PASS cross-check local metre widths and reject mismatches');
