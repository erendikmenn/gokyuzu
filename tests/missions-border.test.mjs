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
  const box = (left, top, width, height) => ({ getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) }), across = [], tapes = [box(10, 241, 58, 245), box(1180, 241, 92, 218), box(507, 10, 269, 24)];
  Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, addEventListener() {}, getComputedStyle: () => ({ visibility: 'visible' }), document: { createElement: node, querySelectorAll: (q) => (q === '.gkh-tape' ? tapes : across), querySelector: () => null } });
  const { createPointer } = await import('../src/ui/mission-parts.js'), THREE = await import('three'), root = node(), camera = new THREE.PerspectiveCamera(55, 16 / 9, 1, 1e6); root.ownerDocument = document; camera.updateMatrixWorld(true);
  const x = (tx) => { const p = createPointer(root); p.update(camera, { x: tx, y: 0, z: -1000 }, '50 km'); return +/translate\(([\d.]+)px/.exec(root.kids.at(-1).style.transform)[1]; }, l = x(-50000), r = x(50000), m = x(0);
  check('the marker at the edge stands beside the columns, left for the left and right for the right', l > 68 && l < 130 && r < 1180 && r > 1100 && Math.abs(m - 640) < 1, `${l}, ${m}, ${r}`);
  // … and below what lies across the screen: a telephone's card with the words under it, and above the words at the bottom
  const thing = (card, ...b) => Object.assign(box(...b), { matches: () => card }), y = (ty) => { const p = createPointer(root); p.update(camera, { x: 0, y: ty, z: -1000 }, '50 km'); return +/px, ([\d.]+)px/.exec(root.kids.at(-1).style.transform)[1]; }, free = y(50000);
  across.push(thing(false, 390, 145, 500, 40), thing(true, 410, 66, 460, 74)); const low = y(50000); across.push(thing(false, 410, 600, 460, 110)); const up = y(-50000); across.length = 0; across.push(thing(false, 410, 330, 460, 74)); const seen = y(0); across[0] = thing(true, 410, 300, 460, 74); const behind = y(0);
  check('the arrow stands below the card and the words, above the words at the bottom; a target in sight keeps its mark behind passing words, not behind the card', free < 145 && low > 185 && low < 230 && up < 600 && up > 540 && Math.abs(seen - 360) < 1 && behind > 385, `${free}, ${low}, ${up}, ${seen}, ${behind}`);
  // the target box of the air combat missions waits below the card and the numbers too, and stays on a target that is clear of them
  Object.assign(document, { createElement: () => Object.assign(node(), { dataset: {}, setAttribute() {} }), head: node() }); let first = null; const { createSight } = await import('../src/missions/systems/combat/sight.js'), hud = { element: { prepend(k) { first = k; k.ownerDocument = document; } } };
  const at = (ty) => { const s = createSight(hud); s.box(camera, { x: 0, y: ty, z: -1000 }, 0.5); return +/px, ([\d.]+)px/.exec(first.kids[0].style.transform)[1]; };
  across[0] = thing(true, 455, 60, 370, 36); across.push(thing(true, 440, 104, 400, 50)); const under = [400, 330, 280].map(at), clear = at(100);
  check('the target box stands whole below the card and the strip of numbers while the target is behind them, and slides out from there', under.every((v) => v >= 154 + 32 && v <= 200) && clear > 240 && clear < 320, `${under}, ${clear}`);
  // the warning steps aside for him who is where it stands, away from the side he is on, and comes back
  { const s = createSight(hud), classes = new Set(), w = first.kids.at(-1); w.classList.toggle = (c, v) => (v ? classes.add(c) : classes.delete(c)); s.warn('Arkanda, solda: sert dön', 0.2);
    const go = (tx, ty) => { s.box(camera, { x: tx, y: ty, z: -1000 }, 0.5); return classes.has('aside') ? (classes.has('left') ? 'left' : 'right') : 'middle'; }, way = [go(0, 100), go(-20, -300), go(100, -300), go(0, 100)]; s.box(camera, null, 0);
    check('the warning stands in the middle, and beside the target that comes to where it stands', way.join() === 'middle,right,left,middle', way.join()); } }
check('no country is named', way(field.x, field.z, 180, AHEAD, null) === 0);
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
