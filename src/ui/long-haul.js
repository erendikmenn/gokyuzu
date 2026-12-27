// Cruise controls live in the pause overlay. In flight only the illuminated return-to-1× button remains.
import { injectCSS } from './styles.js';
import { el } from './util.js';
import { CRUISE_RATES } from '../flight/long-haul-clock.js';
import { createCruise } from '../flight/long-haul.js';

const reasons = {
  free: 'Görev, eğitim veya ikmal sırasında kullanılamaz.',
  airborne: 'Hızlandırma yalnızca seyir uçuşunda kullanılabilir.',
  pilot: 'Otopilotu (O) ve otomatik gazı aç.',
  stable: 'Yerden en az 1.200 m yüksekte düz ve dengeli uç.',
  level: 'Takımları ve flapları topla, irtifayı sabitle (ALT).',
  failure: 'Uçakta arıza var.',
  terrain: 'Arazi yükleniyor veya yükseliyor.',
  manual: 'Kumanda sende.',
  clock: 'Zamanlama kesildi.',
  overload: 'Simülasyon yetişemedi.',
  hidden: 'Sekme arka plana geçti.',
};
const css = `
.gkh-pause:has(.gkl-panel) { overflow-y: auto; justify-content: safe center; }
.gkl-panel { display:flex; flex-direction:column; align-items:center; gap:7px; max-width:94%; }
.gkl-controls { display:flex; align-items:center; justify-content:center; flex-wrap:wrap; gap:6px; }
.gkl-controls span { color:var(--gk-dim); font:650 13px var(--gk-sans); margin-right:6px; }
.gkl-controls .gkh-pbtn { min-height:36px; padding:7px 12px; border-radius:9px; font-size:14px; }
.gkl-controls button:disabled { opacity:.42; cursor:default; transform:none; }
.gkl-panel small { color:var(--gk-dim); font:500 12px var(--gk-sans); text-align:center; }
.gkl-return { position:absolute; bottom:calc(16px + var(--gk-bottom, 0px)); left:50%; transform:translateX(-50%);
  font:700 14px var(--gk-mono); color:var(--gk-teal); background:rgba(4,15,24,.9); border:1px solid currentColor;
  padding:8px 16px; border-radius:12px; cursor:pointer; pointer-events:auto; }
@media (max-height: 530px) { .gkh-pause:has(.gkl-panel) { gap:7px; } .gkl-panel { gap:4px; } }
`;

export function mountCruise(state) {
  injectCSS('long-haul', css);
  const { hud } = state;
  const pause = hud.element.querySelector('.gkh-pause');
  const panel = el('div', 'gkl-panel');
  pause.insertBefore(panel, pause.querySelector('.gkh-plink'));
  const controls = el('div', 'gkl-controls', panel);
  el('span', '', controls, 'Seyir hızı');
  const note = el('small', '', panel);
  note.setAttribute('role', 'status');
  const back = el('button', 'gkl-return');
  back.hidden = true;
  back.setAttribute('aria-label', 'Normal hıza dön');
  hud.mountLayer(back);
  const cruise = createCruise(state, (rate, reason) => {
    back.hidden = rate === 1;
    back.textContent = rate + '× → 1×';
    if (state.paused) refresh();
    else if (rate === 1) hud.showMessage('Seyir 1×' + (reason ? ' · ' + reasons[reason] : ''), 3000);
  });
  back.addEventListener('click', () => cruise.stop());
  const buttons = CRUISE_RATES.map((rate) => {
    const b = el('button', 'gkh-pbtn', controls, rate + '×');
    b.addEventListener('click', () => { if (state.paused && !cruise.select(rate)) refresh(); });
    return b;
  });
  function refresh() {
    const reason = cruise.limit();
    buttons.forEach((b, i) => {
      const active = cruise.clock.rate === CRUISE_RATES[i];
      b.disabled = i > 0 && !!reason;
      b.classList.toggle('primary', active);
      b.setAttribute('aria-pressed', String(active));
    });
    note.textContent = reasons[reason] || (state.longHaulUsed ? 'Bu uçuşta skor kaydedilmez.' : 'Hızlandırmayı açarsan bu uçuşta skor kaydedilmez.');
  }
  return { cruise, refresh };
}
