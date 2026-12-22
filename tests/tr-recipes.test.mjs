// The terminals modelled one by one: every recipe finds its building in the layout and its body in the field's file.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { readGlb } from '../tools/assets/lib/glb.mjs';
import { RECIPES, isBare } from '../tools/geo/tr/terminal/recipes.mjs';
import { TOWERS } from '../tools/geo/tr/terminal/towers.mjs';
import { arch, heightAt, inset } from '../tools/geo/tr/terminal/shapes.mjs';

const P = arch(-10, 10, 5, 4, 8);
assert.equal(heightAt(P, 0), 9);
assert.equal(heightAt([...P].reverse(), 0), 9);
assert.equal(heightAt(P, -40), 5);
for (const Q of [P, [...P].reverse()]) assert.ok(inset(Q, 1)[4][1] < 8.01, 'the inner skin lies below the outer one');

const dir = new URL('../assets/tr/airports/', import.meta.url);
let halls = 0;
for (const [icao, r] of Object.entries(RECIPES)) {
  if (r.tower) assert.equal(typeof TOWERS[r.tower.kind], 'function', icao);
  const base = new URL(icao.toLowerCase(), dir);
  if (!existsSync(new URL(base+'.json'))) continue;
  const meta = JSON.parse(readFileSync(new URL(base+'.json'))), { json: g } = readGlb(readFileSync(new URL(base+'_buildings.glb')));
  const root = name => g.nodes.find(n => n.name === name), names = Object.keys(r.halls).map(id => 'terminal_'+id);
  for (const id of Object.keys(r.halls)) assert.ok(meta.buildings.some(b => b.id === id), `${icao}: ${id} is no longer in the layout`);
  for (const name of [...names, ...(r.tower ? ['tower_generic'] : [])]) {
    const node = root(name);
    assert.ok(node?.children?.length, `${icao}: ${name} has no architecture`);
    assert.equal(node.mesh === undefined, isBare(icao, name), `${icao}: ${name} plain body`);
    const boxes = node.children.flatMap(c => g.meshes[g.nodes[c].mesh].primitives.map(p => g.accessors[p.attributes.POSITION]));
    const top = Math.max(...boxes.map(a => a.max[1])), foot = Math.min(...boxes.map(a => a.min[1]));
    assert.ok(top > 7 && top < 60 && foot > -4 && (foot <= .5 || !isBare(icao, name)), `${icao}: ${name} from ${foot} to ${top} m`);
    halls++;
  }
}
console.log(`PASS terminals with a recipe: ${Object.keys(RECIPES).length} fields, ${halls} bodies checked`);
