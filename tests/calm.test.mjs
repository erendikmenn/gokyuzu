// "Yanıp sönme efektlerini azalt: uyarılar ve vurgular yanıp sönmez, sabit yanar" (alerts.reduceFlash, html.gk-calm): so it is for everything that
// blinks over a flight. Whoever adds an endless animation to a panel of the flight, or a blinking drawing, has to say here what it does then. The
// gear lights blinked four times a second whenever the gear moved, whatever the setting.   node tests/calm.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8'), list = (d) => readdirSync(new URL(`../src/${d}`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`);
// not over a flight (the menu, its map, the loading screen: they follow the system's own setting), or a turning arrow that asks for a wider screen
const ELSEWHERE = /^ui\/(menu|baymap|loading)\.js$/, TURNS = new Set(['gkx-rot']);
const files = [...list('ui'), ...list('duel'), ...list('refuel'), ...list('missions'), ...list('app')], css = files.map(read).join('\n');
const calm = [...css.matchAll(/([^{}`]*html\.gk-calm[^{}]*)\{([^}]*)\}/g)].filter((m) => /animation: none/.test(m[2])).flatMap((m) => m[1].split(',').map((s) => s.trim()).filter((s) => s.startsWith('html.gk-calm')));
let n = 0;
for (const file of files) {
  if (ELSEWHERE.test(file)) continue;
  for (const [, sel, name] of read(file).matchAll(/([^{}`;*/]+)\{[^{}]*animation:\s*([\w-]+)[^;}]*infinite/g)) {
    if (TURNS.has(name)) continue;
    for (const one of sel.split(',').map((s) => s.trim())) {   // the calm rule is for the same thing: the same last part, or one of its classes
      const last = one.split(/\s+|>/).filter(Boolean).pop(), classes = one.match(/\.[\w-]+/g); n++;
      assert.ok(calm.some((c) => c.endsWith(last) && classes.some((k) => c.includes(k))), `${file}: "${one}" goes on blinking (${name}) with the setting on`);
    }
  }
}
// drawn ones: a part of a second decides what is drawn
for (const file of [...list('ui'), ...list('avionics')]) for (const [i, line] of read(file).split('\n').entries()) {
  if (/^\s*(\/\/|\*)/.test(line) || !/(S\.t|pulse|now|t) \* [\d.]+\) % (1 <|2\b)/.test(line)) continue;
  n++; assert.ok(/reducedFlash\(\)/.test(line), `${file}:${i + 1} blinks with the setting on: ${line.trim().slice(0, 120)}`);
}
assert.ok(n > 15, `only ${n} blinking things found: the test looks past them`);
console.log(`PASS nothing over a flight blinks with the setting on (${n} places)`);
