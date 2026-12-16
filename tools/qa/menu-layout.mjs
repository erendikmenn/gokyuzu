// Main menu layout check (src/ui/menu.js): no text or card may overlap another, nor be cut by the screen or by a box
// that does not scroll. Used by tests/menu-layout.test.mjs and, with screenshots, from the command line:
//
//   node tools/qa/menu-layout.mjs [--base http://localhost:5173/] [--out <dir>] [--map sf|ist] [--only desk-1920] [--night]
//
// menuLayoutIssues(page) runs in an open menu page and returns [{ kind, a, b, px }] (empty: clean).

/** Viewports: desktop 1280–2560, phones portrait / landscape (touch). */
import { newSilentPage } from './silent-page.mjs';
export const VIEWPORTS = [
  { id: 'desk-1280', width: 1280, height: 720 },
  { id: 'desk-1440', width: 1440, height: 900 },
  { id: 'desk-1920', width: 1920, height: 1080 },
  { id: 'desk-2560', width: 2560, height: 1440 },
  { id: 'desk-3440w', width: 3440, height: 1440 },
  { id: 'desk-3840w', width: 3840, height: 1080 },
  { id: 'phone-375p', width: 375, height: 667, touch: true },
  { id: 'phone-430p', width: 430, height: 932, touch: true },
  { id: 'phone-667l', width: 667, height: 375, touch: true },
  { id: 'phone-932l', width: 932, height: 430, touch: true },
];

