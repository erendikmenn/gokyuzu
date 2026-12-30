// What a mission's text says of its place is so on every day of the daily cycle: the heights of its gates, the side the day's start lies on
// ("Güneybatıdan …"), the side of the wind.   node tests/mission-words.test.mjs
import assert from 'node:assert/strict';
import * as SF from '../src/missions/catalog.js';
import * as IST from '../src/missions/ist/catalog.js';

const DAYS = 200, day = (d) => new Date(Date.UTC(2026, 11, 24) + d * 864e5).toISOString().slice(0, 10), turn = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
const SIDES = [['kuzeybat', 315], ['kuzeydoğu', 45], ['güneybat', 225], ['güneydoğu', 135], ['kuzey', 0], ['güney', 180], ['bat', 270], ['doğu', 90]];
const count = { gates: 0, sides: 0, winds: 0 }, heights = new Set();
for (const [C, list] of [[SF, SF.MISSIONS], [IST, IST.ALL_MISSIONS]]) for (const { id } of list) for (let d = -1; d < DAYS; d++) {
  const m = C.buildMission(id, d < 0 ? null : day(d), { hidden: true }), about = `${id}, ${d < 0 ? 'as it is' : day(d)}`, text = `${m.brief} ${m.goal}`;
  assert.ok(!/[{}]|undefined|NaN/.test(text + m.note), `${about}: ${text} ${m.note}`);
  // "denizin 15–65 m üstünde 6 kapı": the frames, to the metre (a mission that says "a–b m yükseklikte geç" names a margin inside them)
  const said = text.match(/(\d+)–(\d+) m (?:arası|üstünde)/), frames = m.objectives.find((o) => o.gates && o.shape === 'frame')?.gates;
  if (said && frames && /kapı/.test(text)) for (const g of frames) { count.gates++; heights.add(`${id} ${said[1]}`); assert.deepEqual([+said[1], +said[2]], [g.y - g.hh, g.y + g.hh], `${about}: the text says ${said[0]}`); }
  // the day's note: "Kuzeybatıdan", seen from the first place to go to
  const aim = m.objectives.map((o) => (o.gates ? o.gates[0] : o)).find((o) => o.x != null), side = SIDES.find(([w]) => m.note.toLocaleLowerCase('tr').startsWith(w));
  if (side && aim && m.start.x != null) { count.sides++; const from = Math.atan2(m.start.x - aim.x, aim.z - m.start.z) * 180 / Math.PI; assert.ok(turn(from, side[1]) < 50, `${about}: the start lies at ${from.toFixed(0)}° from there, the note says ${m.note}`); }
  // "rüzgâr … pistin solundan"
  const wind = text.match(/pistin (sol|sağ)undan|pistin (sağ)ından/); if (wind && m.weather) { count.winds++; const hdg = IST.RW_ENDS[m.objectives[0].target].hdg, off = ((m.weather.windFromDeg - hdg) % 360 + 540) % 360 - 180; assert.equal(off < 0 ? 'sol' : 'sağ', wind[1] || wind[2], `${about}: the wind comes ${off.toFixed(0)}° off the runway`); }
}
assert.ok(heights.size > 20 && count.sides > 300 && count.winds > 100, `looked at too little: ${JSON.stringify(count)}, ${heights.size} heights`);
console.log(`PASS what the missions' texts say of gates, sides and wind is so on ${DAYS} days: ${count.gates} gates (${heights.size} heights), ${count.sides} starts, ${count.winds} winds`);
