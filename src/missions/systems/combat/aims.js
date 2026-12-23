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

/** The points of a clean fight: how little of it somebody sat behind the player. */
const clean = (sys, sc) => Math.round((sc.clean ?? 300) * clamp(1 - sys.heldTime / 12, 0, 1));
/** The opponents out of the way: the player's own locks count whole, a friend's or one who left by himself half. */
const beaten = (y, sc, most) => Math.round((y.own + (y.beaten - y.own) / 2) * (sc.held ?? most));
const upperRow = (y, sc) => ['Üstünlük', y.saved ? 'lider seni bir kez kurtardı' : y.heldTime < 2 ? 'hiç arkana geçemediler' : `${Math.round(y.heldTime)} sn arkandaydılar`, y.saved ? 0 : Math.round((sc.clean ?? 300) * clamp(1.1 - y.heldTime / 40, 0, 1))];
/** What they lost of their will, and how much of that was the player's work. */
const pressed = (y, n) => Math.round(n * (0.4 + 0.6 * clamp(y.share / 0.7, 0, 1)));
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
    if (!w || (w.done < 1 && (y.press ? !y.clear : y.beaten < y.foes))) return null;
    if (y.press) {
      const q = w.unit.least;
      return [['Keşif uçağı', q > 97 ? 'arkasına kimse geçemedi' : `kararlılığı en az %${Math.round(q)}`, Math.round((sc.ward ?? 600) * clamp((q - 10) / 80, 0, 1))],
        ['Rakipler', `${y.beaten} uçak sahadan çıktı, baskının %${Math.round(y.share * 100)} kadarı senden`, pressed(y, (y.beaten + (y.foes - y.beaten) / 2) * (sc.held ?? 300))], upperRow(y, sc)];
    }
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
    return [['İzleme', `yanındaydın: %${Math.round(share * 100)}`, Math.round((sc.near ?? 1200) * clamp((share - 0.4) / 0.55, 0, 1))], ['Teşhis', s.known ? `${Math.round(s.closest)} m'den baktın` : 'yakından bakmadın', s.known ? sc.known ?? 500 : 0]];
  }
}
class Repel extends Aim {
  look(y, sc) {
    if (this.fresh(y.beaten)) this.progress = y.beaten < y.foes ? `${y.beaten}/${y.foes} dışarıda` : 'Saha boş, bekle';
    if (!y.clear) return null;
    return [['Sahadan çıkan', `${y.foes} uçak, baskının %${Math.round(y.share * 100)} kadarı senden`, pressed(y, y.foes * (sc.held ?? 500))], upperRow(y, sc)];
  }
}
/** The way home. The gate stands ahead of the player when the area is empty; who flies past it is given another, and who would
 *  rather land leaves them alone. The mission is done either way. */
class Home extends Objective {
  constructor(def, env) { super(def, env); this.gate = { x: 0, y: 0, z: 0, r: 350, nx: 0, nz: 1 }; this.list = [this.gate]; this.target = this.gate; this.a0 = 0; this.placed = false; this.index = 0; this.near = false; }
  start() { super.start(); this.placed = false; this.near = false; this.a0 = 0; }
  /** (the runtime asks when this step begins: the gate is put where he is then) */
  get gates() { if (!this.placed) this.place(); return this.list; }
  orient() {}
  place() {
    const p = this.env.sys.air.player.pos, h = this.env.sys.combat.home, g = this.gate, d = Math.hypot(h.x - p.x, h.z - p.z) || 1, go = Math.min(8000, Math.max(d - 3000, 2500));
    g.nx = (h.x - p.x) / d; g.nz = (h.z - p.z) / d; g.x = p.x + g.nx * go; g.z = p.z + g.nz * go; g.y = clamp(p.y, 1500, 5000); this.placed = true; this.a0++;
    this.progress = `ya da ${h.name} pistine in`;
  }
  update(s) {
    if (!this.placed) this.place();
    const g = this.gate, h = this.env.sys.combat.home, along = (s.x - g.x) * g.nx + (s.z - g.z) * g.nz, off = Math.hypot(s.x - g.x, s.y - g.y, s.z - g.z);
    const radio = this.env.sys.combat.radio;
    if (off < 800 && along > -60) { if (radio) radio('home', { who: 'lider' }); this.done(0); return; }
    const d = Math.hypot(h.x - s.x, h.z - s.z);
    if (!this.near && d < 16000 && s.y < 2500) { this.near = true; if (radio) radio('cleared'); }
    if (along > 400 && d > 14000) this.place(); else if (d < 14000 && this.target === g) { this.target = h; }
  }
  onLanding(card) {
    const h = this.env.sys.combat.home, ok = card.onRunway && (card.runway || '').startsWith(h.airport), sc = this.env.score || {}, n = ok ? Math.round((sc.landing ?? 4) * card.points) : 0;
    const radio = this.env.sys.combat.radio; if (radio) radio('landed');
    this.parts = [['İniş', ok ? `${card.label} · ${card.points}/100` : 'üs pisti değil', n]]; this.done(n);
  }
}
export const objectives = { repel: Repel, home: Home, chase: Chase, guard: Guard, evade: Evade, stop: Stop, shadow: Shadow };
export const objectiveMax = {
  repel: (o, sc) => (o.foes ?? 2) * (sc.held ?? 500) + (sc.clean ?? 300),
  home: (o, sc) => (sc.landing ?? 4) * 100,
  chase: (o, sc) => (o.foes ?? 2) * (sc.held ?? 500) + (sc.clean ?? 300),
  guard: (o, sc) => (o.foes ?? 2) * (sc.held ?? 300) + (sc.ward ?? 600) + (sc.clean ?? 300),
  evade: (o, sc) => (o.times ?? 3) * (sc.broken ?? 400) + (sc.quick ?? 600),
  stop: (o, sc) => (o.foes ?? 3) * (sc.held ?? 500) + (sc.far ?? 600),
  shadow: (o, sc) => (sc.near ?? 1200) + (sc.known ?? 500),
};
