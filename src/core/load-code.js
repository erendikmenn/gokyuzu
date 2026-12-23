// Code the page asks for later (`import()` of its own chunk: the landing card, the sounds of an aircraft, the challenges …), asked for again
// while the connection fails. Every other file is (core/assets.js); a chunk was asked for once, and one lost request took the feature away for
// the whole flight. Browsers up to 2026 also remember a failed module by its address and do not ask again (whatwg/html#10327), so the next
// tries carry a query; Chrome and Firefox name the address in the error, Safari does not and fetches again by itself.
//
//   const m = await loadCode(() => import('../ui/landing.js'));     // rejects like import() when the last try failed or the code itself throws
const LOST = /failed to fetch|networkerror|load failed|importing a module script|loading dynamically imported/i;
const WAITS = [500, 1500, 4000, 10000];
const came = new Map();   // an address the browser has given up → the module, which came from another one: the next caller gets the same
let asked = 0;

export async function loadCode(load, { again = (url) => import(url), waits = WAITS } = {}) {
  for (let k = 0, url = null; ; k++) {
    try {
      const m = await (url ? came.get(url) || again(`${url}?again=${++asked}`) : load());
      if (url) came.set(url, m);
      return m;
    } catch (e) {
      if (!(e instanceof TypeError) || !LOST.test(e.message || '')) throw e;
      url ||= /\bhttps?:\/\/[^\s?#'"]+\.js/.exec(e.message)?.[0] || null;
      if (came.has(url)) return came.get(url);
      if (k >= waits.length) throw e;
      await new Promise((r) => { setTimeout(r, waits[k]); });
    }
  }
}
