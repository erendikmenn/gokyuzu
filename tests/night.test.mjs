// Night look (docs/visual/gece.md): the switches and backend gates that decide which programs a night page builds.
// - airport lights: the night candela variant only on WebGL; on the node backends the material keeps the key its port
//   is registered under ('apt-lights')
// - terrain: land light and water reflections are independent defines with their own cache keys (4 combinations)
// - the night light asset pair is checked before any upload (bad box / size mismatch → the black fallback stays)
// - the night city windows reach the ?mapexp building material too
// Run: node tests/night.test.mjs (no framework: prints a PASS/FAIL table, exits 1 on failure).
import * as THREE from 'three';
import { NIGHTFX, parseNightFx } from '../src/world-sf/night.js';
import { buildLights, portableLights } from '../src/world-sf/airports_lights.js';
import { createTerrainMaterial, terrainMaterialState } from '../src/world-sf/terrain-material.js';
import { nightPairError, loadNightGround, NIGHT_GROUND_PARS, NIGHT_GROUND_FRAG } from '../src/world-sf/night_ground.js';
import { materialKey } from '../src/core/node-ports.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

// ---- airport lights: backend gate
const meta = { origin: [0, 0], icao: 'TEST', radius: 100 };
const A = {
  'lights.pos': new Float32Array([0, 0, 0, 10, 0, 0]), 'lights.type': new Uint8Array([0, 12]), 'lights.hdg': new Float32Array([-1, 90]),
  'lights.param': new Float32Array([0, 0]), 'lights.mode': new Uint8Array([0, 0]),
};
const terrain = { getHeight: () => 0 };
const keyOf = (ctx) => materialKey(buildLights(meta, A, { terrain, ...ctx }).material);
check('apt: WebGPU night → port key apt-lights', keyOf({ nightK: 1, renderer: { isWebGPURenderer: true } }) === 'apt-lights',
  keyOf({ nightK: 1, renderer: { isWebGPURenderer: true } }));
check('apt: WebGL night → apt-lights-night', keyOf({ nightK: 1, renderer: {} }) === 'apt-lights-night');
check('apt: day → apt-lights', keyOf({ nightK: 0, renderer: {} }) === 'apt-lights');
{
  const m = buildLights(meta, A, { terrain, nightK: 1, renderer: {} }).material;
  check('apt night: near-field radius capped', /px = min\(px, uMinPx \* 40\.0\)/.test(m.vertexShader));
  const day = buildLights(meta, A, { terrain, nightK: 0, renderer: {} }).material;
  // the day / nightfx=0 program keeps the staging beam expression (no epsilon outside APT_NIGHT)
  const legacy = day.vertexShader.split('#else').slice(1).join('#else');
  check('apt day: staging beam expression', /float c = dot\(normalize\(vec3\(toCam\.x, 0\.0, toCam\.z\)\), d\);/.test(legacy));
}

// Keep light directions on the survey even when the arrival chart is
// turned more than 90 degrees and the scene has independent xyz origins.
for (const nightK of [0,1]) {
  const regionView={ value:new THREE.Matrix4() }, renderer={};
  const m=buildLights(meta,A,{terrain,nightK,renderer,regionView}).material;
  const local=buildLights(meta,A,{terrain,nightK,renderer}).material;
  check('apt beam in survey axes, night '+nightK,
    m.defines.APT_REGION===1 && m.uniforms.uRegionView===regionView &&
    m.vertexShader.includes('mat3(uRegionView) * eye') && !local.defines.APT_REGION &&
    !!m.defines.APT_NIGHT===!!local.defines.APT_NIGHT);
  const desired=new THREE.Vector3(0,230,3800);
  for (const angle of [2.3516,-2.3782]) {
    const chart=new THREE.Matrix4().makeRotationY(angle).scale(new THREE.Vector3(.998,1,1.002));
    const view=new THREE.Matrix4().makeRotationX(.12).multiply(new THREE.Matrix4().makeRotationY(-angle+.02));
    regionView.value.copy(view).multiply(chart).invert();
    const eye=desired.clone().negate().applyMatrix4(chart).applyMatrix4(view);
    const beam=eye.applyMatrix4(m.uniforms.uRegionView.value).negate();
    check('apt aim and glide slope '+angle+' night '+nightK, beam.distanceTo(desired)<1e-7);
  }
}

