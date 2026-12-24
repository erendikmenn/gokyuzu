// Persistent player settings (localStorage 'gokyuzu.settings'). Owner: the settings / audio module.
// The UI edits them (menu / pause screen, src/ui/panels.js) through saveSettings() or patchSettings(); both broadcast
// the 'gokyuzu:settings' window event (detail = the full settings object) and every module applies what it reads live:
//   main.js       volumes, fps                  src/audio/index.js   muted, alerts.voice / alerts.chimes
//   src/ui/hud.js hudMode                         src/ui/settings-live.js   alerts.hud / alerts.reduceFlash, telemetry
//   src/ui/touch.js tilt                          src/ui/tutorial.js   tutorial
// The quality is applied on its own event, 'gokyuzu:quality' (detail = the preset's id), sent when the player picks one, the same one again
// too: the page may be running on another (a link, a graphics failure, a full card), which no other setting may end.
// Old stored objects miss newer keys: loadSettings() fills every missing key (nested ones too) from DEFAULT_SETTINGS, so a
// stored { volumes: { master: .4 } } keeps its levels and gets muted: false, assist: false, the default alerts, …
import { detectQuality, capQuality, getQualityCap, clearQualityCap, qualityRank, isQuality } from './quality.js';

const KEY = 'gokyuzu.settings';
export const DEFAULT_SETTINGS = {
  quality: null,            // 'low' | 'medium' | 'high' | 'ultra'; null = auto-detect from the GPU
  volumes: { master: 0.9, engine: 1, voice: 1, ambient: 0.8 },   // 0..1 (the audio applies them squared)
  muted: false,             // "Sesi kapat" / M key: everything silent, the levels above are kept; the AudioContext sleeps
  alerts: {
    voice: 'all',           // spoken alerts: 'all' | 'critical' (PULL UP / TERRAIN, SINK RATE, STALL, SPEED, engine, fire)
                            // | 'off' (src/audio/alert-prefs.js classifies them)
    chimes: true,           // alert tones: master caution / warning chimes, horns, stick shaker, clacker, A/P disconnect
    hud: true,              // warning texts on the HUD and the map strip (PULL UP, STALL, OVERSPEED …)
    reduceFlash: false,     // accessibility: warnings and highlights stay steady instead of flashing
  },
  assist: false,            // "Destekli uçuş": beginner help on take-off, in flight and on landing (the assisted-flight
                            // module reads it). Off until the player switches it on himself: nothing but that switch sets
                            // it (the settings panel's "Varsayılanlara dön" leaves it alone). It was on by default until
                            // 24 December 2026, and the panel used to store every setting at once, so a stored true counts
                            // only with assistChosen, which that switch writes beside it.
  invertPitch: false,
  hudMode: null,            // owned by the HUD (full/compact/off); null = HUD default
  tutorial: true,           // first-flight tutorial, opening key card and contextual hints (src/ui/tutorial.js)
  units: 'aviation',        // kt / ft (the only option for now)
  failures: 'off',          // random failures in free flight: 'off' | 'rare' | 'realistic' (src/flight/failures.js)
  fps: null,                // frame rate cap in flight: null = auto (phones 30, tablets 60 → 30 when not held, desktop
                            // the display's rate) | 30 | 60 | 0 = no limit (src/app/frame-pacing.js)
};
export const ALERT_VOICE_MODES = ['all', 'critical', 'off'];

// storage: localStorage, or this page's memory when it is unavailable (private mode quirks, blocked site data), so a
// change still holds for the rest of the visit
// (after a failed write, e.g. storage full, the memo is newer than what storage holds: it wins, or the next change made
// elsewhere, such as the M key's patch, would rebuild the settings from the stale stored object: assisted flight turned
// off came back on)
let memo = null, memoNewer = false;
function readRaw() {
  if (memo && memoNewer) { try { return JSON.parse(memo) || {}; } catch { /* */ } }
  try {
    const s = localStorage.getItem(KEY);
    if (s != null) return JSON.parse(s) || {};
  } catch { /* unavailable / corrupt: fall through */ }
  if (memo) { try { return JSON.parse(memo) || {}; } catch { /* */ } }
  return {};
}
function writeRaw(obj) {
  const json = JSON.stringify(obj);
  memo = json;
  try { localStorage.setItem(KEY, json); memoNewer = false; } catch { memoNewer = true; /* private mode / full: memo keeps it for this page */ }
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const unit = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);

