// The objective types of the rescue missions. Each keeps the interface of src/missions/objectives.js; the ones flown in a
// hover carry type 'hover' and the ones on the ground type 'pad' in their def, so the marker, the beacon and the hover
// readout of the runtime and the HUD serve them as they are. They read env.sys.rescue (index.js) while they run; without it
// (catalogue tests) they can be made but do nothing.
import { Objective, hoverCheck, createObjective } from '../../objectives.js';
import { band, clamp, fmtInt, DEG } from '../../util.js';
import { createWinch, createBoarding, HOIST, WALK } from './winch.js';
import { TANK } from './water.js';
import { REACH } from './bucket.js';
import { underRotor } from './way.js';

export const CONTROLLED = 0.45;   // the fire counts as under control when this share of it (or less) still burns
const litres = (v) => fmtInt(Math.round(v / 50) * 50);
const pct = (v) => `%${Math.round(v * 100)}`;

/** def: { x, y, z, r, hmin, hmax, maxKt, aim } : the bucket dipped into the water, in a low hover (no slack over the band: higher it hangs in the air) */
class Fill extends Objective {
  get aloft() { return true; }   // (nobody is told to land here: src/ui/assist-hud.js)
  constructor(def, env) { super({ ty: 5, open: true, slack: 0.1, ...def, type: 'hover' }, env); this.target = { x: def.x, y: def.y + 5, z: def.z }; this.hold = { x: def.x, y: def.y, z: def.z, h: def.aim, engage: def.engage, far: def.far }; this.zero(); }
  zero() { this.t = 0; this.shown = -1; this.high = 0; }
  start() { super.start(); this.zero(); this.progress = `0 / ${litres(TANK.litres)} L`; }
  update(s) {
    const R = this.env.sys && this.env.sys.rescue, k = R && R.tank;
    if (!k) return;
    R.current = this;
    if (R.controlled) { this.done(0); return; }
    const c = hoverCheck(this.def, s), wet = c.ok && R.overWater ? clamp((REACH - c.hgt) / 0.6, 0, 1) : 0;
    // (he waits over the water with the bucket in the air: said after four seconds, then every fifteen)
    if (c.hi && !c.far && !c.fast && s.vs > -0.4) { if ((this.high += s.dt) > 4) { this.high = -11; this.say('Alçal: kova suya değmiyor'); } } else if (!c.hi) this.high = 0;
    k.fill(s.dt, wet);
    R.pumping = wet > 0 ? k.pump : 0;
    if (c.h < this.def.r * 2) this.t += s.dt;
    const l = Math.floor(k.litres / 50);
    if (l !== this.shown) { this.shown = l; this.progress = `${litres(k.litres)} / ${litres(TANK.litres)} L`; }
    if (k.full) {
      R.dropped = null;
      const ideal = TANK.litres / TANK.rate + TANK.spin, pts = Math.round(200 * band(this.t - ideal, 5, 45));
      R.pumping = 0;
      this.parts = [['Su alma', `${Math.round(this.t)} sn`, pts]];
      this.say('Kova dolu: yavaşça yüksel, ateşe dön');
      this.done(pts);
    }
  }
}

/** def: { last?: true } : the bucket's water on the flames. The crew opens it at the best moment; the pilot may do it himself. */
class Drop extends Objective {
  get aloft() { return true; }
  constructor(def, env) { super(def, env); this.target = { x: 0, y: 0, z: 0 }; this.zero(); }
  zero() { this.hit = -1; this.byHand = false; }
  start() { super.start(); this.zero(); const R = this.env.sys && this.env.sys.rescue; if (R && R.run) this.look(R); }
  look(R) { const p = R.entry; this.target.x = p.x; this.target.y = p.y; this.target.z = p.z; }
  update(s) {
    const R = this.env.sys && this.env.sys.rescue;
    if (!R || !R.fire) return;
    R.current = this;
    if (R.controlled) { this.done(0); return; }
    this.look(R);
    if (!R.dropped || !R.dropped.landed) return;                        // (all of it has come down)
    this.hit = R.dropped.gone; this.byHand = R.dropped.byHand; R.dropped = null;
    const left = R.fire.strength, pts = Math.round(350 * clamp(this.hit / 0.5, 0, 1)) + (this.byHand && this.hit > 0.2 ? 50 : 0);
    this.parts = [[this.byHand ? 'Atış (sen bıraktın)' : 'Atış', `${pct(this.hit)} söndü`, pts]];
    if (left <= CONTROLLED) { R.controlled = true; this.parts.push(['Yangın', `toplam ${pct(Math.max(0, 1 - left))}`, Math.round(400 * band(left, 0.1, CONTROLLED + 0.15))]); R.play('job-done'); this.say('Yangın kontrol altında!'); this.done(pts + this.parts[1][2]); return; }
    if (this.def.last) { this.fail(left > 1 ? 'Yangın büyüdü, ekipler devralıyor' : `Kalan ateş ${pct(left)}: yer ekipleri devralıyor`); return; }
    this.say(this.hit > 0.12 ? `Güzel atış! Kalan ateş ${pct(left)}: su al` : this.hit > 0.03 ? `Kalan ateş ${pct(left)}: yeniden su al` : 'Su ateşi ıskaladı: yeniden su al');
    this.done(pts);
  }
}

