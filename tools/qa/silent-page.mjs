// Playwright only. A test may clear storage, click the sound switch or
// reload the game. Keep the output disconnected even in those cases.
// OfflineAudioContext remains available for decoding and signal tests.
export function quietOutputs() {
  try {
    const key = 'gokyuzu.settings';
    const settings = JSON.parse(localStorage.getItem(key) || '{}');
    localStorage.setItem(key, JSON.stringify({ ...settings, muted: true, radio: 'off' }));
  } catch { /* opaque origins have no storage */ }

  const sinks = new WeakMap();
  const contexts = new Set([window.AudioContext, window.webkitAudioContext]);
  for (const type of contexts) {
    if (!type) continue;
    Object.defineProperty(type.prototype, 'destination', {
      get() {
        if (!sinks.has(this)) {
          const sink = this.createGain();
          sink.gain.value = 0;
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
  await page.addInitScript(quietOutputs);
  return page;
}
