// Menu and mission layout only. Neither check needs a graphics context.
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

export async function withWorldDOM(check) {
  const browser = await chromium.launch({channel:'chrome',headless:true,args:[
    '--mute-audio','--disable-background-networking','--disable-component-update',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-gpu','--disable-gpu-compositing','--disable-accelerated-2d-canvas',
    '--disable-webgl','--disable-software-rasterizer','--disable-features=WebGPU',
  ]});
  try {
    const page = await newSilentPage(browser,{serviceWorkers:'block'});
    return await check(page);
  } finally { await browser.close(); }
}
