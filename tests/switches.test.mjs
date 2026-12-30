// src/core/switches.js: every big drawing change can be turned off by hand and for one family of cards only, and the rest stays as it was.
// Run: node tests/switches.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { NAMES, OFF, switchedOff } from '../src/core/switches.js';
import { classifyDevice, preferReversedDepth, nearFirst } from '../src/core/gpu-device.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const card = (name) => classifyDevice({ ua: UA, platform: 'Win32', gpu: `ANGLE (${name.split(' ')[0].replace('(R)', '')}, ${name} (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)` });
const uhd = card('Intel(R) UHD Graphics 620'), xe = card('Intel(R) Iris(R) Xe Graphics'), amd = card('AMD Radeon(TM) Graphics'), rtx = card('NVIDIA GeForce RTX 3060 Laptop GPU');

// as delivered: nothing is off for anybody, Intel included
for (const d of [uhd, xe, amd, rtx]) for (const n of NAMES) assert.equal(switchedOff(n, d, { search: '' }), OFF.some((r) => r.off.includes(n) && r.gpu.test(d.gpu)), `${n} on ${d.gpu}`);
assert.ok(preferReversedDepth(uhd) && preferReversedDepth(amd) && preferReversedDepth(rtx));

// one family: a line in the table
const table = [{ gpu: /Intel.*(UHD|HD) Graphics/i, os: 'windows', off: ['depth', 'half'], why: 'test' }];
assert.deepEqual([uhd, xe, amd, rtx].map((d) => switchedOff('depth', d, { table, search: '' })), [true, false, false, false]);
assert.equal(switchedOff('order', uhd, { table, search: '' }), false);
assert.equal(switchedOff('depth', { ...uhd, os: 'linux' }, { table, search: '' }), false);
OFF.push({ gpu: /Intel/i, off: ['depth'], why: 'test' });
assert.deepEqual([uhd, xe, amd, rtx].map(preferReversedDepth), [false, false, true, true]);
OFF.pop();

// by hand, over the table
assert.equal(switchedOff('bc', amd, { search: '?map=ist&off=bc,order' }), true);
assert.equal(switchedOff('depth', amd, { search: '?off=bc,order' }), false);
assert.equal(switchedOff('depth', uhd, { table, search: '?off=none' }), false);
assert.equal(nearFirst(), true);

// every name does something, and nothing is asked for that is not in the list
const src = (dir) => readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? src(`${dir}${e.name}/`) : e.name.endsWith('.js') ? [readFileSync(new URL(dir + e.name, import.meta.url), 'utf8')] : []));
const asked = new Set(src('../src/').flatMap((t) => [...t.matchAll(/switchedOff\('(\w+)'/g)].map((m) => m[1])));
assert.deepEqual([...asked].sort(), [...NAMES].sort());
for (const r of OFF) assert.ok(r.why && r.gpu instanceof RegExp && r.off.every((n) => NAMES.includes(n)), 'a line without a reason or with an unknown name');
// (parts, lamps, decode, halves, middle: in the tests of what they turn off) the early linking is a line of main.js
assert.match(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), /lights: !backend\.isNode && \(params\.get\('link'\) \?\? \(quality\.deviceClass === 'desktop' && !switchedOff\('link', detectDevice\(\)\) \? '1' : '0'\)\) === '1' \? aircraftP : null/);
console.log('PASS switches');