/** Stored object + defaults for every missing / invalid key; no device detection (quality stays null when auto). */
export function storedSettings() {
  const s = readRaw();
  const raw = isObj(s) ? s : {};
  const D = DEFAULT_SETTINGS;
  const v = isObj(raw.volumes) ? raw.volumes : {};
  const a = isObj(raw.alerts) ? raw.alerts : {};
  const volumes = {};
  for (const k of Object.keys(D.volumes)) volumes[k] = unit(v[k], D.volumes[k]);
  const { atc, radio, ...kept } = raw;   // (keys of the removed ATC radio in older stored settings)
  return {
    ...D, ...kept,
    quality: isQuality(raw.quality) ? raw.quality : null,   // a hand-edited / corrupt value is "auto", never a lookup key
    volumes,
    muted: bool(raw.muted, D.muted),
    alerts: {
      ...D.alerts, ...a,
      voice: ALERT_VOICE_MODES.includes(a.voice) ? a.voice : D.alerts.voice,
      chimes: bool(a.chimes, D.alerts.chimes),
      hud: bool(a.hud, D.alerts.hud),
      reduceFlash: bool(a.reduceFlash, D.alerts.reduceFlash),
    },
    assist: raw.assist === true && raw.assistChosen === true,
  };
}

// "Burun kontrolünü ters çevir": asked by every text that names the nose keys (src/ui/tutorial-keys.js, the help of src/flight/input.js), as
// it is now; read once, then followed
let pitchInv = null;
export const pitchInverted = () => (pitchInv ??= storedSettings().invertPitch === true);
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('gokyuzu:settings', (e) => { pitchInv = e && e.detail ? e.detail.invertPitch === true : null; });

export function loadSettings() {
  const merged = storedSettings();
  if (!merged.quality) merged.quality = detectQuality();
  merged.quality = capQuality(merged.quality);   // ceiling left by a graphics-memory failure on this device (gpu-guard.js)
  return merged;
}

function send(name, detail) {
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent(name, { detail }));
}
const broadcast = (settings) => send('gokyuzu:settings', settings);

/** The player raised the quality above the post-failure ceiling themselves, or asked for the automatic one again (null): from now on without it. */
function liftCap(quality) {
  const cap = getQualityCap();
  if (cap && (quality === null || qualityRank(quality) > qualityRank(cap.q))) clearQualityCap();
}

/** Persist and broadcast: window event 'gokyuzu:settings' with detail = the full settings object. */
export function saveSettings(settings) {
  if (settings) liftCap(settings.quality);
  if (settings && settings.assist === true) settings = { ...settings, assistChosen: true };
  writeRaw(settings);
  broadcast(settings);
  return settings;
}

/**
 * Change a few keys without touching the others (nested `volumes` / `alerts` are merged key by key), persist, broadcast.
 * Unlike saveSettings(loadSettings()) it does not write the auto-detected quality into storage (it stays "auto").
 * patch: object, or fn(current settings) → object. Returns the full settings (as loadSettings()).
 */
export function patchSettings(patch) {
  const raw = readRaw();
  const base = isObj(raw) ? raw : {};
  const p = typeof patch === 'function' ? patch(storedSettings()) : patch;
  if (!isObj(p)) return loadSettings();
  const next = { ...base, ...p };
  for (const k of ['volumes', 'alerts']) if (isObj(p[k])) next[k] = { ...(isObj(base[k]) ? base[k] : {}), ...p[k] };
  if (p.assist === true) next.assistChosen = true;
  if ('quality' in p) liftCap(p.quality);
  writeRaw(next);
  const full = loadSettings();
  broadcast(full);
  if ('quality' in p) send('gokyuzu:quality', full.quality);
  return full;
}
