// Exercise a local staging build with synthetic raster tiles. Never use a live credential or
// fetch World Imagery in a test. Run: node tools/qa/esri-preview.mjs http://127.0.0.1:45203/
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base=new URL(process.argv[2] || 'http://127.0.0.1:45203/');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const browser=await chromium.launch({args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']});
try {
  const fixture=await browser.newPage();
  const raster=await fixture.evaluate(()=>{
    const c=document.createElement('canvas'); c.width=c.height=256;
    const g=c.getContext('2d');
    g.fillStyle='#d600d6';g.fillRect(0,0,256,256); g.fillStyle='#00f8ff';g.fillRect(0,0,125,125);
    return c.toDataURL().split(',')[1];
  });
  await fixture.close();
  for (const scenario of ['working','skip','reject','outage']) {
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[],requests=[];
    const service='https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer';
    await page.route('**/*',async route=>{
      const r=route.request(),u=new URL(r.url());
      if (u.origin===base.origin) return route.continue();
      if (!r.url().startsWith(service)) return route.abort();
      const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'x-esri-authorization'};
      if(r.method()==='OPTIONS')return route.fulfill({status:204,headers});
      assert.equal(r.headers()['x-esri-authorization'],'Bearer PREVIEW-FIXTURE');
      assert.ok(!u.search.includes('FIXTURE'));
      requests.push(u.pathname);
      if(scenario==='reject') return route.fulfill({headers,json:{error:{code:498}}});
      if(!u.pathname.includes('/tile/')) return route.fulfill({headers,json:{copyrightText:'Fixture only',tileInfo:{cols:256,rows:256}}});
      if(scenario==='outage') return route.fulfill({headers,json:{error:{code:503}}});
      return route.fulfill({headers,contentType:'image/png',body:Buffer.from(raster,'base64')});
    });
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|WebGL: INVALID|shader error/i.test(m.text())) errors.push(m.text().slice(0,150))});
    await page.goto(base.href+'?map=ist&aircraft=a320neo&spawn=IST-AIR-HALIC&quality=high&imagery=esri&telemetry=0');
    const box=page.getByRole('dialog').filter({hasText:'Esri World Imagery'});
    await box.waitFor({timeout:30000});
    if (scenario!=='skip') await box.locator('input').fill('PREVIEW-FIXTURE');
    await box.locator(scenario==='skip'?'button[value=skip]':'button[value=use]').click();
    await page.waitForFunction(()=>window.__game?.readyAt,null,{timeout:80000});
    if(scenario==='working') {
      await page.waitForFunction(()=>window.__game.world.terrain.shared.uOrthoFade?.value.some(f=>f>=.99),null,{timeout:18000});
      await page.waitForTimeout(1500);
      const map=await page.evaluate(()=>({
        credit:document.body.innerText.includes('Powered by Esri · Fixture only'),
        program:window.__game.renderer.info.programs.some(p=>p.diagnostics?.runnable===false),
        pages:window.__game.world.terrain.shared.uOrthoFade.value.filter(f=>f>0).length
      }));
      assert.ok(map.credit && !map.program && map.pages>0);
      if(process.env.PREVIEW_SHOT) await page.screenshot({path:process.env.PREVIEW_SHOT});
    } else if (scenario==='outage') {
      await page.getByText(/Esri bağlantısı kesildi/).waitFor({timeout:16000});
      assert.equal(await page.evaluate(()=>window.__game.world.terrain.shared.uOrthoFade.value.some(Boolean)),false);
    } else {
      assert.equal(requests.length,scenario==='skip'?0:1);
      assert.equal(await page.evaluate(()=>!!window.__game.world.terrain.shared.uOrthoTiles),false);
    }
    assert.ok(await page.evaluate(()=>!!window.__game.flight && !window.__game.halted));
    assert.deepEqual(errors,[]);
    console.log('PASS',scenario,'mock requests',requests.length);
    await page.close();
  }
}finally{await browser.close()}
