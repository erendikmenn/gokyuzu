// The radio of a mission (no DOM, no Web Audio): one channel, who may speak next, and what is written while he does. What is said:
// radio-lines.js. How it sounds: player.js.
//
//   const r = createRadio({ voice, show, random, recorded });
//   r.say(event, d) → true: the radio sees to it, words and caption (the caller writes nothing about it) · false: nobody here says that
//   r.step(dt, o)      every frame. o: { g the pilot's load, alarm: the aircraft itself is speaking or sounding an alert, tone: s a short
//                      warning tone still lasts, still: silence near a monument }
//   voice   { load(file) · ready(file) · drop(file) · start(files) → s, 0 when it cannot sound · cut() · under(k) · talk(who) }
//   show(text, s)      the message line
//
// One sentence at a time. The more important one goes first, from prio 8 on it cuts a lesser one short. What waited longer than `keep` is
// dropped; if the player has to know it (tell), its words are still shown. Nobody starts over a warning; one that comes up while somebody
// speaks is heard over him. Between two exchanges there is quiet, the longer the less there is to say. Without sound (muted, not recorded,
// not here yet) the captions run just the same, as long as it would take to say them.
import { EVENTS, GROUPS, SPEAKERS, fileOf, turnsOf } from './radio-lines.js';

const URGENT = 8, LOAD = 4.5;                  // prio that cuts others short; g from which the pilot strains
const REPLY = 0.35, GAP = 0.9, QUIET = 4;      // s: before an answer, between exchanges, before something that need not be said at all
const PAGE = 62;                               // characters the message line holds at a time
const spoken = (text) => 0.5 + text.length * 0.062;      // s it takes to say it

