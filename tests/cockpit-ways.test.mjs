// Which card gets a cockpit ready in which way (src/core/gpu-device.js readiesCockpit), by address, with main.js' own three statements: only where it was
// measured and won, and any of the three can be tried or turned off anywhere.
//   node tests/cockpit-ways.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classifyDevice, preferReversedDepth, readiesCockpit } from '../src/core/gpu-device.js';
import { OFF, switchedOff } from '../src/core/switches.js';

const main = fs.readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
const cast = main.match(/^shadowCopies\.whole = (.*?);   \/\//m)[1], first = main.match(/^const firstDraw = (depthTarget && .*?) \? createFirstDraw\(/m)[1], steps = main.match(/^const inSteps = (.*?);$/m)[1];
const ways = new Function('depthTarget', 'params', 'switchedOff', 'detectDevice', 'readiesCockpit', `return { first: !!(${first}), cast: ${cast}, steps: ${steps} };`);

const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', EDGE = `${WIN} Edg/143.0.0.0`, FOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/', BLINK = '537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', SAFARI = '605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const d3d = (maker, name) => `ANGLE (${maker}, ${name} Direct3D11 vs_5_0 ps_5_0, D3D11)`;
const devices = {   // what they call themselves, and what is on without an address
  'Radeon integrated, Chrome': [{ ua: WIN, gpu: d3d('AMD', 'AMD Radeon(TM) Graphics (0x00001638)') }, 'first cast steps'],
  'Radeon RX, Edge': [{ ua: EDGE, gpu: d3d('AMD', 'AMD Radeon RX 6600 (0x000073FF)') }, 'first cast steps'],
  'GeForce, Chrome': [{ ua: WIN, gpu: d3d('NVIDIA', 'NVIDIA GeForce RTX 3060 Laptop GPU (0x00002520)') }, 'first cast steps'],
  'Intel UHD, Chrome': [{ ua: WIN, gpu: d3d('Intel', 'Intel(R) UHD Graphics 620 (0x00005917)') }, 'first'],
  'Intel Iris Xe, Edge': [{ ua: EDGE, gpu: d3d('Intel', 'Intel(R) Iris(R) Xe Graphics (0x0000A7A1)') }, 'first'],
  'Intel Arc, Chrome': [{ ua: WIN, gpu: d3d('Intel', 'Intel(R) Arc(TM) A770 Graphics (0x000056A0)') }, 'first'],
  'Adreno, Windows': [{ ua: WIN, gpu: d3d('Qualcomm', 'Snapdragon(R) X Elite - X1E80100 - Qualcomm(R) Adreno(TM) GPU') }, 'first'],
  'a Windows card without a name': [{ ua: WIN, gpu: d3d('Unknown', 'Generic Display') }, 'first'],
  'Windows, nothing told': [{ ua: WIN, gpu: '' }, ''],
  'Windows without a card': [{ ua: WIN, gpu: d3d('Microsoft', 'Microsoft Basic Render Driver (0x0000008C)') }, ''],
  'Radeon, Firefox': [{ ua: FOX, gpu: 'ANGLE (AMD, Radeon R9 200 Series Direct3D11 vs_5_0 ps_5_0), or similar' }, ''],
  'Radeon, OpenGL': [{ ua: WIN, gpu: 'ANGLE (AMD, AMD Radeon(TM) Graphics, OpenGL 4.6)' }, ''],
  'Mac, M4, Chrome': [{ ua: MAC + BLINK, gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)' }, 'first'],
  'Mac, Safari': [{ ua: MAC + SAFARI, gpu: 'Apple GPU' }, 'first'],
  'Mac, Intel, Chrome': [{ ua: MAC + BLINK, gpu: 'ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)' }, ''],
  'Mac, Radeon Pro, Chrome': [{ ua: MAC + BLINK, gpu: 'ANGLE (ATI Technologies Inc., ANGLE Metal Renderer: AMD Radeon Pro 5500M, Unspecified Version)' }, ''],
  iPhone: [{ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1', platform: 'iPhone', maxTouchPoints: 5, gpu: 'Apple GPU' }, ''],
  iPad: [{ ua: MAC + SAFARI, platform: 'MacIntel', maxTouchPoints: 5, screenW: 810, screenH: 1080, gpu: 'Apple GPU' }, ''],
  Android: [{ ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', maxTouchPoints: 5, gpu: 'Mali-G715' }, ''],
  Linux: [{ ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', gpu: 'ANGLE (AMD, AMD Radeon Graphics (radeonsi, renoir), OpenGL 4.6)' }, ''],
};
const NAMES = ['first', 'cast', 'steps'], on = (input, search = '') => {
  const d = classifyDevice(input), params = new URLSearchParams(search), deep = params.get('depth') === 'rz' || (params.get('depth') !== 'log' && preferReversedDepth(d));
  return { deep, ...ways(deep ? {} : null, params, (n, x) => switchedOff(n, x, { search }), () => d, readiesCockpit) };
}, say = (w) => NAMES.filter((n) => w[n]).join(' ');
for (const [name, [input, want]] of Object.entries(devices)) {
  assert.equal(say(on(input)), want, `${name}: ${say(on(input))}`);
  const w = on(input);
  for (const n of NAMES) {
    const others = (search) => NAMES.filter((k) => k !== n).every((k) => on(input, search)[k] === w[k]);
    assert.ok(on(input, `?${n}=1`)[n] === (n !== 'first' || w.deep) && others(`?${n}=1`), `${name}: ?${n}=1 tries it (the unseen draw where the frame has a target of its own), the others stay`);
    assert.ok(on(input, `?${n}=0`)[n] === false && others(`?${n}=0`), `${name}: ?${n}=0 turns it off, the others stay`);
    assert.ok(on(input, `?off=${n}`)[n] === false && others(`?off=${n}`), `${name}: ?off=${n}`);
  }
  assert.equal(say(on(input, '?first=0&cast=0&steps=0')), '', `${name}: all of it off`);
  assert.equal(say(on(input, '?depth=rz&first=1&cast=1&steps=1')), 'first cast steps', `${name}: all of it on`);
}
// a family that players' records show slower with it: a line in the table, and an address still tries it
OFF.push({ gpu: /Radeon/i, os: 'windows', off: ['steps'], why: 'test' });
assert.equal(say(on(devices['Radeon integrated, Chrome'][0])), 'first cast'); assert.equal(say(on(devices['Radeon integrated, Chrome'][0], '?steps=1')), 'first cast steps'); assert.equal(say(on(devices['GeForce, Chrome'][0])), 'first cast steps');
OFF.pop();
console.log('ok cockpit-ways');
