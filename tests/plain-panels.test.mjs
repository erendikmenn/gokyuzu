// The blur behind the display's panels: who flies without it (src/core/quality.js plainPanels), and that the flight asks that rule.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveQuality, plainPanels } from '../src/core/quality.js';

const uhd = { kind: 'desktop', os: 'windows', engine: 'chromium', tier: 'integrated', gpu: 'Intel(R) UHD Graphics 630' };
const rtx = { ...uhd, tier: 'high', gpu: 'NVIDIA GeForce RTX 3060' }, ipad = { kind: 'tablet', os: 'ipados', engine: 'webkit', tier: 'mobile', gpu: 'Apple GPU' };
const plain = (device, low) => ['low', 'medium', 'high', 'ultra'].map((id) => +plainPanels(resolveQuality(id, device), low)).join('');

assert.equal(plain(uhd), '1100', 'integrated graphics: low and medium without the blur, high and ultra with it');
assert.equal(plain({ ...uhd, tier: 'entry' }), '1100', 'an old small card: the same');
assert.equal(plain(rtx), '0000', 'a graphics card of its own keeps the blur on every setting');
assert.equal(plain(ipad), '1100', 'a tablet as before'); assert.equal(plain(ipad, true), '1111', '... and on every setting while it saves power');

const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), body = main.slice(main.indexOf('function plainPanels()'));
const fn = body.slice(0, body.indexOf('\n}'));
assert.match(fn, /^ {2}if \(!loading \|\|/m, 'the menu keeps its blur, whatever is chosen in its settings: nothing changes before the flight loads');
assert.match(fn, /on = noBlur\(quality, lowPower\);\s+root\.toggle\('gk-noblur', on\); root\.toggle\('gk-plain', on && quality\.deviceClass !== 'tablet'\)/, 'the flight asks the rule; the darker panels are for computers only');
assert.equal(main.match(/^ {2}plainPanels\(\);/gm).length, 3, 'at the start of a flight, when the quality changes, when a tablet saves power');
const hud = fs.readFileSync(new URL('../src/ui/hud.js', import.meta.url), 'utf8');
for (const c of ['.gkh-tape', '.gkh-panel:not(.gkh-help-card), html.gk-plain .gkc', '.gkh-help-card, html.gk-plain.gk-touch .gkh-panel.gkh-help-card', '.gkh-pause']) assert.ok(hud.includes(`html.gk-plain ${c} {`), `${c} is darker without the blur`);
const at = (c) => hud.indexOf(c); assert.ok(at('html.gk-plain .gkh-pause {') > 0 && !hud.includes('gk-noblur:not'), 'one class for the darker look');
console.log('PASS plain panels: integrated graphics and tablets on low and medium, nobody else');
