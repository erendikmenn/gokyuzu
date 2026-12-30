// The same menu shell for registry and staging tests. Install the DOM
// before importing the menu, which also reads the map registry.
import { setupPage, SmallNode } from './small-dom.mjs';

export function setupMenuPage(search) {
  setupPage({ search, host: 'localhost', store: { 'gokyuzu.onboarded': '1' } });
  document.baseURI = location.href;
  const p = SmallNode.prototype;
  p.replaceChildren = function (...nodes) { this.textContent = ''; this.append(...nodes); };
  p.replaceWith = function (node) { this.parentNode.insertBefore(node, this); this.remove(); };
  p.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ''); else this.removeAttribute(k); };
  p.select = function () {};
  p.getContext = () => new Proxy({}, { get: () => () => ({ width: 1, data: [], addColorStop() {} }) });
  Object.defineProperty(p, 'content', { get() { return this; } });
  globalThis.IntersectionObserver = globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
  document.fonts = { ready: Promise.resolve() };
  globalThis.Image = class { decode() { return Promise.reject(Error('no preview')); } addEventListener() {} };
}

export async function showMenu({map,spawns},list,load) {
  const { createMenu } = await import('../src/ui/menu.js');
  const { AIRCRAFT } = await import('../src/aircraft/registry.js');
  const box = document.createElement('div');
  document.body.append(box);
  // A periodic streak refresh should not keep the Node process alive.
  const interval = globalThis.setInterval;
  globalThis.setInterval = (...args) => interval(...args).unref();
  try {
    const choice = createMenu(box,{aircraft:AIRCRAFT,spawns,maps:{id:map.id,list,load}});
    const buttons = box.querySelectorAll('.gkm-maps button');
    return {box,choice,labels:buttons.map(b=>b.textContent),selected:buttons.filter(b=>b.getAttribute('aria-checked')==='true')};
  } finally { globalThis.setInterval = interval; }
}
