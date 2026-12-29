// Both external and cockpit views open the same speed controls. One click always cancels a pending or active rate.
import { BASE_CSS, injectCSS } from './styles.js';
import { el, fmtInt, FT } from './util.js';
import { AIRCRAFT } from '../aircraft/registry.js';
import { MAPS } from '../maps/index.js';
import { CRUISE_RATES } from '../flight/long-haul-clock.js';
import { canArm, createCruise } from '../flight/long-haul.js';

const reasons = {
  free: 'Görev, eğitim veya ikmal sırasında kullanılamaz.',
  airborne: 'Hızlandırma yalnızca seyir uçuşunda kullanılabilir.',
  pilot: 'Otopilot ve otomatik gaz gerekli. O ile açabilirsin.',
  climb: 'Şimdi hız seçebilirsin. Uçak seyir irtifasına ulaşınca hızlanacak.',
  capture: 'Hızı seçebilirsin. İrtifa sabitlenince hızlanacak.',
  height: 'Yerden en az 1.200 m yüksekliğe çık.',
  warning: 'Uçuş uyarısı etkin. Hızı, yakıtı ve araziyi kontrol et.',
  nav: 'Rota takibi sona erdi.',
  approach: 'Yaklaşmada veya rota sonunda hızlandırma kapalı.',
  descent: 'Alçalma için normal hızda uç.',
  stable: 'Kanatları düzleştir ve irtifanın sabitlenmesini bekle.',
  level: 'Takımları, flapları ve hava frenini topla. İrtifayı sabitle (ALT).',
  failure: 'Uçakta arıza var.',
  terrain: 'Öndeki arazi için güvenli yükseklik doğrulanamadı.',
  loading: 'Arazi yükleniyor. En fazla 8 sn beklenir.',
  manual: 'Kumanda sende.',
  clock: 'Zamanlama kesildi.',
  overload: 'Simülasyon yetişemedi.',
  hidden: 'Sekme arka plana geçti.',
};
const css = `
.gkh-pause:has(.gkl-panel) { overflow-y: auto; justify-content: safe center; }
.gkl-panel { display:flex; flex-direction:column; align-items:center; gap:7px; max-width:94%; }
.gkl-controls { display:flex; align-items:center; justify-content:center; flex-wrap:wrap; gap:6px; }
/* The horizon can sit directly behind the small status and save instructions. */
.gkl-controls span, .gkl-panel small { color:#fff; text-shadow:0 1px 2px #040b15, 0 0 4px rgba(4,11,21,.7); }
.gkl-controls span { font:650 13px var(--gk-sans); margin-right:6px; }
.gkl-controls .gkh-pbtn { min-height:36px; padding:7px 12px; border-radius:9px; font-size:14px; }
/* A crossfade can leave the old rate lit after the status has changed. */
.gkl-controls [aria-pressed] { transition-property:transform; }
.gkl-controls [aria-pressed=true]:not(.primary) { color:#ffce87; border:1px dashed currentColor; background:#302413cc; }
.gkl-controls .gkh-pbtn[hidden] { display:none; }
.gkl-controls button:disabled { opacity:.42; cursor:default; transform:none; }
.gkl-panel small { font:500 12px var(--gk-sans); text-align:center; }
.gkl-spoken { position:absolute; width:1px; height:1px; clip-path:inset(50%); overflow:hidden; white-space:nowrap; pointer-events:none; }
.gkl-return { position:absolute; bottom:calc(16px + var(--gk-bottom, 0px)); left:50%; transform:translateX(-50%);
  width:max-content; max-width:94%; box-sizing:border-box;
  font:700 14px var(--gk-mono); color:var(--gk-teal); background:rgba(4,15,24,.9); border:1px solid currentColor;
  padding:8px 16px; border-radius:12px; cursor:pointer; pointer-events:auto; }
html.gk-touch .gkl-return { left:var(--gkx-mid-x,50%); max-width:var(--gkx-mid-w,94%); }
.gkh:has(.gkl-return:not([hidden])) { --gkl-room:52px; }
@media (min-width:531px) and (max-height:400px) {
  .gkh:not(.gkh-touch):has(.gkl-return:not([hidden])) { --gkl-room:36px; }
  html:not(.gk-touch) .gkh .gkl-return { bottom:calc(6px + var(--gk-bottom,0px)); padding-block:5px; }
}
@media (max-width:820px) {
  .gkh-pause:has(.gkl-panel) .gkh-pt { font-size:clamp(23px,6vw,32px); }
  .gkh-pause:has(.gkl-panel) .gkh-pbtns { max-width:96%; flex-wrap:wrap; justify-content:center; gap:6px; }
  .gkh-pause:has(.gkl-panel) .gkh-pbtns button { padding:8px 10px; font-size:13px; gap:5px; }
  /* Centre the rate in the gap between the map and the wider systems panel. */
  html:not(.gk-touch) .gkh:has(.gkh-layer:not(.gkh-off) > .gkh-sys) .gkl-return {
    left:calc(50% - 45px * var(--ps)); max-width:calc(100% - 574px * var(--ps)); padding-inline:6px; font-size:12px; }
}
@media (max-width:530px) {
  .gkh-pause:has(.gkl-panel) .gkh-pinfo { grid-template-columns:repeat(2,auto); gap:6px 16px; }
  html:not(.gk-touch) .gkh:has(.gkh-layer:not(.gkh-off) > .gkh-sys) .gkl-return {
    left:50%; max-width:94%; bottom:calc(242px * var(--ps)); }
}
/* Keep the measured sample in the full layout. The rate control always
   retains its current multiplier, action, keyboard and spoken status. */
@media (max-width:605px) {
  .gkl-return.gkl-active { min-height:44px; }
  .gkl-return.gkl-steady { min-width:126px; white-space:nowrap; }
}
@media (max-width:369px) and (max-height:670px) {
  html:not(.gk-touch) .gkh.gkh-compact:has(.gkh-layer:not(.gkh-off) > .gkh-sys) .gkl-return:is(.gkl-steady,.gkl-waiting) {
    bottom:106px; }
}
@media (min-width:462px) and (max-width:605px) and (max-height:439px) {
  html:not(.gk-touch) .gkh.gkh-compact:has(.gkh-layer:not(.gkh-off) > .gkh-sys) .gkl-return:is(.gkl-steady,.gkl-waiting) {
    left:calc(50% - 50px); max-width:min(166px,100% - 332px); bottom:calc(12px + var(--gk-bottom,0px)); }
}
@media (max-height: 530px) { .gkh .gkh-pause:has(.gkl-panel) { gap:7px; } .gkl-panel { gap:4px; } }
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
  // Speak rate changes once, never the continuously sampled effective speed.
  const spoken = el('span', 'gkl-spoken');
  spoken.setAttribute('role', 'status');
  spoken.setAttribute('aria-live', 'polite');
  hud.mountLayer(spoken);
  let notice = '';
  function rateNotice(text, ms) {
    notice = text;
    spoken.textContent = text;
    hud.showMessage(text, ms);
  }
  function confirmRate(rate, ms) {
    const text = 'Seyir ' + rate + '×';
    if (window.innerWidth > 605) return rateNotice(text, ms);
    // The compact return button already displays this rate. Leave the assist
    // chip and any unrelated warning visible, including after terrain recovery.
    if (notice) hud.dismissMessage?.(notice);
    notice = '';
    spoken.textContent = text;
  }
  // Only a successful save requested by the player (including the first speed choice).
  // The recorder's periodic, visibility and unload flushes are not additional actions.
  function saveFlight() {
    const result = recorder.save();
    if (result === 'saved') metrics?.saved();
    return result;
  }
  let lastReason = '', nextUpdate = 0, announce = false, terrainReady = false;
  const cruise = createCruise(state, (rate, reason) => {
    metrics?.rate(rate);
    terrainReady = false;
    nextUpdate = 0;
    announce = state.paused && (rate > 1 || !!cruise.armed);
    if (state.paused) refresh((rate > 1 || cruise.armed) && !recorder.active ? saveFlight() : '');
    else if (reason === 'resuming') return; // the persistent cancel button shows each intermediate rate
    else if (rate === 1 && !reason) {
      // The return control already confirms 1×. A second toast covers
      // the assist control on short screens, even after a quick cancel.
      hud.dismissMessage?.(notice);
      notice = '';
      spoken.textContent = 'Seyir 1×';
    } else if (rate === 1 && reason === 'loading' && window.innerWidth <= 605) {
      rateNotice('1× · Arazi yükleniyor · En fazla 8 sn', 4000);
    } else if (rate === 1) rateNotice('Seyir 1× · ' + reasons[reason], 4000);
    else confirmRate(rate, 2200);
  });
  back.addEventListener('click', () => {
    if (state.cruise) cruise.stop();
    else if (!state.paused) state.input.trigger('pause');
  });
  // Status reads only the published view. Terrain and control checks are polled
  // while paused so finishing a terrain download or pressing O unlocks the buttons.
  function update(now) {
    if (now < nextUpdate) return;
    nextUpdate = now + 200;
    const f = state.view;
    const offered = f.autopilot.on || (state.def.spec.category === 'airliner' && f.agl >= 500);
    back.hidden = state.paused || state.helpVisible || state.navMap?.isOpen ||
      (!state.cruise && (hud.mode === 'off' || !offered || f.onGround || f.crashed || f.ditched));
    if (state.paused && cruise.limit() !== lastReason) refresh();
    if (back.hidden) return;
    const { armed, clock } = cruise;
    if (announce) {
      announce = false;
      if (armed) rateNotice('Seyir irtifasında ' + armed + '× başlayacak.', 2000);
      else confirmRate(clock.rate, 2000);
    }
    const actual = clock.effectiveRate;
    const measured = actual && window.innerWidth > 605 ? ' · Ölçülen ' + actual.toFixed(1).replace('.', ',') + '×' : '';
    const target = cruise.waitingRate;
    if (target && clock.rate === 1 && terrainReady !== !!cruise.resumingIn) {
      terrainReady = !!cruise.resumingIn;
      // Replace the loading toast as soon as the countdown starts, even if a second gap interrupts it.
      rateNotice(terrainReady ? 'Arazi hazır · ' + target + '× hızına dönülecek.' : 'Arazi yeniden yükleniyor.', 1500);
    }
    const waiting = clock.rate > 1 ? 'Hızlanıyor' : cruise.resumingIn ? cruise.resumingIn + ' sn sonra başlar' : 'Arazi yükleniyor';
    const label = target ? clock.rate + '× → ' + target + '× · ' + waiting + ' · İptal'
      : armed ? 'Etkin 1× · Bekleyen ' + armed + '× · İptal'
      : clock.rate > 1 ? clock.rate + '×' + measured + ' · 1×’e dön' : 'Hız · 1×';
    if (back.textContent !== label) {
      back.classList.toggle('gkl-waiting', !!target);
      back.classList.toggle('gkl-active', !!target || !!armed || clock.rate > 1);
      back.classList.toggle('gkl-steady', !target && !armed && clock.rate > 1);
      back.textContent = label;
      back.setAttribute('aria-label', target || armed ? label : clock.rate > 1 ? 'Normal hıza dön' : 'Seyir hızını seç');
    }
  }
  const buttons = CRUISE_RATES.map((rate) => {
    const b = el('button', 'gkh-pbtn', controls, rate + '×');
    b.addEventListener('click', () => { if (state.paused && !cruise.select(rate)) refresh(); });
    return b;
  });
  const engage = el('button', 'gkh-pbtn', controls, 'Otopilotu aç');
  engage.hidden = true;
  engage.addEventListener('click', () => {
    if (!state.paused || state.view.autopilot.on || cruise.limit() !== 'pilot') return;
    state.input.trigger('autopilot');
    refresh();
  });
  const save = el('button', 'gkh-pbtn', controls, 'Uçuşu kaydet');
  save.addEventListener('click', () => { if (state.paused) refresh(saveFlight()); });
  function refresh(result = '') {
    const reason = lastReason = cruise.limit();
    engage.hidden = reason !== 'pilot' || state.view.autopilot.on;
    buttons.forEach((b, i) => {
      const active = cruise.clock.rate === CRUISE_RATES[i];
      const selected = cruise.armed ? cruise.armed === CRUISE_RATES[i] : active;
      b.disabled = i > 0 && !!reason && !canArm(reason);
      b.classList.toggle('primary', active);
      b.setAttribute('aria-current', String(active));
      b.setAttribute('aria-pressed', String(selected));
    });
    note.textContent = cruise.armed ? 'Etkin 1× · Bekleyen ' + cruise.armed + '× · İrtifa sabitlenince başlar.'
      : cruise.clock.rate > 1 ? 'Devam edince hızın ' + cruise.clock.rate + '× olacak.'
      : reasons[reason] || (state.longHaulUsed ? 'Bu uçuşta skor kaydedilmez.' : 'Hızlandırmayı seçince otomatik kayıt açılır.');
    if (result === 'storage') status.textContent = 'Kaydedilemedi. Depolamayı ve diğer açık sekmeleri kontrol et.';
    else if (result === 'occupied') status.textContent = 'Başka bir kayıt korunuyor. Değiştirmek için ana menüye dönüp “Yeni uçuş”u seç.';
    else if (result === 'unsafe') status.textContent = 'Kayıt için harita içinde, takımlar ve flaplar kapalı, yerden en az 500 m yüksekte serbest uç.';
    else if (result === 'rollback') status.textContent = 'Son kayıt açılamadı. Önceki kayıt yüklendi.';
    else if (result === 'invalid') status.textContent = 'Kayıt açılamadı. Başlangıç noktasına dönüldü, kayıt korundu.';
    else if (recorder.active) status.textContent = 'Otomatik kayıt açık · Sekmeyi kapatabilirsin. Ana menüye dönmek kaydı siler.';
    else status.textContent = 'Kayıtlar aynı tarayıcıda 1× hızda açılır. Kayıt ve hızlandırma skoru kapatır.';
  }
  return { cruise, refresh, recorder, update };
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
