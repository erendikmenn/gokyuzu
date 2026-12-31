// The objective types of the air combat missions; what happened is in env.sys.combat (index.js), here it becomes progress,
// an end and points.
//   chase { foes }           every opponent held for five seconds or out of the area; with mission.combat.first: so many rounds
//                            won before the other side has them, or more than they have when the time is up
//   guard { ward, foes }     the ward finishes its route, or no opponent is left
//   repel { foes }           worn down and driven over the line, all of them, and out for 20 s (encounter.js 'press', repel.js)
//   home { }                 the way back: through the gate, or down on the base's runway for more points
//   evade { times }          a lock shaken off so many times
//   stop { foes }            low fliers caught before they are where they were going
//   shadow { }               an unmanned aircraft never lost from sight until it is down; once close enough to see what it is
import { Objective } from '../../objectives.js';
import { clamp } from '../../util.js';
import { $t } from '../../../i18n/index.js';

/** The points of a clean fight: how little of it somebody sat behind the player. */
const clean = (sys, sc) => Math.round((sc.clean ?? 300) * clamp(1 - sys.heldTime / 12, 0, 1));
/** The opponents out of the way: the player's own locks count whole, a friend's or one who left by himself half. */
const beaten = (y, sc, most) => Math.round((y.own + (y.beaten - y.own) / 2) * (sc.held ?? most));
const upperRow = (y, sc) => [$t('Üstünlük'), y.saved ? $t('lider seni bir kez kurtardı') : y.heldTime < 2 ? $t('hiç arkana geçemediler') : $t`${Math.round(y.heldTime)} sn arkandaydılar`, y.saved ? 0 : Math.round((sc.clean ?? 300) * clamp(1.1 - y.heldTime / 40, 0, 1))];
const helpRow = (y, sc) => [$t('Kol desteği'), $t`lideri ${y.saves} kez kurtardın`, Math.min(y.saves, 2) * (sc.help ?? 100)];
/** What they lost of their will, and how much of that was the player's work. */
const pressed = (y, n) => Math.round(n * (0.4 + 0.6 * clamp(y.share / 0.7, 0, 1)));
const cleanRow = (y, sc) => [$t('Temiz uçuş'), y.heldTime < 0.5 ? $t('hiç arkana geçemediler') : $t`${Math.round(y.heldTime)} sn arkandaydılar`, clean(y, sc)];

