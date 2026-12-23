#!/usr/bin/env node
// Reference comparison for the İstanbul airport / landmark realism work: for each subject of subjects.json (a camera
// pose + a local reference photo), a frozen-time game screenshot from that pose (the quality harness's capture:
// tools/perf/lib.mjs setPose + frozenShot, HUD hidden), a side-by-side image (game | reference) and an index.html.
//
//   node tools/qa/ref_compare/ref_compare.mjs check   [--subjects a,b] [--refdir DIR]
//        list the subjects, their poses and reference status (file present, source / author / licence valid); no browser
//   node tools/qa/ref_compare/ref_compare.mjs run     [--subjects a,b] [--refdir DIR] [--out DIR] [--base URL]
//        [--preset high] [--size 1600x1000] [--page index.html] [--qs '&x=y'] [--aircraft f16] [--webkit]
//        game screenshots + side-by-side images + index.html (one browser, the page opened once at LTFM-35L, &map=ist)
//   node tools/qa/ref_compare/ref_compare.mjs compose --out DIR [--refdir DIR]
//        side-by-side images + index.html again from the game shots already in DIR (after adding / changing references)
//
// --base: the game server (default $PERF_BASE, else http://localhost:5195/; e.g. node tools/serve.mjs 5211 --assets-from).
// --refdir: the local reference photos (default .cache/refimg/ist/, gitignored: never commit them). Only Wikimedia
//   Commons files under CC0, CC BY or CC BY-SA: subjects.json ref.url = the Commons file page ("https://commons.wikimedia.org/wiki/File:…"),
//   ref.author, ref.licence as Commons states them (e.g. "CC BY-SA 4.0"); a reference without them is shown flagged.
// --out: default .cache/refcmp/<date-time>/ (gitignored): game/<id>.png, ref/<id>.<ext> (copies), sbs/<id>.png,
//   results.json, index.html.
import { launch, openGame, setPose, settle, frozenShot, arg, flag, POSES } from '../../perf/lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newSilentPage } from '../silent-page.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const SUBJECTS_FILE = arg('--file', path.join(HERE, 'subjects.json'));
const DOC = JSON.parse(fs.readFileSync(SUBJECTS_FILE, 'utf8'));
const SPAWN = { sf: 'KSFO-28R', ist: 'LTFM-35L' };
const PARK = { x: 5000, z: 5000, alt: 2000, hdg: 0 };   // the aircraft out of view (as the ist-free-* poses)
const refDir = path.resolve(REPO, arg('--refdir', `.cache/refimg/${DOC.map}`));

/** Licence check: Wikimedia Commons file page + CC0 / CC BY / CC BY-SA (any version, with or without a port suffix). */
export function refStatus(s, dir = refDir) {
  const r = s.ref || {};
  const file = r.file ? path.join(dir, r.file) : null;
  const present = !!(file && fs.existsSync(file));
  const problems = [];
  if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/.test(r.url || '')) problems.push('ref.url is not a Commons file page');
  if (!(r.author || '').trim()) problems.push('ref.author missing');
  if (!/^(CC0(\s*1\.0)?|CC BY(-SA)?\s+[1-4]\.[05](\s+([a-z]{2,3}|Unported|Generic|International|IGO))?)$/i.test((r.licence || '').trim())) problems.push(`licence "${r.licence || ''}" is not CC0 / CC BY / CC BY-SA`);
  return { file, present, ok: present && !problems.length, problems };
}

const pick = () => {
  const want = arg('--subjects', '') ? arg('--subjects').split(',') : null;
  const list = DOC.subjects.filter((s) => !want || want.includes(s.id));
  if (want) for (const w of want) if (!DOC.subjects.some((s) => s.id === w)) throw new Error(`unknown subject ${w}`);
  return list;
};
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const poseText = (p) => `pos ${p.pos[0]}, ${p.pos[1]}${p.agl ? ' AGL' : ' MSL'}, ${p.pos[2]} · hdg ${p.heading}° · pitch ${p.pitch}° · fov ${p.fov}°`;
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const dataUrl = (f) => `data:${MIME[path.extname(f).toLowerCase()] || 'image/png'};base64,${fs.readFileSync(f).toString('base64')}`;

