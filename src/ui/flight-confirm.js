// R and Tab can discard an entire flight. Own keydown before the map, help and
// other capture listeners. Let keyup through so controls held on entry release.
import { $t, LANG } from '../i18n/index.js';
import { el } from './util.js';
import { shared } from './shared.js';
import { injectCSS } from './styles.js';

const CSS = `
.gk-flight-confirm {box-sizing:border-box;width:min(416px,calc(100vw - 32px));max-height:calc(100dvh - 24px);
  padding:22px 24px;background:#101921;color:#f2f6fa;border:1px solid #465563;border-radius:12px;
  font:500 15px/1.45 var(--gk-sans,system-ui);box-shadow:0 18px 64px #0007;pointer-events:auto}
.gk-flight-confirm::backdrop {background:#030a12a8}
.gk-flight-confirm h2 {font-size:20px;line-height:1.25;letter-spacing:-.015em;margin:0}
.gk-flight-confirm p {color:#becbd6;margin:8px 0 22px}
.gk-flight-confirm footer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px}
.gk-flight-confirm button {display:flex;align-items:center;gap:10px;justify-content:center;min-height:44px;
  font:650 14px var(--gk-sans,system-ui);background:#1c2934;color:inherit;border:1px solid #4b5b68;
  cursor:pointer;border-radius:7px;padding:9px 14px}
.gk-flight-confirm kbd {font:12px var(--gk-mono,monospace);opacity:.8}
.gk-flight-confirm .accept {color:#201709;background:#ffbd71;border-color:#ffbd71}
.gk-flight-confirm button:focus-visible {outline:2px solid #fff;outline-offset:3px}
.gk-flight-confirm button:hover {filter:brightness(1.14)}
@media(max-width:410px) { .gk-flight-confirm {padding:18px} .gk-flight-confirm button {flex:1} .gk-flight-confirm kbd {display:none} }
`;

export function createFlightConfirmation(target) {
  let dialog;
  target.addEventListener('keydown', e => {
    if (!dialog) return;
    e.stopImmediatePropagation();
    if (e.repeat) { e.preventDefault(); return; }
    if (e.code === 'Escape') { e.preventDefault(); dialog.close(); }
    else if (e.code === 'Tab') {
      e.preventDefault();
      const [cancel, accept] = dialog.querySelectorAll('button');
      (document.activeElement === accept ? cancel : accept).focus();
    }
  }, true);

  return async function confirm(action, state, audio) {
    if (dialog || shared.modalOpen || !state.readyAt || state.leaving || state.halted) return false;
    injectCSS('gk-flight-confirm', CSS);
    const reset = action === 'reset';
    const box = dialog = el('dialog', 'gk-flight-confirm', document.body);
    box.lang = LANG;
    box.setAttribute('aria-labelledby', 'gk-flight-title');
    box.setAttribute('aria-describedby', 'gk-flight-detail');
    el('h2', null, box, reset ? $t('Uçuş yeniden başlatılsın mı?') : $t('Ana menüye dönülsün mü?')).id = 'gk-flight-title';
    el('p', null, box, reset ? $t('Başlangıç noktasına döneceksin. Bu uçuştaki ilerlemen silinecek.') :
      $t('Uçuş sona erecek. Kaldığın yerden devam edemeyeceksin.')).id = 'gk-flight-detail';
    const actions = el('footer', null, box);
    const cancel = el('button', null, actions, $t('Vazgeç'));
    el('kbd', null, cancel, 'Esc').setAttribute('aria-hidden', 'true');
    const accept = el('button', 'accept', actions, reset ? $t('Yeniden başla') : $t('Ana menüye dön'));
    cancel.type = accept.type = 'button';
    cancel.addEventListener('click', () => box.close());
    accept.addEventListener('click', () => box.close('accept'));
    box.addEventListener('click', e => { if (e.target === box) box.close(); });
    shared.modalOpen = (shared.modalOpen || 0) + 1;
    // Rotation and app switching can change the player's pause while this dialog holds the sim.
    state.pauseAfterConfirm = state.paused;
    if (!state.online) state.paused = true;
    audio.setPaused(true, 'confirm');
    try {
      const done = new Promise(resolve => box.addEventListener('close', resolve, { once:true }));
      box.showModal();
      cancel.focus();
      await done;
      return box.returnValue === 'accept' && !state.halted && !state.leaving;
    } finally {
      box.remove();
      dialog = null;
      shared.modalOpen--;
      state.paused = state.pauseAfterConfirm;
      state.pauseAfterConfirm = null;
      audio.setPaused(false, 'confirm');
    }
  };
}
