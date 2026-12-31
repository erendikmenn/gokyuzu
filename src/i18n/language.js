// Which language the page opens in: visitors from Türkiye play in Turkish, everybody else in English.
//
//   1  ?lang=tr | en            for this visit (links, tests): kept in the tab, since the game's own addresses do not carry it on
//   2  what the player chose    in the settings (gokyuzu.lang)
//   3  what was found last time (gokyuzu.langSeen), looked up again in the background for the next visit
//   4  the visitor's country    Cloudflare, which serves the game, says it at /cdn-cgi/trace of our own address ("loc=TR"). Only that line is
//                               read and only the language is kept: no service of somebody else's, nothing sent, no address stored
//   5  the browser's language   where there is no Cloudflare (development, staging) or it does not answer within WAIT
const CHOICE = 'gokyuzu.lang', SEEN = 'gokyuzu.langSeen', VISIT = 'gokyuzu.langVisit', WAIT = 1200;
const valid = (l) => (l === 'tr' || l === 'en' ? l : null);
const read = (k) => { try { return valid(localStorage.getItem(k)); } catch { return null; } };
const write = (k, l) => { try { localStorage.setItem(k, l); return true; } catch { return false; } };      // (blocked: asked again next time)
const visit = (l) => { try { if (l === undefined) return valid(sessionStorage.getItem(VISIT)); if (l) sessionStorage.setItem(VISIT, l); else sessionStorage.removeItem(VISIT); } catch { /* blocked */ } return null; };

/** 'tr' for Türkiye, 'en' for a country that is not; null when the text names none (XX: unknown, T1: Tor). */
export function countryLanguage(trace) {
  const c = /^loc=([A-Z][A-Z0-9])\s*$/m.exec(String(trace || ''))?.[1];
  return !c || c === 'XX' || c === 'T1' ? null : c === 'TR' ? 'tr' : 'en';
}
export function browserLanguage(nav = globalThis.navigator) {
  const l = nav && ((nav.languages && nav.languages[0]) || nav.language);
  return /^tr\b/i.test(l || '') ? 'tr' : 'en';
}
async function lookUp(fetcher, wait) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait);
  try {
    const r = await fetcher('/cdn-cgi/trace', { cache: 'no-store', credentials: 'omit', signal: stop.signal });
    return r.ok ? countryLanguage(await r.text()) : null;
  } catch { return null; } finally { clearTimeout(t); }
}

/** → Promise<'tr' | 'en'>; never rejects. */
export async function pickLanguage({ search = location.search, fetcher = (...a) => fetch(...a), nav = globalThis.navigator, wait = WAIT, later = 8000 } = {}) {
  const linked = valid(new URLSearchParams(search).get('lang'));
  if (linked) visit(linked);
  const asked = linked || visit() || read(CHOICE);
  if (asked) return asked;
  const seen = read(SEEN), answer = lookUp(fetcher, later).then((l) => { if (l) write(SEEN, l); return l; });     // (a late one is for the next page)
  if (seen) return seen;
  return await Promise.race([answer, new Promise((r) => { setTimeout(r, wait, null); })]) || browserLanguage(nav);
}
let picked = null;      // a choice that could not be stored
/** A ?lang= in the address would win over the choice on the next load, so it goes (or carries a choice that could not be stored). */
function clearAddress() {
  const u = new URL(location.href);
  if (picked) u.searchParams.set('lang', picked); else u.searchParams.delete('lang');
  if (u.href !== location.href) history.replaceState(history.state, '', u);
}
/** The player's own choice (settings), kept for every later visit. */
export function chooseLanguage(l) {
  if (!valid(l)) return;
  visit(null);
  picked = write(CHOICE, l) ? null : l;
  clearAddress();
}
/** Loads the page again in the chosen language. `load`: src/core/leave.js reloadGame, which a flight does not hold back (not imported here: its
 *  modules keep texts in their constants, and this one runs before the language is known). */
export function reloadPage(load = () => location.reload()) {
  visit(null);
  clearAddress();
  load();
}
