// Every module of the page must resolve: a name that is missing in its import
// map stops the build for staging, and no other test reads the page as a whole.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundlePage} from '../tools/build/bundle.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),dist=mkdtempSync(path.join(tmpdir(),'page-'));
try {
  const text=value=>JSON.stringify(value);
  const page=await bundlePage({root,dist,page:'index.html',define:{'globalThis.__GK_TR_COVERAGE__':text('[]'),'globalThis.__GK_COVER__':text('/js/c.js'),
    'globalThis.__GK_WORKER__':text('w.js'),'globalThis.__GK_FDM_WASM__':text('x.wasm'),'globalThis.irtifaStageGame':'true'}});
  assert.ok(page.outputs.length>50);
  console.log('page bundle: ok',page.outputs.length);
} finally {rmSync(dist,{recursive:true,force:true});}