// ---- a runway whose field has no lights: battery lamps at night, none by day, none where fixed ones stand
{
  const ends = [{ x: 1000, z: 0 }, { x: 1000, z: -900 }], field = { origin: [900, 100], icao: 'DARK', radius: 100 }, runways = { airports: [{ icao: 'DARK', runways: [{ ends, width: 40 }] }] };   // (to the north)
  const L = portableLights(field, {}, runways), of = (t) => L.filter((l) => l.type === t), world = (l) => [l.x + 900, l.z + 100];
  check('dark runway: white along both edges, ends green and red', L.length === 46 && of(22).length === 22 && of(23).length === 12 && of(24).length === 12 && of(22).every((l) => Math.abs(Math.abs(world(l)[0] - 1000) - 21) < 1e-6), `${L.length}`);
  const south = of(23).filter((l) => world(l)[1] > -450);
  check('dark runway: green shines at who comes in over that end, red at who rolls towards it', south.length === 6 && south.every((l) => Math.abs(l.heading - 180) < 1e-6) && of(24).filter((l) => world(l)[1] > -450).every((l) => Math.min(l.heading, 360 - l.heading) < 1e-6));
  const count = (nightK, arrays = {}, runs = runways) => buildLights(field, arrays, { terrain, nightK, renderer: {}, runways: runs })?.geometry.instanceCount ?? 0;
  const edge = { ...A, 'lights.pos': new Float32Array([121, -400, 0, 10, 0, 0]) };
  check('dark runway: at night only, on top of the other lamps of the field', count(1) === 46 && count(0) === 0 && count(1, A) === 48 && count(0, A) === 2 && count(1, edge) === 2, [count(1), count(0), count(1, A), count(1, edge)].join());
  const g = buildLights(field, A, { terrain: { getHeight: () => 5 }, nightK: 1, renderer: {}, runways }).geometry.attributes;
  check('dark runway: on the ground, dimmer than a fixed runway light, nothing by day', Math.abs(g.iPos.getY(5) - 5.3) < 1e-5 && g.iCd.getX(5) * 10 < g.iCd.getX(0) && g.iPar.getW(5) === 0);
}

// ---- terrain: 4 combinations of ground / water
const shared = {}, tile = {};
const keys = new Set();
for (const night of [0, 1, 2, 3]) {
  terrainMaterialState.night = night;
  const m = createTerrainMaterial(shared, tile);
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh);
  const land = 'SF_NIGHT_LAND' in m.defines, water = 'SF_NIGHT_WATER' in m.defines;
  check(`terrain night=${night}: defines`, land === !!(night & 1) && water === !!(night & 2), JSON.stringify(m.defines));
  check(`terrain night=${night}: light map sampler`, sh.fragmentShader.includes('uniform sampler2D uNightTex') === night > 0);
  if (night) check(`terrain night=${night}: samples clipped to the box`, sh.fragmentShader.includes('sfNightIn(uv)'));
  keys.add(m.customProgramCacheKey());
}
terrainMaterialState.night = 0;
check('terrain: 4 distinct program keys', keys.size === 4, [...keys].join(' '));

