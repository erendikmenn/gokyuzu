// What the player does with the other aircraft: the objective types of the `air` system (format: src/missions/objectives.js).
// `id` names an aircraft of the mission's cast (index.js). Each step says in a few words what to correct, and points at the
// place to be, not only at the aircraft.
//
//   air-scramble { wait?, good, bad }         [wait s of readiness,] the alarm, off the ground; score.scramble (300) for good s or less
//   air-point   { x, z, y, r?, h? }           there (r 2500 m) and at least y − h high; { on: m, by: ° } instead: that far on, so much to the right of his heading.
//               good s, bad s, name: a time to beat; score.point (200) · play: another sound than 'step-done'
//               call: the control centre says where it is · empty: nobody is there, false alarm
//   air-climb   { id, min }                   towards an aircraft, up to min m first
//   air-find    { id, range }                 up to an aircraft
//   air-place   { id, ahead, left, up, t, near?, known? }   beside it: metres [from, to] in its own frame, held for t s.
//               known: { kind, say }: then he knows what it is and tells the control centre
//               near: closer than this frightens them. score.place (300) for a steady hand, score.calm (200) for the distance
//               call: 'contact' | 'stay': what the control centre says first
//   air-rock    { id, follow?, known? }       rock the wings where they can see it, the lights flashing with them, wait for the answer; score.signal (200)
//   air-lead    { id, x, z, y, r }            to a place with the aircraft behind; score.lead (300)
//   air-stay    { id, km, ahead, left, up }   near it (700 m) until it has flown km more, out of the area; score.stay (250) for the time in his place
//   air-overfly { id, end }                   over the runway with the wheels down: "land here"; score.pass (300)
//   air-break   { id }                        a climbing turn of 90° away, not across its nose: "fly on"; score.break (200)
//               score.clock { par, perSec }: points for the time until here (instead of the mission's own par: the way home is not counted)
//               free: "you may leave" comes from the control centre
//   air-home    { land? }                     towards the base (air.home): turned to it is enough. land: over the field, or land there:
//               score.landing (3) for every one of the landing's points
//   air-join    { id, t, end? }               straight on until the wingman is in his place; end: and then home; score.join (0) for flying straight
//   air-fuel    { }                           the tanker: full tanks; score.fuel (400), and score.hand (300) for the share of it flown by hand
//   air-duty    { max }                       a watch: the steps of the scene that was drawn (scenes.js), score.duty (1500)
import { Vector3 } from 'three';
import { Objective, createObjective } from '../../objectives.js';
import { DEG, KT, band, bearing, clamp, fmtDist, fmtInt, fmtTime, wrap180 } from '../../util.js';
import { $t, LOCALE } from '../../../i18n/index.js';

const R = { ahead: 0, left: 0, up: 0, range: 0, fx: 0, fz: 0, closure: 0 };
/** Where the player is in the level frame of aircraft c. */
function beside(c, p) {
  const v = Math.hypot(c.vel.x, c.vel.z) || 1, fx = c.vel.x / v, fz = c.vel.z / v, dx = p.pos.x - c.pos.x, dy = p.pos.y - c.pos.y, dz = p.pos.z - c.pos.z;
  R.fx = fx; R.fz = fz; R.ahead = dx * fx + dz * fz; R.left = dx * fz - dz * fx; R.up = dy; R.range = Math.hypot(dx, dy, dz) || 1e-6;
  R.closure = -(dx * (p.vel.x - c.vel.x) + dy * (p.vel.y - c.vel.y) + dz * (p.vel.z - c.vel.z)) / R.range;
  return R;
}
const mid = (a) => (a[0] + a[1]) / 2, over = (v, a) => (v < a[0] ? a[0] - v : v > a[1] ? a[1] - v : 0), O = { big: 0, inside: false, word: '' };
/** How far from his place (the metres of a step's ahead, left, up) he is after beside(), and which way it lies. */
function amiss(d) {
  const a = over(R.ahead, d.ahead), l = over(R.left, d.left), u = over(R.up, d.up); O.big = Math.max(Math.abs(a), Math.abs(l), Math.abs(u)); O.inside = !O.big;
  O.word = O.inside ? '' : O.big === Math.abs(a) ? (a > 0 ? $t('Öne geç') : $t('Geride kal')) : O.big === Math.abs(l) ? (l > 0 ? $t('Sola') : $t('Sağa')) : u > 0 ? $t('Yüksel') : $t('Alçal');
  return O;
}
const pct = (k) => $t`%${Math.round(k * 100)}`;
/** Closing faster than an idling engine and the speed brake can take off before `stop` m (about 2.5 m/s², an estimate). */
const hot = (stop) => R.closure > 25 && R.range - stop < (R.closure * R.closure) / 5;
const ten = (m) => Math.max(10, Math.round(m / 10) * 10);

