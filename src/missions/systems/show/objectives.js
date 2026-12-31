// The show system's objectives (src/missions/systems/show/index.js): commemorative passes, greetings, figures. No DOM, no
// three.js (tests/missions-tr-anma.test.mjs drives them with scripted samples and with the real flight models).
//
//   pass    { x, z, y, hdg, half?, hmin, hmax, maxRoll?, due?, early?, name, guide? }
//           over a point along a line, wings level: within `half` m of the line (either way along it), between hmin and hmax
//           (m MSL). `due` s after the start: be there then, not earlier than `early` s before it; later counts. A pass beside the
//           line is no failure: it says what was off, and the aircraft may come round again. `guide`: rings { x, z, y, r } that
//           show the way onto the line; flown through or not, the next one comes when it is behind. Who flies away hears it once
//   rock    { x, z, r, n?, deg?, hmin?, name }   the greeting: n times left and right past ± deg of bank within r m of a point
//   depart  { climb, t }      the way out: `climb` m higher, or t s later, whatever comes first (never before 5 s)
//   figure  { x, z, y, hdg, rings?, r? }         the heart (heart.js), its axis on hdg, along guiding rings; judged by its shape
//   place   { }               a place in the formation (formation.js) until the leader is over the point; never fails
//   pullup  { pitch?, climb } out of the formation, steeply upwards
// Points (scored flights only) come from the mission's score table: score.pass, score.rock, score.shape, score.close.
import { Objective, crossPlane } from '../../objectives.js';
import { FT, band, dirOf, fmtInt } from '../../util.js';
import { heartLine, judge } from './heart.js';
import { $t } from '../../../i18n/index.js';

const m10 = (v) => fmtInt(Math.round(Math.abs(v) / 10) * 10);

