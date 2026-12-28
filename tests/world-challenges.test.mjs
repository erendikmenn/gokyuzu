// node tests/world-challenges.test.mjs
import assert from 'node:assert/strict';
import { createChallenges, gradePhoto, missions, photoAlbum } from '../src/maps/world/challenges.js';
import { setupPage, Ev } from './small-dom.mjs';
import { createJourney, SPEED_MPS } from '../src/maps/world/journey.js';
import { greatCircle, ROUTE_RADIUS_M } from '../src/maps/world/geo.js';

const routes = {
  istanbul: [41.006, 28.956, 41.026, 28.988, 1100],
  ankara: [39.914, 32.836, 39.936, 32.862, 1770],
  izmir: [38.419, 27.127, 38.441, 27.159, 1060],
  antalya: [36.87557, 30.68702, 36.89757, 30.71902, 1080],
  lagoon: [36.53, 29.105, 36.68, 29.12, 1250],
  bay: [37.606, -122.371, 37.69, -122.401, 1200],
  zurich: [47.445, 8.551, 47.538, 8.53, 1650],
  ice: [46.535, 8.108, 46.552, 8.209, 5080],
  alps: [45.905, 6.83, 45.983, 7.146, 5600],
};
const ids = Object.keys(routes);
assert.deepEqual(Object.keys(missions).sort(), [...ids].sort());
for (const [id, [lat, lon, endLat, endLon, height]] of Object.entries(routes)) {
  const start = { lat, lon }, target = missions[id];
  const flight = createJourney(start, { lat: endLat, lon: endLon }, height);
  const along = greatCircle(start, target).distanceM, fraction = along / flight.route.distanceM;
  assert.ok(fraction >= .4 && fraction <= .6, id);
  assert.equal(gradePhoto(id, flight.point, 1).stars, 0, id);
  flight.seek(along);
  const guided = gradePhoto(id, flight.point, 1);
  assert.ok(guided.distanceM < 2 && guided.stars >= 2, id);
  flight.seek(0);

  // Fly the real arc at 5 Hz with only the existing 12 m/s climb controls.
  let consecutive = 0, longest = 0;
  while (!flight.arrived) {
    const delta = target.altitudeM - flight.point.altitudeM;
    flight.step(.2, 0, Math.abs(delta) > 1.2 ? Math.sign(delta) * 12 : 0);
    const shot = gradePhoto(id, flight.point, 1);
    consecutive = shot.stars === 3 ? consecutive + 1 : 0;
    longest = Math.max(consecutive, longest);
  }
  assert.ok((longest - 1) * .2 * SPEED_MPS > 1200, id);
  const end = gradePhoto(id, flight.point, 1);
  assert.ok(end.behind && end.stars === 0, id);
}
console.log('PASS  nine flyable photo missions, each with over five seconds at three stars');

const target = missions.lagoon;
const stars = (changes, rate = 1) => gradePhoto('lagoon', { ...target, ...changes }, rate).stars;
const north = metres => ({ lat: target.lat + metres / ROUTE_RADIUS_M * 180 / Math.PI });
for (const [metres, expected] of [[0, 3], [649, 3], [651, 2], [949, 2], [951, 1], [1349, 1], [1351, 0]]) {
  assert.equal(stars(north(metres)), expected, String(metres));
}
assert.equal(stars({ lon: target.lon + .02 }), 0);
assert.equal(stars({ altitudeM: target.altitudeM - 20 }), 3);
assert.equal(stars({ altitudeM: target.altitudeM + 21 }), 2);
assert.equal(stars({ altitudeM: target.altitudeM - 121 }), 1);
assert.equal(stars({ headingDeg: 357 }), 3);
assert.equal(stars({ headingDeg: 356 }), 2);
assert.equal(stars({ headingDeg: 190 }), 1);
assert.equal(stars({}, 2), 2);
assert.equal(stars({}, 4), 2);
assert.equal(stars({}, 8), 1);
assert.equal(stars({}, 16), 1);
for (const id of ['constructor', 'catalog', 'date', 'pole', 'KSFO-KLAX']) assert.equal(gradePhoto(id, target, 1), null);
for (const key of ['lat', 'lon', 'headingDeg', 'altitudeM']) {
  assert.equal(gradePhoto('lagoon', { ...target, [key]: NaN }, 1), null);
}
assert.equal(gradePhoto('lagoon', null, 1), null);
assert.equal(gradePhoto('lagoon', target, 0), null);
console.log('PASS  geographic range, altitude, wrapped heading, time warp and invalid reports');