/** Inside the circle he flies with the 35° of bank the assisted flight allows (or r m more): by, away: where the point is. He would go round it for ever. */
const round = (s, by, away, r = 0) => { const b = by * DEG, turn = s.gs * s.gs / 6.9; return Math.hypot(Math.cos(b) * away, Math.abs(Math.sin(b)) * away - turn) < turn - r; };

class Step extends Objective {
  /** Wheels lowered near a runway mean a landing to the assisted flight, which then takes speed and way into its own hands: only on the way home (src/ui/assist-hud.js says nothing of it either). */
  get noLanding() { return true; }
  start() { super.start(); this.t = 0; this.key = null; this.spot = this.spot || new Vector3(); this.target = null; this.begin(); }
  begin() {}
  get air() { return this.env.sys.air; }
  get sc() { return this.env.score || {}; }
  craft() { const c = this.air.find(this.def.id); if (!c) this.fail($t('Uçak görüş dışına çıktı'), 'lost'); return c; }
  /** The mark on aircraft c, after beside(). Close by it stands under it: the aircraft itself, its paint and its lights are what he is here to see. */
  mark(c) {
    this.spot.copy(c.pos); this.spot.y -= clamp((900 - R.range) / 500, 0, 1) * (c.T.length * 0.3 + R.range * 0.025); this.target = this.spot;
  }
  /** progress as text only when it reads differently (`key`: what it shows). */
  show(key, text) { if (key !== this.key) { this.key = key; this.progress = text(); } }
  update(s) {
    this.t += s.dt;
    if (this.air.crash) { this.fail($t('Çok yaklaştın: uçaklar çarpıştı'), 'close'); return; }
    if (this.noLanding) { const f = this.air.flight?.(), a = f && f.assist; if (a && a.app && a.app.via === 'gear') a.cancelApproach(); }
    this.fly(s, this.air.player);
  }
  fly() {}
}

class Scramble extends Step {
  get stay() { return this.left > 0; }   // (on readiness nobody says "take off": src/ui/assist-hud.js)
  begin() { this.rang = 0; this.early = false; this.left = this.def.wait || 0; this.label0 ||= this.label; if (this.left) { this.label = $t('Nöbettesin: alarmı bekle'); this.air.tone('duty-wait', 1); } }
  fly(s) {
    if (this.left > 0) {
      if (!s.onGround && s.agl > 5) { this.early = true; this.left = 0; }      // (off already: then it rings now, and nothing is earned for being quick)
      if ((this.left -= s.dt) > 0) { this.show('w', () => $t('Motor çalışıyor')); if (s.gs > 12) { this.say($t('Alarm çalmadan kalkma: frene bas')); this.left = Math.max(this.left, 3); } return; }
      this.t = 0; this.label = this.label0; this.air.tone('duty-wait', 0); this.say(this.early ? $t('Erken kalktın, alarm şimdi çaldı') : $t('Alarm! Kalk'));
    }
    if (!this.rang) { this.rang = 1; this.air.alarm(); }
    this.show(Math.floor(this.t), () => fmtTime(this.t));
    if (s.onGround || s.agl < 12) return;
    const g = this.def.good ?? 20, p = this.early ? 0 : (this.sc.scramble ?? 300) * band(this.t, g, this.def.bad ?? g + 25);
    this.parts = [[$t('Kalkış'), this.early ? $t('alarmdan önce') : $t`${Math.round(this.t)} sn`, Math.round(p)]];
    this.done(p);
  }
}

