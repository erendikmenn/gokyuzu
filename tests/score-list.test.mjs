// The score list under a finished mission (src/ui/mission-parts.js): waiting, no answer and an empty list are three different texts.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ host: 'game.example', store: { 'gokyuzu.settings': '{}' } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (o) => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => o });
const ten = Array.from({ length: 10 }, (_, i) => ({ rank: i + 1, name: `Pilot ${i + 1}`, score: 9000 - i * 100, stars: 3, ac: 'f16' }));
let assisted = 'down', withTop = true, manual = true, asked = 0;
globalThis.fetch = async (u, init = {}) => {
  if (!String(u).startsWith('/api/')) throw new TypeError('Failed to fetch');
  await wait(30);
  if (init.method === 'POST') return json({ ok: true, improved: true, rank: 4, ...(withTop && { top: ten }) });
  asked++;
  if (/mission=as-/.test(u)) return assisted === 'down' ? { ok: false, headers: { get: () => '' } } : json({ mission: 'x', entries: assisted === 'empty' ? [] : ten });
  return manual ? json({ mission: 'x', entries: ten }) : { ok: false, headers: { get: () => '' } };
};
const { showLeaderboard } = await import('../src/ui/mission-parts.js');
const LOADING = 'Sıralama yükleniyor…', AWAY = 'Sıralama şu an ulaşılamıyor.', EMPTY = 'Henüz skor yok: ilk sen ol!';
const open = (o) => { const lb = page.document.createElement('div'); page.document.body.appendChild(lb); return { lb, done: showLeaderboard(lb, { board: 'low-pass', ok: true, score: 8650, stars: 3, sec: 80, ac: 'f16', assisted: false, ...o }),
  list: () => lb.querySelector('ol').textContent, press: (t) => lb.querySelectorAll('button').find((b) => b.textContent === t).click(), rows: () => lb.querySelectorAll('li').length }; };

let c = open({}); await wait(5);
assert.equal(c.list(), LOADING); await c.done; assert.equal(c.rows(), 10);
c.press('Destekli'); assert.equal(c.list(), LOADING); await wait(60); assert.equal(c.list(), AWAY);
c.press('Elle'); assert.equal(c.rows(), 10, 'the other list is still there');
assisted = 'empty'; c.press('Destekli'); assert.equal(c.list(), LOADING, 'asked again'); await wait(60); assert.equal(c.list(), EMPTY);
// an answer that comes after the player has gone back does not replace what is shown
assisted = 'down'; c = open({}); await c.done; c.press('Destekli'); c.press('Elle'); await wait(60); assert.equal(c.rows(), 10);
// the score was taken but the answer has no list: asked for
withTop = false; asked = 0; c = open({ score: 8651 }); await c.done; assert.equal(c.list(), LOADING); await wait(60); assert.equal(asked, 1); assert.equal(c.rows(), 10);
// nothing to submit (the manual list first) and no service: no table, as before
manual = false; c = open({ ok: false }); await c.done; assert.equal(c.lb.classList.contains('on'), false);
console.log('PASS score list: waiting, no answer and empty are told apart');
process.exit(0);
