// Avionics: live cockpit displays drawn with Canvas2D and exposed as THREE.CanvasTexture (CONTRACTS-SF §6.4).
//   createDisplay(type, { size?, maxSize?, width?, height?, shared?, fovDeg?, boresight?, variant?, mesh?, eye?, root?, eyeOffset? })
//     → { canvas, texture, update(dt, flight, world, urgent?), type, aspect, enabled, drawMs }
// Each type draws in a fixed virtual coordinate system (see DISPLAY_SPECS: vw×vh) whose aspect ratio follows the real
// instrument (square DUs, portrait 6×8" UH-60M MFDs, wide F-16 DED, 4:3 F-22 UFD, CDU). The canvas pixel size is
// `size` on the longer side (default 1024 for PFD/ND/HUD/TSD, 512 otherwise). Screen meshes map UV 0..1 onto it.
// Two displays of the same type and size share one canvas/texture and are drawn once per tick (e.g. captain + F/O
// PFD) unless { shared: false }. Pass { mesh } (the screen mesh) to redraw only while the mesh is actually rendered
// (cockpit view, in the frustum); for HUDs also pass { eye: rig.eye.pilot, root: rig.object } for a conformal
// calibration from the real combiner geometry. The NF-5 HUD also accepts the camera's live body-frame eyeOffset in metres.
// display.enabled = false also suspends redraws.
import { opaqueAsItLies, uploadContext } from '../core/canvas-upload.js';
import { loadCode } from '../core/load-code.js';
import * as THREE from 'three';
import { createFlightState, readFlight, makeCanvas, Layer, CanvasRecorder, fontVersion, loadAvionicsFonts, font, text } from './core.js';
import { navData } from './nav.js';
import { calibrateHud } from './hud.js';
import { AIRBUS } from './airbus.js';
import { BOEING } from './boeing.js';
import { F16 } from './f16.js';
import { F22 } from './f22.js';
import { F35 } from './f35.js';
import { NF5 } from './nf5.js';
import { F4 } from './f4.js';
import { AIRSHOW } from './airshow.js';
import { UH60 } from './uh60.js';
import { detectDevice } from '../core/gpu-device.js';

// Phones and tablets: display canvases at most 512 px on the long side. Phones draw the whole 3D view at most 1 × a
// ~400 px short side and tablets at 1.25 × ~800 px (src/core/quality.js): a cockpit display covers at most ~250–500
// rendered pixels there, so a 1024² PFD / ND / HUD canvas is 4× the pixels to rasterise and upload for no visible
// detail, and in WebKit (iPad / iPhone Safari) the canvas → texture upload is the largest CPU cost of the cockpit view.
// The upload itself costs WebKit ~0.5 ms fixed + ~0.5 ms per 512² with mipmaps (Safari measured on an M4 Max; Chromium
// ~0.01 ms), so phones and tablets also redraw the full-rate panel displays (PFD, FCR, MFD pages without a slower `hz`)
// at MOBILE_HZ; HUDs keep the tick rate (they are conformal with the world outside).
const MOBILE_MAX = 512, MOBILE_HZ = 15;
let mobile = null;
function isMobileClass() {
  if (mobile === null) { try { const k = detectDevice().kind; mobile = k === 'phone' || k === 'tablet'; } catch { mobile = false; } }
  return mobile;
}
const displaySizeCap = () => (isMobileClass() ? MOBILE_MAX : Infinity);

const NODATA = {
  vw: 1000, vh: 1000, size: 512,
  create(env) {
    return (g) => {
      g.fillStyle = '#05070a'; g.fillRect(0, 0, 1000, 1000);
      g.strokeStyle = '#2a3440'; g.lineWidth = 6; g.strokeRect(30, 30, 940, 940);
      text(g, 'NO DATA', 500, 500, '#ffffff', 'center', font(90));
      text(g, env.type || '?', 500, 600, '#7f8b99', 'center', font(40, false, true));
    };
  },
};

/** Registry of all display types: { vw, vh, size, transparent?, create(env) → draw(g, S, ctx) }. */
export const DISPLAY_SPECS = { ...AIRBUS, ...BOEING, ...F16, ...F22, ...UH60, ...NF5, ...F4, ...AIRSHOW, ...F35 };
if (globalThis.irtifaStageGame === true) {
  const { A350 } = await loadCode(() => import('./a350.js'));
  Object.assign(DISPLAY_SPECS, A350);
}
// Update rates (spec `hz`, default: every 30 Hz tick): attitude and HUD-type displays (PFD, HUD, standby, the F-16 FCR
// with its horizon line and antenna sweep) keep 30 Hz; slow-changing pages (ND / TSD / HSD maps, EWD / EICAS / engine
// pages, SD, RWR) run at 10 Hz, CDU / DED / UFD / checklists at 2–4 Hz. Unchanged frames are not uploaded (CanvasRecorder).
export { loadAvionicsFonts } from './core.js';
export const DISPLAY_TYPES = Object.keys(DISPLAY_SPECS).filter((k) => !DISPLAY_SPECS[k].variants);

