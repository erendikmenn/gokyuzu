import { injectCSS } from '../../ui/styles.js';
import { fmtDec, fmtInt } from '../../ui/util.js';
import { loadCode } from '../../core/load-code.js';
import narrow from '../../aircraft/a320neo/spec.js';
import { chooseStrip } from './runway.js';

const CSS = `
  #trial { width: min(530px, 95vw); max-width: none; max-height: 94dvh; padding: 18px; background: #101c2e;
    color: var(--gk-fg); border-radius: 16px; border: 1px solid var(--gk-line); overflow-wrap: anywhere }
  #trial::backdrop { background: #030913d9 }
  #trial h2 { font: 750 18px var(--gk-display); letter-spacing: normal; margin: 0; color: inherit }
  #trial .pair { align-items: center }
  #trial .choices label[hidden] { display: none }
  #trial .choices select { width: auto; min-width: 12em }
  #trial small { display: block; line-height: 1.5 }
  #trial article { border-top: 1px solid var(--gk-line); margin-top: 14px; padding-top: 14px; line-height: 1.55 }
  #trial .warn { color: #ffbf7e; margin-top: 10px }
  #trial .primary { color: #1c0e06; background: linear-gradient(120deg,#ff7241,#ffae59) }
  #trial button { user-select: none; -webkit-user-select: none; touch-action: manipulation }
  #trial.active { width: 100vw; height: 100dvh; max-height: none; border: none; border-radius: 0; padding: 12px;
    display: grid; gap: 10px; grid-template-rows: auto minmax(230px, 1fr) auto }
  #trial.active h2 { font-size: clamp(14px, 2vw, 18px) }
  #trial.active .back { flex: none }
  #trial .stage { position: relative; border-radius: 12px; overflow: hidden }
  #trial canvas { inset: 0; outline: none }
  #trial .instruments { display: flex; justify-content: space-between; pointer-events: none;
    position: absolute; inset: 12px 12px auto; gap: 6px }
  #trial .tag { min-width: 92px }
  #trial .tag small { color: #c7d9ef }
  #trial .callout { bottom: 12px; left: 50%; transform: translateX(-50%); width: max-content; max-width: 96%;
    position: absolute; border-radius: 12px; padding: 10px 16px; text-align: center; pointer-events: none;
    background: #091425ed; color: var(--gk-teal); font-weight: 700; line-height: 1.5 }
  #trial .callout small { color: #e0ebfb }
  #trial .controls { display: flex; flex-wrap: wrap; gap: 6px }
  #trial .controls small { width: 100% }
  #trial .controls button { flex: auto; padding: 8px; touch-action: none }
  #trial button[aria-pressed=true] { border-color: var(--gk-teal); color: var(--gk-teal) }
  @media (max-width: 640px) {
    #trial.active { padding: 6px; gap: 6px }
    #trial .instruments { inset: 6px 6px auto; gap: 3px }
    #trial .tag { min-width: 0; padding: 5px; flex: 1 }
    #trial .tag small { font-size: 10px }
    #trial .tag b, #trial button, #trial .callout { font-size: 13px }
    #trial .controls small { display: none }
    #trial .callout { bottom: 6px; padding: 6px }
  }
`;

function description(strip) {
  const [a, b] = strip.ends;
  const source = strip.field.source === 'OurAirports' ? 'OurAirports' : 'Yerel katalog';
  return `${source} · ${a.ident}/${b.ident} · ${fmtInt(strip.length)} × ${fmtDec(strip.width)} m · Gerçek baş ${fmtDec(a.headingTrue)}° · ` +
    (strip.runwayHeight ? 'Pist' : 'Meydan') + ' kotu ' + fmtDec(strip.elevation) + ' m';
}

export async function showTrials(fields, wasm, widebody = false, arrived = false) {
  const wide = widebody ? (await loadCode(() => import('../../aircraft/a350/spec.js'))).default : null;
  let spec = narrow;
  injectCSS('world-trial', CSS);
  const dialog = document.createElement('dialog'), lifetime = new AbortController();
  dialog.id = 'trial';
  dialog.setAttribute('aria-labelledby', 'trial-title');
  dialog.innerHTML = `
    <div class="pair"><h2 id="trial-title">3B pist denemesi</h2><button class="back">Haritaya dön</button></div>
    <div class="choices">
      <label class="pair" hidden>Uçak <select aria-label="Uçak">
        <option value="a320neo">Airbus A320neo</option><option value="a350">Airbus A350-900</option>
      </select></label>
      <small class="warn">Yerel deneme · İki kayıtlı uç eşik kabul edilir. Eşik kayması, eğim ve çevre arazisi yok.
        Harita uçuşu duraklar. Son yaklaşma 1,8 km kala otopilotla başlar.</small>
      <div class="fields"></div>
      <small class="warn" role="status"></small>
    </div>`;
  const status = dialog.querySelector('[role=status]');
  const select = dialog.querySelector('select');
  select.parentElement.hidden = !wide;
  if (arrived && wide) {
    select.value = wide.id;
    dialog.querySelector('h2').textContent = fields[1].id + ' · Varış ve yaklaşma';
  }
  const choose = async (strip, final) => {
    const buttons = dialog.querySelectorAll('article button:not(:disabled)');
    for (const b of buttons) b.disabled = true;
    select.disabled = true;
    status.textContent = spec.name + ' ve pist yükleniyor…';
    try {
      const { play } = await loadCode(() => import('./runway-play.js'));
      if (dialog.open) await play(dialog, strip, final, wasm, lifetime.signal, spec);
    } catch (e) {
      if (!dialog.open) return;
      console.warn('3B pist', e);
      status.textContent = '3B pist açılamadı. WebGL ve yerel uçak dosyalarını kontrol edip yeniden deneyin.';
      select.disabled = false;
      for (const b of buttons) b.disabled = false;
    }
  };
  function listFields() {
    spec = wide && select.value === wide.id ? wide : narrow;
    status.textContent = '';
    dialog.querySelector('.fields').replaceChildren();
    fields.forEach((field, i) => {
      const { strip, reason } = chooseStrip(field, spec);
      const card = document.createElement('article');
      card.innerHTML = `<b></b><small></small><div class="grid"><button>Kalkış</button><button>Son yaklaşma</button></div>`;
      card.querySelector('b').textContent = (i ? 'Varış' : 'Kalkış') + ' · ' + field.id + (field.name ? ' · ' + field.name : '');
      const info = card.querySelector('small');
      info.textContent = reason || description(strip);
      if (reason) info.className = 'warn';
      card.querySelectorAll('button').forEach((button, mode) => {
        button.disabled = !strip;
        if (strip) button.onclick = () => choose(strip, mode === 1);
      });
      dialog.querySelector('.fields').append(card);
    });
  }
  select.onchange = listFields;
  listFields();
  dialog.querySelector('.back').onclick = () => dialog.close();
  document.body.append(dialog);
  dialog.showModal();
  if (arrived) {
    const destination = dialog.querySelector('article:last-child button:last-child');
    if (destination && !destination.disabled) destination.focus();
  }
  return new Promise(resolve => {
    dialog.onclose = () => {
      lifetime.abort();
      dialog.remove();
      resolve();
    };
  });
}