// ---- street lights close by: the four reads of sfNightSoft are a cubic B-spline (the same arithmetic, run here for one direction), and the land uses it
{
  const body = NIGHT_GROUND_PARS.slice(NIGHT_GROUND_PARS.indexOf('vec2 sfNightSoft('), NIGHT_GROUND_PARS.indexOf('vec2 sfNightAt(')), weights = /vec2 (w0 = [^;]*);/.exec(body)?.[1], c = /vec4 c = vec4\(([^;]*)\) \/ s\.xyxy;/.exec(body)?.[1];
  const taps = new Function('t', `const i = Math.floor(t), f = t - i, r = 1 - f, ${weights}; const c = [${c}]; return [[c[0], g0], [c[1], g1]];`), T = Array.from({ length: 12 }, (_, k) => (k * 37) % 11), at = (x) => { const u = x - 0.5, i = Math.floor(u); return T[i] * (1 - u + i) + T[i + 1] * (u - i); };
  let worst = 0; for (let t = 3; t < 7; t += 0.05) { const i = Math.floor(t), f = t - i, w = [(1 - f) ** 3 / 6, (4 - 6 * f * f + 3 * f ** 3) / 6, (1 + 3 * f + 3 * f * f - 3 * f ** 3) / 6, f ** 3 / 6]; worst = Math.max(worst, Math.abs(taps(t).reduce((v, [x, g]) => v + at(x) * g, 0) - w.reduce((v, k, n) => v + k * T[i - 1 + n], 0))); }
  check('street lights close by: a cubic B-spline', worst < 1e-9, worst.toExponential(1));
  // as much light from a street of one texel and from one of four as the card's straight blend gave (a street of one texel 0.6 to 0.2 of it without the next mip level)
  const num = (re) => (re.exec(NIGHT_GROUND_PARS + NIGHT_GROUND_FRAG) || []).slice(1).map(Number), [own, next] = num(/clamp\(([\d.]+) \* v - ([\d.]+) \* textureLod\(uNightTex, uv, 1\.0\)\.rg, 0\.0, 1\.0\)/), [a0, a1, b0, b1, pw] = num(/mix\(smoothstep\(([\d.]+), ([\d.]+), nl\), pow\(smoothstep\(([\d.]+), ([\d.]+), nl\), vec2\(([\d.]+)\)\), sfNightNear\)/);
  const step = (lo, hi, x) => { const k = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return k * k * (3 - 2 * k); }, linear = (S, x) => { const u = x - 0.5, i = Math.floor(u); return S[i] * (1 - u + i) + S[i + 1] * (u - i); };
  const light = (wide, lit) => {   // (over both places a street can have in the pairs of the next level)
    let was = 0, is = 0;
    for (const first of [10, 11]) {
      const S = Array.from({ length: 24 }, (_, k) => (k >= first && k < first + wide ? lit : 0)), H = Array.from({ length: 12 }, (_, k) => (S[2 * k] + S[2 * k + 1]) / 2);
      for (let t = 5; t < 19; t += 0.02) { const v = taps(t).reduce((m, [x, g]) => m + linear(S, x) * g, 0), near = Math.min(1, Math.max(0, own * v - next * linear(H, t / 2))); was += step(a0, a1, linear(S, t) ** 2); is += step(b0, b1, near ** 2) ** pw; }
    }
    return is / was;
  };
  const shares = [[1, 1], [1, 0.8], [2, 0.9], [4, 1], [4, 0.8]].map(([wide, lit]) => light(wide, lit));
  check('street lights close by: narrow streets keep their light, wide ones gain none', shares.every((x) => x > 0.8 && x < 1.5), shares.map((x) => x.toFixed(2)).join(' '));
  check('street lights close by: the land reads them so where a texel covers many pixels', /sfNightAt\(vSfWorld\.xz, nGx, nGy, nPx\)/.test(NIGHT_GROUND_FRAG) && /if \(sfNightNear > 0\.0\) v = mix\(v, sfNightSoft\(p\.xy\), sfNightNear\)/.test(NIGHT_GROUND_PARS));
}

// ---- nightfx parsing for the two terrain parts
{
  const w = parseNightFx('?nightfx=water'), g = parseNightFx('?nightfx=-ground');
  check('nightfx=water: water on, ground off', w.water && !w.ground);
  check('nightfx=-ground: water stays on', g.water && !g.ground);
}

// ---- asset pair validation
check('pair ok', nightPairError({ box: [-1, -1, 1, 1], size: 2048 }, 2048, 2048) === '');
check('pair: 3-element box', nightPairError({ box: [0, 0, 1], size: 2048 }, 2048, 2048) !== '');
check('pair: zero-width box', nightPairError({ box: [0, 0, 0, 1], size: 2048 }, 2048, 2048) !== '');
check('pair: NaN in box', nightPairError({ box: [0, NaN, 1, 1] }, 2048, 2048) !== '');
check('pair: missing box', nightPairError({ size: 2048 }, 2048, 2048) !== '');
check('pair: size mismatch', nightPairError({ box: [0, 0, 1, 1], size: 2048 }, 4, 4) !== '');
check('pair: not square', nightPairError({ box: [0, 0, 1, 1] }, 2048, 1024) !== '');

check('pair: 1536 (not a power of two)', nightPairError({ box: [0, 0, 1, 1], size: 1536 }, 1536, 1536) !== '');
check('pair: null sidecar', nightPairError(null, 2048, 2048) !== '');