function check() {
  const rows = pick().map((s) => {
    const st = refStatus(s);
    return `${s.id.padEnd(15)} ${s.subject.padEnd(40)} ${poseText(s.pose).padEnd(66)} ref ${st.present ? 'present' : 'missing'}${st.problems.length ? ` (${st.problems.join('; ')})` : ' (source ok)'}`;
  });
  console.log(`subjects ${SUBJECTS_FILE}\nreferences ${refDir}\n\n${rows.join('\n')}`);
  // an empty ref (not chosen yet) or a missing photo is expected; a filled-in ref with a bad source / licence is an error (exit 1)
  if (pick().some((s) => { const r = s.ref || {}; return (r.url || r.file || r.licence) && refStatus(s).problems.length; })) process.exitCode = 1;
}

/** Side-by-side image of one subject: game | reference (or a placeholder), caption with pose and attribution. */
async function composeOne(page, s, out, H = 720) {
  const st = refStatus(s);
  const game = path.join(out, 'game', `${s.id}.png`);
  const r = s.ref || {};
  const refCell = st.present
    ? `<img src="${dataUrl(st.file)}">`
    : `<div class="ph">reference missing<br><small>${esc(st.file || '(no ref.file)')}</small></div>`;
  const credit = st.present
    ? (st.problems.length ? `<span class="bad">source / licence incomplete: ${esc(st.problems.join('; '))}</span>` : `Reference: ${esc(r.title || r.file)} · ${esc(r.author)} · ${esc(r.licence)} · ${esc(r.url)}`)
    : 'no reference yet';
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; background: #111; font: 15px -apple-system, Helvetica, Arial, sans-serif; color: #ddd; }
    #c { display: inline-block; padding: 10px; }
    .row { display: flex; gap: 10px; align-items: flex-start; }
    .row > * { height: ${H}px; } img { height: ${H}px; width: auto; display: block; }
    .ph { width: ${Math.round(H * 1.5)}px; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 2px dashed #555; color: #888; font-size: 22px; text-align: center; }
    .ph small { font-size: 13px; margin-top: 8px; }
    .cap { margin-top: 8px; line-height: 1.45; } .cap b { color: #fff; } .bad { color: #f77; }
    .lab { display: flex; gap: 10px; color: #999; font-size: 13px; margin-bottom: 4px; }
  </style><div id="c"><div class="row">${fs.existsSync(game) ? `<img src="${dataUrl(game)}">` : '<div class="ph">game screenshot missing</div>'}${refCell}</div>
  <div class="cap"><b>${esc(s.subject)}</b> (${esc(s.id)}) · game: ${esc(poseText(s.pose))}<br>${credit}</div></div>`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  fs.mkdirSync(path.join(out, 'sbs'), { recursive: true });
  await page.locator('#c').screenshot({ path: path.join(out, 'sbs', `${s.id}.png`) });
  let refCopy = null;
  if (st.present) {
    fs.mkdirSync(path.join(out, 'ref'), { recursive: true });
    refCopy = `ref/${s.id}${path.extname(st.file).toLowerCase()}`;
    fs.copyFileSync(st.file, path.join(out, refCopy));
  }
  return { ref: refCopy, refOk: st.ok, refProblems: st.problems };
}

function writeIndex(out, results) {
  const cards = results.map((x) => {
    const s = x.subject, r = s.ref || {}, v = x.validation || {};
    return `<section id="${esc(s.id)}"><h2>${esc(s.subject)} <small>${esc(s.id)} · ${esc(s.kind)}</small></h2>
<a href="sbs/${esc(s.id)}.png"><img src="sbs/${esc(s.id)}.png" loading="lazy"></a>
<p>${esc(s.note || '')}</p>
<p class="m">game: ${esc(poseText(s.pose))}${v.cam ? ` · camera ${v.cam.agl} m above ground (${v.cam.pos.join(', ')})` : ''}${v.settled === false ? ' · <span class="bad">streaming not settled</span>' : ''}${v.quality ? ` · ${esc(v.quality)}` : ''}</p>
<p class="m">${x.ref ? (x.refOk ? `reference: <a href="${esc(r.url)}">${esc(r.title || r.file)}</a> · ${esc(r.author)} · ${esc(r.licence)}` : `<span class="bad">reference source / licence incomplete: ${esc(x.refProblems.join('; '))}</span>`) : 'no reference yet'}</p></section>`;
  }).join('\n');
  fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Reference comparison: ${esc(DOC.map)}</title>
<style>body { background: #111; color: #ddd; font: 15px -apple-system, Helvetica, Arial, sans-serif; margin: 20px; }
h1 { font-size: 22px; } h2 { font-size: 18px; margin: 28px 0 8px; color: #fff; } h2 small { color: #888; font-weight: normal; font-size: 13px; }
img { max-width: 100%; border: 1px solid #333; } a { color: #8cf; } .m { color: #aaa; font-size: 13px; margin: 4px 0; } .bad { color: #f77; }
nav a { margin-right: 10px; }</style>
<h1>Reference comparison (${esc(DOC.map)}) · ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))}</h1>
<p class="m">Left: game (frozen time, HUD hidden). Right: reference photo (Wikimedia Commons; author and licence under each image). Local only: not for publication.</p>
<nav>${results.map((x) => `<a href="#${esc(x.subject.id)}">${esc(x.subject.subject)}</a>`).join(' ')}</nav>
${cards}
</html>\n`);
}

async function compose(out, results) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  try {
    const page = await newSilentPage(browser, { viewport: { width: 3400, height: 1000 } });
    for (const x of results) Object.assign(x, await composeOne(page, x.subject, out));
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results.map((x) => { const r = x.subject.ref || {}; return { ...x, subject: x.subject.id, attribution: x.ref ? { url: r.url, title: r.title || r.file, author: r.author, licence: r.licence } : null }; }), null, 1));
  writeIndex(out, results);
  console.log(`saved ${path.join(out, 'index.html')}`);
}