const sharedCores = new Map();

const variantCounters = new Map();

export function createDisplay(type, opts = {}) {
  opts = opts || {};
  let def = DISPLAY_SPECS[type] || NODATA;
  // generic types with several pages (e.g. 'f22.smfd' on three screens): successive instances cycle through the pages
  if (def.variants) {
    const n = variantCounters.get(type) || 0;
    variantCounters.set(type, n + 1);
    // page from the mesh name when known (screen_smfd_L → 0, _R → 1, _C → 2), else creation order
    const nm = String((opts.mesh && opts.mesh.name) || opts.name || '');
    const byName = /_(L|LEFT)$/i.test(nm) ? 0 : /_(R|RIGHT)$/i.test(nm) ? 1 : /_(C|CENTER|CENTRE)$/i.test(nm) ? 2 : -1;
    const vi = opts.variant ?? (byName >= 0 && byName < def.variants.length ? byName : n);
    const vt = def.variants[vi % def.variants.length];
    return createDisplay(vt, { ...opts, shared: false });
  }
  // HUD: optional conformal calibration from the cockpit geometry ({ mesh: screen_hud, eye: rig.eye.pilot, root: rig.object })
  if (type.endsWith('.hud') && opts.mesh && opts.eye && !opts.fovDeg && !def.fovDeg && DISPLAY_SPECS[type]) {
    const cal = calibrateHud(THREE, opts.mesh, opts.eye, opts.root || null);
    if (cal) { def = { ...def, vw: Math.round(1000 * cal.aspect), vh: 1000 }; opts = { ...opts, fovDeg: cal.fovDeg, boresight: cal.boresight }; }
  }
  const aspect = def.vw / def.vh;
  // maxSize: not for the wide ones (F-35, KAAN), whose pages would leave things out below 720 px as they do on a phone
  const most = Math.min(opts.size ? Infinity : displaySizeCap(), aspect <= 2 && aspect >= 0.5 && opts.maxSize || Infinity);
  const base = Math.max(16, Math.min(Math.round(opts.size || def.size || 512), most));
  const w = Math.round(opts.width || (aspect >= 1 ? base : base * aspect));
  const h = Math.round(opts.height || (aspect >= 1 ? base / aspect : base));
  const shareable = opts.shared !== false && !opts.fovDeg && !Number.isFinite(opts.boresight) && !(type.endsWith('.hud') && (opts.mesh || opts.eyeOffset));
  const key = `${type}|${w}|${h}`;
  let core = shareable ? sharedCores.get(key) : null;
  if (!core) {
    core = createCore(type, def, w, h, opts, shareable);
    if (shareable) sharedCores.set(key, core);
  }
  if (opts.mesh) watchMesh(core, opts.mesh);
  return core;
}

/** Visibility tracking: the display only redraws while one of its meshes is actually rendered (≤ 1 redraw / 2 s otherwise). */
function watchMesh(core, mesh) {
  if (!mesh || typeof mesh !== 'object' || mesh.userData?.avionicsWatched === core) return;
  core.watched = true;
  const data = mesh.userData || (mesh.userData = {});
  data.avionicsWatched = core;
  const prev = mesh.onBeforeRender;
  if (prev && prev.watches === data) return;   // (another display takes this screen over: its hook asks for the display of the moment)
  mesh.onBeforeRender = function (...a) { data.avionicsWatched.lastSeen = performance.now(); if (typeof prev === 'function') return prev.apply(this, a); };
  mesh.onBeforeRender.watches = data;
}

