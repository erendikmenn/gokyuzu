// Pictures for the card from downloaded files, without holding up the page. createImageBitmap decodes on another thread, but in
// Chrome the turned (flipY), untagged (colorSpaceConversion: 'none') or unpremultiplied result is a copy made when the promise is
// answered, on the thread that asked: 0.8 ms for a tile of 512², 16-25 ms for a picture of 2048² or an atlas, and a flight over
// Ankara on ultra asks for thirty a second (Windows, 24 December 2026; blink's StaticBitmapImageTransform). A small worker asks instead, and the finished
// picture is handed over whole. Chrome and Edge; elsewhere, without workers and with ?decode=page the page asks itself.
import { detectDevice } from './gpu-device.js';
import { switchedOff } from './switches.js';

const SOURCE = `onmessage = async ({ data: [id, blob, how, most] }) => {
  try {
    let b = await createImageBitmap(blob, how);
    const w = b.width, h = b.height, s = most / Math.max(w, h);
    if (most && s < 1) try {
      const small = await createImageBitmap(b, { resizeWidth: Math.max(1, Math.round(w * s)), resizeHeight: Math.max(1, Math.round(h * s)), resizeQuality: 'high', premultiplyAlpha: 'none' });
      b.close(); b = small;
    } catch {}
    postMessage([id, b, w, h], [b]);
  } catch (e) { postMessage([id, null, 0, 0, String(e && e.message || e)]); }
};`;

let helper, ids = 0, patience = 0, quiet = 0;   // helper: undefined before the first picture, null: the page does it itself
const waiting = new Map();          // id → [resolve, reject, the picture's own arguments]

async function onPage(blob, how, most) {
  let image = await createImageBitmap(blob, how);
  const w = image.width, h = image.height, s = most / Math.max(w, h);
  if (most && s < 1) {
    try {
      const small = await createImageBitmap(image, { resizeWidth: Math.max(1, Math.round(w * s)), resizeHeight: Math.max(1, Math.round(h * s)), resizeQuality: 'high', premultiplyAlpha: 'none' });
      image.close();
      image = small;
    } catch { /* resize unsupported: keep the full image (the renderer still uploads it) */ }
  }
  return { image, from: [w, h] };
}

/** It did not start, or has died: what it still owes is done here, and everything after it. */
function giveUp() {
  helper?.terminate(); helper = null; clearTimeout(patience);
  for (const [id, [resolve, reject, args]] of [...waiting]) { waiting.delete(id); onPage(...args).then(resolve, reject); }
}
/** (a worker the browser ends for want of memory sends no error: nothing at all for ten seconds, with pictures asked for, means the same.
 *  Four looks, not one: when the computer wakes from sleep the time is over at once, and the worker has not had its turn yet) */
const LOOK_MS = 2500, LOOKS = 4;
function watch() { clearTimeout(patience); quiet = 0; if (waiting.size) patience = setTimeout(look, LOOK_MS); }
function look() { if (++quiet >= LOOKS) giveUp(); else patience = setTimeout(look, LOOK_MS); }

function start() {
  try {
    if (typeof Worker === 'undefined' || detectDevice().engine !== 'blink' || new URLSearchParams(location.search).get('decode') === 'page' || switchedOff('decode', detectDevice())) return null;
    const w = new Worker(URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' })), { name: 'pictures' });      // (its address stays valid: assets.js useMeshoptWorkers)
    w.onmessage = ({ data: [id, image, width, height, wrong] }) => {
      const job = waiting.get(id);
      waiting.delete(id); watch();
      if (!job) { image?.close(); return; }
      if (image) job[0]({ image, from: [width, height] }); else job[1](new Error(wrong));
    };
    w.onerror = (e) => { e.preventDefault?.(); giveUp(); };
    return w;
  } catch { return null; }
}

/** The picture in `blob` as createImageBitmap(blob, how) gives it, no side longer than `most`: { image, from: [its own width, height] }. */
export function decodeCapped(blob, how, most = 0) {
  if (helper === undefined) helper = start();
  if (!helper) return onPage(blob, how, most);
  return new Promise((resolve, reject) => {
    const id = ++ids;
    waiting.set(id, [resolve, reject, [blob, how, most]]);
    if (waiting.size === 1) watch();
    helper.postMessage([id, blob, how, most]);
  });
}

/** createImageBitmap(blob, how), copied off the page's thread. */
export const decodePicture = (blob, how) => decodeCapped(blob, how).then((r) => r.image);