const data = new Map();
const store = () => ({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) });
const album = photoAlbum(store);
assert.equal(album.total(), 0);
assert.equal(data.size, 0);
assert.equal(album.best('ankara', 2), 2);
assert.equal(album.best('ankara', 1), 2);
assert.equal(album.next('istanbul', ids), 'izmir');
assert.equal(album.next('alps', ids), 'istanbul');
assert.equal(album.next('ice', ['ice', 'bay']), 'bay');
assert.equal(album.next('ice', ['ice']), undefined);
assert.equal(album.best('istanbul', 3), 3);
assert.equal(album.best('catalog', 3), 0);
assert.equal(album.best('ice', 4), 0);
assert.deepEqual([...data.values()], ['2', '3']);
const second = photoAlbum(store);
assert.equal(second.total(), 5);
assert.equal(second.best('ankara', 3), 3);
assert.equal(photoAlbum(store).total(), 6);
for (const key of data.keys()) data.set(key, '99');
assert.equal(photoAlbum(store).total(), 0);
const denied = () => { throw new Error('storage unavailable'); };
for (const source of [denied, () => ({ getItem: () => null, setItem: denied })]) {
  const local = photoAlbum(source);
  assert.equal(local.best('ice', 3), 3);
  assert.equal(local.best('ice', 1), 3);
  assert.equal(local.total(), 3);
}
console.log('PASS  local best per site, next available mission, malformed and unavailable storage');

// The photo component needs only these two controls and its own container.
// Exercise its live pose and scoring even when no browser is installed.
{
  const { document } = setupPage();
  const route = document.createElement('select'), restart = document.createElement('button');
  const root = document.createElement('div');
  root.ownerDocument = document;
  document.getElementById = id => ({ route, restart })[id];
  route.options = ids.map(value => ({ value }));
  document.body.append(route, restart, root);
  const goals = createChallenges(root);
  const [shoot, retry, next] = root.querySelectorAll('button');
  shoot.addEventListener('click', shoot.onclick);
  const shutter = () => document.body.dispatchEvent(new Ev('keydown', { code: 'KeyF' }));
  const point = { ...missions.ankara };
  const report = options => goals.update({ id: 'ankara', active: true, paused: true, point, rate: 1, ...options });
  report({ active: false });
  shutter();
  report({ practice: true });
  shutter();
  assert.equal(localStorage.length, 0);
  report();
  point.altitudeM -= 40;
  shutter();
  assert.match(root.textContent, /Son kare · 2 yıldız/);
  retry.onclick();
  assert.doesNotMatch(root.textContent, /Son kare/);
  report({ point: missions.ankara });
  shutter();
  assert.equal(photoAlbum().best('ankara'), 3);
  let changes = 0;
  route.addEventListener('change', () => changes++);
  next.onclick();
  assert.equal(changes, 1);
  assert.equal(route.value, 'izmir');
  console.log('PASS  photo controls, practice lockout, live pose, retry and next mission');
}

