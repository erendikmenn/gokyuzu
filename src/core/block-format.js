// Which block format an ETC1S picture (KTX2, Basis Universal) becomes on a card that has BC1 and BC7 but not ETC2: Windows. three takes
// BC7, 8 bits a texel; the picture itself holds about as much as BC1, 4 bits a texel, can say. Over 433 of our pictures the median
// difference from the ETC1S one is 48.6 dB as BC1 and 52.4 dB as BC7, and from the artist's original BC1 is 0.24 dB behind. It is half the
// memory (A320 with its cockpit: 160 → 91 MB), half the upload and half of what the card reads per texel.
// BC7 stays for light (window masks: up to 41 of 255 off at their edges as BC1), pictures with alpha and UASTC ones (normal maps).
//
// three's worker chooses by its configuration alone, so a listener ahead of its own hides BC7 while a picture marked `small` is turned
// (three r187 KTX2Loader: BasisWorker's source is read by init(), _createTexture hands taskConfig on, a worker has one task at a time).
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

const AHEAD = `
self.addEventListener('message', ({ data }) => {
  if (data.type === 'init') { let small = false; const bc7 = data.config.bptcSupported; self.sfSmall = (v) => { small = v; };
    Object.defineProperty(data.config, 'bptcSupported', { get: () => bc7 && !small }); }
  else if (data.type === 'transcode') self.sfSmall(!!(data.taskConfig && data.taskConfig.small));
});
`;

/** Is this KTX2 file (ArrayBuffer) an ETC1S picture without alpha? */
export function opaqueETC1S(buffer) {
  const v = new DataView(buffer), u = (at) => v.getUint32(at, true);
  if (buffer.byteLength < 80 || u(0) !== 0x58544bab || u(44) !== 1) return false;   // («KTX 20», BasisLZ)
  const dfd = u(48);
  return dfd + 12 <= buffer.byteLength && (v.getUint16(dfd + 10, true) - 24) / 16 === 1;   // (one sample per block: colour; a second one is alpha)
}

/** ?bc=1: BC1 where it fits, ?bc=7: BC7 for all, both without ETC2 and ASTC (a Mac then shows what Windows gets); else what the card has. */
function asked() {
  try { return typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('bc'); } catch { return null; }
}

/** Make `ktx2` (detectSupport() done, nothing loaded yet) take BC1 where it is as good. @returns {KTX2Loader} for pictures that keep BC7: the same workers */
export function smallBlocks(ktx2, renderer, want = asked()) {
  const c = ktx2.workerConfig, whole = new WeakSet(), sharp = Object.create(ktx2);
  if ((want === '1' || want === '7') && c.bptcSupported) c.etc2Supported = c.etc1Supported = c.astcSupported = false;
  sharp.parse = (buffer, onLoad, onError) => { whole.add(buffer); return ktx2.parse(buffer, onLoad, onError); };
  if (want === '7' || !c.bptcSupported || !c.dxtSupported || c.etc2Supported || c.etc1Supported || !renderer.extensions?.has('WEBGL_compressed_texture_s3tc_srgb')) return sharp;
  if (typeof KTX2Loader.BasisWorker === 'function') {
    const src = KTX2Loader.BasisWorker.toString();
    KTX2Loader.BasisWorker = { toString: () => `{${AHEAD}${src.slice(src.indexOf('{') + 1)}` };
  }
  const create = ktx2._createTexture;
  ktx2._createTexture = function (buffer, config) { return create.call(this, buffer, { ...config, small: !whole.has(buffer) && opaqueETC1S(buffer) }); };
  return sharp;
}

/** GLTFLoader plugin in place of three's own for KHR_texture_basisu: light goes to `sharp`. */
export const basisuPlugin = (sharp) => (parser) => {
  const name = 'KHR_texture_basisu', { json } = parser, source = (i) => json.textures?.[i]?.extensions?.[name]?.source;
  const light = new Set((json.materials || []).map((m) => source(m.emissiveTexture?.index)));
  return { name, loadTexture: (i) => (source(i) === undefined ? null : parser.loadTextureImage(i, source(i), light.has(source(i)) ? sharp : parser.options.ktx2Loader)) };
};
