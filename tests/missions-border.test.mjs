// The word before the country's border (src/missions/systems/border): in time, the right way round, and never on the mission's own way.
import { abroad } from '../src/maps/tr-names.js';
import { create, way, AHEAD } from '../src/missions/systems/border/index.js';
import { at, SUMMITS } from '../src/missions/tr/geo.js';

let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const home = [[43.867, 39.983], [44.298, 39.702], [41.17, 39.956], [28.8, 41.26], [40.85, 41.18], [32.85, 39.93]], away = [[44.51, 40.18], [44.4, 39.2], [41.6, 41.65], [38.3, 36.2], [25.5, 41.6]];
check('home and abroad', home.every((p) => { const q = at(...p); return !abroad(q.x, q.z); }) && away.every((p) => { const q = at(...p); return abroad(q.x, q.z); }));

// from the west end of Iğdır's runway, at 450 kt, straight on in every direction: told before the border, away from it, and the turn it asks for keeps the aircraft inside
const field = at(43.867, 39.983), KT = 0.514444, D = Math.PI / 180, V = 450 * KT, R = V * V / (9.81 * Math.tan(50 * D));
let told = 0, late = [], crossed = [];
for (let h = 0; h < 360; h += 10) {
  const said = [], v = { x: Math.sin(h * D) * V, z: -Math.cos(h * D) * V }, sys = create({ say: (t) => said.push(t), flight: () => ({ velocity: v }), mission: { objectives: [{ gates: [SUMMITS.agri] }] } }), s = { x: field.x, z: field.z, onGround: false };
  sys.reset(); let d = 0;
  for (; d < 60000 && !said.length && !abroad(s.x, s.z); d += V / 10) { s.x += v.x / 10; s.z += v.z / 10; sys.update(0.1, s, 'run'); }
  if (!said.length) { if (abroad(s.x, s.z)) late.push(h); continue; }
  told++; let left = 0; while (left < 20000 && !abroad(s.x + v.x / V * left, s.z + v.z / V * left)) left += 100; if (left < AHEAD - 1000) late.push(`${h}: ${left} m`);
  // two seconds later into the turn, 50° of bank, as far as half a circle
  const k = /sola/.test(said[0]) ? -1 : 1; let x = s.x + v.x * 2, z = s.z + v.z * 2, a = h, out = 0; for (let t = 0; t < Math.PI * R / V; t += 0.1) { a += k * V / R * 0.1 / D; x += Math.sin(a * D) * V * 0.1; z -= Math.cos(a * D) * V * 0.1; if (abroad(x, z)) out += 0.1; }
  if (out > 3) crossed.push(`${h}: ${out.toFixed(0)} s`);
}
check('told in time wherever one flies from Iğdır', told > 12 && !late.length, `${told} of 36 directions lead to a border; ${late.join(', ')}`);
check('the turn it asks for stays at home (3 s at most over the corner of a cell)', crossed.length <= 2, crossed.join(', '));
// the arrows go with the word: the side it names from the first word until the way ahead is free, and nothing without a border
{ const say = [], v = { x: 0, z: -V }, sys = create({ say: (t) => say.push(t), flight: () => ({ velocity: v }), mission: { objectives: [{ gates: [SUMMITS.agri] }] } }), s = { x: field.x, z: field.z, onGround: false };
  sys.reset(); const before = sys.turn; for (let i = 0; i < 600 && !say.length; i++) { s.z -= V / 10; sys.update(0.1, s, 'run'); }
  const side = /sola/.test(say[0]) ? -1 : 1, held = []; let a = 0; for (let t = 0; t < 40 && sys.turn; t += 0.1) { a += side * V / R * 0.1 / D; v.x = Math.sin(a * D) * V; v.z = -Math.cos(a * D) * V; s.x += v.x / 10; s.z += v.z / 10; sys.update(0.1, s, 'run'); if (sys.turn) held.push(sys.turn); }
  check('the arrow turns to the side the word names, holds it through the turn, then lets go', before === 0 && say.length > 0 && held.length > 10 && held.every((q) => q === side) && sys.turn === 0 && Math.abs(a) > 30 && Math.abs(a) < 200, `${say[0]}, free after ${Math.abs(a).toFixed(0)}°`);
  const { readFileSync } = await import('node:fs'), src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  check('the strip and the marker listen to it', /turn: env\.sys\.border\?\.turn/.test(src('missions/runtime.js')) && /seen \|\| env\.sys\.border\?\.turn \? null : tg/.test(src('missions/runtime.js')) && /turn \? turn \* 90/.test(src('ui/missions-hud.js'))); }
// the marker at the edge of the screen: between the speed's and the altitude's column, on the target's side (the heading's strip in the middle is no column)
{ const node = () => { const n = { style: {}, kids: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append(...k) { n.kids.push(...k); }, appendChild(k) { n.kids.push(k); return k; }, insertAdjacentHTML() { n.kids.push(node()); }, get lastChild() { return n.kids.at(-1); }, textContent: '' }; return n; };
  const box = (left, top, width, height) => ({ getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) }), tapes = [box(10, 241, 58, 245), box(1180, 241, 92, 218), box(507, 10, 269, 24)];
  Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, addEventListener() {}, getComputedStyle: () => ({ visibility: 'visible' }), document: { createElement: node, querySelectorAll: (q) => (q === '.gkh-tape' ? tapes : []), querySelector: () => null } });
  const { createPointer } = await import('../src/ui/mission-parts.js'), THREE = await import('three'), root = node(), camera = new THREE.PerspectiveCamera(55, 16 / 9, 1, 1e6); root.ownerDocument = document; camera.updateMatrixWorld(true);
  const x = (tx) => { const p = createPointer(root); p.update(camera, { x: tx, y: 0, z: -1000 }, '50 km'); return +/translate\(([\d.]+)px/.exec(root.kids.at(-1).style.transform)[1]; }, l = x(-50000), r = x(50000), m = x(0);
  check('the marker at the edge stands beside the columns, left for the left and right for the right', l > 68 && l < 130 && r < 1180 && r > 1100 && Math.abs(m - 640) < 1, `${l}, ${m}, ${r}`); }
check('no country is named', way(field.x, field.z, 180, AHEAD, null) === 0);
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
