// The page's first script: finds the visitor's language, then loads the game (main.js). The order matters, because the game's modules keep
// texts in their constants. (Not a top-level await in main.js: Safari may run the modules around such a one in the wrong order.)
import '../core/old-browsers.js';   // (first)
import { loadCode } from '../core/load-code.js';
import { setEnglish } from '../i18n/index.js';
import { pickLanguage } from '../i18n/language.js';

// Chrome offers the installation once, some time after the page has loaded. src/retention/install.js, which waits for a good moment to ask,
// comes with the game and may be later than that, so the offer is kept for it.
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); globalThis.__gkInstall = e; });
addEventListener('appinstalled', () => { globalThis.__gkInstall = null; });

async function start() {
  if (await pickLanguage() === 'en') {
    try {
      const en = await loadCode(() => import('../i18n/en.js'), { waits: [500, 1500] });
      setEnglish(en);
      document.documentElement.lang = 'en';      // (also what the style sheets' text-transform goes by: "i" → "I")
      document.querySelector('link[rel=manifest]')?.setAttribute('href', 'manifest.en.json');      // (the name of the installed game)
      document.title = en.texts[document.title] || document.title;
    } catch (e) { console.warn('[lang] English texts', e); }      // (Turkish is better than no game)
  }
  await loadCode(() => import('./main.js'));
}
export const started = start();