/** def: { x, y, z, r, man: { x, z }, spot, found } : somebody within r of the last known place; seen from `spot` m when he is ahead */
class Find extends Objective {
  get aloft() { return true; }
  constructor(def, env) { super(def, env); this.target = { x: def.x, y: def.y + 20, z: def.z }; this.zero(); }
  zero() { this.seen = 0; this.t = 0; this.near = 0; }
  start() { super.start(); this.zero(); }
  update(s) {
    const d = this.def, R = this.env.sys && this.env.sys.rescue, dx = d.man.x - s.x, dz = d.man.z - s.z, L = Math.hypot(dx, dz);
    if (R) R.current = this;
    this.t += s.dt;
    let off = (Math.atan2(dx, -dz) / DEG - s.hdg) % 360; if (off > 180) off -= 360; else if (off < -180) off += 360;
    // (half a minute over the place and he has not turned to the smoke: the one at the door says where it is)
    if (Math.hypot(d.x - s.x, d.z - s.z) < d.r && (this.near += s.dt) > 25) { this.near = 7; this.say(`Mürettebat: duman ${Math.abs(off) < 25 ? 'önünde' : Math.abs(off) > 150 ? 'arkanda' : off > 0 ? 'sağında' : 'solunda'}`); }
    off = Math.abs(off);
    this.seen = L < d.spot * 0.4 || (L < d.spot && off < 50) ? this.seen + s.dt : 0;
    if (this.seen < 0.8) return;
    const pts = Math.round(200 * band(this.t, 60, 180));
    this.parts = [['Arama', `${Math.round(this.t)} sn`, pts]];
    this.say(d.found);
    this.done(pts);
  }
}

