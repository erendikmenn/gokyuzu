import { assetData, assetImage } from '../core/assets.js';
import { fileLevel } from './terrain-address.js';

// The J chart asks for the root picture also used by the 3D terrain. Share
// its compressed Blob while that particular node lives. Each consumer owns
// its own bitmap and can close it. Never retain the streaming tile pyramid.
const overviews = new WeakMap();
export function terrainPicture(node, path, read = assetData) {
  if (fileLevel(node.inset || node) !== 0) return read(path, 'blob');
  const cached = overviews.get(node);
  if (cached?.path === path) return cached.pending;
  const pending = read(path, 'blob');
  const entry = { path, pending };
  overviews.set(node, entry);
  pending.catch(() => { if (overviews.get(node) === entry) overviews.delete(node); });
  return pending;
}

// The globe and the Bay use the very same wave and detail images. Only the
// two HTML images belong to the flight. The two layers keep separate GPU
// textures, filtering and disposal. The flight signal outlives a Bay exit.
export function surveyImages(signal, read = assetImage) {
  const files = new Map();
  signal.addEventListener('abort', () => files.clear(), { once: true });
  return function picture(file) {
    if (signal.aborted) return Promise.reject(signal.reason);
    if (!files.has(file)) {
      const pending = read('assets/sf/terrain/' + file, { signal });
      files.set(file, pending);
      pending.catch(() => { if (files.get(file) === pending) files.delete(file); });
    }
    return files.get(file);
  };
}
