// Code the page asks for later (`import()` of its own chunk: the landing card, the sounds of an aircraft, the challenges …), asked for again
// while the connection fails. Every other file is (core/assets.js); a chunk was asked for once, and one lost request took the feature away for
// the whole flight. Chrome up to 155 and Firefox up to 154 also remember a failed module by its address and never ask again
// (whatwg/html#10327): such a failure comes at once, and the module is asked for at the same address with a query (both name it in the
// error). Everywhere else the plain address is asked again, because a module that came from two addresses would run twice, each copy with a
// state of its own.
//
//   const m = await loadCode(() => import('../ui/landing.js'));     // rejects like import() when the last try failed or the code itself throws
const LOST = /failed to fetch|networkerror|load failed|importing a module script|loading dynamically imported/i;
const WAITS = [500, 1500, 4000, 10000];
const MEMORY = 50;         // ms: a failure within this did not come from the network
const lost = (e) => e instanceof TypeError && LOST.test(e.message || '');
const other = new Map();   // a remembered address → the running or finished request at its other address
let asked = 0;

export async function loadCode(load, { again = (url) => import(url), waits = WAITS } = {}) {
  for (let k = 0; ; k++) {
    const t = performance.now();
    try {
      return await load();
    } catch (e) {
      if (!lost(e)) throw e;
      const url = /\bhttps?:\/\/[^\s?#'"]+\.js/.exec(e.message)?.[0];
      // (the last try asks there in any case: a busy page hears of a remembered failure late)
      if (url && k && !other.has(url) && (performance.now() - t < MEMORY || k >= waits.length)) {
        const p = again(`${url}?again=${++asked}`);
        other.set(url, p);
        p.catch(() => other.delete(url));
      }
      if (other.has(url)) try { return await other.get(url); } catch (x) { if (!lost(x)) throw x; }
      if (k >= waits.length) throw e;
      await new Promise((r) => { setTimeout(r, waits[k]); });
    }
  }
}