class Point extends Step {
  begin() { const d = this.def; if (d.on == null) { this.spot.set(d.x, d.y, d.z); this.target = this.spot; } }
  fly(s) {
    const d = this.def, at = this.spot;
    if (!this.target) { const b = (s.hdg + (d.by || 0)) * DEG; at.set(s.x + Math.sin(b) * d.on, d.y ?? s.y - 300, s.z - Math.cos(b) * d.on); this.target = at; }      // (from where he is now: steps are reset together)
    const away = Math.hypot(at.x - s.x, at.z - s.z), low = at.y - s.y; if (d.call) this.air.contact(at);
    const k = Math.round(away / (away > 9950 ? 1000 : 100)) * 100 + clamp(Math.ceil(low / 100), 0, 99);
    this.wide = round(s, wrap180(bearing(s.x, s.z, at.x, at.z) - s.hdg), away, (d.r ?? 2500) * 0.8);
    this.show(this.wide ? (s.gs > 175 ? -1 : -2) - k : k, () => (this.wide ? (s.gs > 175 ? $t('Yavaşla, dar dön') : $t('Düz uç, sonra dön')) : low > (d.h ?? 150) ? $t`${fmtInt(ten(low / 0.3048 / 10) * 10)} ft tırman` : fmtDist(away)));
    if (away >= (d.r ?? 2500) || low >= (d.h ?? 150)) return;
    const P = d.good ? (this.sc.point ?? 200) * band(this.t, d.good, d.bad ?? d.good * 2) : 0;
    if (d.good) this.parts = [[d.name, fmtTime(this.t), Math.round(P)]];
    this.air.play(d.play || (d.empty ? 'false-alarm' : 'step-done'));
    if (d.empty && !this.air.radio('false-alarm')) this.say($t('Temas tanındı: yanlış alarm. Meydana dönün'));
    this.done(P);
  }
}

class Climb extends Step {
  get showDv() { return true; }
  fly(s) {
    const c = this.craft(); if (!c) return;
    this.target = c.pos; this.air.contact(c.pos); const ft = Math.round(s.y / 0.3048 / 50) * 50, to = Math.round(this.def.min / 0.3048 / 10) * 10;
    this.show(ft, () => `${fmtInt(ft)} / ${fmtInt(to)} ft`);
    if (s.y >= this.def.min) this.done(0);
  }
}

class Find extends Step {
  get showDv() { return true; }      // (the height difference beside the pointer: src/ui/missions-hud.js)
  fly(s, p) {
    const c = this.craft(); if (!c) return;
    beside(c, p); this.target = c.pos; this.air.contact(c.pos);
    const kt = Math.round(R.closure / KT / 10) * 10, fast = hot(this.def.range * 0.4);
    this.show(fast ? 'v' : kt, () => (fast ? $t('Yavaşla') : kt > 0 ? $t`Kapanma ${kt} kt` : $t('Uzaklaşıyor')));
    if (R.range < this.def.range) { this.air.play('step-done'); this.done(0); }
  }
}

class Place extends Step {
  begin() { this.hold = 0; this.seen = 0; this.close = 0; this.shy = 0; this.there = false; this.told = false; }
  fly(s, p) {
    const c = this.craft(); if (!c) return;
    const d = this.def, dt = s.dt; beside(c, p);
    if (d.call === 'contact') this.air.contact(c.pos); else if (d.call && !this.told) { this.told = true; this.air.later(2, d.call); }
    this.air.look(c);
    const { big, inside, word } = amiss(d);
    // (once he is there the mark stands on the aircraft: the middle of his place is somewhere beside or behind him)
    this.there = inside || (this.there && big < 30);
    if (R.range > 1800 || this.there) this.mark(c);
    else { this.spot.set(c.pos.x + R.fx * mid(d.ahead) + R.fz * mid(d.left), c.pos.y + mid(d.up), c.pos.z + R.fz * mid(d.ahead) - R.fx * mid(d.left)); this.target = this.spot; }
    // a little out of his place the clock only waits: whoever sways to and fro gets there too, with fewer points for it
    if (inside) this.hold += dt; else if (big > 60) this.hold = Math.max(0, this.hold - dt * 0.4);
    if (inside || this.seen) this.seen += dt;
    const near = d.near && R.range < d.near;
    if (near) { this.close += dt; if ((this.shy -= dt) <= 0) { this.shy = 6; this.air.radio('too-close', { n: d.near }) || this.say(d.near >= 200 ? $t`Çok yakınsın: ${d.near} m'den uzak dur` : $t('Çok yakınsın: biraz aç')); } }
    this.air.tone('too-close', near ? 1 : 0); this.air.tone('scan', inside ? Math.min(1, this.hold / d.t) : 0);
    const fast = hot(mid(d.left));
    if (inside) this.show(`h${Math.floor(this.hold)}`, () => $t`Burada kal: ${Math.floor(this.hold)}/${d.t}`);
    else if (R.range > 1500 || (fast && R.range > 250)) this.show(`r${Math.round(R.range / 50)}${fast}`, () => `${fmtDist(R.range)}${fast ? $t(' · yavaşla') : ''}`);
    else this.show(`${word}${ten(big)}`, () => `${word}: ${ten(big)} m`);
    if (this.hold < d.t) return;
    this.air.quiet(); this.air.play('step-done');
    const steady = clamp((Math.min(1, (d.t + 6) / this.seen) - 0.3) / 0.6, 0, 1), P = (this.sc.place ?? 300) * steady,      // (six seconds to settle down cost nothing)
      C = (this.sc.calm ?? 200) * band(this.close, 0.5, 10);
    this.parts = [[$t('Yanında durma'), pct(steady), Math.round(P)], [$t('Mesafe'), this.close < 0.5 ? $t('hiç ürkütmedin') : $t`${Math.round(this.close)} sn fazla yakın`, Math.round(C)]];
    if (d.known) this.air.later(0.5, 'identified', { craft: d.known.say }, d.known.say);
    this.done(Math.round(P) + Math.round(C));
  }
}

