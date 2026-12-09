// UI screens that stuttered (staging 2026-12-09): the menu's parallax. Source checks (no browser). Run: node tests/ui-perf.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const src = (f) => fs.readFileSync(path.join(HERE, '..', f), 'utf8');
const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

const menu = src('src/ui/menu.js');
// a custom property set on the menu root restyles every element under it on each pointer move
check('menu parallax: no custom property written on the root per pointer move', !/root\.style\.setProperty\(\s*'--p[xy]'/.test(menu) && !/var\(--p[xy]\)/.test(menu));
check('menu parallax: the transform is written on the sky and scene layers', /sky\.style\.transform\s*=/.test(menu) && /scene\.style\.transform\s*=/.test(menu));

for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? `  ${r.detail}` : ''}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`ui-perf: ${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
