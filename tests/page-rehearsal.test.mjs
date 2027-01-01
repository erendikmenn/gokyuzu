// The first boxes of a flight painted once under the loading screen (src/ui/page-rehearsal.js), on the game's own instruments and helper.
// Run: node tests/page-rehearsal.test.mjs
import { readFileSync } from 'node:fs';
import { setupPage } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';
setupPage(); readMarkup();
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, screen: { width: 1280, height: 720 } });
const { rehearse } = await import('../src/ui/page-rehearsal.js');
let failed = 0; const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`); };

const read = (f) => readFileSync(new URL(`../src/ui/${f}`, import.meta.url), 'utf8'), src = read('page-rehearsal.js');
// the classes are the ones the boxes are made and shown with
for (const [box, shown, file, made] of [['gka-chip', 'show hint', 'assist-hud.js', "'gka-chip gka-glass'"], ['gka-call', 'on vis', 'assist-hud.js', "'gka-call gka-glass'"], ['gkh-toast', 'show', 'hud.js', "'gkh-toast'"], ['gkh-chip', 'show', 'hud.js', "'gkh-chip'"], ['gkt-f1', 'on', 'tutorial.js', "'gkt-f1 gkt-glass'"]]) {
  const css = read(file);
  check(`${box}: made and shown so in ${file}`, src.includes(`['.${box}', '${shown}'`) && css.includes(made) && shown.split(' ').every((c) => css.includes(`.${box}.${c}`) || css.includes(`.${box}.on.${c}`)));
}
const root = document.createElement('div'); document.body.append(root);
const box = (cls, text) => { const e = document.createElement('div'); e.className = cls; if (text) e.textContent = text; root.append(e); return e; };
const chip = box('gka-chip gka-glass', 'DESTEKLİ UÇUŞ'), call = box('gka-call gka-glass'); call.setAttribute('role', 'status');
const take = rehearse(root), copies = [...root.children].filter((e) => e !== chip && e !== call);
check('a copy of each box there is, beside it', copies.length === 2 && chip.nextElementSibling === copies[0] && call.nextElementSibling === copies[1], copies.length);
check('shown as in flight, without waiting for its animation', copies.every((c) => c.classList.contains('gkr')) && ['show', 'hint'].every((c) => copies[0].classList.contains(c)) && ['on', 'vis'].every((c) => copies[1].classList.contains(c)));
check('nothing to read out or to press', copies.every((c) => c.getAttribute('aria-hidden') === 'true' && c.inert === true && c.getAttribute('role') === null));
check('one without words gets some (letters have shadows too)', copies[1].textContent.trim().length > 0);
check('the boxes themselves stay as they were', !chip.classList.contains('show') && !call.classList.contains('on') && call.getAttribute('role') === 'status');
{ // the message box with a sentence as long as the first message's: a wide box of glass is drawn by programs of its own (4K: 80 ms at first sight)
  const inst = document.createElement('div'), toast = document.createElement('div'); toast.className = 'gkh-toast'; toast.textContent = 'Uç'; inst.append(toast);
  const away = rehearse(inst), copy = toast.nextElementSibling, tip = (await import('../src/ui/panels.js')).qualityHintText() || '';
  check('the message box as wide as the longest first message', copy.textContent.length >= `${tip} (P → Ayarlar)`.length && toast.textContent === 'Uç', copy.textContent);
  away();
}
take();
check('and the copies go away', root.children.length === 2 && root.children[0] === chip && root.children[1] === call);
check('no box yet: nothing', rehearse(document.createElement('div'))() === undefined);
{ // a tile of the small map in the chart's colours: the same steps as a real one's, on the page while it lasts
  const make = document.createElement.bind(document), log = [];
  document.createElement = (n) => { const e = make(n); if (n === 'canvas') e.getContext = () => new Proxy({}, { get: (t, k) => t[k] ?? ((...a) => { log.push(`${e.width} ${k} ${t.globalCompositeOperation || ''}`.trim()); return a; }), set: (t, k, v) => { t[k] = v; return true; } }); return e; };
  const inst = document.createElement('div'), away = rehearse(inst), c = inst.children[0], at = log.splice(0);
  const { chartTile } = await import('../src/ui/map-tiles.js'); chartTile({ width: 512, height: 512 });
  check('the chart\'s blend modes are painted too, as for a tile', inst.children.length === 1 && c.tagName.toLowerCase() === 'canvas' && c.classList.contains('gkr') && log.length === 4 && at.slice(-4).join() === log.join() && /saturation.*multiply.*destination-in/.test(at.join()), at.join());
  away(); check('and that goes away as well', inst.children.length === 0);
  let given = 0; document.createElement = (n) => { const e = make(n); if (n === 'canvas') e.getContext = () => (given++ ? null : new Proxy({}, { get: () => () => {}, set: () => true })); return e; };
  const poor = document.createElement('div'), toast = document.createElement('div'); toast.className = 'gkh-toast'; poor.append(toast);
  rehearse(poor)(); check('a canvas that cannot be had: the boxes go away all the same', given === 2 && poor.children.length === 1, `${given} ${poor.children.length}`);
  document.createElement = make;
}
{ // the tanker's card: everything it shows between the call and the contact is there, and all of it goes away
  const { panelSample, createPanel } = await import('../src/refuel/panel.js'), inst = document.createElement('div'), more = panelSample(), away = rehearse(inst, more);
  const card = more[1], all = card.querySelectorAll('*');
  check('the tanker\'s button and its card, on the instruments, not to press or read out', more.length === 2 && more.every((e) => e.parentNode === inst && e.classList.contains('gkr') && e.inert === true && e.getAttribute('aria-hidden') === 'true'));
  check('nothing of the card is hidden, every line has words', !card.hidden && [...all].every((e) => !e.hidden) && ['.rf-title', '.rf-detail', '.rf-marker', 'small', 'b'].every((n) => card.querySelector(n).textContent.trim()), [...all].filter((e) => e.hidden).map((e) => e.className).join());
  check('the marker in sight and at the rim', card.querySelectorAll('.rf-pin').length === 2 && card.querySelectorAll('.lost').length === 1);
  let real; createPanel({ mountLayer: (e) => { real = e; } }, {}, { call: 'F2', pilot: 'F3', film: 'F4' });
  const names = (r) => [...new Set([...r.querySelectorAll('*')].map((e) => `${e.tagName} ${e.className || ''}`.trim()))].filter((n) => !/lost|want|good|bad|SMALL|\bB$/i.test(n)).sort().join();
  check('of the same parts as the real one', names(card) === names(real), names(card));
  away(); check('and it goes away', inst.children.length === 0 && real.parentNode !== inst);
}
{ // the big map's picture: a photo, enlarged as smoothly as map.js does it, under a curve, on the page for two frames
  const { rehearseChart } = await import('../src/ui/page-rehearsal.js'), make = document.createElement.bind(document), was = globalThis.Image, log = [], set = {}, inst = document.createElement('div');
  let photo = null; globalThis.Image = class { set src(v) { photo = v; } decode() { return Promise.resolve(); } };
  document.createElement = (n) => { const e = make(n); if (n === 'canvas') e.getContext = () => new Proxy({}, { get: (t, k) => (...a) => log.push([k, a, { ...set }]), set: (t, k, v) => { set[k] = v; return true; } }); return e; };
  const there = []; let box = null; await rehearseChart(inst, async () => { there.push(inst.children.length); box = inst.children[0]; });
  const draw = log.find(([k]) => k === 'drawImage'), jpeg = Buffer.from(photo.split(',')[1], 'base64'), sof = jpeg.indexOf(Buffer.from([0xff, 0xc0])), size = jpeg.readUInt16BE(sof + 7);
  check('the photo is one with the colours at half the size, as every photo of the map has (it is drawn by a program of its own)', photo.startsWith('data:image/jpeg') && jpeg[sof + 11] === 0x22 && jpeg[sof + 14] === 0x11, jpeg[sof + 11]);
  check('enlarged, at the smoothness of the map', draw && draw[1][3] > size * 4 && draw[2].imageSmoothingQuality === 'high' && read('map.js').includes("c.imageSmoothingQuality = 'high'") && log.some(([k]) => k === 'stroke'));
  check('in a dark box of a few points with round corners that cuts it off, on top of all', box.children.length === 1 && box.children[0].tagName === 'CANVAS' && ['width:6px', 'height:6px', 'border-radius:2px', 'overflow:hidden', 'z-index:2147483647', 'pointer-events:none', 'background:#0a1729'].every((x) => box.style.cssText.replace(/\s/g, '').includes(x)), box.style.cssText);
  check('on the page for two frames, then gone', there.join() === '1,1' && inst.children.length === 0, there.join());
  document.createElement = (n) => { const e = make(n); if (n === 'canvas') e.getContext = () => null; return e; };
  await rehearseChart(inst, async () => { throw new Error('never'); }); check('no canvas to be had: nothing', inst.children.length === 0);
  document.createElement = make; globalThis.Image = was;
}
const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
check('the small map\'s picture is asked for while the world loads, not by its first drawing', main.indexOf('loadBayMap(smallMap(focus))') > main.indexOf('await createSFWorld(') && main.indexOf('loadBayMap(smallMap(focus))') < main.indexOf('await prewarm()'));
check('and nothing waits for it', /^ *if \(!handheld && !state\.slowLine\) loadBayMap\(smallMap\(focus\)\);/m.test(main));
{
  const small = new Function('state', `return ${/^const smallMap = (.*);$/m.exec(main)[1]};`), chart = (p) => ({ image: `sheet ${p}` });
  check('it is the world\'s own sheet there, and the map\'s picture elsewhere', small({ world: { terrain: { chartAt: chart } } })('here') === 'sheet here' && small({ world: { terrain: {} } })('here') === undefined && small({})('here') === undefined);
}
check('the big map\'s picture is rehearsed in the menu, or as the loading screen comes up', main.indexOf('rehearseChart(uiRoot)') > 0 && main.indexOf('rehearseChart(uiRoot)') < main.indexOf('createMenu(uiRoot'));
check('the tanker\'s card is among them, and its file comes with the page', /rehearsed = rehearse\(hudRoot, RECEIVERS\.has\([^;]*\? panelSample\(\) : \[\]\);/.test(main) && /^import \{ panelSample \} from '\.\.\/refuel\/panel\.js';/m.test(main) && !/import\('\.\.\/refuel\/panel\.js'\)/.test(main));
process.exit(failed ? 1 : 0);
