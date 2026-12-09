// Landmark groups (src/world-sf/landmark-groups.js): İstanbul loads the mosque kit ('ty') by default, ?lm=old falls back
// to the old models, ?lm=ty still works, and the replaced live ids leave the index (against assets/ist/landmarks/ when
// present, else a fixture). Run: node tests/landmark-groups.test.mjs (no browser, no network)
import { readFileSync, existsSync } from 'node:fs';
import { landmarkGroups, mergeLandmarkGroup, LM_DEFAULT, LM_OLD } from '../src/world-sf/landmark-groups.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const q = (s) => new URLSearchParams(s);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const g = (s, map) => landmarkGroups(q(s), map);

// which groups load
check('İstanbul default group is ty', eq(LM_DEFAULT.ist, ['ty']) && LM_OLD === 'old');
check('no flag on ist → [ty] (new mosque kit by default)', eq(g('', 'ist'), ['ty']) && eq(g('map=ist', 'ist'), ['ty']), JSON.stringify(g('', 'ist')));
check('?lm=ty on ist → [ty] (old links still work, same as no flag)', eq(g('lm=ty', 'ist'), ['ty']), JSON.stringify(g('lm=ty', 'ist')));
check('?lm=old on ist → [] (old mosque models)', eq(g('lm=old', 'ist'), []), JSON.stringify(g('lm=old', 'ist')));
check('?lm=old wins over a default group named next to it', eq(g('lm=old,ty', 'ist'), []) && eq(g('lm=ty,old', 'ist'), []));
check('?lm=a on ist → [ty, a]; ?lm=old,a → [a]; ?lm=a,ty → [ty, a]', eq(g('lm=a', 'ist'), ['ty', 'a']) && eq(g('lm=old,a', 'ist'), ['a'])
  && eq(g('lm=a,ty', 'ist'), ['ty', 'a']), JSON.stringify([g('lm=a', 'ist'), g('lm=old,a', 'ist'), g('lm=a,ty', 'ist')]));
check('SF / no map id → no default groups', eq(g('', 'sf'), []) && eq(g('', null), []) && eq(g('lm=a', 'sf'), ['a']) && eq(g('lm=old', 'sf'), []));
check('hostile ?lm= values dropped (path / case / prototype keys)', eq(g('lm=../x,A,a/b,%2e%2e,ty', 'ist'), ['ty'])
  && eq(g('', 'constructor'), []) && eq(g('', '__proto__'), []) && eq(landmarkGroups(null, 'ist'), ['ty']));
check('blank items and spaces ignored, no duplicates', eq(g('lm=a,,a, a ,', 'ist'), ['ty', 'a']));

// merging a group
{
  const live = () => ({ landmarks: [{ id: 'sultanahmet' }, { id: 'galata_kulesi' }, { id: 'x_ty' }] });
  const ix = live();
  const r = mergeLandmarkGroup(ix, { landmarks: [{ id: 'sultanahmet_ty', replaces: 'sultanahmet' }, { id: 'new_a' }] });
  check('merge: replaced live id removed, substitute and new entries added', eq(ix.landmarks.map((d) => d.id), ['galata_kulesi', 'x_ty', 'sultanahmet_ty', 'new_a'])
    && eq(r.removed, ['sultanahmet']) && eq(r.added, ['sultanahmet_ty', 'new_a']), JSON.stringify(ix.landmarks.map((d) => d.id)));
  const ix2 = live();
  const r2 = mergeLandmarkGroup(ix2, { landmarks: [{ id: 'x_ty', replaces: 'sultanahmet' }] });
  check('merge: an entry whose id is already live is skipped and replaces nothing', eq(ix2.landmarks.map((d) => d.id), ['sultanahmet', 'galata_kulesi', 'x_ty'])
    && r2.removed.length === 0 && r2.added.length === 0);
  const ix3 = { landmarks: [{ id: 'a' }] };
  const r3 = mergeLandmarkGroup(ix3, { landmarks: [{ id: 'b', replaces: 'missing' }] });
  check('merge: replacing an id that is not live removes nothing', eq(ix3.landmarks.map((d) => d.id), ['a', 'b']) && r3.removed.length === 0);
  const ix4 = {};
  mergeLandmarkGroup(ix4, {});
  check('merge: empty index / empty group', eq(ix4.landmarks, []));
}

// İstanbul load end to end: no flag / ?lm=ty swap the live models the kit replaces (the four mosques and the rebuilt
// structures) for the kit, ?lm=old keeps the live ones. Group files come from assets/ist/landmarks/ when present
// (assets/ is not in git: built or synced locally), else from a fixture of the same shape; the live index.json likewise.
{
  const MOSQ = ['sultanahmet', 'suleymaniye', 'yeni_cami', 'camlica_camii'];
  const dir = new URL('../assets/ist/landmarks/', import.meta.url);
  const read = (f) => { const p = new URL(f, dir); return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null; };
  const realTy = read('index_ty.json'), realLive = read('index.json');
  const tyIdx = realTy || { group: 'ty', landmarks: MOSQ.map((m) => ({ id: `${m}_ty`, group: 'ty', replaces: m })) };
  const REPL = tyIdx.landmarks.map((d) => d.replaces);
  const liveIdx = realLive || { landmarks: [...new Set([...MOSQ, ...REPL, 'galata_kulesi', 'topkapi'])].map((id) => ({ id })) };
  const src = `${realLive ? 'assets' : 'fixture'} index.json + ${realTy ? 'assets' : 'fixture'} index_ty.json`;
  check(`index_ty.json: entries <id>_ty, group ty, replaces <id>, the four mosques among them (${realTy ? 'assets' : 'fixture'})`,
    MOSQ.every((m) => REPL.includes(m)) && new Set(REPL).size === REPL.length
    && tyIdx.landmarks.every((d) => d.group === 'ty' && d.id === `${d.replaces}_ty`), JSON.stringify(tyIdx.landmarks.map((d) => d.id)));
  const liveIds = liveIdx.landmarks.map((d) => d.id);
  check(`index.json holds every replaced live model (fallback) and no _ty entry (${realLive ? 'assets' : 'fixture'})`,
    REPL.every((m) => liveIds.includes(m)) && !liveIds.some((i) => i.endsWith('_ty')));
  const groupFiles = { ty: tyIdx };
  const load = (search) => {
    const index = JSON.parse(JSON.stringify(liveIdx));
    for (const grp of landmarkGroups(q(search), 'ist')) if (groupFiles[grp]) mergeLandmarkGroup(index, groupFiles[grp]);
    return index.landmarks.map((d) => d.id);
  };
  for (const [s, label] of [['', 'no flag'], ['lm=ty', '?lm=ty']]) {
    const ids = load(s);
    check(`${label}: kit loaded, the ${REPL.length} replaced live models removed, the rest unchanged (${src})`, REPL.every((m) => ids.includes(`${m}_ty`) && !ids.includes(m))
      && ids.length === liveIds.length && liveIds.filter((i) => !REPL.includes(i)).every((i) => ids.includes(i)), JSON.stringify(ids));
  }
  const old = load('lm=old');
  check(`?lm=old: live models kept, no _ty model (${src})`, eq(old, liveIds), JSON.stringify(old));
}

const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.ok ? '' : r.detail}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} passed`);
process.exit(failed ? 1 : 0);
