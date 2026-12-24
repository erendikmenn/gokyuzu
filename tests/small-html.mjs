// Lets the small page of small-dom.mjs read markup: `innerHTML = "<div class=…>"` makes elements with their attributes, and selectors may name
// an id, an attribute and `:not(…)`; `node.onclick = …` is called. For tests of interface code that writes its markup as text. Known tags only, no broken markup.
import { SmallNode } from './small-dom.mjs';

const VOID = new Set(['br', 'img', 'input', 'hr', 'path', 'circle', 'line', 'rect']);
const ENTITY = { '&nbsp;': '\u00a0', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' };
const text = (s) => s.replace(/&\w+;/g, (e) => ENTITY[e] ?? e);

function parse(root, html) {
  let at = root;
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-z][\w-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|([^<]+)/gi)) {
    if (m[5] !== undefined) { if (m[5].trim()) { const t = new SmallNode('#text'); t._t = text(m[5].replace(/\s+/g, ' ')); at.appendChild(t); } continue; }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      if (at.tagName !== tag.toUpperCase()) throw new Error(`markup: </${tag}> closes <${at.tagName.toLowerCase()}>`);
      at = at.parentNode;
      continue;
    }
    const n = new SmallNode(tag);
    for (const a of m[3].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      const v = text(a[2] ?? a[3] ?? a[4] ?? '');
      n.setAttribute(a[1], v);
      if (a[1] === 'hidden') n.hidden = true;
      if (a[1] === 'id') n.id = v;
      if (a[1].startsWith('data-')) n.dataset[a[1].slice(5).replace(/-(\w)/g, (_x, c) => c.toUpperCase())] = v;
    }
    at.appendChild(n);
    if (!m[4] && !VOID.has(tag)) at = n;
  }
  if (at !== root) throw new Error(`markup: <${at.tagName.toLowerCase()}> is not closed`);
}

/** After setupPage(): the small page reads markup. */
export function readMarkup() {
  const P = SmallNode.prototype;
  Object.defineProperty(P, 'innerHTML', { configurable: true, get() { return this._h || ''; }, set(v) { this.textContent = ''; this._h = String(v); parse(this, this._h); } });
  Object.defineProperty(P, 'lastChild', { configurable: true, get() { return this.childNodes.at(-1) || null; } });
  const fire = P._fire;
  P._fire = function (e, phase) { fire.call(this, e, phase); if (phase !== 'capture' && !e._i) this[`on${e.type}`]?.(e); };   // (`node.onclick = …`)
  P._m = function (s) {
    let rest = s.trim();
    const take = (re) => { const m = re.exec(rest); if (m) rest = rest.slice(m[0].length); return m; };
    const tag = take(/^(?:\*|[a-z][\w-]*)/i);
    if (tag && tag[0] !== '*' && this.tagName !== tag[0].toUpperCase()) return false;
    while (rest) {
      let m;
      if ((m = take(/^\.([\w-]+)/))) { if (!this.classList.contains(m[1])) return false; }
      else if ((m = take(/^#([\w-]+)/))) { if (this.id !== m[1]) return false; }
      else if ((m = take(/^\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/))) {
        const v = m[1] === 'hidden' ? (this.hidden ? '' : null) : m[1].startsWith('data-') ? this.dataset[m[1].slice(5)] ?? null : this.getAttribute(m[1]);
        if (v === null || (m[2] !== undefined && v !== m[2])) return false;
      } else if ((m = take(/^:not\(([^)]*)\)/))) { if (this._m(m[1])) return false; }
      else if (take(/^:disabled/)) { if (!this.disabled) return false; }
      else throw new Error(`selector: ${s}`);
    }
    return true;
  };
}