// Optional local DOM check. Serve only this component and its dependencies from memory.
// HOME="$PWD/.cache" TMPDIR="$PWD/.cache" node tests/world-challenges.test.mjs --chrome
if (process.argv.includes('--chrome')) {
  const { chromium } = await import('playwright');
  const { readFile } = await import('node:fs/promises');
  const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const files = ['/src/maps/world/challenges.js', '/src/maps/world/geo.js', '/src/ui/styles.js', '/src/ui/util.js',
      '/node_modules/three/build/three.module.js', '/node_modules/three/build/three.core.js'];
    const [imports] = (await readFile('index.html', 'utf8')).match(/<script type="importmap">[^]*?<\/script>/);
    const html = `<!doctype html><html lang="tr"><meta charset="utf-8">${imports}
      <body><select id="route"></select><button id="restart">Tekrar</button><div id="challenge" hidden></div></body></html>`;
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://127.0.0.1') return route.abort();
      if (url.pathname === '/') return route.fulfill({ body: html, contentType: 'text/html' });
      if (files.includes(url.pathname)) return route.fulfill({ path: '.' + url.pathname, contentType: 'text/javascript' });
      return route.abort();
    });
    await page.goto('http://127.0.0.1/?telemetry=0');
    await page.evaluate(async () => {
      const { createChallenges, missions } = await import('/src/maps/world/challenges.js');
      const { injectCSS, BASE_CSS } = await import('/src/ui/styles.js');
      injectCSS('base', BASE_CSS);
      const byId = id => document.getElementById(id);
      for (const id of Object.keys(missions)) byId('route').add(new Option(id, id));
      window.restarts = window.changes = 0;
      byId('restart').onclick = () => window.restarts++;
      byId('route').onchange = () => window.changes++;
      const goals = createChallenges(byId('challenge'));
      window.reportPhoto = (id, options = {}) => {
        byId('route').value = id;
        goals.update({ id, point: { ...missions[id] }, paused: true, active: true, rate: '1', arrived: false, ...options });
      };
      reportPhoto('istanbul', { active: false });
    });
    const panel = page.locator('#challenge');
    assert.ok(await panel.isHidden());
    await page.keyboard.press('f');
    await page.evaluate(() => reportPhoto('istanbul'));
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    await page.keyboard.press('f');
    assert.match(await panel.innerText(), /Son kare · 3 yıldız/);
    assert.match(await panel.innerText(), /Yeni rekor!/);
    await page.evaluate(() => {
      reportPhoto('istanbul', { active: false });
      reportPhoto('istanbul');
    });
    assert.match(await panel.innerText(), /Son kare · 3 yıldız/);
    await panel.getByText('Tekrar').click();
    assert.equal(await page.evaluate(() => window.restarts), 1);
    await page.evaluate(() => reportPhoto('istanbul', { rate: 8 }));
    assert.doesNotMatch(await panel.innerText(), /Son kare/);
    await page.keyboard.press('f');
    assert.match(await panel.innerText(), /Son kare · 1 yıldız/);
    assert.match(await panel.innerText(), /En iyi 3★/);
    assert.doesNotMatch(await panel.innerText(), /Yeni rekor!/);
    await page.locator('#restart').click();
    await page.evaluate(() => reportPhoto('istanbul', {
      point: { lat: 41.006, lon: 28.956, altitudeM: 1100, headingDeg: 50 },
    }));
    assert.doesNotMatch(await panel.innerText(), /Son kare/);
    assert.match(await panel.innerText(), /En iyi 3★/);
    await page.evaluate(() => reportPhoto('istanbul', { arrived: true }));
    assert.match(await panel.innerText(), /Kareyi kaçırdın/);
    await panel.getByText(/Sonraki/).click();
    assert.equal(await page.evaluate(() => window.changes), 1);
    assert.equal(await page.locator('#route').inputValue(), 'ankara');
    // Exercise the mutable Journey pose between two reports, then rewind without a button click.
    await page.evaluate(() => {
      const point = { lat: 39.92544, lon: 32.84952, headingDeg: 42, altitudeM: 1810 };
      reportPhoto('ankara', { paused: false, point });
      point.altitudeM -= 40;
    });
    await page.keyboard.press('f');
    assert.match(await panel.innerText(), /Son kare · 2 yıldız/);
    await page.evaluate(() => reportPhoto('ankara', {
      point: { lat: 39.914, lon: 32.836, altitudeM: 1770, headingDeg: 42 },
    }));
    assert.doesNotMatch(await panel.innerText(), /Son kare/);
    await page.evaluate(() => reportPhoto('ankara', { arrived: true }));
    assert.ok(await panel.locator('button').first().isDisabled());
    await page.evaluate(() => reportPhoto('catalog'));
    assert.ok(await panel.isHidden());
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 768 });
      const overflow = await panel.evaluate((root, ids) => ids.filter(id => {
        reportPhoto(id);
        root.querySelector('button').click();
        return [root, ...root.querySelectorAll('*')].some(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1);
      }), ids);
      assert.deepEqual(overflow, [], String(width));
      assert.match(await panel.innerText(), /Albüm 27\/27/);
      assert.match(await panel.innerText(), /Albüm tamam!/);
    }
    assert.deepEqual(errors, []);
    console.log('PASS  Chrome: terrain gating, paused shutter, retry, route change and narrow screens');
  } finally { await browser.close(); }
}
