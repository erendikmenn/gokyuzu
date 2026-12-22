// node shots.mjs <poses.json> <outdir> [--night] [--only a,b] [--part k/n] [--port 5194] [--q ultra] [--phone] [--site folder/]
// Free-camera pictures of the running game. Pose: { id: { lon, lat, h, az, d, up, fov } } = target (h m above its ground),
// camera d metres away on azimuth az (from the target), up m above the target's ground.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, appendFileSync } from 'node:fs';
const W = process.env.W || new URL('../../../../..', import.meta.url).pathname.replace(/\/$/, '');
const { chromium } = createRequire(W + '/package.json')('playwright');
const { newSilentPage } = await import(W + '/tools/qa/silent-page.mjs');
const { openGame, POSES, setPose, settle } = await import(W + '/tools/perf/lib.mjs');
const { utm } = await import(W + '/src/maps/utm.js').then(async (m) => m.utm ? m : await import(W + '/src/maps/ist.js'));
const a = process.argv, opt = (n, d) => { const i = a.indexOf(n); return i > 0 ? a[i + 1] : d; };
const poses = JSON.parse(readFileSync(a[2])), out = a[3]; mkdirSync(out, { recursive: true });
const night = a.includes('--night'), phone = a.includes('--phone');
let keys = Object.keys(poses); const only = opt('--only'); if (only) keys = keys.filter((k) => only.split(',').some((o) => k === o || (o.endsWith('*') && k.startsWith(o.slice(0, -1)))));
const [k, n] = opt('--part', '0/1').split('/').map(Number); const size = Math.ceil(keys.length / n); keys = keys.slice(k * size, (k + 1) * size);
if (!keys.length) process.exit(0);
const [e0, n0] = utm.fwd(28.974167, 41.025556);
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-gpu', '--mute-audio', '--use-angle=metal', '--ignore-gpu-blocklist'] });
try {
  const page = await newSilentPage(browser, { viewport: phone ? { width: 844, height: 390 } : { width: 1600, height: 900 }, hasTouch: phone, isMobile: phone });
  page.on('pageerror', (e) => console.log('ERR', e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 200)); });
  const p0 = poses[keys[0]];
  await openGame(page, { base: `http://127.0.0.1:${opt('--port', 5194)}/${opt('--site', '')}`, spawn: p0.lon > 30 ? 'TR-AIR-ANK' : 'TR-AIR-IZM', quality: phone ? 'medium' : opt('--q', 'ultra'),
    extra: `&map=tr&look=cinema&sim=main&telemetry=0&device=${phone ? 'phone' : 'desktop'}&night=${Number(night)}${opt('--extra', '')}` });
  await page.addStyleTag({ content: '#hud,#ui{display:none !important}' });
  for (const key of keys) {
    const p = poses[key], [e, nn] = utm.fwd(p.lon, p.lat), x = e - e0, z = n0 - nn, r = p.az * Math.PI / 180;
    const cx = x + Math.sin(r) * p.d, cz = z - Math.cos(r) * p.d;
    // First bring the area in (coarse heights), then place the camera by the ground actually loaded there.
    const ground = () => page.evaluate(([x, z]) => window.__game.world.getGroundHeight(x, z), [x, z]);
    const place = async (back = 0) => { const g = Math.max(0, await ground() || 0);
      POSES[key] = { map: 'tr', ac: { x: x + 9000, z: z + 9000, alt: g + 2300, hdg: 0 }, free: { pos: [cx + Math.sin(r) * back, g + p.up + back * .3, cz - Math.cos(r) * back], look: [x, g + (p.h || 0), z], fov: p.fov || 50 } };
      await setPose(page, key); return g; };
    // City tiles are set on the ground as loaded and never again: come closer in steps, as an aircraft does.
    for (const back of [9000, 9000, 4500, 4500, 1800]) { await place(back); await settle(page, { minMs: 700, maxMs: 12000, quietMs: 400 }); }
    await place(); await settle(page, { minMs: 1500, maxMs: 15000, quietMs: 500 });
    const g = await place(); const s = await settle(page, { minMs: 1200, maxMs: 25000, quietMs: 900 });
    const file = `${out}/${key}${night ? '_gece' : ''}${phone ? '_tel' : ''}.jpg`;
    await page.screenshot({ path: file, type: 'jpeg', quality: 86 });
    const info = await page.evaluate(() => ({ calls: window.__game.renderer.info.render.calls, tris: window.__game.renderer.info.render.triangles }));
    console.log(key, night ? 'gece' : 'gün', 'zemin', g.toFixed(0), s.idle ? '' : 'DURULMADI', JSON.stringify(info));
  }
} finally { await browser.close(); }
