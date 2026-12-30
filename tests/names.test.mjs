// Every name a file of the game uses must be its own, imported, or the browser's. A name that is none of these throws when its line runs, which may be
// at the start of the game (setupShadows once used a `rig` that only its neighbour had: every test passed and no flight started).
// Uses the parser that comes with playwright; without it the test is skipped. Run: node tests/names.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let babel = null;
try { babel = createRequire(import.meta.url)(path.join(root, 'node_modules/playwright/lib/transform/babelBundle.js')); } catch { /* below */ }
if (!babel?.babelParse || !babel?.traverse) { console.log('names: skipped (no parser: playwright is not installed)'); process.exit(0); }

// what a page, a worker or a sound worklet has by itself (as far as the game uses it)
const BROWSER = new Set(`globalThis window self document navigator location history screen performance console crypto caches indexedDB localStorage sessionStorage
  setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback queueMicrotask structuredClone
  fetch Request Response Headers URL URLSearchParams Blob File FileReader FormData AbortController AbortSignal TextEncoder TextDecoder CompressionStream DecompressionStream
  ReadableStream WritableStream TransformStream Worker SharedWorker MessageChannel BroadcastChannel WebSocket EventSource XMLHttpRequest postMessage close importScripts
  addEventListener removeEventListener dispatchEvent Event CustomEvent EventTarget KeyboardEvent PointerEvent MouseEvent TouchEvent WheelEvent MessageEvent ErrorEvent
  matchMedia getComputedStyle innerWidth innerHeight devicePixelRatio alert confirm prompt open print scrollTo visualViewport isSecureContext origin name top parent
  Image ImageData ImageBitmap createImageBitmap OffscreenCanvas Path2D HTMLElement HTMLCanvasElement HTMLImageElement HTMLVideoElement HTMLInputElement HTMLSelectElement HTMLTextAreaElement
  Option DeviceOrientationEvent Element Node NodeFilter DOMParser DOMMatrix DOMRect DOMException MutationObserver ResizeObserver IntersectionObserver PerformanceObserver CSS FontFace
  CanvasRenderingContext2D OffscreenCanvasRenderingContext2D WebGLRenderingContext WebGL2RenderingContext WebGLTexture GPUTextureUsage GPUBufferUsage GPUShaderStage GPUMapMode
  AudioContext webkitAudioContext OfflineAudioContext AudioWorkletNode AudioWorkletProcessor registerProcessor sampleRate currentTime currentFrame Audio Notification
  WebAssembly SharedArrayBuffer Atomics Intl atob btoa escape unescape clients registration skipWaiting
  Object Array String Number Boolean Symbol BigInt Function Math JSON Date RegExp Promise Proxy Reflect Map Set WeakMap WeakSet WeakRef FinalizationRegistry Error TypeError RangeError
  SyntaxError ReferenceError AggregateError ArrayBuffer DataView Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float16Array Float32Array Float64Array
  BigInt64Array BigUint64Array parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent encodeURI decodeURI undefined NaN Infinity eval arguments`.split(/\s+/));

/** Names in `code` that nobody declares: [{ name, line }]. `typeof x` asks whether there is one, so it does not count. */
export function strangers(code, file = 'x.js') {
  const out = [];
  babel.traverse(babel.babelParse(code, file, true), {
    Program(p) {
      for (const [name, node] of Object.entries(p.scope.globals)) {
        if (BROWSER.has(name)) continue;
        let line = 0, asked = false;
        p.traverse({ Identifier(i) {
          if (i.node.name !== name || i.scope.hasBinding(name, true) || !(i.isReferencedIdentifier() || i.parentPath.isAssignmentExpression({ left: i.node }))) return;
          if (i.parentPath.isUnaryExpression({ operator: 'typeof' })) asked = true; else line ||= i.node.loc?.start.line || 1;
        } });
        if (line && !asked) out.push({ name, line }); else if (!line && !asked) out.push({ name, line: node.loc?.start.line || 0 });
      }
      p.stop();
    },
  });
  return out;
}

const files = [];
(function walk(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f); else if (/\.m?js$/.test(e.name)) files.push(f); } })(path.join(root, 'src'));
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };

check('a name only the neighbour has is found', strangers('function a(rig) { return rig; }\nfunction b(root) { return rig.object; }')[0]?.name === 'rig');
check('own, imported, later declared and asked-for names are not', strangers('import { x } from "y"; f(x); function f(q) { return q + z; } const z = 1; if (typeof GPU !== "undefined") f(window);').length === 0);
const found = []; let read = 0;
for (const f of files) { try { for (const s of strangers(fs.readFileSync(f, 'utf8'), f)) found.push(`${path.relative(root, f)}:${s.line} ${s.name}`); read++; } catch (e) { found.push(`${path.relative(root, f)}: ${String(e.message).split('\n')[0]}`); } }
check(`no file of src uses a name nobody has (${read} files)`, read > 300 && !found.length, found.slice(0, 20).join(' | '));
process.exit(bad ? 1 : 0);