// ---- release check on a built tree (tools/deploy/night_pair_check.mjs): never throws, catches what the loader rejects
{
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), zlib = await import('node:zlib');
  const { nightDistError } = await import('../tools/deploy/night_pair_check.mjs');
  const pngFrom = (w, h, raw, filterMethod = 0, extra = {}) => {   // an 8-bit RGB PNG from raw (filtered) rows, valid CRCs
    const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
    const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; ih[11] = filterMethod;
    const more = (list) => (list || []).map(([t, d]) => chunk(t, d));   // extra = { before: [[type, data]], after: [...] } around IDAT
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), ...more(extra.before), chunk('IDAT', zlib.deflateSync(raw)), ...more(extra.after), chunk('IEND', Buffer.alloc(0))]);
  };
  const png = (w, h) => {   // a real 8-bit RGB PNG, black
    const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
    const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.alloc(h * (1 + w * 3)))), chunk('IEND', Buffer.alloc(0))]);
  };
  const tree = (pngBytes, json, { link = false } = {}) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'night-')), t = path.join(d, 'assets/ist/terrain');
    fs.mkdirSync(t, { recursive: true });
    if (pngBytes) {
      if (link) { fs.writeFileSync(path.join(d, 'real.png'), pngBytes); fs.symlinkSync(path.join(d, 'real.png'), path.join(t, 'night_lights.png')); }
      else fs.writeFileSync(path.join(t, 'night_lights.png'), pngBytes);
    }
    if (json !== undefined) fs.writeFileSync(path.join(t, 'night_lights.json'), json);
    return d;
  };
  const good = JSON.stringify({ box: [0, 0, 1, 1], size: 256 });
  const run = (d) => { try { return nightDistError(d, 'ist'); } catch (e) { return 'THREW ' + e.message; } };
  check('release: good pair', run(tree(png(256, 256), good)) === '', run(tree(png(256, 256), good)));
  check('release: 1536 rejected', /power of two/.test(run(tree(png(1536, 1536), JSON.stringify({ box: [0, 0, 1, 1], size: 1536 })))));
  check('release: 24-byte PNG header only', /PNG|truncated/.test(run(tree(png(256, 256).subarray(0, 24), good))));
  check('release: 12-byte PNG, no exception', !/^THREW/.test(run(tree(png(256, 256).subarray(0, 12), good))) && run(tree(png(256, 256).subarray(0, 12), good)) !== '');
  check('release: JSON null, no exception', !/^THREW/.test(run(tree(png(256, 256), 'null'))) && run(tree(png(256, 256), 'null')) !== '');
  check('release: linked PNG is not published', /missing|only/.test(run(tree(png(256, 256), good, { link: true }))));
  {   // a valid zlib stream whose first row has filter type 7 (Pillow cannot read the pixels), CRCs correct
    const raw = Buffer.alloc(256 * (1 + 256 * 3)); raw[0] = 7;
    const broken = pngFrom(256, 256, raw);
    check('release: bad row filter rejected', /filter type 7/.test(run(tree(broken, good))), run(tree(broken, good)));
    const crcBad = png(256, 256); crcBad[crcBad.length - 20] ^= 1;   // (a byte inside IDAT)
    check('release: bad CRC rejected', /CRC/.test(run(tree(crcBad, good))), run(tree(crcBad, good)));
    const fm = pngFrom(256, 256, Buffer.alloc(256 * (1 + 256 * 3)), 1);
    const blank = Buffer.alloc(256 * (1 + 256 * 3)), pal = Buffer.alloc(6);
    const v = (name, extra, re) => { const out = run(tree(pngFrom(256, 256, blank, 0, extra), good)); check(name, re.test(out), out); };
    v('release: one PLTE before IDAT ok', { before: [['PLTE', pal]] }, /^$/);
    v('release: tRNS rejected', { before: [['tRNS', Buffer.alloc(6)]] }, /tRNS/);
    v('release: PLTE repeated rejected', { before: [['PLTE', pal], ['PLTE', pal]] }, /PLTE repeated/);
    v('release: PLTE after IDAT rejected', { after: [['PLTE', pal]] }, /PLTE repeated or after IDAT/);
    v('release: PLTE of 4 B rejected', { before: [['PLTE', Buffer.alloc(4)]] }, /PLTE of 4 B/);
    v('release: PLTE of 771 B rejected', { before: [['PLTE', Buffer.alloc(771)]] }, /PLTE of 771 B/);
    check('release: IHDR filter method 1 rejected', /filter method 1/.test(run(tree(fm, good))), run(tree(fm, good)));
  }
  check('release: size missing', /does not match size/.test(run(tree(png(256, 256), JSON.stringify({ box: [0, 0, 1, 1] })))));
  check('release: json missing', /only/.test(run(tree(png(256, 256), undefined))));
}