/** One line of parts, their sum, and the end when the system says it is lost. */
class Aim extends Objective {
  constructor(def, env) { super(def, env); this.seen = -1; }
  start() { super.start(); this.seen = -1; }
  /** A new number to show? (the progress text is only made then) */
  fresh(n) { if (n === this.seen) return false; this.seen = n; return true; }
  update() {
    const y = this.env.sys.combat;
    if (y.lost) { this.fail(y.lost.text, y.lost.code); return; }
    this.target = y.focus;
    const rows = this.look(y, this.env.score || {});
    if (rows) { this.parts = rows; this.done(rows.reduce((n, r) => n + r[2], 0)); }
  }
}
class Chase extends Aim {
  look(y, sc) {
    if (this.fresh(y.beaten * 100 + y.hits)) this.progress = y.first ? $t`${y.enc.units.length > 2 ? $t('Biz') : $t('Sen')} ${y.beaten} · Kırmızı ${y.hits}` : `${y.beaten}/${y.foes}`;
    if (y.beaten < y.foes && !(y.over && y.beaten > y.hits)) return null;
    return [[y.first ? $t('Sayılar') : $t('Rakipler'), y.first ? $t`${y.beaten}–${y.hits}, senin ${y.own}` : $t`${y.beaten} uçak, ${y.own} kilit senin`, beaten(y, sc, 500)], cleanRow(y, sc)];
  }
}
class Guard extends Aim {
  look(y, sc) {
    const w = y.ward, k = w ? Math.floor(w.done * 20) * 5 : 0;
    const f = y.press && w ? Math.round(w.unit.will / 5) * 5 : 100; if (this.fresh(k * 1000 + f)) this.progress = f < 95 ? $t`F-4 kararlılığı %${f}` : $t`Rota %${k}`;
    if (!w || (w.done < 1 && (y.press ? !y.clear : y.beaten < y.foes))) return null;
    if (y.press) {
      const q = w.unit.least;
      return [[$t('Keşif uçağı'), q > 97 ? $t('arkasına kimse geçemedi') : $t`kararlılığı en düşük %${Math.round(q)}`, Math.round((sc.ward ?? 600) * clamp((q - 10) / 80, 0, 1))],
        [$t('Rakipler'), $t`${y.beaten} uçak sahadan çıktı, baskının %${Math.round(y.share * 100)} kadarı senden`, pressed(y, (y.beaten + (y.foes - y.beaten) / 2) * (sc.held ?? 300))], upperRow(y, sc), ...(y.saves ? [helpRow(y, sc)] : [])];
    }
    return [[$t('Keşif uçağı'), w.unit.lives === w.lives ? $t('hiç kilitlenmedi') : $t('bir kez kilitlendi'), Math.round((sc.ward ?? 600) * (w.unit.lives / w.lives) * clamp(1.1 - y.wardHeld / 30, 0.3, 1))],
      [$t('Rakipler'), $t`${y.beaten} uçak, ${y.own} kilit senin`, beaten(y, sc, 300)], cleanRow(y, sc)];
  }
}
class Evade extends Aim {
  look(y, sc) {
    const n = this.def.times ?? 3;
    if (this.fresh(y.broken)) this.progress = `${y.broken}/${n}`;
    if (y.broken < n) return null;
    // a second in the lock is where one hears it; every one more costs
    const fast = Math.round((sc.quick ?? 600) * clamp(1 - (y.heldTime - n * 1.5) / (n * 6), 0, 1));
    return [[$t('Kırılan kilit'), $t`${n} kez`, n * (sc.broken ?? 400)], [$t('Çabukluk'), $t`${Math.round(y.heldTime)} sn kilitte kaldın`, fast]];
  }
}
class Stop extends Aim {
  look(y, sc) {
    if (this.fresh(y.beaten)) this.progress = `${y.beaten}/${y.foes}`;
    if (y.beaten < y.foes) return null;
    return [[$t('Yakalanan hedef'), `${y.beaten}/${y.foes}`, y.beaten * (sc.held ?? 500)], [$t('Şehre uzaklık'), $t`en yakını ${Math.round(y.nearest / 1000)} km`, Math.round((sc.far ?? 600) * clamp(y.nearest / 20000, 0, 1))]];
  }
}
class Shadow extends Aim {
  look(y, sc) {
    const s = y.shadow;
    if (this.fresh(Math.round(s.k * 20) + (s.known ? 100 : 0))) this.progress = !s.known ? $t('Yakınından geç, ne olduğuna bak') : s.k > 0 ? $t`İniyor: %${Math.round(s.k * 20) * 5}` : $t('Yanından ayrılma');
    if (!s.down) return null;
    const share = clamp(s.near / Math.max(1, s.t), 0, 1);
    return [[$t('İzleme'), $t`yanındaydın: %${Math.round(share * 100)}`, Math.round((sc.near ?? 1200) * clamp((share - 0.4) / 0.55, 0, 1))], [$t('Teşhis'), s.known ? $t`${Math.round(s.closest)} m'den baktın` : $t('yakından bakmadın'), s.known ? sc.known ?? 500 : 0]];
  }
}
class Repel extends Aim {
  look(y, sc) {
    if (this.fresh(y.beaten)) this.progress = y.beaten < y.foes ? $t`${y.beaten}/${y.foes} dışarıda` : $t('Saha boş, bekle');
    if (!y.clear) return null;
    return [[$t('Sahadan çıkan'), $t`${y.foes} uçak, baskının %${Math.round(y.share * 100)} kadarı senden`, pressed(y, y.foes * (sc.held ?? 500))], upperRow(y, sc), ...(y.saves ? [helpRow(y, sc)] : [])];
  }
}
/** The way home. A gate stands ahead of the player when the area is empty; who flies past it finds another one ahead, three in all, and
 *  who would rather land leaves them alone. The mission is done either way. */