/** In-page check (passed to page.evaluate). */
function inPage() {
  const root = document.querySelector('.gkm');
  if (!root) return [{ kind: 'no-menu' }];
  const W = innerWidth, H = innerHeight;
  const vis = (e) => {
    for (let n = e; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false;
    }
    return true;
  };
  const name = (e) => {
    const t = (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}${t ? ` "${t}"` : ''}`;
  };
  // the box a node may draw in: clipped by every ancestor that hides its overflow (a scrolling one clips on purpose)
  const scrolls = (cs) => /(auto|scroll)/.test(cs.overflowX + cs.overflowY);
  function clipOf(e, it = null) {
    let r = { l: 0, t: 0, r: W, b: H }, cut = null;
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      // (a box that ends its text with "…" or clamps its lines shortens on purpose: it clips, it does not cut)
      const short = cs.textOverflow === 'ellipsis' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none');
      const b = n.getBoundingClientRect();
      r = { l: Math.max(r.l, b.left), t: Math.max(r.t, b.top), r: Math.min(r.r, b.right), b: Math.min(r.b, b.bottom) };
      const cuts = !it || it.l < b.left - 1.5 || it.t < b.top - 1.5 || it.r > b.right + 1.5 || it.b > b.bottom + 1.5;
      if (!scrolls(cs) && !cut && !short && cuts) cut = n;
    }
    return { r, cut };
  }
  const items = [];
  // text: the tight box of an element's own text nodes
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const byEl = new Map();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.nodeValue.trim()) continue;
    const e = t.parentElement;
    if (!e || e.closest('svg, .gkm-sky, .gkm-scene, .gkm-jet, .gkp-hint, .gkr-news, .gkr-pop, .gkmm')) continue;
    if (!byEl.has(e)) byEl.set(e, []);
    byEl.get(e).push(t);
  }
  for (const [e, nodes] of byEl) {
    if (!vis(e)) continue;
    const rg = document.createRange();
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const n of nodes) { rg.selectNodeContents(n); for (const q of rg.getClientRects()) { if (q.width < 1 || q.height < 1) continue; l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); } }
    if (!(r > l)) continue;
    const own = getComputedStyle(e);
    if (own.overflowX !== 'visible') { const eb = e.getBoundingClientRect(); l = Math.max(l, eb.left); r = Math.min(r, eb.right); }   // (ellipsis)
    if (own.overflowY !== 'visible') { const eb = e.getBoundingClientRect(); t = Math.max(t, eb.top); b = Math.min(b, eb.bottom); }   // (line clamp)
    items.push({ e, kind: 'text', l, t, r, b });
  }
  // blocks: cards, panels, the map, buttons
  const BLOCKS = '.gkm-card, .gkm-side, .gkm-map, .gkm-fly, .gkm-spec, .gkmm-eb, .gkm-maps, .gkm-tod, .gkm-seg, .gkm-top-r button, .gkr-pill, .gkm-spawns, .gkm-row, .gkm-credit';
  for (const e of root.querySelectorAll(BLOCKS)) {
    if (!vis(e) || e.closest('.gkmm, .gkr-pop')) continue;
    const q = e.getBoundingClientRect();
    if (q.width < 2 || q.height < 2) continue;
    items.push({ e, kind: 'block', l: q.left, t: q.top, r: q.right, b: q.bottom });
  }
  const issues = [];
  // content of a scroller: only the part inside the scroller's box is drawn (scrolled out of view is fine)
  const scrollerOf = (e) => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) if (scrolls(getComputedStyle(n))) return n; return null; };
  for (const it of items) {
    const sc = scrollerOf(it.e);
    if (!sc) continue;
    const q = sc.getBoundingClientRect();
    it.l = Math.max(it.l, q.left); it.t = Math.max(it.t, q.top); it.r = Math.min(it.r, q.right); it.b = Math.min(it.b, q.bottom);
    if (it.r - it.l < 1.5 || it.b - it.t < 1.5) it.gone = true;
  }
  // big type: the glyph box is taller than the line (ascent / descent); 12 % off top and bottom
  for (const it of items) if (it.kind === 'text') { const d = (it.b - it.t) * 0.12; it.t += d; it.b -= d; }
  const live = items.filter((x) => !x.gone);
  // cut by the screen or by a box that does not scroll
  for (const it of live) {
    const { r: c, cut } = clipOf(it.e, it);
    const out = Math.max(c.l - it.l, c.t - it.t, it.r - c.r, it.b - c.b);
    if (out <= 1.5) continue;
    const screenOut0 = Math.max(-it.l, -it.t, it.r - W, it.b - H);
    if (!cut && screenOut0 <= 1.5) continue;   // shortened with "…" only
    const screenOut = Math.max(-it.l, -it.t, it.r - W, it.b - H);
    issues.push({ kind: screenOut > 1.5 ? 'offscreen' : 'clipped', a: name(it.e), b: cut ? name(cut) : 'viewport', px: +out.toFixed(1) });
  }
  // overlaps: any two items where neither contains the other
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const A = live[i], B = live[j];
      if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
      const w = Math.min(A.r, B.r) - Math.max(A.l, B.l), h = Math.min(A.b, B.b) - Math.max(A.t, B.t);
      if (w <= 1.5 || h <= 1.5) continue;
      // both inside the same scroller, one scrolled out of its view: not drawn there
      const ca = clipOf(A.e).r, cb = clipOf(B.e).r;
      const vw = Math.min(A.r, B.r, ca.r, cb.r) - Math.max(A.l, B.l, ca.l, cb.l), vh = Math.min(A.b, B.b, ca.b, cb.b) - Math.max(A.t, B.t, ca.t, cb.t);
      if (vw <= 1.5 || vh <= 1.5) continue;
      issues.push({ kind: 'overlap', a: name(A.e), b: name(B.e), px: +(vw * vh).toFixed(0) });
    }
  }
  return issues;
}

/** Overlap / clipping issues of the menu open in `page` (animations settled). */
export async function menuLayoutIssues(page) {
  return page.evaluate(inPage);
}

/** Opens the menu at a viewport, settles it (entrance animations done, ambient loops frozen). */
export async function openMenu(browser, base, vp, { map = null, night = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1,
    hasTouch: !!vp.touch, isMobile: !!vp.touch,
    userAgent: vp.touch ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' : undefined,
    reducedMotion: 'reduce',
  });
  await ctx.addInitScript(([m]) => {
    try {
      
      if (m) localStorage.setItem('gokyuzu.map', m);
    } catch { /* ignore */ }
  }, [map]);
  const page = await newSilentPage(ctx);
  await page.goto(`${base}index.html?gate=off${vp.touch ? '&touch=1' : ''}`, { waitUntil: 'load' });
  await page.waitForSelector('.gkm-fly', { timeout: 30000 });
  await page.waitForSelector('.gkmm-entry', { timeout: 15000 });   // (the missions row is part of the menu)
  await page.evaluate(() => { const r = document.querySelector('.gkm'); if (r && r.gkmLoops) r.gkmLoops.stop(); });
  await page.waitForTimeout(1900);   // (the quality hint comes at 1.6 s)
  // transient popups (quality hint, news) are not part of the layout
  // the quality hint (a toast) sits in a free spot: nothing of the menu under it
  const hintHits = await page.evaluate(() => {
    const h = document.querySelector('.gkm .gkp-hint');
    if (!h) return null;
    const q = h.getBoundingClientRect(), hits = [];
    for (const e of document.querySelectorAll('.gkm-card, .gkm-side, .gkm-strip .gkmm-eb, .gkr-pill, .gkm-top-r button, .gkm-spec, .gkm-hero h2, .gkm-credit')) {
      const r = e.getBoundingClientRect();
      if (Math.min(q.right, r.right) - Math.max(q.left, r.left) > 1 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 1) hits.push(e.className);
    }
    return hits;
  });
  page.hintHits = hintHits;
  // (and a headless browser's "Ekran kartı kullanılamıyor" notice, outside the menu)
  await page.evaluate(() => {
    for (const n of document.querySelectorAll('.gkp-hint, .gkr-news')) n.remove();
    for (const n of document.querySelectorAll('[role="alertdialog"]')) if (!n.closest('.gkm') && getComputedStyle(n).display !== 'none') n.remove();
  });
  if (night) await page.evaluate(() => { const b = document.querySelector('.gkm-tod [data-tod="night"]'); if (b) b.click(); });
  await page.waitForTimeout(150);
  return { ctx, page };
}

// ---------------------------------------------------------------------------------------- CLI: screenshots + report
if (import.meta.url === `file://${process.argv[1]}`) {
  const { chromium } = await import('playwright');
  const fs = await import('node:fs');
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const base = arg('--base', 'http://localhost:5173/');
  const out = arg('--out', null);
  const only = arg('--only', null);
  const maps = (arg('--map', 'sf,ist')).split(',');
  if (out) fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  let bad = 0;
  for (const map of maps) {
    for (const vp of VIEWPORTS) {
      if (only && !vp.id.includes(only)) continue;
      const night = process.argv.includes('--night');
      const { ctx, page } = await openMenu(browser, base, vp, { map, night });
      const issues = await menuLayoutIssues(page);
      bad += issues.length;
      console.log(`${map} ${vp.id}: ${issues.length ? `${issues.length} issue(s)` : 'ok'}`);
      for (const x of issues.slice(0, 12)) console.log(`   ${x.kind} ${x.px}  ${x.a}  ×  ${x.b}`);
      if (out) await page.screenshot({ path: `${out}/${map}-${vp.id}${night ? '-gece' : ''}.png` });
      await ctx.close();
    }
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
}
