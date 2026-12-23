// The start failed because the connection did (src/app/main.js startFailed): the error screen stays, and once the site answers again the page opens
// again by itself, on the chosen flight. The page itself cannot go on: its start is over, and Chrome up to 155 keeps the failed import() of a page
// file for as long as the page lives, so asking again for the same file fails without a request (core/load-code.js did ask at other addresses,
// for some 16 s; the files a late file imports itself have only the one). Once in ten minutes per tab: a start that fails with the connection there
// (one file blocked, a broken copy) is left to the player's own "Tekrar dene".

const KEY = 'gokyuzu.reopen', PAUSE = 10 * 60e3;
const WAITS = [3, 6, 12, 24];   // s before the next question, then every 30 s …
const LAST = 40;                // … for about 20 minutes

/**
 * ask() → Promise<boolean>: does the site answer? reopen(): open the page again (called once at most). The rest is for the tests.
 * Returns stop(), for the player's own button.
 */
export function reopenWhenBack({ ask, reopen, store = safeStore(), now = Date.now, win = globalThis.window, doc = globalThis.document, later = setTimeout, cancel = clearTimeout }) {
  let last = NaN;
  try { last = Number(store.getItem(KEY)); } catch { return () => {}; }   // (no place to note it: never by itself, it could go round in circles)
  if (last && Math.abs(now() - last) < PAUSE) return () => {};
  let n = 0, timer = 0, asking = false, over = false;
  const stop = () => { over = true; cancel(timer); win.removeEventListener('online', look); doc.removeEventListener('visibilitychange', look); };
  const wait = () => { cancel(timer); if (n < LAST) timer = later(look, 1000 * (WAITS[n] || 30)); else stop(); };
  async function look() {
    if (over || asking) return;
    if (doc.hidden) return;   // (visibilitychange asks when the player is back)
    asking = true; n++;
    let there = false;
    try { there = await ask(); } catch { /* still away */ }
    asking = false;
    if (over) return;
    if (!there) return wait();
    stop();
    try { store.setItem(KEY, String(now())); } catch { return; }
    reopen();
  }
  win.addEventListener('online', look); doc.addEventListener('visibilitychange', look);
  wait();
  return stop;
}

function safeStore() { try { return globalThis.sessionStorage; } catch { return null; } }

/** Does the site answer? The smallest file that is never kept (a page kept by the browser would say yes while offline). */
export async function siteAnswers() {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try { return (await fetch('build.json', { cache: 'no-store', signal: stop.signal })).ok; } catch { return false; } finally { clearTimeout(t); }
}
