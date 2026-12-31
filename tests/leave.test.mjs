// The game's own page changes (src/core/leave.js): in the place of the old page, so that no browser keeps it, and not asked about.
import assert from 'node:assert/strict';
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
const went = [], on = {};
globalThis.location = { pathname: '/oyun/', search: '?map=ist', replace: (u) => went.push(u), reload: () => went.push('reload'), set href(u) { throw new Error('an entry in the history: ' + u); } };
globalThis.window = { addEventListener: (t, f) => { on[t] = f; } };
const { goTo, goToMenu, guardUnload } = await import('../src/core/leave.js');
let flying = true, asked = 0; const leaveBy = () => on.beforeunload({ preventDefault: () => { asked++; } });
guardUnload(() => flying); leaveBy(); assert.equal(asked, 1, 'a closed tab is asked about');
flying = false; leaveBy(); assert.equal(asked, 1); flying = true;
sessionStorage.setItem('gokyuzu.resume', '{}');
goToMenu(); leaveBy(); assert.equal(asked, 1, 'the menu button is not'); assert.deepEqual(went, ['/oyun/']);
goTo('/oyun/?mission=x'); assert.deepEqual(went, ['/oyun/', '/oyun/?mission=x']);
const next = await import('../src/core/leave.js?next');      // (a page that nothing was asked of yet)
let ended = 0; next.guardUnload(() => true, () => { ended++; }); leaveBy(); assert.equal(asked, 2);
next.reloadGame(); leaveBy(); assert.equal(asked, 2, 'the button that reloads the page for another language is not asked about'); assert.equal(went.at(-1), 'reload'); assert.equal(ended, 0, 'and keeps the save of a long flight');
const last = await import('../src/core/leave.js?last'); last.guardUnload(() => true, () => { ended++; }); last.goToMenu(); leaveBy(); assert.deepEqual([asked, ended], [2, 1], 'the menu button ends it');
console.log('leave: ok');
