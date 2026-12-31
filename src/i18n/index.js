// The game's two languages. The source is written in Turkish; the English text is looked up by it (src/i18n/en.js), so a file reads as
// the player's sentence and a Turkish visitor downloads no table at all.
//
//   $t('Kalkış')                         a text → itself in Turkish, its entry of the table in English
//   $t('Kalkış', 'departure')            the same word where English needs another one: its key is 'Kalkış|departure'
//   $t`Pist ${ident} · ${length} m`      a sentence with values: its key is 'Pist $0 · $1 m', and the English may put them in another order
//   tr(text)                             a text made elsewhere (the flight model, the route, map data): translated where it is shown
//   LANG, LOCALE                         'tr' | 'en', and what toLocaleUpperCase(), localeCompare() and Intl are given
//   DECIMAL, THOUSANDS                   ',' and '.' in Turkish, the other way round in English
//
// The language is set once, before the game's modules load (src/app/start.js), so texts in module constants are right too; the settings
// change it with a reload. The worker and the tests never set it: they work in Turkish. No text is stored, sent or
// compared with data after $t().
let table = null, names = null, patterns = null;
export let LANG = 'tr', LOCALE = 'tr-TR', DECIMAL = ',', THOUSANDS = '.';

const shown = new Map();
const VALUE = /[$#]\d/g, SPECIAL = /[.*+?^{}()|[\]\\]/g;

/** Turns the page to English. `en`: src/i18n/en.js ({ texts, names, patterns }); null: back to Turkish (tests). */
export function setEnglish(en) {
  table = en ? en.texts : null;
  names = en ? en.names : null;
  patterns = en ? en.patterns.map(([from, to]) => ({
    re: new RegExp(`^${from.replace(SPECIAL, '\\$&').replace(VALUE, (v) => (v[0] === '#' ? '([\\d.,]+)' : '(.+?)'))}$`), to, order: from.match(VALUE).map((p) => +p[1]),
  })) : null;
  [LANG, LOCALE, DECIMAL, THOUSANDS] = en ? ['en', 'en-GB', '.', ','] : ['tr', 'tr-TR', ',', '.'];
  shown.clear();
}

const own = (t, k) => (Object.prototype.hasOwnProperty.call(t, k) ? t[k] : undefined);
const keyOf = (parts) => parts.reduce((s, p, i) => `${s}$${i - 1}${p}`);
const sentences = new WeakMap();   // a template's pieces → its English cut at the values: [text, index, text, …] (once per place in the source)

/** The player's text in the page's language: $t('…') or a tagged template. */
export function $t(text, ...values) {
  if (typeof text === 'string') return !table ? text : (values.length ? own(table, `${text}|${values[0]}`) : undefined) ?? own(table, text) ?? text;
  let s = text[0];
  if (!table) { for (let i = 0; i < values.length; i++) s += values[i] + text[i + 1]; return s; }
  let cut = sentences.get(text);
  if (!cut) { const key = keyOf(text); cut = (own(table, key) ?? key).split(/\$(\d+)/); sentences.set(text, cut); }
  s = cut[0];
  for (let i = 1; i < cut.length; i += 2) s += values[cut[i]] + cut[i + 1];
  return s;
}

const lower = (s) => s.charAt(0).toLocaleLowerCase('tr') + s.slice(1), upper = (s) => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
function part(p) {
  if (/^\d{1,3}(\.\d{3})+$/.test(p)) return p.replace(/\./g, ',');           // 5.137 m
  const s = tr(p);
  if (s !== p) return s;
  const S = upper(p), T = S === p ? S : tr(S);
  return T === S ? p : lower(T);      // (a sentence within a sentence begins with a small letter)
}
/** Its entry, if this very text has one. */
export const known = (text) => (table ? own(names, text) ?? own(table, text) : undefined);
function find(text) {
  const s = known(text);
  if (s !== undefined) return s;
  for (const { re, to, order } of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const values = [];
    order.forEach((n, i) => { values[n] = part(m[i + 1]); });
    return to.replace(/[$#](\d)/g, (all, i) => values[i]);
  }
  return text;
}
/** A text that was not written with $t(): a name of the map, a message of the flight model. What nobody knows stays as it is. */
export function tr(text) {
  if (!table || typeof text !== 'string' || !text) return text;
  let s = shown.get(text);
  if (s === undefined) {
    if (shown.size > 2000) shown.clear();
    s = find(text);
    shown.set(text, s);
  }
  return s;
}
/** The names the table knows, for whoever has to find one inside a Turkish sentence (crash.js). */
export const knownNames = () => (table ? [...Object.keys(names), ...Object.keys(table)] : []);