/** def: { x, y, z (where the winchman comes down), r, hmin, hmax, maxKt, aim, work, inMsg } : one person up with the hoist, whose arm is what has to be over the place (slack 1 m: what stands green on the strip is what the cable goes by) */
class Hoist extends Objective {
  get aloft() { return true; }
  constructor(def, env) {
    super({ ty: 4, open: true, arm: HOIST.x, slack: 1, ...def, type: 'hover' }, env);
    this.target = { x: def.x, y: def.y + 4, z: def.z };
    this.hold = { x: def.x, y: def.y, z: def.z, h: def.aim, engage: def.engage, far: def.far, arm: HOIST.x, slack: 0.4 };
    this.winch = createWinch(def); this.zero();
  }
  zero() { this.winch.reset(); this.sum = 0; this.n = 0; this.t = 0; this.word = ''; this.said = ''; this.saidM = -1; this.wind = 0; this.swing = 0; }
  start() { super.start(); this.zero(); this.progress = ''; }
  update(s) {
    const c = hoverCheck(this.def, s), w = this.winch, R = this.env.sys && this.env.sys.rescue;
    if (R) R.current = this;
    if (c.ok) { this.sum += c.h * s.dt; this.n += s.dt; }
    if (w.state !== 'idle') this.t += s.dt;
    const d = this.def, had = w.state; w.update(s.dt, c.ok, s.y + HOIST.y, c.h > d.r * 2 + 8 || c.hgt > d.hmax + 22, s.gs > 5.15);
    if (w.state === 'up' && s.gs > 5.15) { if ((this.swing -= s.dt) <= 0) { this.swing = 5; this.say('Yavaşla: halat sallanıyor'); } } else this.swing = 0;
    // (once: slow and near it with the wind from the side)
    if (R && this.wind >= 0 && R.wind.speed > 2.5 && c.h < 45 && s.gs < 6 && !s.onGround && (this.wind += s.dt) > 2.5) {
      let a = (Math.atan2(-R.wind.x, R.wind.z) / DEG - s.hdg) % 360; if (a > 180) a -= 360; else if (a < -180) a += 360;
      if (Math.abs(a) > 60) { this.wind = -1; this.say(`Burnunu rüzgâra ver: ${a > 0 ? 'sağa' : 'sola'} dön`); } else this.wind = 0;
    }
    if (w.state === 'back' && had !== 'back') this.say('Uzaklaştın, vinç toplanıyor: yeniden üstüne gel');
    const m = Math.max(0, Math.round(w.state === 'down' ? w.need - w.len : w.len));
    if (w.state === this.said && m === this.saidM) { if (w.state !== 'in') return; } this.said = w.state; this.saidM = m;   // (a new text only when it changes)
    const word = w.state === 'idle' ? '' : w.state === 'down' ? `İniyor · ${m} m` : w.state === 'back' ? 'Vinç toplanıyor' : w.state === 'work' ? 'Hazırlıyor' : w.state === 'up' ? `Çekiliyor · ${m} m` : 'İçeride';
    if (word !== this.word) { this.word = word; this.progress = word; }
    if (w.state === 'in') {
      const avg = this.n > 0 ? this.sum / this.n : this.def.r, a = Math.round(300 * band(avg, 1.5, this.def.r)), b = Math.round(200 * band(this.t, this.def.goodT ?? 40, (this.def.goodT ?? 40) * 2.2));
      this.parts = [['Askıda durma', `ortalama ${avg.toFixed(1).replace('.', ',')} m sapma`, a], ['Vinç', `${Math.round(this.t)} sn`, b]];
      if (R) R.take(1);
      this.say(this.def.inMsg || 'İçeride! Dönüşe geç');
      this.done(a + b);
    }
  }
  onLanding() { if (this.winch.state === 'idle') this.say('Buraya inme: üstünde asılı dur, vinçle alacağız'); }
}

/** def: { x, y, z, r, dist, speed, load, inMsg, fetch?, man?: { x, z } } : land near them; they come aboard. With `fetch` two of the crew go for
 *  the one who lies at `man` (winch.js): not from a landing with the rotor over him. */
