// The memory of the pictures on the models (src/core/gpu-textures.js): nothing larger than the cap reaches the card, a decoded copy goes only
// when no texture needs it any more, and a texture without its copy is never sent again. Random models with shared pictures.
//   node tests/gpu-textures.test.mjs [seed]
import * as THREE from 'three';
import { createTexturePolicy, shrinkImage } from '../src/core/gpu-textures.js';
import { rng } from '../src/missions/util.js';

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail === '' ? '' : `  (${detail})`}`); };
const seed = Number(process.argv[2]) || 1, r = rng(seed);
const pick = (a) => a[Math.floor(r() * a.length)];

// ---- a browser that makes pictures
globalThis.ImageBitmap = class ImageBitmap {
  constructor(width, height, opts = {}) { Object.assign(this, { width, height, opts, closed: false }); }
  close() { this.closed = true; this.width = this.height = 0; }
};
let resizes = true;
globalThis.createImageBitmap = async (img, opts = {}) => {
  if (img.closed) throw new Error('InvalidStateError: a closed picture');
  if (opts.resizeWidth && !resizes) throw new TypeError('no resize options');
  return new ImageBitmap(opts.resizeWidth || img.width, opts.resizeHeight || img.height, opts);
};
let drawn = null;
globalThis.OffscreenCanvas = class { constructor(width, height) { this.width = width; this.height = height; } getContext() { return { drawImage: (...a) => { drawn = a; } }; } };

const picture = (w, h, opts) => new THREE.Texture(new ImageBitmap(w, h), opts);
/** A KTX2 file as three's loader hands it over: the whole mip chain, half a byte per texel (four when nothing better is there). */
function ktx2(w, h, format = THREE.RGBA_S3TC_DXT1_Format) {
  const mips = [];
  for (let a = w, b = h; ; a = Math.max(1, a >> 1), b = Math.max(1, b >> 1)) {
    mips.push({ width: a, height: b, data: new Uint8Array(Math.ceil(a / 4) * Math.ceil(b / 4) * (format === THREE.RGBAFormat ? 64 : 8)) });
    if (a === 1 && b === 1) break;
  }
  return new THREE.CompressedTexture(mips, w, h, format);
}
const meshOf = (...maps) => { const g = new THREE.Group(); for (const m of maps) g.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial(m))); return g; };
/** The card of three's renderer: what was sent, by version (WebGLTextures.setTexture2D: only when the version moved on). */
function card() {
  const props = new WeakMap(), of = (t) => { let p = props.get(t); if (!p) props.set(t, (p = {})); return p; };
  const log = { sent: 0, empty: [] };
  return {
    log, capabilities: { maxTextureSize: 16384 }, properties: { get: of },
    draw(t) {
      const p = of(t);
      if (!(t.version > 0) || p.__version === t.version) return;
      const there = t.isCompressedTexture ? t.mipmaps.length > 0 && !!t.mipmaps[0].data : !!t.source.data && !t.source.data.closed;
      if (!there) { log.empty.push(t.name || t.uuid); return; }
      p.__webglTexture = {}; p.__version = t.version; log.sent++;
      p.size = t.isCompressedTexture ? [t.mipmaps[0].width, t.mipmaps[0].height] : [t.source.data.width, t.source.data.height];
    },
  };
}

{ // ---- one picture made smaller
  const big = new ImageBitmap(4096, 2048), small = await shrinkImage(big, 1024);
  check('a picture over the cap keeps its shape', small.width === 1024 && small.height === 512, `${small.width}×${small.height}`);
  check('its alpha and colours are left as they are', small.opts.premultiplyAlpha === 'none' && small.opts.colorSpaceConversion === 'none');
  check('one at the cap is left alone', await shrinkImage(new ImageBitmap(1024, 1024), 1024) === null);
  check('no picture, no work', await shrinkImage(null, 1024) === null && await shrinkImage({ width: 0, height: 0 }, 1024) === null);
  const thin = await shrinkImage(new ImageBitmap(8192, 2), 1024);
  check('a very thin one keeps a row', thin.width === 1024 && thin.height === 1);
  resizes = false;
  const drawnOne = await shrinkImage(new ImageBitmap(2048, 2048), 512);
  resizes = true;
  check('a browser without the resize options draws it smaller', drawnOne.width === 512 && drawnOne.height === 512 && drawn && drawn[3] === 512 && drawn[4] === 512);
}

{ // ---- the cap per device
  const sizes = {};
  for (const [name, q, format] of [['desktop', { textureMaxSize: 2048, deviceClass: 'discrete' }], ['phone', { textureMaxSize: 512, deviceClass: 'phone' }], ['tablet', { textureMaxSize: 2048, deviceClass: 'tablet' }],
    ['phone without compression', { textureMaxSize: 512, deviceClass: 'phone' }, THREE.RGBAFormat], ['no cap', { deviceClass: 'discrete' }]]) {
    const t = ktx2(4096, 4096, format), root = meshOf({ map: t });
    const p = createTexturePolicy(card(), () => q);
    await p.apply(root);
    sizes[name] = t.mipmaps[0].width;
    if (name === 'phone') check('the levels left are the file\'s own, down to one texel', t.mipmaps.length === 11 && t.mipmaps.at(-1).width === 1 && t.source.data.width === 1024, `${t.mipmaps.length} levels`);
  }
  check('KTX2: twice the side on a phone and a tablet, not without compression', JSON.stringify(sizes) === JSON.stringify({ desktop: 2048, phone: 1024, tablet: 4096, 'phone without compression': 512, 'no cap': 4096 }), JSON.stringify(sizes));
  const t = ktx2(4096, 4096), c = card();
  c.capabilities.maxTextureSize = 1024;
  await createTexturePolicy(c, () => ({})).apply(meshOf({ map: t }));
  check('never over what the card takes', t.mipmaps[0].width === 1024);
}

{ // ---- a texture another model still needs
  const shared = ktx2(1024, 1024); shared.userData.keepData = true;   // (core/assets.js shareKTX2)
  const c = card(), p = createTexturePolicy(c, () => ({ releaseImages: true })), root = meshOf({ map: shared });
  c.draw(shared); p.sweep(root);
  check('a file shared between models keeps its copy', shared.mipmaps[0].data && p.stats.released === 0);
}
{ // ---- a shader's own textures, pictures drawn by the game, data
  const c = card(), p = createTexturePolicy(c, () => ({ releaseImages: true }));
  const own = picture(512, 512), canvas = new THREE.CanvasTexture({ width: 1024, height: 1024 }), data = new THREE.DataTexture(new Uint8Array(4 * 512 * 512), 512, 512), env = picture(1024, 512);
  const root = meshOf({ map: canvas, roughnessMap: data, envMap: env });
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: { uMap: { value: own }, uK: { value: 1 }, uNone: null } })));
  for (const t of [own, canvas, data, env]) { t.needsUpdate = true; c.draw(t); }
  p.sweep(root);
  check('a shader\'s picture and a reflection go too', own.source.data === null && env.source.data === null);
  check('what the game draws or computes itself stays', !!canvas.source.data && !!data.source.data);
}

// ---- random models: 400 of them, flown, swept, changed
let shapes = 0, released = 0, early = 0, over = 0, late = 0, resent = 0, wrongMB = 0, missedCap = 0, uneven = 0;
for (let n = 0; n < 400; n++) {
  const q = { textureMaxSize: pick([512, 1024, 2048, 4096]), deviceClass: pick(['phone', 'tablet', 'integrated', 'discrete']), releaseImages: r() < 0.8 };
  const mobile = q.deviceClass === 'phone' || q.deviceClass === 'tablet';
  const c = card(), policy = createTexturePolicy(c, () => q);
  const sources = Array.from({ length: 1 + Math.floor(r() * 5) }, () => {
    const w = 2 ** (6 + Math.floor(r() * 7)), h = pick([w, w / 2, w * 2 > 4096 ? w : w * 2]);
    const t = r() < 0.5 ? picture(w, h) : ktx2(w, h, r() < 0.15 ? THREE.RGBAFormat : undefined);
    t.needsUpdate = true;
    const all = [t];
    while (r() < 0.4) { const k = t.clone(); k.repeat.set(2, 2); if (!(k.version > 0)) k.needsUpdate = true; all.push(k); }
    return { all, w, h, old: t.source.data };
  });
  const textures = sources.flatMap((s) => s.all);
  const root = meshOf(...textures.map((t) => ({ [pick(['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'aoMap'])]: t })));
  await policy.apply(root);
  for (const s of sources) {
    const cap = s.all[0].isCompressedTexture && mobile && s.all[0].format !== THREE.RGBAFormat ? 2 * q.textureMaxSize : q.textureMaxSize;
    for (const t of s.all) {
      const [w, h] = t.isCompressedTexture ? [t.mipmaps[0].width, t.mipmaps[0].height] : [t.source.data.width, t.source.data.height];
      shapes++;
      if (Math.max(w, h) > cap) over++;
      if (Math.max(w, h) !== Math.min(cap, Math.max(s.w, s.h))) missedCap++;
      if (Math.abs(w / h - s.w / s.h) > 1e-9) uneven++;
    }
  }
  const has = (t) => (t.isCompressedTexture ? t.mipmaps.length > 0 && !!t.mipmaps[0].data : !!t.source.data);
  const px = (t) => (t.isCompressedTexture ? t.mipmaps[0].width * t.mipmaps[0].height : t.source.data.width * t.source.data.height);
  for (let turn = 0; turn < 8; turn++) {
    for (const t of textures) if (r() < 0.4) c.draw(t);                       // some are seen
    if (r() < 0.3) { const t = pick(textures); t.anisotropy = 8; t.needsUpdate = true; }   // the quality settings change one
    const before = sources.map((s) => ({ s, had: s.all.every(has), up: s.all.every((t) => { const p = c.properties.get(t); return p.__webglTexture && p.__version === t.version; }), px: has(s.all[0]) ? px(s.all[0]) : 0 }));
    policy.sweep(root);
    for (const { s, had, up, px: size } of before) {
      if (!had) continue;
      const gone = !s.all.some(has);
      if (gone && (!up || !q.releaseImages)) early++;
      if (!gone && up && q.releaseImages && size >= 65536) late++;
      if (gone) released++;
    }
  }
  const sent = c.log.sent;
  const gone = textures.filter((t) => !has(t));
  for (const t of gone) { const v = t.version; t.needsUpdate = true; if (t.version !== v) resent++; }
  for (const t of gone) c.draw(t);
  if (c.log.sent !== sent || c.log.empty.length) resent++;
  if (!(policy.stats.savedMB >= 0) || !(policy.stats.releasedMB >= 0) || (policy.stats.released > 0) !== (gone.length > 0)) wrongMB++;
  // a new picture on a released texture is sent like any other
  if (gone.length && !gone[0].isCompressedTexture) {
    gone[0].source.data = new ImageBitmap(512, 512); gone[0].needsUpdate = true; c.draw(gone[0]);
    if (c.log.sent !== sent + 1) resent++;
  }
}
check('400 random models: no picture over the cap', !over, `${shapes} textures, ${over} over`);
check('… and none smaller than it has to be', !missedCap, `${missedCap}`);
check('… and none out of shape', !uneven, `${uneven}`);
check('a copy goes only when every texture of it is on the card', !early && released > 300, `${released} released, ${early} too early`);
check('… and then at once', !late, `${late} kept`);
check('a texture without its copy is never sent again, a new picture is', !resent, `${resent}`);
check('the counts add up', !wrongMB, `${wrongMB}`);

console.log(`\n${passed}/${passed + failed} checks passed (seed ${seed})`);
process.exit(failed ? 1 : 0);
