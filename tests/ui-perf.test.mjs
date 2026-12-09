// UI screens that stuttered (staging 2026-12-09): the menu's parallax and the big map's window. Source checks (no
// browser); the frame pacing under the map is checked in tests/pacing.test.mjs. Run: node tests/ui-perf.test.mjs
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
const main = src('src/app/main.js');
const pm = (/function paceMode\(now\) \{[\s\S]*?\n\}/.exec(main) || [''])[0];
check('paceMode: the big map wins over pause (paused under the map, nothing is drawn; the paused flight at the overlay rate)', pm.indexOf('navMap.isOpen') > 0 && pm.indexOf('navMap.isOpen') < pm.indexOf("return 'overlay'") && /navMap\.isOpen\) return state\.paused[^\n]*'mapPaused' : 'map'/.test(pm));
check('telemetry under the open map: the flight interval carries on (perf.carry), the slower modes restart it', /if \(mode === 'map'\) perf\.carry\(ts\);/.test(main) && /else if \(mode === 'mapPaused' \|\| mode === 'covered' \|\| mode === 'overlay'\) perf\.frame\(ts, mode\);/.test(main));
check('a resize under the big map draws one frame (setSize cleared the canvas, nothing else draws there)', /resizedUnderCover = true;/.test(main) && /if \(resizedUnderCover\) \{ resizedUnderCover = false; if \(underMap && state\.readyAt\) draw = true; \}/.test(main));
check('leaving the big map redraws the cockpit displays on the next step (marked seen, urgent)', /if \(wasUnderMap && !underMap\) displaysStale = true;/.test(main) && /d\.display\.lastSeen = n;/.test(main) && /warnNow \|\| fresh\)/.test(main));
check('menu parallax: off under prefers-reduced-motion', /prefers-reduced-motion: reduce\)'\)/.test(menu) && /if \(still && still\.matches\) \{[^\n]*sky\.style\.transform = ''[^\n]*return; \}/.test(menu));
const map = src('src/ui/map.js');
const win = (/\.gkn-win \{[^}]*\}/.exec(map) || [''])[0];
check('big map window: no backdrop blur (it covers nearly the whole screen)', win && !/backdrop-filter/.test(win), win.slice(0, 80));

for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? `  ${r.detail}` : ''}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`ui-perf: ${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
