// The objective types of the air combat missions; what happened is in env.sys.combat (index.js), here it becomes progress,
// an end and points.
//   chase { foes }           every opponent held for five seconds or out of the area; with mission.combat.first: so many rounds
//                            won before the other side has them, or more than they have when the time is up
//   guard { ward, foes }     the ward finishes its route, or no opponent is left
//   evade { times }          a lock shaken off so many times
//   stop { foes }            low fliers caught before they are where they were going
//   shadow { }               an unmanned aircraft never lost from sight until it is down; once close enough to see what it is
import { Objective } from '../../objectives.js';
import { clamp } from '../../util.js';

/** The points of a clean fight: how little of it somebody sat behind the player. */
const clean = (sys, sc) => Math.round((sc.clean ?? 300) * clamp(1 - sys.heldTime / 12, 0, 1));
/** The opponents out of the way: the player's own locks count whole, a friend's or one who left by himself half. */
const beaten = (y, sc, most) => Math.round((y.own + (y.beaten - y.own) / 2) * (sc.held ?? most));
const cleanRow = (y, sc) => ['Temiz uçuş', y.heldTime < 0.5 ? 'hiç arkana geçemediler' : `${Math.round(y.heldTime)} sn arkandaydılar`, clean(y, sc)];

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
    if (this.fresh(y.beaten * 100 + y.hits)) this.progress = y.first ? `Sen ${y.beaten} · Kırmızı ${y.hits}` : `${y.beaten}/${y.foes}`;
    if (y.beaten < y.foes && !(y.over && y.beaten > y.hits)) return null;
    return [[y.first ? 'Sayılar' : 'Rakipler', y.first ? `${y.beaten}–${y.hits}, senin ${y.own}` : `${y.beaten} uçak, ${y.own} kilit senin`, beaten(y, sc, 500)], cleanRow(y, sc)];
  }
}
class Guard extends Aim {
  look(y, sc) {
    const w = y.ward, k = w ? Math.floor(w.done * 20) * 5 : 0;
    if (this.fresh(k)) this.progress = `Rota %${k}`;
    if (!w || (w.done < 1 && y.beaten < y.foes)) return null;
    return [['Keşif uçağı', w.unit.lives === w.lives ? 'hiç kilitlenmedi' : 'bir kez kilitlendi', Math.round((sc.ward ?? 600) * (w.unit.lives / w.lives) * clamp(1.1 - y.wardHeld / 30, 0.3, 1))],
      ['Rakipler', `${y.beaten} uçak, ${y.own} kilit senin`, beaten(y, sc, 300)], cleanRow(y, sc)];
  }
}
class Evade extends Aim {
  look(y, sc) {
    const n = this.def.times ?? 3;
    if (this.fresh(y.broken)) this.progress = `${y.broken}/${n}`;
    if (y.broken < n) return null;
    // a second in the lock is where one hears it; every one more costs
    const fast = Math.round((sc.quick ?? 600) * clamp(1 - (y.heldTime - n * 1.5) / (n * 6), 0, 1));
    return [['Kırılan kilit', `${n} kez`, n * (sc.broken ?? 400)], ['Çabukluk', `${Math.round(y.heldTime)} sn kilitte kaldın`, fast]];
  }
}
class Stop extends Aim {
  look(y, sc) {
    if (this.fresh(y.beaten)) this.progress = `${y.beaten}/${y.foes}`;
    if (y.beaten < y.foes) return null;
    return [['Yakalanan hedef', `${y.beaten}/${y.foes}`, y.beaten * (sc.held ?? 500)], ['Şehre uzaklık', `en yakını ${Math.round(y.nearest / 1000)} km`, Math.round((sc.far ?? 600) * clamp(y.nearest / 20000, 0, 1))]];
  }
}
class Shadow extends Aim {
  look(y, sc) {
    const s = y.shadow;
    if (this.fresh(Math.round(s.k * 20) + (s.known ? 100 : 0))) this.progress = !s.known ? 'Yakınından geç, ne olduğuna bak' : s.k > 0 ? `İniyor: %${Math.round(s.k * 20) * 5}` : 'Yanından ayrılma';
    if (!s.down) return null;
    const share = clamp(s.near / Math.max(1, s.t), 0, 1);
    return [['İzleme', `sürenin %${Math.round(share * 100)}'inde yanındaydın`, Math.round((sc.near ?? 1200) * clamp((share - 0.4) / 0.55, 0, 1))], ['Teşhis', s.known ? `${Math.round(s.closest)} m'den baktın` : 'yakından bakmadın', s.known ? sc.known ?? 500 : 0]];
  }
}
export const objectives = { chase: Chase, guard: Guard, evade: Evade, stop: Stop, shadow: Shadow };
export const objectiveMax = {
  chase: (o, sc) => (o.foes ?? 2) * (sc.held ?? 500) + (sc.clean ?? 300),
  guard: (o, sc) => (o.foes ?? 2) * (sc.held ?? 300) + (sc.ward ?? 600) + (sc.clean ?? 300),
  evade: (o, sc) => (o.times ?? 3) * (sc.broken ?? 400) + (sc.quick ?? 600),
  stop: (o, sc) => (o.foes ?? 3) * (sc.held ?? 500) + (sc.far ?? 600),
  shadow: (o, sc) => (sc.near ?? 1200) + (sc.known ?? 500),
};
