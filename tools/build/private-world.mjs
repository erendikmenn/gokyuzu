// Staging-only overlay. Preserve the base game's assets and version map. No
// gallery, stand-alone world fixture, source maps or local material in public dist.
import { bundlePage, bundleWorker } from './bundle.mjs';
import { worldOccupancy } from '../geo/tr/world-occupancy.mjs';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { siteFile } from '../deploy/staging_plan.mjs';

const root = process.cwd();
// --base <page>: the page staging serves now (tools/deploy/staging_add.mjs snapshot). Only code and site files are built
// then; assets stay as they are on staging.
const baseArg = process.argv.indexOf('--base');
const basePage = baseArg > 0 ? process.argv[baseArg+1] : null;
if (process.argv.length > 2 && !basePage) throw Error('usage: private-world.mjs [--base <page>]');
const base = fs.readFileSync(basePage || '.cache/real/original.html','utf8');
const prior = JSON.parse(base.match(/id="gk-build">([^<]+)/)[1]);
if (prior.target !== 'staging' || !prior.versionMap || (!basePage && prior.commit !== 'e21128e6')) throw Error('Review the base staging build');
const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim();
const commit = git('rev-parse','--short','HEAD');
if (basePage && git('status','--porcelain','--untracked-files=no')) throw Error('Commit the changes first: the build is named after its commit');
fs.mkdirSync('.cache/real',{recursive:true});
const dist = fs.mkdtempSync(path.resolve('.cache/real/'+commit+'-'));
const js = path.join(dist,'js');
fs.mkdirSync(js);
const worker = await bundleWorker({root,dist});
const wasm = fs.readFileSync('rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm');
const wasmName = 'gokyuzu_wasm-'+createHash('sha256').update(wasm).digest('hex').slice(0,10)+'.wasm';
fs.writeFileSync(path.join(js,wasmName),wasm);
const cover = await build({ entryPoints:['src/maps/world/cover-worker.js'], bundle:true, minify:true,
  format:'iife', entryNames:'city-worker-[hash]', outdir:js, metafile:true });
const coverURL = '/js/' + path.basename(Object.keys(cover.metafile.outputs)[0]);
// esbuild hoists object defines into a shared startup chunk. A string
// literal stays in the one module that references it, loaded only near TR.
const occupancy=JSON.stringify(worldOccupancy());
const define = { 'globalThis.__GK_TR_COVERAGE__':JSON.stringify(occupancy),
  'globalThis.__GK_COVER__':JSON.stringify(coverURL), 'globalThis.__GK_WORKER__':JSON.stringify(worker), 'globalThis.__GK_FDM_WASM__': JSON.stringify(wasmName), 'globalThis.irtifaStageGame':'true' };
const r = await bundlePage({root,dist,page:'index.html',define});
const district=r.outputs.find(file=>file.startsWith('tr-occupancy-data-')&&file.endsWith('.js'));
if(!district||r.preload.includes(district)||fs.statSync(path.join(js,district)).size<occupancy.length)
  throw Error('Türkiye occupancy must stay in a lazy chunk');
const gazetteer=Object.entries(r.metafile.outputs).filter(([,output])=>
  output.inputs['src/maps/world/chart-cities-data.js']?.bytesInOutput);
if (gazetteer.length!==1 || r.preload.includes(path.basename(gazetteer[0][0])) ||
    gazetteer[0][1].entryPoint!=='src/maps/world/chart-cities.js')
  throw Error('Town names must stay in the on-demand navigation chart chunk');
if (Object.keys(r.metafile.inputs).some(f => /maps\/world\/(?:stage|demo|runway-ui)\.js$/.test(f))) throw Error('Standalone test entry reached');
const stamp = { version:'staging-'+commit, commit, branch:git('branch','--show-current'), builtAt:new Date().toISOString(), target:'staging', versions:prior.versions };
const file = path.join(dist,'index.html');
const inline = JSON.stringify({...stamp,versionMap:prior.versionMap}).replace(/</g,'\\u003c');
fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('</head>','<script type="application/json" id="gk-build">'+inline+'</script>\n</head>'));
fs.writeFileSync(path.join(dist,'build.json'),JSON.stringify(stamp));
if (basePage) for (const item of git('ls-files').split('\n').filter(siteFile)) {
  fs.mkdirSync(path.dirname(path.join(dist,item)),{recursive:true});
  fs.copyFileSync(item,path.join(dist,item));
}
else for (const item of ['assets/aircraft/a350/a350.glb','assets/aircraft/a350/a350_cockpit.glb','assets/aircraft/a350/a350_lod.glb','renders/aircraft/a350/thumb.jpg']) {
  fs.mkdirSync(path.dirname(path.join(dist,item)),{recursive:true});
  fs.copyFileSync(item,path.join(dist,item));
}
// The base build is older than the English page of sources and the English name of the installed game (src/app/start.js).
for (const item of ['kaynaklar.html','sources.html','manifest.json','manifest.en.json']) fs.copyFileSync(item,path.join(dist,item));
// Building sets of single countries (city-regional.js), loaded by URL.
fs.cpSync('src/maps/world/regions',path.join(dist,'src/maps/world/regions'),{recursive:true});
fs.writeFileSync('.cache/real/candidate',dist);
console.log(stamp.version,r.entry, r.outputs.length,'chunks');