const SWING = 11;      // deg of bank to each side that counts as a rock (an estimate: enough to be seen from a cockpit 300 m away)
class Rock extends Step {
  begin() { this.side = 0; this.n = 0; this.last = 0; this.asked = 0; this.missed = 0; this.first = 0; this.tell = 2; this.shy = this.def.known ? 9 : 6; this.most = 0; }      // (what it is has to be said first)
  fly(s, p) {
    const c = this.craft(); if (!c) return;
    beside(c, p); this.mark(c); this.air.look(c, !!this.asked);
    if ((this.n > 0 || this.asked) && this.t - this.last < 4) this.air.blink(this.t);
    if (this.asked) {
      if (c.brain.missed > this.missed) { this.missed = c.brain.missed; this.asked = 0; this.n = 0; this.side = 0; this.shy = 6; this.air.radio('no-answer') || this.say($t('Görmediler: biraz öne geç, yeniden salla')); return; }
      this.show('wait', () => $t('Cevap bekleniyor'));
      if (!c.brain.answered) return;
      const P = (this.sc.signal ?? 200) * band(this.first - this.missed * 15, 8, 45);
      this.parts = [[$t('Kanat işareti'), $t`${Math.round(this.first)} sn`, Math.round(P)]];
      this.air.radio(this.def.follow ? 'lead-in' : 'answer') || this.say(this.def.follow ? $t('Cevap verdiler: seni izliyorlar') : $t('Cevap verdiler: işareti gördüler'));
      this.done(P); return;
    }
    const seen = R.range < 1000 && R.ahead > -80;
    if (!seen) {
      const far = R.range >= 1000; this.n = 0; this.show(far, () => (far ? $t('Yaklaş') : $t('Öne geç')));
      if ((this.tell -= s.dt) <= 0) { this.tell = 10; this.say(far ? $t('Seni görmüyorlar: yaklaş') : $t('Seni görmüyorlar: öne geç')); }
      return;
    }
    const side = s.roll > SWING ? 1 : s.roll < -SWING ? -1 : 0;
    if (side && side !== this.side) { this.n = this.t - this.last < 4 ? this.n + 1 : 1; this.last = this.t; this.side = side; }
    else if (this.t - this.last > 5) { this.n = 0; this.side = 0; }
    // (who tips the wings a little and wonders why nothing counts)
    this.most = Math.max(this.most, Math.abs(s.roll));
    if (this.n > 1 && this.t - this.last < s.dt * 1.5) { this.shy = 6; this.most = 0; }      // (to one side only is not a rock yet)
    else if ((this.shy -= s.dt) <= 0) { this.say(this.most > 3 && this.most <= SWING ? $t('Daha çok yatır: kanadın uzaktan görülsün') : $t('Kanat salla: önce sola, sonra sağa yat')); this.shy = 8; this.most = 0; }
    const K = this.def.known; if (K && !this.n && this.t < 6) this.show('known', () => K.kind); else this.show(this.n, () => $t`Kanat salla: ${Math.min(this.n, 3)}/3`);
    if (this.n < 3) return;
    if (!this.first) this.first = this.t;
    this.asked = 1; this.air.play('rock-ok'); c.brain.signal(this.def.follow ? 'follow' : 'ask');
  }
}