// ---- loader with fake browser APIs (decode / canvas / fetch)
{
  const N = 2048;
  const header = (w, h, colorType, ihdrLen = 13) => {   // signature + IHDR start (all the loader reads before decoding)
    const b = Buffer.alloc(33); Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b, 0);
    b.writeUInt32BE(ihdrLen, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = colorType;
    return new Blob([b]);
  };
  const pixels = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 2654435761 >>> 24) & 255;
  const run = async ({ colorType = 2, hw = N, ihdrLen = 13, resizeThrows = false, resizeHonoured = false, meta = { box: [0, 0, 1, 1], size: N } } = {}) => {
    const calls = [];
    const io = {
      assetData: async (url) => (url.endsWith('.json') ? meta : header(hw, hw, colorType, ihdrLen)),
      createImageBitmap: async (blob, o) => {
        calls.push(o.resizeWidth ? 'resize' : 'plain');
        if (o.resizeWidth && resizeThrows) throw new Error('resize not supported');
        if (o.resizeWidth && resizeHonoured) return { width: o.resizeWidth, height: o.resizeHeight, data: pixels.subarray(0, o.resizeWidth * o.resizeHeight * 4), close() {} };
        return { width: N, height: N, data: pixels, close() {} };
      },
      OffscreenCanvas: class { getContext() { return { drawImage(b) { this.b = b; }, getImageData() { return { data: this.b.data }; } }; } },
    };
    const shared = { uNightTex: { value: null }, uNightXform: { value: new THREE.Vector4() } };
    globalThis.__gkNightGround = null;
    await loadNightGround('/x/', { initTexture() {} }, shared, 'phone', io);
    return { ng: globalThis.__gkNightGround, tex: shared.uNightTex.value, calls };
  };
  const boxOk = (tex) => {
    const w = N >> 1, d = tex.image.data;
    for (const [x, y] of [[0, 0], [17, 3], [511, 700], [w - 1, w - 1]]) {
      const i0 = ((2 * y) * N + 2 * x) * 4, i1 = i0 + N * 4, o = (y * w + x) * 2;
      if (d[o] !== ((pixels[i0] + pixels[i0 + 4] + pixels[i1] + pixels[i1 + 4] + 2) >> 2)) return false;
      if (d[o + 1] !== ((pixels[i0 + 1] + pixels[i0 + 5] + pixels[i1 + 1] + pixels[i1 + 5] + 2) >> 2)) return false;
    }
    return true;
  };
  let r = await run({ resizeThrows: true });
  check('loader: resize throws -> plain decode, box filter', r.ng && r.ng.state === 'loaded' && r.ng.w === 1024 && r.ng.h === 1024 && r.calls.join() === 'resize,plain' && boxOk(r.tex), JSON.stringify(r.ng) + ' ' + r.calls);
  r = await run({ resizeHonoured: true });
  check('loader: resize honoured -> 1024, no box', r.ng.state === 'loaded' && r.ng.w === 1024 && r.calls.join() === 'resize');
  r = await run({ colorType: 6 });
  check('loader: RGBA -> no resize asked, box filter', r.ng.state === 'loaded' && r.ng.w === 1024 && r.calls.join() === 'plain' && boxOk(r.tex), r.calls.join());
  r = await run({ hw: 1024 });
  check('loader: header size != sidecar -> rejected before decode', r.ng.state === 'rejected' && r.calls.length === 0, JSON.stringify(r.ng));
  r = await run({ ihdrLen: 14 });
  check('loader: IHDR length != 13 -> missing, no decode', r.ng.state === 'missing' && r.calls.length === 0, JSON.stringify(r.ng));
}

// ---- mapexp buildings take the city's night defines
{
  const src = (await import('node:fs')).readFileSync(new URL('../src/world-sf/mapexp.js', import.meta.url), 'utf8');
  check('mapexp: city defines propagated + in key', /m\.defines = \{ \.\.\.\(m\.defines \|\| \{\}\), \.\.\.cityMaterial\.defines \}/.test(src) && /\+ cityKey;/.test(src));
}
void NIGHTFX;

let fail = 0;
for (const r of rows) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? '  — ' + r.detail : ''}`); }
console.log(`\n${rows.length - fail}/${rows.length} passed`);
process.exit(fail ? 1 : 0);
