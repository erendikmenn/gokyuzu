// The page that chooses the load (src/ui/loadout.js): what is picked is what comes back, on both wings or on one, and a load that is
// too heavy cannot be taken. The page is a stand-in (small-dom.mjs). Run: node tests/weapons-loadout.test.mjs
import { setupPage, SmallNode } from './small-dom.mjs';

setupPage({ store: {} });
const P = SmallNode.prototype;
P.showModal = function () { this.open = true; };
P.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
const { openLoadout, fits } = await import('../src/ui/loadout.js');
const { loadAircraftDefinition } = await import('../src/aircraft/registry.js');
const { PRESETS } = await import('../src/weapons/mounts.js');
const { flightLoad, readLoad, writeLoad } = await import('../src/weapons/carry.js');

let failed = 0;
const check = (ok, what, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok ? '' : ' ' + more}`); if (!ok) failed++; };
const all = (n, tag) => n.querySelectorAll(tag);
function open(id, spec, text) {
  const p = openLoadout({ aircraft: { id, name: id }, spec, text }), box = document.body.querySelector('dialog');
  const button = (name) => all(box, 'button').find((b) => b.textContent === name);
  const select = (label) => all(box, 'select').find((s) => s.getAttribute('aria-label').endsWith(` ${label}`));
  const pick = (label, v) => { const s = select(label); s.value = v; s.dispatchEvent(new Event('change')); };
  return { p, box, button, pick, ok: button('Tak'), no: button('Vazgeç') };
}

for (const id of Object.keys(PRESETS)) {
  const { spec } = await loadAircraftDefinition(id);
  for (const preset of PRESETS[id]) {
    const d = open(id, spec, preset.id);
    d.ok.click();
    check(await d.p === preset.id && !document.body.querySelector('dialog'), `${id} ${preset.id}: opened with a preset and taken as it is, it comes back`);
    check(fits(id, preset.id, spec), `${id} ${preset.id}: light enough to take off`);
  }
  const d = open(id, spec, PRESETS[id][0].id);
  d.no.click();
  check(await d.p === null, `${id}: "Vazgeç" changes nothing`);
}
{
  const { spec } = await loadAircraftDefinition('f16');
  const rearm = openLoadout({ aircraft: { id:'f16', name:'F-16' }, spec, text:'hava', rearm:true });
  const box = document.body.querySelector('dialog');
  check(!box.querySelector('.gkld-ammo'), 'the radio rearm editor cannot change practice mode');
  box.close(); await rearm;
  let d = open('f16', spec, 'sade');
  d.pick('3', 'som'); d.ok.click();
  check(await d.p === '3:som,7:som', 'both wings alike: the other wing follows');
  d = open('f16', spec, '3:som');
  d.ok.click();
  check(await d.p === '3:som', 'a load on one side stays on one side');
  d = open('f16', spec, '3:som');
  const tick = all(d.box, 'input')[0]; tick.checked = true; tick.dispatchEvent(new Event('change')); d.ok.click();
  check(await d.p === '3:som,7:som', '"İki kanat aynı" copies the left wing to the right one');
  d = open('f16', spec, 'mk82');
  const names = all(d.box, 'select').map((s) => s.getAttribute('aria-label')), f = flightLoad('f16', readLoad('f16', 'mk82')), digits = (n) => String(Math.round(n));
  const sum = d.box.querySelector('.gkld-sum').textContent.replace(/[.,\s]/g, '');
  check(['Sol kanat, istasyon 1', 'Sol kanat, istasyon 4', 'Sağ kanat, istasyon 6', 'Sağ kanat, istasyon 9'].every((n) => names.includes(n)), 'the stations are named by their wing', names.join());
  check(sum.includes(`Kalkış:${digits(spec.mass.typical + f.mass + f.fuel)}kg/${digits(spec.mass.mtow)}kg`) && sum.includes(`yakıt:${digits(f.fuel)}kg`), 'the take-off weight has the stores and the fuel of their tanks', sum);
  d.no.click(); await d.p;
  d = open('f16', spec, 'mk82');
  for (const s of all(d.box, 'select')) { s.value = ''; s.dispatchEvent(new Event('change')); }
  d.ok.click();
  check(await d.p === 'sade', 'everything taken off: no load');
  const light = { ...spec, mass: { ...spec.mass, mtow: spec.mass.typical + 100 } };
  d = open('f16', light, 'mk82');
  check(d.ok.disabled && !fits('f16', 'mk82', light), 'too heavy to take off: cannot be taken, from the page or from a link');
  d.no.click(); await d.p;
  check(!fits('f16', 'nothing') && !fits('f16', '3:nothing') && writeLoad(readLoad('f16', '7:som,3:som')) === '3:som,7:som', 'an unknown load is none');
}
if (failed) process.exit(1);
