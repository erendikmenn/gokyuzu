// Fixed views of the three Boğaz bridges (15 Temmuz Şehitler, FSM, YSS) for before / after comparisons of the bridge
// models: per bridge
//   side300  free camera 300 m off the European tower, square to the deck, a little above the deck (fov 60)
//   lowpass  chase view, aircraft under the deck 450 m before the bridge, heading across it
//   cockpit  cockpit view, aircraft 350 m off the deck, 30 m above the road, crossing it at ~45°
//   deck     free camera 45 m off the deck edge, 6 m above the road, looking along it toward the European tower
// Poses come from data/ist/bridges.json (main-span centre, axis, half span, deck), so they follow a rebuilt deck.
//   node tools/qa/bridges_ist_shots.mjs --out DIR [--base http://localhost:5217/] [--bridges bogazici,fsm,yss]
//        [--views side300,lowpass,cockpit] [--qs '&lm=old'] [--night] [--size 1600x900] [--aircraft f16]
// Writes DIR/<bridge>_<view>[_night].png and DIR/shots.json (camera / aircraft placement per shot).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openGame, setPose, settle, frozenShot, arg, flag, POSES } from '../perf/lib.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BRIDGES = JSON.parse(fs.readFileSync(path.join(REPO, 'data/ist/bridges.json'), 'utf8')).bridges;

/** Poses of one bridge (world: x east, z south, heading 0 = north = -Z, clockwise). */
export function bridgePoses(b) {
  const a = b.axis * Math.PI / 180;
  const u = [Math.sin(a), -Math.cos(a)];            // along the deck (model +Y)
  const n = [Math.cos(a), Math.sin(a)];             // across (model +X), the strait's side
  const mid = b.deck.reduce((m, d) => (Math.abs(d.s) < Math.abs(m.s) ? d : m), b.deck[0]);
  const at = (s, o) => [b.x + u[0] * s + n[0] * o, b.z + u[1] * s + n[1] * o];
  const hdg = (dx, dz) => ((Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360;
  const t0 = at(-b.half, 0);
  const cam = at(-b.half, -300);
  const look = at(-b.half * 0.55, 0);
  const lowAc = at(0, -450);
  const ckAc = at(-b.half * 0.4, -350);
  const ckTo = at(b.half * 0.25, 0);
  const dk = at(-b.half * 0.25, -45);
  const dl = at(-b.half * 0.85, 0);
  return {
    side300: { map: 'ist', ac: { x: lowAc[0], z: lowAc[1] + 4000, alt: 1500, hdg: 0 },
      free: { pos: [cam[0], mid.top + 15, cam[1]], look: [look[0], mid.top + 40, look[1]], fov: 60 }, label: `${b.id}: 300 m off the tower` },
    lowpass: { map: 'ist', ac: { x: lowAc[0], z: lowAc[1], alt: Math.max(25, b.clear - 28), hdg: hdg(n[0], n[1]) }, cam: 'chase', label: `${b.id}: low pass under the deck` },
    cockpit: { map: 'ist', ac: { x: ckAc[0], z: ckAc[1], alt: mid.top + 30, hdg: hdg(ckTo[0] - ckAc[0], ckTo[1] - ckAc[1]) }, cam: 'cockpit', label: `${b.id}: cockpit, 350 m off the deck` },
    // close look at the deck edge (barriers, lamps, traffic, hangers) and at the tower base from beside the deck
    deck: { map: 'ist', ac: { x: lowAc[0], z: lowAc[1] + 4000, alt: 1500, hdg: 0 },
      free: { pos: [dk[0], mid.top + 6, dk[1]], look: [dl[0], mid.top - 2, dl[1]], fov: 55 }, label: `${b.id}: beside the deck, 45 m off` },
    _tower: t0,
  };
}

async function main() {
  const out = path.resolve(arg('--out', path.join(REPO, 'renders/bridges/shots')));
  fs.mkdirSync(out, { recursive: true });
  const want = arg('--bridges', 'bogazici,fsm,yss').split(',');
  const views = arg('--views', 'side300,lowpass,cockpit').split(',');
  const night = flag('--night');
  const [width, height] = arg('--size', '1600x900').split('x').map(Number);
  const { browser, page, log } = await launch({ width, height, gl: 'off', clock: 'virtual' });
  const rec = [];
  try {
    await openGame(page, { aircraft: arg('--aircraft', 'f16'), spawn: 'LTBA-05', quality: arg('--preset', 'high'),
      extra: `&map=ist&telemetry=0${night ? '&night=1' : ''}${arg('--qs', '')}`, base: arg('--base', undefined) });
    await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
    for (const id of want) {
      const b = BRIDGES.find((x) => x.id === id);
      if (!b) throw new Error(`no bridge ${id} in data/ist/bridges.json`);
      const P = bridgePoses(b);
      for (const v of views) {
        const name = `br:${id}:${v}`;
        POSES[name] = P[v];
        await page.evaluate(() => window.__perf.freeze(false));
        await setPose(page, name);
        await settle(page, { minMs: 2500, maxMs: 30000 });
        await setPose(page, name);
        const file = path.join(out, `${id}_${v}${night ? '_night' : ''}.png`);
        const r = await frozenShot(page, file);
        console.log(`${path.basename(file)}: settled ${r.settled} ${r.ms} ms, cam ${r.cam.pos.join(',')} agl ${r.cam.agl}`);
        rec.push({ file: path.basename(file), pose: P[v], cam: r.cam, settled: r.settled });
      }
    }
  } finally {
    if (log.errors.length) console.log('page errors:', log.errors.slice(0, 5));
    await browser.close();
  }
  fs.writeFileSync(path.join(out, `shots${night ? '_night' : ''}.json`), JSON.stringify(rec, null, 1));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
