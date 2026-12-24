// A small stand-in for the page, for tests of the interface code: elements with children, classes, attributes, events (capture, bubble), simple
// selectors, storage and settings of the page. No layout (every box is 100 × 30), no styles, no canvas. Not a browser: what it cannot do, it says no to.
class Ev {
  constructor(type, o = {}) {
    this.type = type;
    Object.assign(this, o);
    this.bubbles ??= true;
    this._s = false;
    this._d = false;
    this.isTrusted ??= true;
  }
  stopPropagation() {
    this._s = true;
  }
  stopImmediatePropagation() {
    this._s = this._i = true;
  }
  preventDefault() {
    this._d = true;
  }
  get defaultPrevented() {
    return this._d;
  }
}
class Target {
  constructor() {
    this._l = [];
  }
  addEventListener(t, f, o) {
    const c = o === true || !!(o && o.capture);
    if (!this._l.some((x) => x.t === t && x.f === f && x.c === c)) this._l.push({ t, f, c, once: !!(o && o.once) });
  }
  removeEventListener(t, f, o) {
    const c = o === true || !!(o && o.capture);
    this._l = this._l.filter((x) => !(x.t === t && x.f === f && x.c === c));
  }
  _fire(e, phase) {
    for (const x of [...this._l]) if (x.t === e.type && x.c === (phase === "capture")) {
      if (x.once) this.removeEventListener(x.t, x.f, x.c);
      e.currentTarget = this;
      x.f.call(this, e);
      if (e._i) return;
    }
  }
  dispatchEvent(e) {
    if (!("_s" in e)) {
      const n = new Ev(e.type, { detail: e.detail });
      for (const k of ["code", "key", "repeat"]) if (k in e) n[k] = e[k];
      e = n;
    }
    e.target ??= this;
    const path = [];
    for (let n = this.parentNode; n; n = n.parentNode) path.push(n);
    if (this !== globalThis.window && globalThis.window) path.push(globalThis.window);
    for (const n of [...path].reverse()) {
      n._fire(e, "capture");
      if (e._s) return !e._d;
    }
    this._fire(e, "capture");   // (at the target too the capture listeners come first, and a stop there keeps the event from the others)
    if (e._s) return !e._d;
    this._fire(e, "bubble");
    if (e._s || !e.bubbles) return !e._d;
    for (const n of path) {
      n._fire(e, "bubble");
      if (e._s) break;
    }
    return !e._d;
  }
}
const style = () => new Proxy({ setProperty(k, v) {
  this[k] = v;
}, getPropertyValue(k) {
  return this[k] || "";
}, removeProperty(k) {
  delete this[k];
} }, { get: (t, k) => k in t ? t[k] : "", set: (t, k, v) => {
  t[k] = v;
  return true;
} });
class SmallNode extends Target {
  constructor(tag) {
    super();
    this.tagName = String(tag).toUpperCase();
    this.childNodes = [];
    this.parentNode = null;
    this.className = "";
    this.style = style();
    this.dataset = {};
    this._a = {};
    this._t = "";
    this.value = "";
    this.offsetWidth = 100;
    this.offsetHeight = 30;
    const me = this;
    this.classList = { _g: () => me.className.split(/\s+/).filter(Boolean), contains(c) {
      return this._g().includes(c);
    }, add(...c) {
      me.className = [.../* @__PURE__ */ new Set([...this._g(), ...c])].join(" ");
    }, remove(...c) {
      me.className = this._g().filter((x) => !c.includes(x)).join(" ");
    }, toggle(c, on) {
      const w = on === void 0 ? !this.contains(c) : !!on;
      w ? this.add(c) : this.remove(c);
      return w;
    }, [Symbol.iterator]() {
      return this._g()[Symbol.iterator]();
    } };
  }
  get children() {
    return this.childNodes.filter((n) => n instanceof SmallNode && n.tagName !== "#TEXT");
  }
  get parentElement() {
    return this.parentNode;
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get lastElementChild() {
    return this.children.at(-1) || null;
  }
  get isConnected() {
    for (let n = this; n; n = n.parentNode) if (n === globalThis.document?.body) return true;
    return false;
  }
  _det(n) {
    if (n.parentNode) n.parentNode.childNodes = n.parentNode.childNodes.filter((x) => x !== n);
    n.parentNode = this;
  }
  appendChild(n) {
    this._det(n);
    this.childNodes.push(n);
    return n;
  }
  insertBefore(n, r) {
    this._det(n);
    const i = r ? this.childNodes.indexOf(r) : -1;
    if (i < 0) this.childNodes.push(n);
    else this.childNodes.splice(i, 0, n);
    return n;
  }
  append(...a) {
    for (const x of a) {
      if (x instanceof SmallNode) this.appendChild(x);
      else {
        const t = new SmallNode("#text");
        t._t = String(x);
        this.appendChild(t);
      }
    }
  }
  prepend(...a) {
    for (const x of a.reverse()) this.insertBefore(x, this.firstChild);
  }
  remove() {
    if (this.parentNode) {
      this.parentNode.childNodes = this.parentNode.childNodes.filter((x) => x !== this);
      this.parentNode = null;
    }
  }
  after(n) {
    if (this.parentNode) this.parentNode.insertBefore(n, this.nextElementSibling);
  }
  get nextElementSibling() {
    const all = this.parentNode?.children || [];
    return all[all.indexOf(this) + 1] || null;
  }
  replaceChildren(...a) {
    this.textContent = "";
    this.append(...a);
  }
  cloneNode(deep) {
    const n = new SmallNode(this.tagName);
    n.className = this.className; n._t = this._t; n._h = this._h; n._a = { ...this._a }; n.dataset = { ...this.dataset };
    if (this.id) n.id = this.id;
    if (deep) for (const c of this.childNodes) n.appendChild(c.cloneNode(true));
    return n;
  }
  get textContent() {
    return this._t + this.childNodes.map((n) => n.textContent).join("");
  }
  set textContent(v) {
    for (const n of this.childNodes) n.parentNode = null;
    this.childNodes = [];
    this._t = String(v ?? "");
  }
  get innerHTML() {
    return this._h || "";
  }
  set innerHTML(v) {
    this.textContent = "";
    this._h = String(v);
    for (const m of String(v).match(/<svg[\s\S]*?<\/svg>/g) || []) {
      const s = new SmallNode("svg");
      s._h = m;
      this.appendChild(s);
    }
  }
  insertAdjacentHTML(p, v) {
    const s = new SmallNode("svg");
    s._h = v;
    this.appendChild(s);
  }
  setAttribute(k, v) {
    this._a[k] = String(v);
    if (k === "class") this.className = String(v);
  }
  getAttribute(k) {
    return this._a[k] ?? null;
  }
  removeAttribute(k) {
    delete this._a[k];
    if (k === "class") this.className = "";
  }
  hasAttribute(k) {
    return k in this._a;
  }
  _m(s) {
    s = s.trim();
    const not = /^(.+):not\((\.[\w-]+)\)$/.exec(s);
    if (not) return this._m(not[1]) && !this._m(not[2]);
    const m = /^([a-z0-9]+)?((?:\.[\w-]+)*)$/i.exec(s);
    if (!m) return false;
    if (m[1] && this.tagName !== m[1].toUpperCase()) return false;
    return (m[2].match(/[\w-]+/g) || []).every((c) => this.classList.contains(c));
  }
  matches(sel) {
    return sel.split(",").some((s) => {
      const p = s.trim().split(/\s+/);
      if (!this._m(p.pop())) return false;
      let n = this.parentNode;
      while (p.length) {
        while (n && !n._m(p.at(-1))) n = n.parentNode;
        if (!n) return false;
        p.pop();
        n = n.parentNode;
      }
      return true;
    });
  }
  closest(sel) {
    for (let n = this; n; n = n.parentNode) if (n.matches?.(sel)) return n;
    return null;
  }
  contains(n) {
    for (; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  querySelectorAll(sel) {
    const o = [];
    const w = (n) => {
      for (const c of n.children) {
        if (c.matches(sel)) o.push(c);
        w(c);
      }
    };
    w(this);
    return o;
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, right: 100, bottom: 30, width: 100, height: 30, x: 0, y: 0 };
  }
  getClientRects() {
    return [this.getBoundingClientRect()];
  }
  getAnimations() {
    return [];
  }
  scrollIntoView() {
  }
  scrollTo() {
  }
  scrollBy() {
  }
  focus() {
    document.activeElement = this;
  }
  blur() {
    document.activeElement = document.body;
  }
  setPointerCapture() {
  }
  releasePointerCapture() {
  }
  click() {
    this.dispatchEvent(new Ev("click"));
  }
  getContext() {
    return null;
  }
}
export function setupPage({ search = "", store = {}, host = "example.org", coarse = false } = {}) {
  const S = new Map(Object.entries(store));
  globalThis.localStorage = { getItem: (k) => S.has(k) ? S.get(k) : null, setItem: (k, v) => S.set(k, String(v)), removeItem: (k) => S.delete(k), key: (i) => [...S.keys()][i] ?? null, get length() {
    return S.size;
  } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {
  }, removeItem() {
  } };
  const w = new Target();
  globalThis.window = w;
  const d = new SmallNode("#document");
  d.documentElement = new SmallNode("html");
  d.head = new SmallNode("head");
  d.body = new SmallNode("body");
  d.appendChild(d.documentElement);
  d.documentElement.appendChild(d.head);
  d.documentElement.appendChild(d.body);
  d.createElement = (t) => new SmallNode(t);
  d.createElementNS = (_n, t) => new SmallNode(t);
  d.createTextNode = (t) => {
    const n = new SmallNode("#text");
    n._t = t;
    return n;
  };
  d.getElementById = () => null;
  d.activeElement = d.body;
  d.hidden = false;
  d.visibilityState = "visible";
  d.cookie = "";
  globalThis.document = d;
  const loc = { hostname: host, search, pathname: "/", href: `https://${host}/${search}`, origin: `https://${host}`, hash: "", reload() {
  }, replace() {
  } };
  Object.assign(w, { document: d, localStorage: globalThis.localStorage, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, location: loc, matchMedia: (q) => ({ matches: coarse && /coarse/.test(q), media: q, addEventListener() {
  }, removeEventListener() {
  }, addListener() {
  } }), getComputedStyle: () => ({ getPropertyValue: () => "", visibility: "visible", opacity: "1", display: "block" }), setTimeout, clearTimeout, performance });
  globalThis.location = loc;
  globalThis.matchMedia = w.matchMedia;
  globalThis.getComputedStyle = w.getComputedStyle;
  globalThis.addEventListener = w.addEventListener.bind(w);
  globalThis.removeEventListener = w.removeEventListener.bind(w);
  globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 0);
  globalThis.cancelAnimationFrame ??= clearTimeout;
  globalThis.CustomEvent ??= class extends Ev {
  };
  globalThis.KeyboardEvent ??= class extends Ev {
  };
  globalThis.HTMLElement ??= SmallNode;
  globalThis.Image ??= class {
    set src(v) {
      setTimeout(() => this.onerror && this.onerror(), 0);
    }
  };
  return { store: S, window: w, document: d, Ev };
}
export { Ev, SmallNode };
