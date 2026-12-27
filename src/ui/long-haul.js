// Cruise controls live in the pause overlay. In flight only the illuminated return-to-1× button remains.
import { BASE_CSS, injectCSS } from './styles.js';
import { el, fmtInt, FT } from './util.js';
import { AIRCRAFT } from '../aircraft/registry.js';
import { MAPS } from '../maps/index.js';
import { CRUISE_RATES } from '../flight/long-haul-clock.js';
import { createCruise } from '../flight/long-haul.js';

const reasons = {
  free: 'Görev, eğitim veya ikmal sırasında kullanılamaz.',
  airborne: 'Hızlandırma yalnızca seyir uçuşunda kullanılabilir.',
  pilot: 'Otopilotu (O) ve otomatik gazı aç.',
  nav: 'Rota takibi sona erdi.',
  approach: 'Yaklaşmada veya rota sonunda hızlandırma kapalı.',
  descent: 'Alçalma için normal hızda uç.',
  stable: 'Yerden en az 1.200 m yüksekte düz ve dengeli uç.',
  level: 'Takımları ve flapları topla, irtifayı sabitle (ALT).',
  failure: 'Uçakta arıza var.',
  terrain: 'Öndeki arazi için güvenli yükseklik doğrulanamadı.',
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

export function mountCruise(state, recorder, metrics) {
  injectCSS('long-haul', css);
  const { hud } = state;
  const pause = hud.element.querySelector('.gkh-pause');
  const panel = el('div', 'gkl-panel');
  pause.insertBefore(panel, pause.querySelector('.gkh-plink'));
  const controls = el('div', 'gkl-controls', panel);
  el('span', '', controls, 'Seyir hızı');
  const note = el('small', '', panel);
  note.setAttribute('role', 'status');
  const status = el('small', '', panel);
  status.setAttribute('role', 'status');
  const back = el('button', 'gkl-return');
  back.hidden = true;
  back.setAttribute('aria-label', 'Normal hıza dön');
  hud.mountLayer(back);
  // Only a successful save requested by the player (including the first speed choice).
  // The recorder's periodic, visibility and unload flushes are not additional actions.
  function saveFlight() {
    const result = recorder.save();
    if (result === 'saved') metrics?.saved();
    return result;
  }
  const cruise = createCruise(state, (rate, reason) => {
    metrics?.rate(rate);
    back.hidden = rate === 1;
    back.textContent = rate + '× → 1×';
    if (state.paused) refresh(rate > 1 && !recorder.active ? saveFlight() : '');
    else if (rate === 1) hud.showMessage('Seyir 1×' + (reason ? ' · ' + reasons[reason] : ''), 3000);
  });
  back.addEventListener('click', () => cruise.stop());
  const buttons = CRUISE_RATES.map((rate) => {
    const b = el('button', 'gkh-pbtn', controls, rate + '×');
    b.addEventListener('click', () => { if (state.paused && !cruise.select(rate)) refresh(); });
    return b;
  });
  const save = el('button', 'gkh-pbtn', controls, 'Uçuşu kaydet');
  save.addEventListener('click', () => { if (state.paused) refresh(saveFlight()); });
  function refresh(result = '') {
    const reason = cruise.limit();
    buttons.forEach((b, i) => {
      const active = cruise.clock.rate === CRUISE_RATES[i];
      b.disabled = i > 0 && !!reason;
      b.classList.toggle('primary', active);
      b.setAttribute('aria-pressed', String(active));
    });
    note.textContent = reasons[reason] || (state.longHaulUsed ? 'Bu uçuşta skor kaydedilmez.' : 'Hızlandırmayı seçince otomatik kayıt açılır.');
    if (result === 'storage') status.textContent = 'Kaydedilemedi. Depolamayı ve diğer açık sekmeleri kontrol et.';
    else if (result === 'occupied') status.textContent = 'Başka bir kayıt korunuyor. Değiştirmek için ana menüye dönüp “Yeni uçuş”u seç.';
    else if (result === 'unsafe') status.textContent = 'Kayıt için harita içinde, takımlar ve flaplar kapalı, yerden en az 500 m yüksekte serbest uç.';
    else if (result === 'rollback') status.textContent = 'Son kayıt açılamadı. Önceki kayıt yüklendi.';
    else if (result === 'invalid') status.textContent = 'Kayıt açılamadı. Başlangıç noktasına dönüldü, kayıt korundu.';
    else if (recorder.active) status.textContent = 'Otomatik kayıt açık · Sekmeyi kapatabilirsin. Ana menüye dönmek kaydı siler.';
    else status.textContent = 'Aynı tarayıcıda 1× hızda devam edebilirsin. Kayıt ve hızlandırma skoru kapatır.';
  }
  return { cruise, refresh, recorder };
}

// Shown before loading the world, only with an actual save. No changes to the map / aircraft menu.
export function askToResume(root, s, recovered) {
  injectCSS('base', BASE_CSS);
  injectCSS('long-haul-resume', `
.gkl-resume { position:absolute; inset:0; display:grid; place-items:center; overflow:auto; color:var(--gk-fg);
  background:radial-gradient(ellipse at top,#19364a,#08121d 80%); font:500 14px/1.5 var(--gk-sans); }
.gkl-resume section { max-width:420px; margin:18px; padding:26px; border:1px solid var(--gk-line); border-radius:18px; background:#0a1826; }
.gkl-resume h2 { font-size:23px; line-height:1.2; margin:8px 0; }
.gkl-resume p { color:var(--gk-dim); margin:8px 0 18px; }
.gkl-resume small { font:650 12px var(--gk-mono); color:var(--gk-teal); }
.gkl-resume footer { display:flex; flex-wrap:wrap; gap:10px; }
.gkl-resume button { cursor:pointer; font:650 15px var(--gk-sans); padding:12px 18px; border-radius:12px; color:inherit;
  background:rgba(255,255,255,.07); border:1px solid var(--gk-line); }
.gkl-resume button:first-child { background:var(--gk-teal); color:#04140f; }
.gkl-resume button:hover { filter:brightness(1.15); }
`);
  return new Promise((resolve) => {
    const dialog = el('div', 'gkl-resume', root);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', 'Kayıtlı uçuş');
    const card = el('section', '', dialog);
    el('small', '', card, (recovered ? 'ÖNCEKİ KAYIT' : 'KAYITLI UÇUŞ') + ' · ' + new Date(s.t).toLocaleString('tr-TR'));
    el('h2', '', card, AIRCRAFT.find((a) => a.id === s.aircraft).name);
    el('div', '', card, [MAPS[s.map].name, fmtInt(s.y * FT) + ' ft', s.fuelUnlimited ? 'Sınırsız yakıt' : fmtInt(s.fuel) + ' kg yakıt'].join(' · '));
    el('p', '', card, 'Uçuşun duraklatılmış olarak 1× hızda açılır. Skor kaydedilmez. Yeni uçuşu seçersen bu kayıt silinir.');
    const row = el('footer', '', card);
    const choose = (resume) => { dialog.remove(); resolve(resume); };
    const resume = el('button', '', row, 'Uçuşa devam et');
    resume.addEventListener('click', () => choose(true));
    el('button', '', row, 'Yeni uçuş').addEventListener('click', () => choose(false));
    resume.focus();
  });
}
