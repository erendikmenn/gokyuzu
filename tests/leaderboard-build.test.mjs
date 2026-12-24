// The leaderboard's rules are built from every map's catalogs, or not at all: one that does not load stops the builder (and with it
// infra/leaderboard/setup.py). It used to write the rules without that map, and the server would have refused all of its scores.
//   node tests/leaderboard-build.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), file = new URL('../infra/leaderboard/lambda/rules.json', import.meta.url), was = readFileSync(file, 'utf8');
const hook = (part) => `data:text/javascript,${encodeURIComponent(`import { registerHooks } from 'node:module'; registerHooks({ resolve(s, c, next) { if (${JSON.stringify(part)} && s.endsWith(${JSON.stringify(part)}) && /build_rules/.test(c.parentURL || '')) throw new Error('lost'); return next(s, c); } });`)}`;
// (the landing challenges load, but their list does not come)
const LIST = 'export function landingChallenges(', list = `data:text/javascript,${encodeURIComponent(`import { registerHooks } from 'node:module'; registerHooks({ load(u, c, next) { const r = next(u, c); if (!u.endsWith('/missions/landing-challenges.js')) return r; const t = String(r.source); if (!t.includes(${JSON.stringify(LIST)})) throw new Error('no such function'); return { ...r, source: t.replace(${JSON.stringify(LIST)}, "export function landingChallenges() { throw new Error('lost'); } function _was(") }; } });`)}`;
const build = (part, how = hook(part)) => { const r = spawnSync(process.execPath, ['--import', how, 'infra/leaderboard/build_rules.mjs'], { cwd: root, encoding: 'utf8' }), now = readFileSync(file, 'utf8'); if (now !== was) writeFileSync(file, was); return { code: r.status, same: now === was, says: r.stderr }; };
const all = build(''); assert.ok(all.code === 0 && all.same, `the rules in the tree are not the ones of the catalogs: ${all.says}`);
for (const part of ['missions/catalog.js', 'ist/catalog.js', 'ist/challenges.js', 'missions/challenges.js']) { const r = build(part); assert.ok(r.code !== 0 && r.same && /not usable \(lost\)/.test(r.says), `${part} does not load: exit ${r.code}, ${r.same ? 'the file stayed' : 'THE FILE CHANGED'}: ${r.says}`); }
{ const r = build('', list); assert.ok(r.code !== 0 && r.same && /landing challenges of .* not usable \(lost\)/.test(r.says), `the landing challenges do not come: exit ${r.code}, ${r.same ? 'the file stayed' : 'THE FILE CHANGED'}: ${r.says}`); }
console.log('PASS the leaderboard rules are built from every map, or not at all');