class Lead extends Step {
  get showDv() { return true; }
  begin() { this.far = 0; this.told = 0; this.held = 0; this.led = 0; this.spot.set(this.def.x, this.def.y, this.def.z); this.target = this.spot; }
  fly(s, p) {
    const c = this.craft(); if (!c) return;
    const d = this.def, away = Math.hypot(d.x - s.x, d.z - s.z); beside(c, p);
    this.told -= s.dt;
    if (R.range > 3500) { this.far += s.dt; if (this.told <= 0) { this.told = 9; this.air.radio('behind') || this.say($t('Yavaşla: arkada kalıyorlar')); } }
    const kt = s.ias / KT, right = kt > 235 && kt < 265; if (this.led || (right && R.ahead > 0) || this.t > 60) { this.led += s.dt; if (right) this.held += s.dt; }      // (250 kt, as the brief asks: they can only follow a steady one; to get in front he had to be faster)
    if (R.range > 9000) { this.fail($t('Uçak seni gözden kaybetti'), 'lost'); return; }
    this.show((R.ahead > 0 ? 1 : -1) * Math.round(R.range / (R.range > 995 ? 100 : 10)), () => `${fmtDist(R.range)} ${R.ahead > 0 ? $t('arkanda') : $t('önünde', 'of it')}`);
    if (away > d.r) return;
    const steady = this.led > 5 ? this.held / this.led : 1, P = (this.sc.lead ?? 300) * band(this.far, 2, 40) * (0.3 + 0.7 * clamp((steady - 0.5) / 0.45, 0, 1));
    this.parts = [[$t('Önden götürme'), this.far < 2 ? $t`250 kt: ${pct(steady)}` : $t`${Math.round(this.far)} sn geride kaldı`, Math.round(P)]];
    this.done(P);
  }
}

class Overfly extends Step {
  begin() {
    const e = this.e = this.env.ends.find((x) => x.name === this.def.end); this.told = 0; this.shown = 0;
    this.spot.set(e.x, e.elevation + 120, e.z); this.target = this.spot;
  }
  fly(s, p) {
    const c = this.craft(); if (!c) return;
    const e = this.e, dx = s.x - e.x, dz = s.z - e.z, along = dx * e.dx + dz * e.dz, off = Math.abs(dx * -e.dz + dz * e.dx), f = this.air.flight(), gear = Number(f && f.gear) || 0, h = s.y - e.elevation;
    this.told -= s.dt;
    if (gear > 0.9 && !this.shown && Math.hypot(dx, dz) < 9000) { this.shown = 1; c.brain.signal('land'); }
    if (this.shown === 1 && c.brain.lowered) { this.shown = 2; this.say($t('Anladılar: takımlarını indirdiler')); }
    this.show(gear > 0.9, () => (gear > 0.9 ? $t('Takımlar açık') : $t('Takımları indir')));
    const L = e.length || 3000;
    if (along < L * 0.15 || along > L || off > 250) return;
    if (h > 500 || gear < 0.9) { if (this.told <= 0) { this.told = 8; this.say(gear < 0.9 ? $t('Takımların kapalı: indir ve pistin üstünden yeniden geç') : $t('Yüksekten geçtin: 500 m\'nin altında yeniden dene')); } return; }
    const P = (this.sc.pass ?? 300) * (0.5 * band(off, 15, 120) + 0.5 * band(h, 170, 380));      // (low and along the middle: so it is understood)
    this.parts = [[$t('Pist geçişi'), $t`eksenden ${Math.round(off)} m, ${Math.round(h / 10) * 10} m yüksekte`, Math.round(P)]];
    this.air.radio('released') || this.say($t('Anladılar: bu piste inecekler'));
    this.done(P);
  }
}

/** Beside it until it is out of the area: only its own way counts, and only while he is there. */
class Stay extends Step {
  begin() { this.left = this.def.km * 1000; this.near = 0; this.all = 0; this.told = false; this.tell = 0; }
  fly(s, p) {
    const c = this.craft(); if (!c) return;
    beside(c, p); this.mark(c); this.air.look(c, 100 * DEG); this.tell -= s.dt;
    if (!this.told) { this.told = true; this.tell = 8; this.air.later(3, 'stay', null, $t('BHM: sahadan çıkana kadar yanında kal')); }
    const by = R.range < 700, close = R.range < 40;
    const { inside, word } = amiss(this.def); if (inside) this.near += s.dt;
    if (this.near || this.t > 12) this.all += s.dt;      // (he gave his signal from ahead of its wing: the way back beside it costs nothing)
    if (by) this.left -= Math.hypot(c.vel.x, c.vel.z) * s.dt;
    if (this.tell <= 0 && (close || !by)) { this.tell = 9; close ? this.air.radio('too-close') || this.say($t('Çok yakınsın: biraz aç')) : this.say(R.ahead < 0 ? $t('Geride kaldın: yanına dön') : $t('Uzaklaştın: yavaşla, yanına dön')); }
    this.air.tone('too-close', close ? 1 : 0);
    const k = Math.ceil(this.left / 100); this.show(by ? (inside ? k : `${k}${word}`) : -Math.round(R.range / 50), () => (by ? $t`Saha sonu ${fmtDist(k * 100)}${inside ? '' : ` · ${word.toLocaleLowerCase(LOCALE)}`}` : $t`Yanına dön: ${fmtDist(R.range)}`));
    if (this.left > 0) return;
    this.air.quiet(); this.air.play('step-done');
    this.air.radio('released') || this.say($t('Sahadan çıktı: geri dön'));      // (not 'recall': who has read its name does not hear "unidentified" about it any more)
    const share = this.near / Math.max(this.all, 0.1), P = (this.sc.stay ?? 250) * clamp((share - 0.3) / 0.6, 0, 1);
    this.parts = [[$t('Sahadan çıkana kadar'), $t`yanındaydın: ${pct(share)}`, Math.round(P)]]; this.done(P);
  }
}

