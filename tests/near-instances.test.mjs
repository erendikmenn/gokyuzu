// Small things drawn near the camera only (src/core/near-instances.js): light fixtures, fence posts and wires.
import * as THREE from 'three';
import { NearInstances, standing, thinCaster, zoomOf } from '../src/core/near-instances.js';
import { instancedJob } from '../src/world-sf/airports_drape.js';
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${ok ? '' : more}`); };
const im = new NearInstances(standing(0.07, 0.09, 0.36, 6), new THREE.MeshBasicMaterial(), 500, 900), M = new THREE.Matrix4();
for (let i = 0; i < 500; i++) im.setMatrixAt(i, M.makeTranslation(i * 20, 3, 0));
const inReach = () => { const s = []; for (let i = 0; i < im.count; i++) s.push(im.instanceMatrix.array[i * 16 + 12]); return s; };
im.near(5000, 3, 0); const mid = inReach();
check('those within reach and a step more, none twice', im.visible && mid.length === new Set(mid).size && mid.length >= 91 && mid.length <= 96 && mid.every((x) => Math.abs(x - 5000) <= 945), `${mid.length}`);
im.near(5010, 3, 0); const same = inReach().join() === mid.join(); im.near(5000, 5000, 0); const none = !im.visible && im.count === 0; im.near(5000, 5010, 0); const still = !im.visible; im.near(5000, 3, 0, 0.5);
check('chosen again after a step only; none in reach: not drawn; the reach follows the preset', same && none && still && im.visible && im.count >= 45 && im.count <= 49, `${same} ${none} ${still} ${im.count}`);
{
  // near and far copies: every thing in one of them at least, wherever the camera has gone, few in both
  const fine = new NearInstances(standing(0.07, 0.09, 0.36, 5), im.material, 500, 450), rough = new NearInstances(standing(0.04, 0.04, 1, 3, false), im.material, 500, 2500, 450);
  for (let i = 0; i < 500; i++) { fine.setMatrixAt(i, M.makeTranslation(i * 20, 3, 0)); rough.setMatrixAt(i, M); }
  let gone = 0, both = 0; for (let k = 0; k < 300; k++) { const x = 3000 + k * 7; fine.near(x, 3, 0); if (k % 5 === 0) rough.touched(); rough.near(x, 3, 0); const n = new Map(); for (const b of [fine, rough]) for (let i = 0; i < b.count; i++) { const q = b.instanceMatrix.array[i * 16 + 12]; n.set(q, (n.get(q) || 0) + 1); }
    for (let i = 0; i < 500; i++) { const d = Math.abs(i * 20 - x), c = n.get(i * 20) || 0; if (d < 2375 && !c) gone++; if (c > 1) both++; } }
  check('near and far copies leave no gap', gone === 0 && both / 300 < 12 && rough.geometry.index.count / 3 === 6, `${gone} ${both / 300}`);
}
const job = instancedJob(im, [100, 200], 0.05); let moved = 0; for (let i = 0; i < job.n; i++) { const s = job.sample(i); if (i === 250 && (s[0] !== 5100 || s[1] !== 200)) moved = -1e9; if (job.apply(i, 7)) moved++; } job.done(); im.near(5000, 3, 0, 0.5);
check('the drape moves all of them, the drawn ones follow', job.n === 500 && moved === 500 && Math.abs(im.instanceMatrix.array[13] - 7.05) < 1e-5 && Math.abs(im.boundingSphere.center.y - 7.05) < 1e-3, `${job.n} ${moved} ${im.instanceMatrix.array[13]}`);
{
  const p = new THREE.InstancedMesh(new THREE.BoxGeometry(), im.material, 9), cascade = (side) => new THREE.OrthographicCamera(-side / 2, side / 2, side / 2, -side / 2, 0, 1000), r = { getRenderTarget: () => ({ height: 4096 }) }, drawn = (side) => { p.onBeforeShadow(r, p, null, cascade(side)); const n = p.count; p.onAfterShadow(); return n; };
  thinCaster(p, 0.21); check('a thin pole casts its shadow into the near cascade only and keeps its instances', drawn(1007) === 9 && drawn(3751) === 0 && p.count === 9);
}
const s = standing(0.07, 0.09, 0.36, 6); s.computeBoundingBox(); const lids = (() => { let n = 0; const p = s.attributes.position.array, J = s.index.array; for (let t = 0; t < J.length; t += 3) if ([0, 1, 2].every((k) => Math.abs(p[J[t + k] * 3 + 1]) < 1e-6)) n++; return n; })();
check('a standing cylinder has no lid on the ground', s.index.count / 3 === 18 && lids === 0 && Math.abs(s.boundingBox.min.y) < 1e-6 && Math.abs(s.boundingBox.max.y - 0.36) < 1e-6);
{
  // three's constructor calls setMatrixAt before the mesh has its own array: Matrix4.toArray must never see a missing one
  // (it would write into a plain array and stay slow for the whole game: the bridges' traffic took four times as long)
  const own = THREE.Matrix4.prototype.toArray; let plain = 0, all = 0;
  THREE.Matrix4.prototype.toArray = function (to, at) { all++; if (!ArrayBuffer.isView(to)) plain++; return own.call(this, to, at); };
  const m = new NearInstances(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 50, 100); const made = plain; m.setMatrixAt(3, new THREE.Matrix4().makeTranslation(7, 8, 9));
  THREE.Matrix4.prototype.toArray = own;
  check('building the mesh writes no matrix anywhere else', made === 0 && plain === 0 && all === 1 && m.all[3 * 16 + 12] === 7, `${made} ${plain} ${all}`);
}
{
  // a long lens (tower view, 1.2° to 5°) brings the far lamps as near as the usual views have them; the usual views reach no farther
  const at = (fov) => zoomOf(new THREE.PerspectiveCamera(fov, 16 / 9, 1, 1000)), wide = [50, 55, 60, 75, 90].every((f) => at(f) === 1);
  check('a long lens reaches farther, in steps', wide && at(20) === 4 && at(5) === 16 && at(1.2) === 16 && zoomOf(new THREE.OrthographicCamera()) === 1, `${[50, 20, 5, 1.2].map(at)}`);
}
console.log(`\nnear-instances: ${bad ? bad + ' failed' : 'all passed'}`); process.exit(bad ? 1 : 0);