export class Pass extends Objective {
  constructor(def, env) {
    super(def, env);
    this.n = dirOf(def.hdg); this.p = { x: 0, y: 0, z: 0, dir: 0 };
    this.target = { x: def.x, y: def.y, z: def.z };
    this.half = def.half ?? 150; this.maxRoll = def.maxRoll ?? 20;
    // a tribute (`soft`): what to correct is said on the way, but who came past with a wing down or a little beside the line has
    // paid his respects; nobody is sent round again for it
    this.wide = def.wide ?? this.half * (def.soft ? 2 : 1); this.bank = def.soft ? 45 : this.maxRoll; this.top = def.hmax + (def.soft ? 250 : 0);
    // each ring faces the way that leads through it: from the one before (or itself) to the next
    if (def.guide) this.gates = def.guide.map((g, i, G) => {
      const a = G[i - 1] || g, b = G[i + 1] || def, l = Math.hypot(b.x - a.x, b.z - a.z);
      return { ...g, nx: (b.x - a.x) / l, nz: (b.z - a.z) / l };
    });
  }
  start() { super.start(); this.word = -1; this.time = null; this.side = 0; this.index = 0; this.told = false; this.aim(); }
  aim() { const g = (this.gates && this.gates[this.index]) || this.def; this.target.x = g.x; this.target.y = g.y; this.target.z = g.z; this.near = Infinity; }
  /** What to correct, the most important thing first; a new string only when it changed. */
  tell(kind, v) {
    const w = kind * 1e5 + v;
    if (w === this.word) return;
    this.word = w;
    this.progress = kind === 0 ? $t('geniş dön') : kind === 1 ? `◀ ${fmtInt(v * 10)} m` : kind === 2 ? `▶ ${fmtInt(v * 10)} m` : kind === 3 ? `▲ ${fmtInt(v * 50)} ft` : kind === 4 ? `▼ ${fmtInt(v * 50)} ft`
      : kind === 5 ? (this.def.rotor ? $t('yatışı azalt') : $t('kanatları düzelt')) : kind === 6 ? $t`${v} sn erken` : kind === 7 ? $t`${v} sn geç` : kind === 8 ? $t('vaktinde') : kind === 10 ? $t('halkadan hatta gir') : $t('hattasın');
  }
  update(s) {
    const d = this.def, n = this.n, rx = s.x - d.x, rz = s.z - d.z;
    const way = (s.x - s.px) * n.dx + (s.z - s.pz) * n.dz >= 0 ? 1 : -1;         // which way along the line he flies
    const ahead = -(rx * n.dx + rz * n.dz) * way, side = (rz * n.dx - rx * n.dz) * way;   // m to go; m right of the line
    const G = this.gates && this.gates[this.index];
    if (G && (s.x - G.x) * G.nx + (s.z - G.z) * G.nz > 0) { this.index++; this.aim(); }
    // who flies on and away hears it once, 4 km after he was nearest
    const far = Math.hypot(s.x - this.target.x, s.z - this.target.z);
    if (far < this.near) this.near = far;
    else if (!this.told && far > this.near + 4000) { this.told = true; this.say($t`${d.name} arkanda kaldı. Geniş dön, oku izle`); }
    const roll = Math.abs(s.roll), e = d.due != null && s.gs > 20 ? Math.round(d.due - s.t - ahead / s.gs) : null;
    if (G) this.tell(10, 0);
    else if (ahead < 0) this.tell(0, 0);
    else if (Math.abs(side) > this.half * 0.5) this.tell(side > 0 ? 1 : 2, Math.round(Math.abs(side) / 10));
    else if (s.y < d.hmin) this.tell(3, Math.max(1, Math.round((d.hmin - s.y) / FT / 50)));
    else if (s.y > d.hmax) this.tell(4, Math.max(1, Math.round((s.y - d.hmax) / FT / 50)));
    else if (ahead < 1500 && roll > this.maxRoll * 0.6) this.tell(5, 0);
    else if (e != null) this.tell(e > 1 ? 6 : e < -1 ? 7 : 8, Math.abs(e) > 1 ? Math.abs(e) : 0);
    else this.tell(9, 0);

    const hit = crossPlane(s, d.x, d.z, n.dx, n.dz, this.p);
    if (!hit) return;
    const off = ((hit.z - d.z) * n.dx - (hit.x - d.x) * n.dz) * hit.dir;
    if (Math.abs(off) > 6000) return;                                             // (the line continues for ever; the place does not)
    if (Math.abs(off) > this.wide) { this.say($t`Hattın ${m10(off)} m ${off > 0 ? $t('sağından') : $t('solundan')} geçtin. Geniş dön, yeniden gel`); return; }
    if (hit.y > this.top || hit.y < d.hmin) { this.say($t`${hit.y > this.top ? $t('Yüksekten') : $t('Alçaktan')} geçtin. Geniş dön, yeniden gel`); return; }
    if (roll > this.bank) { this.say(this.def.rotor ? $t('Yatık geçtin. Geniş dön, düz geç') : $t('Kanatlar yatıktı. Geniş dön, düz geç')); return; }
    if (d.due != null && s.t < d.due - (d.early ?? 10)) { this.say($t('Erken geldin. Geniş dön, vaktinde üstünde ol')); return; }
    this.time = s.t; this.side = off;
    const max = this.env.score.pass || 0, pts = Math.round(max * (0.7 * band(Math.abs(off), this.half * 0.15, this.half) + 0.3 * band(roll, 4, this.maxRoll)));
    if (max) this.parts = [[$t('Hattan sapma'), `${Math.round(Math.abs(off))} m`, pts]];
    this.done(pts);
  }
}

