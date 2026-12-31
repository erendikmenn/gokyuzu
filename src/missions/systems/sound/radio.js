// The radio of a mission (no DOM, no Web Audio): one channel, who may speak next, and what is written while he does. What is said:
// radio-lines.js. How it sounds: player.js.
//
//   const r = createRadio({ voice, show, random, recorded });
//   r.say(event, d) → true: the radio sees to it, words and caption (the caller writes nothing about it) · false: nobody here says that
//   r.step(dt, o)      every frame. o: { g the pilot's load, alarm: the aircraft itself is speaking or sounding an alert, tone: s a short
//                      warning tone still lasts, lock 0 … 1: how nearly a lock is complete, held 0 … 1: the one on him, still: silence near a
//                      monument }
//   voice   { load(file) · ready(file) · drop(file) · start(files) → s, 0 when it cannot sound · cut() · on: he is still to be heard · late: the page is
//           only just waking up after a pause · under(k) · talk(who) }
//   show(text, s)      the message line
//
// One sentence at a time. The more important one goes first, from prio 8 on it cuts any lesser one short. What waited longer than `keep` is
// dropped; if the player has to know it (tell), its words are still shown, also those of one who was cut short before he had said much.
// Nobody starts over an alert of the aircraft or a short warning tone; one that comes up while somebody speaks is heard over him. The sound of a
// lock lasts for half a minute in a fight: over that one only what matters is said (from prio 7 on, and answers), and he is a little quieter.
// An answer is never as urgent as what it answers. Between two exchanges there is quiet, the longer the less there is to say. Without sound (muted, not recorded,
// not here yet) the captions run just the same, as long as it would take to say them. Teasing (TEASE) stops at once when a warning comes, and
// nobody teases twice running.
import { EVENTS, TEASE, GROUPS, SPEAKERS, fileOf, groupsOf, turnsOf } from './radio-lines.js';
import { LANG, tr } from '../../../i18n/index.js';

const URGENT = 8, TOLD = 7, ANSWER = 5, LOAD = 4.5;      // prio that cuts others short; that is said over the sound of a lock; what an answer counts while it is said; g from which the pilot strains
const WAKE = 3;                                // s the page may need after a pause
const REPLY = 0.35, SOON = 0.25, GAP = 0.9, QUIET = 4;      // s: before an answer, before a warning, between exchanges, before something that need not be said at all
const LAST = new Set(['landed', 'home', 'over', 'time-up', 'recall', 'released', 'refuel-done', 'lesson-done', 'targets-done', 'drone-down', 'f4-done']);      // said also when the run is over
const PAGE = 62;                               // characters the message line holds at a time
/** 'Tamam İki.' → 'Tamam, İki.': who is spoken to stands between commas on the screen (the voices were given the words without: a pause there is not radio). */
const HAIL = /([^\s,.!?…:]+) (Poyraz İki|İki|Poyraz|komutanım|kule|gençler|çocuklar)(?=[,.!?…])/g;
export const hail = (text) => text.replace(HAIL, (all, w, who) => (w === 'Poyraz' ? all : `${w}, ${who}`));
const spoken = (text) => 0.5 + text.length * 0.062;      // s it takes to say it