/** The way home: turned towards the base the flight is done. land: over the field, or, who wants to, on the ground there. */
class Home extends Step {
  get noLanding() { return false; }
  get lands() { return !!this.def.land; }
  begin() { this.on = 0; this.clear = false; this.near = Infinity; this.tell = 0; }
  fly(s) {
    const h = this.air.home, d = this.def, dx = h.x - s.x, dz = h.z - s.z, away = Math.hypot(dx, dz), f = this.air.flight();
    this.spot.set(h.x, d.land ? h.y + 400 : Math.max(h.y + 400, s.y), h.z); this.target = this.spot;
    const by = wrap180(bearing(s.x, s.z, h.x, h.z) - s.hdg), turn = Math.round(by / 5) * 5;
    if (!d.land) {
      this.show(turn, () => (Math.abs(turn) < 30 ? $t('Meydan önünde') : `${turn > 0 ? $t('Sağa') : $t('Sola')} ${Math.abs(turn)}°`));
      this.on = Math.abs(by) < 30 ? this.on + s.dt : 0; if (this.on > 1.5 || (this.t > 5 && round(s, by, away))) this.done(0);      // (nearer than he can turn: he is there)
      return;
    }
    const down = !!f && (f.gearHandleDown || !!(f.assist && f.assist.app));      // (he is landing: the field is not flown over by the way)
    if (!this.clear && this.t > 12 && away < 9000 && down) { this.clear = true; this.air.radio('cleared'); }
    this.show(down ? 'd' + Math.round(away / 100) : Math.round(away / 100), () => $t`Meydan ${fmtDist(away)}`);
    // over it, or past it as near as he can turn: whoever is fast only circles round it
    this.near = Math.min(this.near, away); this.tell -= s.dt;
    const past = away > this.near + 400 && this.near < 5000;
    if (away < 1500 || (past && s.ias > 280 * KT)) {
      if (!down) { this.parts = [[$t('Dönüş', 'return'), $t('meydanın üstünden'), 0]]; this.done(0); return; }
      if (f.gearHandleDown && !(f.assist && f.assist.app) && s.agl > 150 && past && this.tell <= 0) { this.tell = 12; this.say($t('Takımların açık: in ya da topla, üstünden geç')); }
    }
  }
  onLanding(card) {
    if (!this.def.land || this.status !== 'active') return;
    const h = this.air.home, ok = card.onRunway && Math.hypot(this.air.player.pos.x - h.x, this.air.player.pos.z - h.z) < 6000, P = ok ? Math.round((this.sc.landing ?? 3) * card.points) : 0;
    if (ok) this.air.radio('landed'); this.parts = [[$t('İniş'), ok ? `${card.label} · ${card.points}/100` : $t('pistin dışında'), P]]; this.done(P);
  }
}