class Board extends Objective {
  constructor(def, env) {
    super({ open: true, ...def, type: 'pad' }, env);
    this.target = { x: def.x, y: def.y + 2, z: def.z };
    this.hold = def.engage ? { x: def.x, y: def.y, z: def.z, h: def.aim ?? 9, engage: def.engage, far: def.far, side: true, slack: def.man ? 5 : def.r * 0.4 } : null;   // (the height is the pilot's: he is landing)
    this.come = createBoarding({ dist: def.dist, speed: def.speed || WALK, load: def.load || 4, fetch: def.fetch });
    this.zero();
  }
  zero() { this.come.reset(); this.card = null; this.near = false; this.word = ''; this.off = 0; this.told = ''; this.stay = false; this.close = false; this.flown = false; this.still = 0; this.last = null; }
  start() {
    super.start(); this.zero(); this.progress = '';
    if (this.env.groundAt) this.def.y = this.env.groundAt(this.def.x, this.def.z);   // (on a plain the daily place lies a metre or two higher or lower)
    if (this.hold) this.hold.y = this.def.y; this.target.y = this.def.y + 2;
  }
  onLanding(card, td) {
    const d = this.def, dist = Math.hypot(td.x - d.x, td.z - d.z); this.last = card;
    if (dist > d.r) { this.near = false; this.say(`${fmtInt(dist)}\u00a0m uzağa indin: kalk, işarete yaklaş`); return; }
    if (card.stars < 1) { this.fail(`Sert iniş (${card.fpm} ft/dk)`, 'hard'); return; }
    this.close = false;
    if (!this.card || card.points < this.card.points) this.card = card;     // (a hop costs what the worst touchdown cost)
    this.near = true; this.off = dist;
  }
  update(s) {
    const b = this.come, R = this.env.sys && this.env.sys.rescue, man = this.def.man;
    if (R) R.current = this;
    const off = Math.hypot(s.x - this.def.x, s.z - this.def.z), under = man && s.onGround && b.state === 'wait' && underRotor(man.x, man.z, s.x, s.z, s.hdg);
    // Too near him: told so until the machine stands clear of him. A new landing is judged first; the last one counts for who turned or slid clear on
    // the ground, and for a hop too low to be a landing for the flight model (under half a metre), also one from outside the ring to the mark.
    if (this.close && !s.onGround) this.flown = true;
    this.still = !this.near && b.state !== 'in' && s.onGround && s.gs < 1.5 && off < this.def.r && !(this.close && under) ? this.still + s.dt : 0;
    if (this.last && this.still > (this.close && !this.flown ? 1 : 4)) { this.card = this.card || this.last; this.close = false; this.near = true; this.off = off; }
    if (this.near && under) { this.near = false; this.close = true; this.flown = false; this.still = 0; this.say('Pervane onun üstünde: kalk, biraz açığa in'); }
    const again = this.close && this.flown && s.onGround && !under && off < this.def.r, down = this.near && s.onGround && s.gs < 1.5 && off < this.def.r + 6;
    b.update(s.dt, down, R && R.wayToDoor ? R.wayToDoor : undefined);
    this.stay = s.onGround && b.state !== 'in' && off < this.def.r + (this.near ? 6 : 0) && (!this.close || again);   // (from the touch of the wheels no "take off" beside it: src/ui/assist-hud.js)
    const away = b.state !== 'in' && (!s.onGround ? (s.agl > 5 || off >= this.def.r + (this.near ? 6 : 0)) && 'Yanlarına in' : off < this.def.r + (this.near ? 6 : 0) ? '' : 'Uzaktasın: kalk');   // (off again with them on their way, and down beyond the ring: nobody comes there)
    const word = b.state !== 'wait' && (b.state !== 'pick' || b.t >= this.def.fetch.work) && away ? away : b.state === 'wait' ? !this.close || again ? '' : !s.onGround ? 'Biraz açığa in' : under || off < this.def.r ? 'Çok yakın: kalk' : 'Uzaktasın: kalk' : b.state === 'go' ? 'Kurtarıcılar gidiyor' : b.state === 'pick' ? 'Sedyeye alıyorlar' : b.state === 'come' ? (down ? this.def.comeText || 'Yerde kal' : 'Yerde kal') : b.state === 'load' ? (this.def.comeText ? 'Sedye içeri alınıyor' : 'Biniyor') : 'İçeride';
    if (word !== this.word) { this.word = word; this.progress = word; }
    if ((b.state === 'come' || b.state === 'go') && this.told !== b.state) { this.told = b.state; this.say(`${b.state === 'go' ? 'Kurtarıcılar sedyeyle gidiyor' : this.def.comeText || 'Geliyorlar'}: yerde kal`); }
    if (b.state === 'in') {
      const sc = this.env.score || {}, c = this.card, pl = Math.round((sc.landing ?? 3) * c.points), pa = Math.round(200 * band(this.off, 4, this.def.r));
      if (R) R.take(this.def.people ?? 1);
      this.parts = [[this.def.landText || 'Yanına iniş', `${c.label} · ${c.points}/100`, pl], ['Yakınlık', `${this.off.toFixed(0)} m`, pa]];
      this.say(this.def.inMsg || 'İçeride! Kalk');
      this.done(pl + pa);
    }
  }
}

const Pad = createObjective({ type: 'pad', x: 0, y: 0, z: 0, r: 1 }, {}).constructor;
/** def: { x, y, z, r } : the runtime's pad landing, with the crew's help over the last metres */
class Deliver extends Pad {
  constructor(def, env) { super({ ...def, type: 'pad' }, env); this.hold = { x: def.x, y: def.y, z: def.z, h: 9, engage: 45, side: true, slack: def.r * 0.3 }; }
  update(s) { const R = this.env.sys && this.env.sys.rescue; if (R) R.current = this; super.update(s); }
  done(pts) { const R = this.env.sys && this.env.sys.rescue; if (R) R.play('job-done'); super.done(pts); }
}

export const objectives = { find: Find, fill: Fill, drop: Drop, hoist: Hoist, board: Board, deliver: Deliver };
export const objectiveMax = {
  find: () => 200, fill: () => 200, drop: () => 350 + 50 + 400, hoist: () => 500, board: (d, sc) => (sc && sc.landing != null ? sc.landing : 3) * 100 + 200,
  deliver: (d, sc) => 400 + (sc && sc.landing != null ? sc.landing : 8) * 100,
};