export function createRadio({ voice = null, show = () => {}, random = Math.random, recorded = true } = {}) {
  const queue = [], last = new Map(), next = new Map(), said = new Map();
  let cur = null, gap = 0, idle = 99, clock = 0, over = false;

  /** Another sentence of a group than the last time; chosen in advance, so that it can be fetched in advance. */
  function choose(g, how) {
    const key = `${g}/${how}`; let i = next.get(key);
    if (i === undefined) {
      const n = GROUPS[g][how].length, was = last.get(key); i = Math.min(n - 1, Math.floor(random() * n));
      if (n > 1 && i === was) i = (i + 1) % n;
      next.set(key, i);
    }
    return i;
  }
  const wanted = (file) => { for (const [key, i] of next) { const k = key.lastIndexOf('/'); if (fileOf(key.slice(0, k), key.slice(k + 1), i) === file) return true; } return false; };
  const hows = (g) => Object.keys(GROUPS[g]);
  /** How he says it: straining under load if there is a take for that, alarmed in a hurry, else calm. */
  function howOf(g, load, urgent) {
    const by = GROUPS[g];
    if (load && by.yuk) return 'yuk';
    if (by.telas && (urgent || !by.sakin)) return 'telas';
    return by.sakin ? 'sakin' : by.telas ? 'telas' : 'yuk';
  }
  const fetch = (g) => { if (recorded && voice) for (const how of hows(g)) voice.load(fileOf(g, how, choose(g, how))); };
  const filesOfTurn = (turn, load, urgent) => turn.map((p) => (typeof p === 'string' ? fileOf(p, howOf(p, load, urgent), choose(p, howOf(p, load, urgent))) : p.file));

  /** The caption in pages of what fits, each as long as its share of the sentence. */
  function pages(who, texts, sec) {
    const list = []; let page = '';
    for (const t of texts.join(' ').split(/(?<=[.!?…,]) /)) { if (page && page.length + t.length + 1 > PAGE) { list.push(page); page = t; } else page = page ? `${page} ${t}` : t; }
    list.push(page);
    const all = list.reduce((n, p) => n + p.length, 0);
    return list.map((p) => ({ text: `${SPEAKERS[who]}: ${p}`, sec: sec * p.length / all }));
  }
  function write() { const p = cur.pages[cur.page++]; cur.pageLeft = p.sec; show(p.text, p.sec + (cur.page < cur.pages.length ? 0.2 : 0.7)); }

  /** The next sentence of an exchange on the air. */
  function start(item, load) {
    const turn = item.turns[item.at], first = turn[0], who = (typeof first === 'string' ? first : 'bhm/').split('/')[0], urgent = item.prio >= URGENT;
    const files = [], texts = [];
    for (const p of turn) {
      if (typeof p !== 'string') { files.push(p.file); texts.push(p.text); continue; }
      const how = howOf(p, load && who === 'iki', urgent), i = choose(p, how), key = `${p}/${how}`;
      files.push(fileOf(p, how, i)); texts.push(GROUPS[p][how][i]); last.set(key, i); next.delete(key);
    }
    const sec = (!item.mute && recorded && voice && files.every((f) => voice.ready(f)) && voice.start(files)) || 0;
    cur = { item, who, left: sec || spoken(texts.join(' ')), heard: sec > 0, files, pages: null, page: 0, pageLeft: 0 };
    cur.pages = pages(who, texts, cur.left); write();
    if (voice) voice.talk(sec > 0 ? who : null);
    for (const p of turn) if (typeof p === 'string') fetch(p);                  // (what will be said the next time)
    item.at++;
  }
  function end(cut) {
    if (cut && cur.heard) voice.cut();
    const it = cur.item, more = !cut && it.at < it.turns.length && !queue.some((q) => q.prio >= it.prio + 2);
    if (voice && voice.drop) for (const f of cur.files) if (!wanted(f)) voice.drop(f);      // (a mission's hundred sentences are not kept in memory, only the next ones)
    cur = null; idle = 0; if (voice) voice.talk(null);
    if (more) { it.age = 0; it.reply = true; queue.push(it); gap = REPLY * (0.8 + 0.6 * random()); } else gap = cut ? 0.12 : GAP;
  }
  /** Who is next: the answer to what was just said unless something urgent waits, then the more important, then the one waiting longer. */
  function pick() {
    let best = null;
    for (const q of queue) if (!best || rank(q) > rank(best) || (rank(q) === rank(best) && q.age > best.age)) best = q;
    return best;
  }
  const rank = (q) => q.prio + (q.reply ? 1.5 : 0);
  /** Its files are here, or will not be waited for any longer. */
  const loaded = (q, load) => q.mute || !recorded || !voice || q.reply || q.waited > 0.7 || filesOfTurn(q.turns[q.at], load, q.prio >= URGENT).every((f) => voice.ready(f));

  return {
    /** The first words of these events into memory; the less there is room, the fewer. */
    prepare(events, least = 0) {
      const all = new Set();
      for (const e of events) { const E = EVENTS[e]; if (!E || E.prio < least) continue; for (const l of Array.isArray(E.turns) ? [E.turns] : Object.values(E.turns)) for (const t of l) for (const g of Object.keys(GROUPS)) if (t.replace('?', '').split('+').some((p) => p === g || (/\{(dir|who)\}/.test(p) && new RegExp(`^${p.replace(/\{\w+\}/, '[a-z]+')}$`).test(g)))) all.add(g); }
      for (const g of all) fetch(g);
      return all.size;
    },
    say(name, d) {
      const E = EVENTS[name]; if (!E || over) return false;
      const turns = turnsOf(name, d || {}, random); if (!turns) return false;
      if (E.rest && clock - (said.get(name) ?? -1e9) < E.rest) return true;                    // (just said; nothing to add)
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].name === name && !queue[i].reply) queue.splice(i, 1);      // the newer news
      queue.push({ name, prio: E.prio, keep: E.keep ?? 2, tell: !!E.tell, turns, at: 0, age: 0, waited: 0, reply: false, mute: false });
      said.set(name, clock);
      if (recorded && voice) for (const turn of turns) for (const p of turn) if (typeof p === 'string') fetch(p); else voice.load(p.file);      // (the answers too)
      return true;
    },
    step(dt, o) {
      if (!(dt > 0)) return;
      clock += dt; idle += dt; gap -= dt;
      if (cur) {
        cur.left -= dt; cur.pageLeft -= dt;
        if (voice && cur.heard) voice.under(o.alarm ? 0.22 : o.tone > 0 || o.lock > 0.4 ? 0.5 : 1);             // (a lock that is nearly there is heard over him, his own or the one on him)
        if (cur.left <= 0) end(false);
        else {
          if (cur.pageLeft <= 0 && cur.page < cur.pages.length) write();
          if (cur.left > 0.8) for (let i = 0; i < queue.length; i++) if (queue[i].prio >= URGENT && queue[i].prio >= cur.item.prio + 3 && !o.alarm) { end(true); break; }
        }
      }
      if (!queue.length) return;
      for (let i = queue.length - 1; i >= 0; i--) {
        const q = queue[i]; q.age += dt; q.waited += dt;
        if (q.age <= (q.mute ? 10 : q.keep)) continue;
        if (q.tell && !q.mute && !q.reply) { q.mute = true; q.age = 0; q.turns.length = 1; } else queue.splice(i, 1);      // nobody had time for it: written, not said
      }
      if (cur || gap > 0 || o.still || !queue.length) return;
      const q = pick(), load = o.g > LOAD;
      if (!q.mute && (o.alarm || o.tone > 0)) return;
      if (q.prio < 5 && !q.reply && idle < QUIET) return;
      if (!loaded(q, load)) return;
      queue.splice(queue.indexOf(q), 1); start(q, load);
    },
    /** The run is over: who speaks may finish, what is waiting goes as far as it belongs to the end. */
    finish() { for (let i = queue.length - 1; i >= 0; i--) if (!/^(landed|home|over|time-up|recall|released|refuel-done)$/.test(queue[i].name)) queue.splice(i, 1); over = true; },
    /** A new start: nobody speaks, everything may be said again. */
    reset() { if (cur && cur.heard) voice.cut(); if (voice) voice.talk(null); queue.length = 0; cur = null; said.clear(); gap = 0; idle = 99; over = false; },
    get speaking() { return cur ? cur.who : null; }, get heard() { return !!(cur && cur.heard); }, get waiting() { return queue.length; },
  };
}