class Break extends Step {
  begin() { this.h0 = null; this.y0 = 0; this.cross = 0; this.bye = false; }
  fly(s, p) {
    const c = this.craft(); if (!c) return;
    if (this.h0 == null && this.def.free) this.air.later(2.5, 'released');
    beside(c, p);
    if (this.h0 == null) { this.h0 = c.hdg; this.y0 = s.y; this.s0 = Math.sign(R.left) || 1; }
    const turned = Math.abs(wrap180(s.hdg - this.h0)), side = Math.sign(R.left);
    if (!this.cross && side !== this.s0 && R.ahead > 0 && R.ahead < 1500 && turned < 120) this.cross = 1;
    this.show(`${Math.floor(turned / 5)}`, () => $t`Dönüş ${Math.round(turned / 5) * 5}°/90°`);
    if (turned > 30 && !this.bye) { this.bye = true; c.brain.signal('go'); }      // (they answer while he can still see it)
    if ((turned < 85 && !(turned > 45 && R.range > 1200)) || R.range < 350) return;      // (or far enough away already)
    if (!this.bye) { this.bye = true; c.brain.signal('go'); }
    const up = s.y - this.y0, P = (this.sc.break ?? 200) * (this.cross ? 0.3 : 1) * (up > 20 ? 1 : 0.6);
    this.parts = [[$t('Ayrılış'), this.cross ? $t('önünden geçtin') : up > 20 ? $t('tırmanarak, temiz') : $t('tırmanmadan'), Math.round(P)]];
    const C = this.sc.clock, T = C ? Math.round(Math.max(0, C.par - s.t) * C.perSec) : 0; if (C) this.parts.push([$t('Süre'), $t`dönüşe kadar ${fmtTime(s.t)}`, T]);      // (the way home is as long as the day makes it: it is not counted)
    this.done(P + T);
  }
}

class Join extends Step {
  begin() { this.hold = 0; this.told = false; this.even = this.all = 0; }
  fly(s, p) {
    const c = this.craft(); if (!c) return;
    const level = Math.abs(s.roll) < 8 && Math.abs(p.vel.y) < 8; if (this.all || level || this.t > 15) { this.all += s.dt; if (level) this.even += s.dt; }      // (from when he has levelled off)
    const d = this.def, gap = c.brain.gap ?? 1e9, there = gap < 25; beside(c, p); this.mark(c);
    if (gap < 200) this.air.look(c, true);      // (he comes from behind)
    if (there && !this.told) { this.told = true; this.air.radio('join'); }
    if (there) this.hold += s.dt; else this.hold = Math.max(0, this.hold - s.dt);
    this.show(there ? `h${Math.floor(this.hold)}` : gap > 1e6, () => (there ? $t`Kol yanında: ${Math.floor(this.hold)}/${d.t}` : gap > 1e6 ? $t('Kol kalkıyor') : $t('Kol geliyor')));
    if (this.hold < d.t) return;
    const share = this.even / Math.max(this.all, 0.1), P = (this.sc.join ?? 0) * clamp((share - 0.3) / 0.6, 0, 1);
    if (this.sc.join) this.parts = [[$t('Kolu bekleme'), $t`düz uçtun: ${pct(share)}`, Math.round(P)]];
    this.air.play('step-done'); if (this.def.end) this.air.radio('home'); this.done(P);
  }
}

class Fuel extends Step {
  begin() { this.called = 0; this.wait = 1.5; this.hand = 0; this.linked = 0; this.alone = 0; this.tell = 60; this.told = this.next = false; }
  fly(s) {
    const y = this.air.tanker, T = y && y.trip;
    if (!y) { this.show('none', () => $t('Tanker yükleniyor')); return; }
    if (!T) {
      this.target = null;
      if (y.full) {
        const F = this.sc.fuel ?? 400, by = this.hand > 0.97 ? 1 : this.hand < 0.03 ? 0 : this.hand, H = Math.round((this.sc.hand ?? 300) * by);      // (the share of the time on the boom that he flew himself)
        this.parts = [[$t('Yakıt'), $t('depo doldu'), F], [$t('İkmal'), by === 1 ? $t('elle') : by ? $t`${pct(by)} elle` : $t('otomatik'), H]];
        this.air.play('step-done'); this.air.radio('refuel-done'); this.done(F + H); return;
      }
      if (y.active) { this.show('load', () => $t('Tanker çağrılıyor')); this.wait = 4; return; }
      // (the call was not taken, by an open help page or a lost connection: again after a while. One he had himself and sent away he calls himself)
      this.show('call', () => (this.called ? $t`Yeniden çağır: ${y.key}` : $t('Tanker çağrılıyor')));
      if (!this.called && (this.wait -= s.dt) <= 0) { this.wait = 4; y.call(); }
      return;
    }
    this.called = 1; this.target = T.range > 300 ? T.unit.frame.position : null;
    const linked = T.unit.boom.stage === 'contact', lead = y.lead, waits = !!lead && lead.waits;      // (somebody may be on the boom before him: leader.js)
    if (lead && lead.left && !this.next) { this.next = true; this.air.radio('refuel-next') || this.say($t('Liderin dolumu tamam: ayrılıyor')); }
    if (!this.told && !waits && T.range < (lead ? 40 : 250)) { this.told = true; if (!linked) this.air.radio('refuel-in'); }      // ("I am behind the tanker" while the fuel flows is no news)
    if (linked) { this.linked += s.dt; this.hand += ((T.assisted ? 0 : 1) - this.hand) * Math.min(1, s.dt / this.linked); }
    // (by hand and no contact for a minute: nobody has to stay there, and no fuel is lost by handing it over)
    if (linked || T.assisted) this.alone = 0;
    else if (!T.full && !waits && T.range < 900 && (this.alone += s.dt) > this.tell) { this.alone = this.tell - 45; this.say($t`Olmuyorsa ${y.auto}`); }
    const level = Math.floor(T.transfer.level * 100);
    const queue = waits && T.range < 600 ? (lead.left ? $t('lider ayrılıyor') : $t('sıra liderde')) : T.full ? $t('depo doldu') : '';
    this.show(linked ? `c${level}` : queue || `r${Math.round(T.range / 50)}`, () => (linked ? $t`Yakıt akıyor: ${pct(level / 100)}` : queue || $t`Tanker ${fmtDist(T.range)}`));
  }
}