export function createRadio({ voice = null, show = () => {}, random = Math.random, recorded = true, cast = undefined, only = null, thrifty = false } = {}) {
  const queue = [], last = new Map(), next = new Map(), said = new Map();
  let tease = null, teaseT = 0;                                                       // who teased last, if nobody else has spoken since
  let cur = null, gap = 0, idle = 99, clock = 0, late = 0, over = false;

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
  /** How he says it: straining if there is a take for that and he pulls (the others: now and then), alarmed in a hurry, else calm. */
  function howOf(g, load, q) {
    const urgent = q.prio >= URGENT;
    const by = GROUPS[g];
    if (by.yuk && (g.startsWith('iki/') ? load : q.hard)) return 'yuk';
    if (by.telas && (urgent || !by.sakin)) return 'telas';
    return by.sakin ? 'sakin' : by.telas ? 'telas' : 'yuk';
  }
  /** Little memory: of what is not urgent only the words that are asked for are kept, and only until they are said. */
  const kept = (it) => !thrifty || it.prio >= TOLD;
  function letGo(it) {
    for (const turn of it.all) for (const g of turn) if (typeof g === 'string' && !queue.some((q) => q.turns.some((t) => t.includes(g))) && !(cur && cur.item !== it && cur.item.turns.some((t) => t.includes(g)))) for (const how of hows(g)) {
      const key = `${g}/${how}`, i = next.get(key); if (i !== undefined) { next.delete(key); voice.drop(fileOf(g, how, i)); }
    }
  }
  /** Out of the queue without having been said: its numbers, and what is not kept, out of memory. */
  function forget(i) {
    const [it] = queue.splice(i, 1); if (!recorded || !voice || !voice.drop) return;
    for (const turn of it.turns) for (const p of turn) if (p.file && !queue.some((q) => q.turns.some((t) => t.some((x) => x.file === p.file))) && !(cur && cur.files.includes(p.file))) voice.drop(p.file);
    if (!kept(it)) letGo(it);
  }
  const teasing = (turn) => typeof turn[0] === 'string' && TEASE.has(turn[0]);
  /** The one who has just teased: he waits until somebody else has spoken. */
  const tired = () => (tease && clock - teaseT < 20 ? tease : null);
  const fetch = (g) => { if (recorded && voice) for (const how of hows(g)) voice.load(fileOf(g, how, choose(g, how))); };
  function here(q, load) {
    if (!q.files || q.load !== load) { q.load = load; q.files = q.turns[q.at].map((p) => { if (typeof p !== 'string') return p.file; const how = howOf(p, load, q); return fileOf(p, how, choose(p, how)); }); }      // (looked up once, not every frame)
    for (let i = 0; i < q.files.length; i++) if (!voice.ready(q.files[i])) return false;
    return true;
  }

  /** The caption in pages of what fits, each as long as its share of the sentence. */
  function pages(who, texts, sec) {
    const list = []; let page = '';
    for (const t of (LANG === 'tr' ? hail(texts.join(' ')) : texts.join(' ')).replace(/([.!?…,]) /g, '$1\n').split('\n')) { if (page && page.length + t.length + 1 > PAGE) { list.push(page); page = t; } else page = page ? `${page} ${t}` : t; }
    list.push(page);
    const all = list.reduce((n, p) => n + p.length, 0);
    return list.map((p) => ({ text: `${tr(SPEAKERS[who])}: ${p}`, sec: sec * p.length / all }));
  }
  function write() { const p = cur.pages[cur.page++]; cur.pageLeft = p.sec; show(p.text, Math.max(1.6, p.sec + (cur.page < cur.pages.length ? 0.2 : 0.7))); }

  /** The next sentence of an exchange on the air. */
  function start(item, load) {
    const turn = item.turns[item.at], first = turn[0], who = typeof first === 'string' ? first.split('/')[0] : first.who || 'bhm';
    const files = [], texts = [];
    for (const p of turn) {
      if (typeof p !== 'string') { if (p.file) files.push(p.file); texts.push(p.text); continue; }
      const how = howOf(p, load, item), i = choose(p, how), key = `${p}/${how}`;
      files.push(fileOf(p, how, i)); texts.push(GROUPS[p][how][i]); last.set(key, i); next.delete(key);
    }
    if (item.note && item.at === 0) texts.push(item.note);
    for (let i = 0; i < texts.length; i++) texts[i] = tr(texts[i]);      // (the voices are Turkish; what is written is in the page's language)
    const sec = (!item.mute && recorded && voice && files.length && files.every((f) => voice.ready(f)) && voice.start(files)) || 0;
    cur = { item, who, sec: 0, left: sec || spoken(texts.join(' ')), heard: sec > 0, files, pages: null, page: 0, pageLeft: 0 };
    cur.sec = cur.left; cur.pages = pages(who, texts, cur.left); write(); if (item.at === 0) said.set(item.key, clock);      // (the news, not the answer to it)
    for (const q of queue) q.files = null;                                        // (the choice of this one's group is another now)
    if (voice) voice.talk(sec > 0 ? who : null);
    if (kept(item)) for (const p of turn) if (typeof p === 'string') fetch(p);      // (what will be said the next time)
    tease = teasing(turn) ? who : null; teaseT = clock; cur.tease = !!tease;
    item.at++;
  }
  function end(cut) {
    if (cur.heard && (cut || voice.on)) voice.cut();
    const it = cur.item, more = !cut && it.at < it.turns.length && !queue.some((q) => !q.reply && (q.prio >= URGENT || q.prio > it.prio));
    if (cut && it.tell && !it.reply && !over && cur.left > 0.6 * cur.sec) { it.at--; it.turns = [it.turns[it.at]]; it.at = 0; it.mute = true; it.reply = false; it.age = 0; queue.push(it); }      // (too little of it was heard)
    if (voice && voice.drop) for (const f of cur.files) if (!wanted(f)) voice.drop(f);      // (a mission's hundred sentences are not kept in memory, only the next ones)
    if (!more && voice && voice.drop && !kept(it)) letGo(it);
    cur = null; idle = 0; if (voice) voice.talk(null);
    if (more) { it.age = it.waited = 0; it.files = null; it.reply = true; queue.push(it); gap = REPLY * (0.8 + 0.6 * random()); } else gap = cut ? 0.12 : queue.some((q) => q.prio > URGENT && !q.reply) ? SOON : GAP;
  }
  /** Nobody speaks on, nobody waits; what they had in memory for it goes too. */
  function hush() { over = true; if (cur) end(true); else if (voice) voice.talk(null); while (queue.length) forget(queue.length - 1); }
  /** Who is next: the answer to what was just said unless something urgent waits, then the more important, then the one waiting longer. */
  function pick() {
    let best = null;
    for (const q of queue) if (!best || rank(q) > rank(best) || (rank(q) === rank(best) && q.age > best.age)) best = q;
    return best;
  }
  const rank = (q) => (q.reply ? Math.min(q.prio + 1.5, URGENT - 0.1) : q.prio);
  /** Its files are here, or will not be waited for any longer. */
  const loaded = (q, load) => q.mute || !recorded || !voice || q.turns[q.at][0].who || q.waited > (q.prio > 8 ? 0.4 : q.reply ? 0.7 : Math.max(0.7, 0.6 * q.keep)) || here(q, load);

  return {
    /** The first words of these events into memory; the less there is room, the fewer. */
    prepare(events, least = 0) {
      const all = groupsOf(events.filter((e) => EVENTS[e] && EVENTS[e].prio >= least), cast);
      for (const g of all) fetch(g);
      return all.size;
    },
    say(name, d) {
      const E = EVENTS[name]; if (!E || over || (only && !only.includes(name))) return false;
      if (E.undo) {                                                                            // (of the same one: he has lost it before he could say that he has it; an answer to that comes too late as well)
        const old = d && d.who ? `${E.undo} ${d.who}` : E.undo;
        for (let i = queue.length - 1; i >= 0; i--) if (queue[i].key === old) forget(i);
        if (cur && cur.item.key === old) cur.item.turns.length = cur.item.at;
      }
      const turns = turnsOf(name, d || {}, random, cast, tired()); if (!turns) return false;
      const key = d && d.who ? `${name} ${d.who}` : name;
      if (E.ends) {                                                                            // (what it puts an end to need not be said any more; if it never was, there is nothing to take back either)
        const old = typeof E.ends === 'string' ? E.ends : E.ends[d && d.who]; let unsaid = false;
        for (let i = queue.length - 1; i >= 0; i--) if (queue[i].name === old && !queue[i].reply) { forget(i); unsaid = true; }
        if (cur && cur.item.name === old) cur.item.turns.length = cur.item.at;
        if (unsaid) return true;
      }
      if (E.rest && clock - (said.get(key) ?? -1e9) < E.rest) return true;                     // (just said; nothing to add)
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].key === key && !queue[i].reply) forget(i);      // the newer news
      queue.push({ name, key, prio: E.prio, keep: (E.late && d && E.late[d.who]) || (E.keep ?? 2), tell: !!E.tell, turns, all: turns.slice(), note: E.note && d && Number.isFinite(d.blue) ? `(${d.blue}–${d.red})` : '', at: 0, age: 0, waited: 0, reply: false, mute: false, hard: random() < 0.5 });
      if (E.prio > URGENT) gap = Math.min(gap, SOON);
      if (recorded && voice) for (const turn of turns) for (const p of turn) if (typeof p === 'string') fetch(p); else if (p.file) voice.load(p.file);      // (the answers too)
      return true;
    },
    step(dt, o) {
      if (!(dt > 0)) return;
      if (!voice || !voice.late) late = 0; else if ((cur ? cur.heard : queue.length) && (late += dt) < WAKE) return;      // (after a pause he goes on where he was, and his words with him)
      clock += dt; idle += dt; gap -= dt;
      if (cur) {
        cur.left -= dt; cur.pageLeft -= dt;
        if (cur.heard && !voice.on) { voice.cut(); voice.talk(null); cur.heard = false; }      // (silenced in the middle of a word: it is written on, and does not come back)
        if (voice && cur.heard) voice.under(o.alarm ? 0.4 : o.tone > 0 || o.lock > 0.4 ? 0.8 : 1);             // (the aircraft's own words, and the rasp of a lock that is nearly there, are heard over him)
        if (cur.left <= 0) end(false);
        else if (cur.tease && (o.alarm || o.tone > 0 || o.held > 0)) end(true);      // (a joke is not told over a warning)
        else if (voice && recorded && !cur.files.length && cur.sec - cur.left > 1.6 && queue.some((q) => !q.reply && !q.mute)) end(true);      // (what is only written does not keep the channel from who has something to say)
        else {
          if (cur.pageLeft <= 0 && cur.page < cur.pages.length) write();
          if (cur.left > 0.6) for (let i = 0; i < queue.length; i++) { const q = queue[i]; if (q.prio >= URGENT && !q.reply && !q.mute && q.prio > (cur.item.reply ? ANSWER : cur.item.prio)) { end(true); break; } }
        }
      }
      if (!queue.length) return;
      for (let i = queue.length - 1; i >= 0; i--) {
        const q = queue[i]; q.age += dt; q.waited += dt;
        if (q.age <= (q.mute ? 10 : q.keep)) continue;
        if (q.tell && !q.mute && !q.reply) { q.mute = true; q.age = 0; q.turns.length = 1; } else forget(i);      // nobody had time for it: written, not said
      }
      if (cur || gap > 0 || o.still || !queue.length) return;
      const q = pick(), load = o.g > LOAD;
      if (o.alarm && q.prio > 8) q.mute = true;                                  // (the aircraft speaks itself, and this cannot wait: written at once)
      if (!q.mute && (o.alarm || o.tone > 0)) return;
      if (o.held > 0 && q.prio < TOLD && !q.reply && !q.mute && !over) return;      // (somebody has him: that is what he must hear now)
      if (q.prio < 5 && !q.reply && !over && idle < QUIET) return;
      if (teasing(q.turns[q.at]) && (o.held > 0 || q.turns[q.at][0].startsWith(`${tired()}/`))) { forget(queue.indexOf(q)); return; }
      if (!q.reply && q.age < 0.35 && ((q.prio > TOLD && q.prio < URGENT) || teasing(q.turns[q.at]))) return;      // (a joke, the referee: "behind you!" goes first)
      if (!loaded(q, load)) return;
      queue.splice(queue.indexOf(q), 1); start(q, load);
    },
    /** The run is over. Won: who speaks may finish, of what waits the last words are said, one sentence each. Lost: nobody has any more to say.
     *  down: he has crashed, after the end of an exercise too: silence. */
    finish(ok = true, down = false) {
      over = true;
      const told = (cur && cur.item.name === 'over') || queue.some((q) => q.name === 'over');      // (an exercise that was lost has come to its end all the same)
      if (down || (!ok && !told)) { hush(); return; }
      for (let i = queue.length - 1; i >= 0; i--) { const q = queue[i]; if (LAST.has(q.name) && !q.reply) { q.turns.length = Math.min(q.turns.length, q.name === 'over' ? 2 : 1); q.keep = 9; } else forget(i); }
      if (cur && cur.item.name !== 'over') cur.item.turns.length = cur.item.at;
    },
    /** A new start: nobody speaks, everything may be said again. */
    reset() { hush(); said.clear(); tease = null; gap = 0; idle = 99; over = false; },
    get speaking() { return cur ? cur.who : null; }, get heard() { return !!(cur && cur.heard); }, get waiting() { return queue.length; },
  };
}