export class Rock extends Objective {
  constructor(def, env) { super(def, env); this.target = { x: def.x, y: def.y + 60, z: def.z }; this.n = def.n ?? 2; this.deg = def.deg ?? 15; }   // (the pointer above what is greeted, not on it)
  start() { super.start(); this.side = 0; this.k = 0; this.was = false; this.progress = `0/${this.n}`; }
  update(s) {
    const d = this.def, off = Math.hypot(s.x - d.x, s.z - d.z), near = off <= d.r && !s.onGround;
    if (near && !this.was) this.say($t('Şimdi kanat salla: sola, sağa'));
    if (!near && this.was && off > d.r * 1.3) { this.was = false; this.k = 0; this.side = 0; this.progress = `0/${this.n}`; this.say($t`Selam yarım kaldı: ${d.name} yönüne dön`); return; }
    if (!near) return;
    this.was = true;
    const side = s.roll > this.deg ? 1 : s.roll < -this.deg ? -1 : 0;
    if (!side || side === this.side) return;
    this.side = side; this.k++;
    if (this.k % 2 === 0) this.progress = `${this.k / 2}/${this.n}`;
    if (this.k < this.n * 2) return;
    const max = this.env.score.rock || 0, pts = Math.round(max * band(off, d.r * 0.7, d.r * 1.4));
    if (this.env.sys && this.env.sys.show) this.env.sys.show.greeted = true;
    if (max) this.parts = [[$t('Selam'), $t`${fmtInt(Math.round(off / 10) * 10)} m yakından`, pts]];
    this.done(pts);
  }
}

export class Depart extends Objective {
  start() { super.start(); this.t = 0; this.y0 = null; }
  update(s) {
    if (this.y0 == null) this.y0 = s.y;
    this.t += s.dt;
    if (this.t >= (this.def.t ?? 20) || (this.t >= 5 && s.y - this.y0 >= (this.def.climb ?? 300))) this.done(0);
  }
}

const CUES = [[0, $t('Duman açık. Düz uç: kalbin sol yanı')], [1, $t('Sağa dön: sol tepe')], [2, $t('Sola dön: kalbin ortası')], [3, $t('Yeniden sağa: sağ tepe')], [4, $t('Düz uç: başladığın uca')]];

export class Figure extends Objective {
  constructor(def, env) {
    super(def, env);
    const { dx, dz } = dirOf(def.hdg), H = this.line = heartLine(), P = H.pts;
    this.ax = { dx, dz };
    this.pts = P.map((p) => ({ x: def.x - p.x * dz + p.y * dx, z: def.z + p.x * dx + p.y * dz }));
    // the rings: one at the point to begin with, then evenly round, the last one at the point again
    const n = def.rings ?? 14;
    this.gates = [];
    for (let i = 0; i < n; i++) {
      const j = Math.round((P.length - 1) * i / (n - 1)), h = P[j].h, c = Math.cos(h), t = Math.sin(h);
      this.gates.push({ x: this.pts[j].x, y: def.y, z: this.pts[j].z, r: def.r ?? 110, nx: c * dx - t * dz, nz: c * dz + t * dx, j });
    }
    // where the next turn is announced: two seconds before it begins
    this.turns = CUES.map(([leg, text]) => { let j = 0, k = 0; for (let i = 1; i < P.length; i++) if (P[i].k !== P[i - 1].k && ++k === leg) { j = i; break; } return { j: Math.max(0, j - 14), text }; });
    if (env.sys && env.sys.show) env.sys.show.figure = this;   // (its smoke: index.js)
    this.flown = new Float32Array(2200); this.target = { x: 0, y: def.y, z: 0 }; this.showDv = true;
  }
  start() { super.start(); this.sent = false; this.restart(); this.shape = null; }
  restart() { this.i = 0; this.index = 0; this.count = 0; this.cue = 0; this.lost = 0; this.told = 5; this.drawing = false; this.progress = ''; this.aim(); }
  aim() { const g = this.gates[Math.min(this.index, this.gates.length - 1)]; this.target.x = g.x; this.target.z = g.z; }
  far(i, s) { const p = this.pts[i]; return Math.hypot(s.x - p.x, s.z - p.z); }
  update(s) {
    const P = this.pts, last = P.length - 1;
    // the place on the line: the nearest point a little ahead (never back, never across to the other side); who has left the
    // line is found again up to a quarter of the heart further on (from farther off after a while): a wide turn costs likeness,
    // not the whole drawing
    let best = this.i, near = this.far(best, s);
    if (this.drawing && near > 450) for (let j = this.i + 25; j <= Math.min(last - 40, this.i + 200); j += 5) { const f = this.far(j, s); if (f < 400 + 60 * Math.max(0, this.lost - 8) && f < near) { near = f; best = j; } }
    for (let j = this.i + 1; j <= Math.min(last, this.i + 24); j++) { const f = this.far(j, s); if (f < near) { near = f; best = j; } }
    if (!this.drawing) {
      if (near > (best < 8 ? 260 : this.sent ? 700 : 1500)) return;   // (sent back to the tip: no smoke on the way. Who passes wide of it at first begins at the second ring)
      this.drawing = true; this.index = 1; this.aim();
    }
    if (near < 1100) this.i = best;
    this.lost = near > 700 ? this.lost + s.dt : Math.max(0, this.lost - s.dt);   // (slowly back: who circles comes near again and again)
    if (near > 3500 && this.i < last / 5) { this.restart(); this.sent = true; this.say($t('Kalpten uzaklaştın. Uca dön, baştan çiz')); return; }   // (later on nothing drawn is taken away)
    if (this.lost > this.told) { this.told += 15; this.say($t('Sıradaki halkaya dön')); }
    if (!this.lost) this.told = 5;
    // what was drawn, on the heart's own axes
    const rx = s.x - this.def.x, rz = s.z - this.def.z, x = rz * this.ax.dx - rx * this.ax.dz, y = rx * this.ax.dx + rz * this.ax.dz, F = this.flown, c = this.count;
    if (!c || Math.hypot(x - F[2 * c - 2], y - F[2 * c - 1]) > 40) { if (c < 1100) { F[2 * c] = x; F[2 * c + 1] = y; this.count++; } }
    while (this.cue < this.turns.length && this.i >= this.turns[this.cue].j) this.say(this.turns[this.cue++].text);
    while (this.index < this.gates.length - 1 && this.i >= this.gates[this.index].j - 1) { this.index++; this.aim(); this.progress = $t`%${Math.round(this.i / last * 100)}`; }
    if (this.i < last - 1) return;
    const r = this.shape = judge(F, this.count, this.line), sc = this.env.score;
    const a = Math.round((sc.shape || 0) * r.shape), b = Math.round((sc.close || 0) * r.close);
    this.index = this.gates.length;
    this.parts = [[$t('Kalbe benzerlik'), $t`%${Math.round(100 * r.shape)}`, a], [$t('Uçların buluşması'), `${fmtInt(Math.round(r.gap / 10) * 10)} m`, b]];
    this.done(a + b);
  }
}