/** A watch: the drawn scene's steps one after the other, as one objective of the mission. */
class Duty extends Step {
  get showDv() { return !!(this.cur && this.cur.showDv); }
  begin() { this.i = -1; this.sum = 0; this.most = 0; this.rows = []; this.made ||= new Map(); this.next(); }
  next() {
    const defs = this.air.scene.steps;
    this.i++;
    if (this.i >= defs.length) {
      const k = (this.sc.duty ?? 1500) / Math.max(1, this.most); let P = 0;      // (every scene is worth the same)
      this.parts = [[$t('Olay'), this.air.scene.name, 0], ...this.rows.map(([a, b, v]) => { const x = Math.floor(v * k); P += x; return [a, b, x]; })];
      this.done(P); return;
    }
    const d = defs[this.i];
    if (!this.made.has(d)) this.made.set(d, createObjective(d, this.env, objectives));
    this.cur = this.made.get(d); this.cur.start(); this.label = this.cur.label;
    const f = objectiveMax[d.type]; this.most += f ? f(d, this.sc) : 0;
  }
  update(s) {
    const c = this.cur; c.update(s);
    this.label = c.label; this.progress = c.progress; this.target = c.target;
    if (c.message) { this.message = c.message; c.message = null; }
    if (c.status === 'fail') this.fail(c.failReason, c.failCode);
    else if (c.status === 'done') { this.sum += c.points; this.rows.push(...c.parts); const said = this.message; this.next(); if (!said && this.status === 'active') this.message = this.label; if (said && this.status === 'active') this.message = said.length > 40 ? said : `${said} · ${this.label}`; }
  }
  onLanding(...a) { this.cur.onLanding(...a); }
  get noLanding() { return !this.cur || this.cur.noLanding; }
  get lands() { return !!this.cur?.lands; }
  get stay() { return !!this.cur?.stay; }
}

export const objectives = { 'air-scramble': Scramble, 'air-point': Point, 'air-climb': Climb, 'air-find': Find, 'air-place': Place, 'air-rock': Rock, 'air-lead': Lead, 'air-overfly': Overfly, 'air-stay': Stay, 'air-home': Home, 'air-break': Break, 'air-join': Join, 'air-fuel': Fuel, 'air-duty': Duty };
export const objectiveMax = {
  'air-scramble': (o, sc) => sc.scramble ?? 300, 'air-point': (o, sc) => (o.good ? sc.point ?? 200 : 0), 'air-climb': () => 0, 'air-find': () => 0, 'air-join': (o, sc) => sc.join ?? 0,
  'air-place': (o, sc) => (sc.place ?? 300) + (sc.calm ?? 200), 'air-rock': (o, sc) => sc.signal ?? 200, 'air-lead': (o, sc) => sc.lead ?? 300,
  'air-overfly': (o, sc) => sc.pass ?? 300, 'air-stay': (o, sc) => sc.stay ?? 250, 'air-home': (o, sc) => (o.land ? (sc.landing ?? 3) * 100 : 0), 'air-break': (o, sc) => (sc.break ?? 200) + (sc.clock ? sc.clock.par * sc.clock.perSec : 0), 'air-fuel': (o, sc) => (sc.fuel ?? 400) + (sc.hand ?? 300), 'air-duty': (o, sc) => sc.duty ?? 1500,
};
