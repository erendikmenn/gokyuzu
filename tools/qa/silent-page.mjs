// Playwright only. A test may clear storage, click the sound switch or
// reload the game. Keep the output disconnected even in those cases.
// OfflineAudioContext remains available for decoding and signal tests.
// The game opens in Turkish, as the checks look for its Turkish texts, and asks nobody for the country (?lang=en in the address: English).
export function quietOutputs(probe = false) {
  try { localStorage.getItem('gokyuzu.lang') || localStorage.setItem('gokyuzu.lang', 'tr'); } catch { /* opaque origins have no storage */ }
  if (!probe) {
    try {
      const key = 'gokyuzu.settings';
      const settings = JSON.parse(localStorage.getItem(key) || '{}');
      localStorage.setItem(key, JSON.stringify({ ...settings, muted: true, radio: 'off' }));
    } catch { /* opaque origins have no storage */ }
  }

  const sinks = new WeakMap();
  const contexts = new Set([window.AudioContext, window.webkitAudioContext]);
  for (const type of contexts) {
    if (!type) continue;
    Object.defineProperty(type.prototype, 'destination', {
      get() {
        if (!sinks.has(this)) {
          // Measurements need the graph clock and the unmuted signal upstream.
          // An unplayed, in-memory stream keeps that graph running without a speaker.
          const sink = probe ? this.createMediaStreamDestination() : this.createGain();
          if (!probe) sink.gain.value = 0;
          sinks.set(this, sink);  // no connection to the device
        }
        return sinks.get(this);
      },
    });
  }
  const media = window.HTMLMediaElement?.prototype;
  if (media) {
    const mute = Object.getOwnPropertyDescriptor(media, 'muted')?.set;
    if (mute) {
      Object.defineProperty(media, 'muted', {
        get() { mute.call(this, true); return true; },
        set() { mute.call(this, true); },
      });
      document.addEventListener('loadstart', e => {
        if (e.target instanceof HTMLMediaElement) mute.call(e.target, true);
      }, true);
    }
    media.play = async function () { this.muted = true; };
  }
  if (window.speechSynthesis) window.speechSynthesis.speak = () => {};
}

// Pass a Browser for a new isolated page or a BrowserContext for an
// existing test profile. Install before navigation, including child frames.
export async function newSilentPage(owner, options) {
  const page = await owner.newPage(options);
  await page.addInitScript(quietOutputs, false);
  return page;
}

// Only for inspecting the audio graph. The isolated profile starts with
// the regular game defaults so tests can exercise the mute control itself.
export async function newAudioProbePage(browser, options) {
  const page = await browser.newPage(options);
  await page.addInitScript(quietOutputs, true);
  return page;
}
