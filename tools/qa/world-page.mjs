// Local, silent browser fixtures for the game modules. The test supplies
// only the scene it needs. No server, app startup, telemetry or remote assets.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';

const base = 'http://127.0.0.1:5884';
const mime = { js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  wasm: 'application/wasm', glb: 'model/gltf-binary', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

async function silentPage(test, { domOnly, ...options }) {
  const browser = await chromium.launch({ channel:'chrome', headless:true, args:[
    '--mute-audio', '--disable-background-networking', '--disable-component-update',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ...(domOnly ? ['--disable-gpu','--disable-gpu-compositing','--disable-accelerated-2d-canvas',
      '--disable-webgl','--disable-software-rasterizer','--disable-features=WebGPU'] : []),
  ] });
  try {
    const page = await newSilentPage(browser, { ...options, serviceWorkers: 'block' });
    return await test(page);
  } finally { await browser.close(); }
}

export const withWorldDOM = test => silentPage(test,{domOnly:true});

export async function withWorldPage(test, { serve, ...options } = {}) {
  const index = await readFile('index.html', 'utf8');
  const imports = index.match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
  return silentPage(async page=>{
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('**/*', async route => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin === base) {
        if (pathname === '/') return route.fulfill({ contentType:'text/html', body:
          '<!doctype html><link rel="icon" href="data:,">' + imports + '<div id="app"></div>' });
        if (pathname === '/build.json') return route.fulfill({ json:{} });
        if (/^\/src\/avionics\/fonts\/B612(Mono)?-(Regular|Bold)\.ttf$/.test(pathname))
          return route.fulfill({ path:'.'+pathname, contentType:'font/ttf' });
        if (serve && await serve(pathname, route)) return;
        const file = /^\/(?:src|tests|tools\/qa|node_modules\/three|data\/(?:sf|ist|tr|world)|assets\/(?:aircraft\/(?:a350|a320neo)|sf|lagoon))\/[\w./-]+\.(m?js|json|wasm|glb|png|jpg|webp)$/.exec(pathname);
        if (file && !pathname.includes('..')) return route.fulfill({ path:'.'+pathname, contentType:mime[file[1]] });
      }
      errors.push(origin + pathname);
      return route.abort();
    });
    await page.goto(base+'/?map=world&telemetry=0');
    await page.evaluate(() => { globalThis.irtifaStageGame = true; });
    const result = await test(page);
    assert.deepEqual(errors, []);
    return result;
  },options);
}
