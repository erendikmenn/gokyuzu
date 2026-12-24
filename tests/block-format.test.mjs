// Which block format a picture becomes (src/core/block-format.js): three's own worker, run here with its transcoder on published pictures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { basisuPlugin, opaqueETC1S, smallBlocks } from '../src/core/block-format.js';

const BC1 = 33777, BC7 = 36492;
const card = (o) => ({ astcSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: true, bptcSupported: true, ...o });
const loader = (o) => ({ workerConfig: card(o), sent: [], parse(b) { this._createTexture(b); }, _createTexture(b, config = {}) { this.sent.push(config.small); } });
const has = (yes) => ({ extensions: { has: (n) => yes && n === 'WEBGL_compressed_texture_s3tc_srgb' } });
const three = KTX2Loader.BasisWorker;

// --- which cards
const head = (scheme, samples) => { const b = new ArrayBuffer(160), v = new DataView(b); v.setUint32(0, 0x58544bab, true); v.setUint32(44, scheme, true); v.setUint32(48, 100, true); v.setUint16(110, 24 + 16 * samples, true); return b; };
const etc1s = head(1, 1), alpha = head(1, 2), uastc = head(2, 1);
assert.deepEqual([etc1s, alpha, uastc, new ArrayBuffer(8)].map(opaqueETC1S), [true, false, false, false]);
for (const [o, yes, want] of [[{ etc2Supported: true }, true], [{ etc1Supported: true }, true], [{ bptcSupported: false }, true], [{ dxtSupported: false }, true], [{}, false], [{}, true, '7']]) {
  const k = loader(o); smallBlocks(k, has(yes), want); k.parse(etc1s); assert.deepEqual(k.sent, [undefined], JSON.stringify([o, yes, want])); }
assert.equal(KTX2Loader.BasisWorker, three, 'and three\'s worker is left alone there');
const mac = loader({ etc2Supported: true, astcSupported: true }); smallBlocks(mac, has(true), '1');
assert.deepEqual([mac.workerConfig.etc2Supported, mac.workerConfig.astcSupported], [false, false], '?bc=1 on a Mac: what Windows gets');

// --- which pictures
const k = loader(), sharp = smallBlocks(k, has(true), null);
k.parse(etc1s); k.parse(alpha); k.parse(uastc); sharp.parse(head(1, 1)); assert.deepEqual(k.sent, [true, false, false, false]);
const tex = (source) => ({ extensions: { KHR_texture_basisu: { source } } }), used = [];
const parser = { json: { textures: [tex(0), tex(1), {}], materials: [{ emissiveTexture: { index: 1 } }, {}] }, options: { ktx2Loader: k }, loadTextureImage: (i, s, l) => { used.push([i, s, l === sharp]); return 1; } };
const plugin = basisuPlugin(sharp)(parser); assert.equal(plugin.loadTexture(2), null); plugin.loadTexture(0); plugin.loadTexture(1); assert.deepEqual(used, [[0, 0, false], [1, 1, true]]);
assert.ok(basisuPlugin(sharp)({ json: { textures: [tex(0)] } }));

// --- three's worker with the listener ahead of it
const LIBS = new URL('../node_modules/three/examples/jsm/libs/basis/', import.meta.url), FILE = new URL('../assets/sf/airports/shared/fac_mil_concrete.ktx2', import.meta.url);
if (fs.existsSync(FILE)) {
  const fn = KTX2Loader.BasisWorker.toString(), names = ['EngineFormat', 'EngineType', 'TranscoderFormat', 'BasisFormat'];
  const on = []; let answer; const self = { addEventListener: (_, f) => on.push(f), postMessage: (m) => answer(m) };
  const world = vm.createContext({ self, console, WebAssembly, performance, setTimeout, TextDecoder, Uint8Array, location: { href: 'http://x/' } }); world.self = Object.assign(world, self);
  vm.runInContext([...names.map((n) => `let _${n} = ${JSON.stringify(KTX2Loader[n])}`), fs.readFileSync(new URL('basis_transcoder.js', LIBS), 'utf8'), fn.substring(fn.indexOf('{') + 1, fn.lastIndexOf('}'))].join('\n'), world);
  const say = (data) => { for (const f of on) f({ data }); }, bytes = (u) => { const b = fs.readFileSync(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const turn = (buffer, small) => new Promise((r) => { answer = r; say({ type: 'transcode', id: 1, buffer, taskConfig: { small } }); });
  say({ type: 'init', config: card(), transcoderBinary: bytes(new URL('basis_transcoder.wasm', LIBS)) });
  const file = bytes(FILE); assert.ok(opaqueETC1S(file));
  const a = await turn(file.slice(0), true), b = await turn(file.slice(0), false), c = await turn(file.slice(0), true);
  assert.deepEqual([a, b, c].map((m) => m.data.format), [BC1, BC7, BC1]);
  const size = (m) => m.data.faces[0].mipmaps.reduce((s, l) => s + l.data.byteLength, 0); assert.equal(size(b), size(a) * 2, 'half the memory');
  assert.equal(on.length, 2);
} else console.log('SKIP the transcoder: no assets here');
console.log('PASS block format: cards, pictures, light keeps BC7, three\'s worker');