function createCore(type, def, w, h, opts, shareable) {
  loadAvionicsFonts();
  const canvas = makeCanvas(w, h);
  const transparent = !!def.transparent;
  const g0 = uploadContext(canvas, { alpha: transparent });
  // drawing goes through a recorder: a frame that provably repeats the previous one is not uploaded again (core.js)
  const rec = new CanvasRecorder(g0), g = rec.ctx;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (def.mipmaps === false) { texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter; }   // (before the first upload: WebGPU keeps the mip count it starts with)
  // An opaque canvas goes up as it lies in memory where that saves the browser a
  // conversion (canvas-upload.js). Its alpha is always 255, so premultiplication
  // is the identity, also for the mip chain.
  // Keep straight alpha for translucent dials and normal-blended overlays.
  const blending = def.blending ?? (type.endsWith('.hud') ? THREE.AdditiveBlending : THREE.NormalBlending);
  texture.premultiplyAlpha = blending === THREE.AdditiveBlending || (!transparent && opaqueAsItLies());
  texture.name = `avionics:${type}`;
  const sx = w / def.vw, sy = h / def.vh;
  const env = {
    type, w, h, vw: def.vw, vh: def.vh, opts,
    layer: (draw) => new Layer(w, h, def.vw, def.vh, draw),
  };
  const S = createFlightState();
  let draw;
  try { draw = def.create(env); } catch (e) { console.warn('[avionics] create failed', type, e); draw = NODATA.create(env); }
  const ctx = { world: null, flight: null, nav: null, dt: 0, now: 0 };
  let lastDraw = -1, lastFlight = undefined, errors = 0, pendingDt = 0, lastTime = NaN;
  const hz = def.hz || (isMobileClass() && !type.endsWith('.hud') ? MOBILE_HZ : 0);
  const minInterval = hz ? 1000 / hz - 4 : 0;

  const display = {
    type, canvas, texture, blending, alphaTest: def.alphaTest ?? 0, aspect: w / h,
    enabled: true, draws: 0, drawMs: 0, watched: false, lastSeen: 0, skips: 0,
    /** Redraws the display. dt: seconds since the previous update; urgent: a warning came or went (no rate limit). Never throws. */
    update(dt, flight, world, urgent = false, sampleAt) {
      // A panel set shares the same rate-limit clock. Time spent uploading
      // an earlier canvas must not cause the last page to miss a refresh.
      const started = performance.now(), now = sampleAt ?? started;
      pendingDt += Number.isFinite(dt) ? dt : 1 / 30;
      if (display.enabled === false) return;
      if (!urgent && shareable && lastFlight === flight && now - lastDraw < 8) return;   // shared instance already drawn this tick
      if (!urgent && minInterval && lastDraw >= 0 && now - lastDraw < minInterval) return; // slow pages (CDU, DED, SD…) refresh less often
      if (display.watched && lastDraw >= 0 && now - display.lastSeen > 400 && now - lastDraw < 2000) return;   // not on screen
      lastDraw = now; lastFlight = flight;
      const step = Math.min(pendingDt, 0.5);
      // the whole time since the last picture, for what is added up: the flight's own time (paused, it stands still and the displays are drawn on)
      const time = flight?.simTime ?? NaN;
      S.span = Number.isFinite(time) ? Math.min(Math.max(time - lastTime || 0, 0), 5) : Math.min(pendingDt, 5);
      lastTime = time;
      pendingDt = 0;
      let changed = true;
      try {
        readFlight(S, flight, world, step);
        ctx.world = world || null; ctx.flight = flight || null; ctx.nav = navData(world); ctx.dt = step; ctx.now = now / 1000;
        rec.begin(fontVersion());
        g.setTransform(sx, 0, 0, sy, 0, 0);
        g.lineJoin = 'round'; g.lineCap = 'butt'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1; g.setLineDash([]);
        if (transparent) g.clearRect(0, 0, def.vw, def.vh);
        draw(g, S, ctx);
        changed = rec.end();
      } catch (e) {
        if (++errors <= 3) console.warn(`[avionics] ${type} draw error`, e);
        rec.invalidate();
        try {
          if (typeof g0.reset === 'function') g0.reset(); else canvas.width = w;
          g0.setTransform(sx, 0, 0, sy, 0, 0);
          if (!transparent) { g0.fillStyle = '#000'; g0.fillRect(0, 0, def.vw, def.vh); }
          g0.strokeStyle = '#ff2020'; g0.lineWidth = 8;
          g0.beginPath(); g0.moveTo(def.vw * 0.2, def.vh * 0.2); g0.lineTo(def.vw * 0.8, def.vh * 0.8);
          g0.moveTo(def.vw * 0.8, def.vh * 0.2); g0.lineTo(def.vw * 0.2, def.vh * 0.8); g0.stroke();
        } catch { /* ignore */ }
      }
      if (changed) texture.needsUpdate = true; else display.skips++;   // unchanged frame: the texture already shows it
      const ms = performance.now() - started;
      display.draws++; display.drawMs = display.draws < 5 ? ms : display.drawMs * 0.95 + ms * 0.05;
    },
    dispose() { texture.dispose(); for (const [k, v] of sharedCores) if (v === display) sharedCores.delete(k); },
  };
  return display;
}