// m: the first gate, the next ones, none nearer to the base than this, so far behind him one is given up, near enough to its middle, by him at this distance and going away again (he may circle round it); over the base,
// gone again · s over the base for who does not come down to land, for the way (repel.js WAY, a little less) (e)
const AHEAD = 8000, NEXT = 12000, LAST = 11000, GATES = 3, PAST = 2500, THROUGH = 650, BESIDE = 4500, OVER = 5000, GONE = 14000, STAY = 240, LATE = 890;
class Home extends Objective {
  get lands() { return true; }   // (through the gate or down on the base: src/ui/assist-hud.js)
  constructor(def, env) { super(def, env); this.gate = { x: 0, y: 0, z: 0, r: 350, nx: 0, nz: 1 }; this.list = [this.gate]; this.target = this.gate; this.a0 = 0; this.placed = 0; this.index = 0; this.near = false; }
  start() { super.start(); this.placed = 0; this.near = this.been = false; this.from = -1; this.a0 = 0; this.target = this.gate; }
  /** (the runtime asks when this step begins: the gate is put where he is then) */
  get gates() { if (!this.placed) this.place(); return this.list; }
  orient() {}
  place() {
    const p = this.env.sys.air.player.pos, h = this.env.sys.combat.home, g = this.gate, d = Math.hypot(h.x - p.x, h.z - p.z) || 1, go = this.placed ? NEXT : Math.min(AHEAD, Math.max(d - 3000, 2500));
    g.nx = (h.x - p.x) / d; g.nz = (h.z - p.z) / d; g.x = p.x + g.nx * go; g.z = p.z + g.nz * go; g.y = clamp(p.y, 1500, 5000); this.placed++; this.a0++;
    this.progress = $t('ya da üsse in'); this.best = 1e9;
  }
  update(s) {
    if (!this.placed) this.place();
    const g = this.gate, y = this.env.sys.combat, h = y.home, along = (s.x - g.x) * g.nx + (s.z - g.z) * g.nz, off = Math.hypot(s.x - g.x, s.y - g.y, s.z - g.z);
    if (off < THROUGH && along > -60) { if (y.radio) y.radio('home', { who: 'lider' }); this.done(0); return; }
    const d = Math.hypot(h.x - s.x, h.z - s.z);
    // the fight is won: who has been over the base and flies on, or takes his time, is not told that he has lost it
    if (this.from < 0) this.from = s.t; if (d < OVER && !this.been) this.been = s.t;
    if (y.dry && !(s.agl < 150)) { this.done(0); return; }      // (gliding home without an engine: not to be lost over that; low over the runway he may still land)
    if ((this.been && (d > GONE || (s.t - this.been > STAY && s.y > 1200))) || s.t - this.from > LATE) { this.done(0); return; }
    if (!this.near && d < 16000 && s.y < 2500) { this.near = true; if (y.radio) y.radio('cleared'); }
    if (this.target !== g) return;
    if (off < this.best) this.best = off;
    if (along > PAST || (this.best < BESIDE && off > this.best + PAST)) { if (this.placed < GATES && d > LAST + NEXT) { this.place(); this.message = $t('Kapıyı kaçırdın: ileride bir kapı daha var'); } else this.land(h); }      // (nothing left but the runway)
    else if (d < 12000) this.land(h);
  }
  land(h) { this.target = h; this.progress = $t('kapı geride: üsse in'); this.message = $t('Kapı geride kaldı: üsse in ya da üstünden geç'); }
  onLanding(card) {
    const h = this.env.sys.combat.home, ok = card.onRunway && (card.runway || '').startsWith(h.airport), sc = this.env.score || {}, n = ok ? Math.round((sc.landing ?? 4) * card.points) : 0;
    const radio = this.env.sys.combat.radio; if (radio && ok) radio('landed');
    this.parts = [[$t('İniş'), ok ? `${card.label} · ${card.points}/100` : $t('üs pisti değil'), n]]; this.done(n);
  }
}
export const objectives = { repel: Repel, home: Home, chase: Chase, guard: Guard, evade: Evade, stop: Stop, shadow: Shadow };
export const objectiveMax = {
  repel: (o, sc) => (o.foes ?? 2) * (sc.held ?? 500) + (sc.clean ?? 300) + 2 * (sc.help ?? 100),
  home: (o, sc) => (sc.landing ?? 4) * 100,
  chase: (o, sc) => (o.foes ?? 2) * (sc.held ?? 500) + (sc.clean ?? 300),
  guard: (o, sc) => (o.foes ?? 2) * (sc.held ?? 300) + (sc.ward ?? 600) + (sc.clean ?? 300) + 2 * (sc.help ?? 100),
  evade: (o, sc) => (o.times ?? 3) * (sc.broken ?? 400) + (sc.quick ?? 600),
  stop: (o, sc) => (o.foes ?? 3) * (sc.held ?? 500) + (sc.far ?? 600),
  shadow: (o, sc) => (sc.near ?? 1200) + (sc.known ?? 500),
};