export class Place extends Objective {
  start() { super.start(); this.word = -1; this.away = 0; this.target = null; }
  update(s) {
    const f = this.env.sys.show && this.env.sys.show.formation;
    if (!f) return;
    this.target = f.gap > 60 ? f.spot : null;
    const w = f.gap < 14 ? 0 : 1 + Math.min(400, Math.round(f.gap / 5));
    if (w !== this.word) { this.word = w; this.progress = w ? $t`yerine ${fmtInt((w - 1) * 5)} m` : $t('yerindesin'); }
    this.away = f.gap > 250 ? this.away + s.dt : 0;
    if (this.away > 8) { this.away = -8; this.say($t('Kola dön: liderin sağ arkası')); }
    if (f.over) this.done(0);
  }
}

export class Pullup extends Objective {
  start() { super.start(); this.t = 0; this.y0 = null; this.up = false; this.say(this.def.call || $t('Şimdi: çek, dimdik tırman')); }
  update(s) {
    if (this.y0 == null) this.y0 = s.y;
    this.t += s.dt;
    if (s.pitch >= (this.def.pitch ?? 50)) this.up = true;
    else if (!this.up && this.t > 6) { this.t = 0; this.say($t('Koldan ayrıl: çek ve tırman')); }
    if (this.up && s.y - this.y0 >= this.def.climb) this.done(0);
  }
}

export const objectives = { pass: Pass, rock: Rock, depart: Depart, figure: Figure, place: Place, pullup: Pullup };
/** The most points each can give (src/missions/score-max.js). */
export const objectiveMax = { depart: () => 0, place: () => 0, pullup: () => 0, pass: (d, s) => s.pass || 0, rock: (d, s) => s.rock || 0, figure: (d, s) => (s.shape || 0) + (s.close || 0) };