async function run() {
  const subjects = pick();
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const out = path.resolve(REPO, arg('--out', `.cache/refcmp/${stamp}`));
  fs.mkdirSync(path.join(out, 'game'), { recursive: true });
  const [width, height] = arg('--size', (DOC.size || [1600, 1000]).join('x')).split('x').map(Number);
  const { browser, page, log } = await launch({ engine: flag('--webkit') ? 'webkit' : 'chromium', width, height, gl: 'off', clock: 'virtual' });
  const results = [];
  try {
    await openGame(page, { aircraft: arg('--aircraft', 'f16'), spawn: SPAWN[DOC.map], quality: arg('--preset', 'high'), pageName: arg('--page', 'index.html'), extra: `${DOC.map === 'sf' ? '' : `&map=${DOC.map}`}&telemetry=0${arg('--qs', '')}`, base: arg('--base', undefined) });
    // HUD, hints and messages are DOM: hidden with CSS only (as tools/perf/capture.mjs)
    await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
    for (const s of subjects) {
      const name = `ref:${s.id}`, p = s.pose;
      POSES[name] = { map: DOC.map, ac: PARK, free: { pos: p.pos, agl: !!p.agl, hdg: p.heading, pitch: p.pitch, fov: p.fov }, label: `Reference comparison: ${s.subject}` };
      await page.evaluate(() => window.__perf.freeze(false));
      await setPose(page, name);
      // agl: the first placement uses the coarse heights; once the terrain around the camera has streamed, place it again
      if (p.agl) { await settle(page, { minMs: 2000, maxMs: 30000 }); await setPose(page, name); }
      const v = await frozenShot(page, path.join(out, 'game', `${s.id}.png`));
      console.log(`${s.id}: settled ${v.settled} in ${v.ms} ms, ${v.quality}, camera ${v.cam.agl} m above ground at ${v.cam.pos.join(', ')}${v.cam.agl < 1 ? '  << camera at / below the ground' : ''}`);
      results.push({ subject: s, validation: v });
    }
  } finally {
    if (log.errors.length) console.log('page errors:', log.errors.slice(0, 5));
    await browser.close();
  }
  await compose(out, results);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2] || 'check';
  if (cmd === 'check') check();
  else if (cmd === 'run') await run();
  else if (cmd === 'compose') {
    const out = path.resolve(REPO, arg('--out', ''));
    if (!arg('--out', '') || !fs.existsSync(path.join(out, 'game'))) throw new Error('compose needs --out <a run directory with game/>');
    const prev = fs.existsSync(path.join(out, 'results.json')) ? JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8')) : [];
    const results = pick().filter((s) => fs.existsSync(path.join(out, 'game', `${s.id}.png`))).map((s) => ({ subject: s, validation: (prev.find((x) => x.subject === s.id) || {}).validation }));
    await compose(out, results);
  } else { console.log('usage: ref_compare.mjs check|run|compose … (see the header)'); process.exit(2); }
}
