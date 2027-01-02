// What the online lobby and the panel in flight both say.
import { $t } from '../i18n/index.js';
import { el } from '../ui/util.js';
import { AIRCRAFT } from '../aircraft/registry.js';
import { injectCSS } from '../ui/styles.js';
import { MAX_PLAYERS, MODES } from './protocol.js';
import { roomsAt } from './where.js';

const CSS = `
.gkol{position:fixed;width:min(560px,94vw);max-height:94dvh;margin:auto;padding:0;overflow:auto;overscroll-behavior:contain;color:#f3f7fb;background:#0b1420;border:1px solid #526177;border-radius:20px;box-shadow:0 24px 90px #000b;font:500 15px/1.4 var(--gk-sans);color-scheme:dark}
.gkol::backdrop{background:rgba(3,9,18,.78)}
.gkol *{box-sizing:border-box}
.gkol button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;touch-action:manipulation}
.gkol button:focus-visible,.gkol input:focus-visible{outline:3px solid #fff;outline-offset:2px}
.gkol header{padding:20px 24px 16px;background:linear-gradient(118deg,#233e58,#132437 58%,#1f2e3a);border-bottom:1px solid #334356}
.gkol header small,.gkol legend{display:block;color:#71eddf;font:700 11px/1.2 var(--gk-mono);letter-spacing:1.4px}
.gkol h2{font-size:34px;letter-spacing:-1px;line-height:1.05;margin:6px 0 6px;font-weight:850}
.gkol p{margin:0;overflow-wrap:anywhere;font-size:14px;color:#cfdde9}
.gkol .gkol-x{position:absolute;top:12px;right:14px;background:#0c1826b8;border-radius:50%;font-size:22px;width:44px;height:44px;line-height:1}
.gkol form{padding:18px 24px 22px;display:grid;gap:15px}
.gkol fieldset{border:0;margin:0;padding:0;min-width:0}
.gkol legend{color:#acbed3;padding:0;margin:0 0 7px}
.gkol select{width:100%;min-width:0;max-width:100%;font:650 15px var(--gk-sans);border:1px solid #35465b;background:#142232;color:inherit;border-radius:10px;padding:11px 9px}
.gkol select:focus-visible{outline:2px solid #89e5d4}
.gkol .gkol-location{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:9px}
.gkol .gkol-location p{align-self:center;color:#89e5d4}
.gkol .gkol-location p:empty{display:none}
.gkol .gkol-plan{background:#15323b;color:#89e5d4;border-radius:9px;border:1px solid #3b716f;min-height:40px;font-size:14px}
@media(max-width:520px){.gkol .gkol-location{grid-template-columns:1fr}}
.gkol input{width:100%;font:650 17px var(--gk-sans);color:inherit;background:#142232;border:1px solid #2d4054;border-radius:10px;padding:11px 12px}
.gkol .gkol-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px}.gkol [hidden]{display:none}.gkol .gkol-me{display:flex;gap:18px;flex-wrap:wrap}.gkol .gkol-link{min-height:44px;color:#9fe9df;text-decoration:underline;font-size:14px;padding:0}.gkol .gkol-link[aria-disabled=true]{color:#8b9bab;text-decoration:none;cursor:default}.gkol summary{cursor:pointer;min-height:44px;line-height:44px;color:#9fe9df;font-size:14px}
.gkol .gkol-check{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer}.gkol .gkol-check input{width:22px;height:22px;flex:none;accent-color:#ff9568}
.gkol-modes{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.gkol-jets{display:grid;grid-template-columns:repeat(auto-fill,minmax(94px,1fr));gap:8px}
.gkol-tabs button,.gkol-modes button,.gkol-jets button{min-height:44px;border:1px solid #2d4054;background:#142232;border-radius:10px;font-weight:680;padding:10px 4px;overflow:hidden}
.gkol-jets button{padding:0 0 6px;font-size:13px;display:flex;flex-direction:column;align-items:center;gap:5px}
.gkol-jets img{display:block;width:100%;aspect-ratio:2.2;object-fit:cover}
.gkol button[aria-pressed=true]{color:#ffbe99;border-color:#ff9568;background:#38251f}
.gkol .gkol-say{margin-top:8px}.gkol header .gkol-home{margin-top:6px;color:#ffd2b3}
.gkol .gkol-foot{position:sticky;bottom:0;margin:0 -24px -22px;padding:10px 24px 16px;background:#0b1420;display:grid;gap:8px}
.gkol .gkol-bad{color:#ffb1a8;font-weight:650}.gkol .gkol-bad:empty{display:none}.gkol .gkol-bad.gkol-good{color:#9fe9df}
.gkol .gkol-fire{margin-top:3px;color:#ffd2b3}
.gkol .gkol-go{border-radius:12px;background:linear-gradient(105deg,#ff7143,#ffae57);color:#111924;padding:13px 18px;font-size:18px;font-weight:800}
.gkol .gkol-go:disabled{background:#4a5564;color:#cfdde9;cursor:default}
@media(max-height:560px){.gkol{width:min(820px,96vw)}.gkol header{padding:11px 18px}.gkol h2{font-size:24px;margin:2px 0}.gkol form{padding:11px 18px 14px;gap:10px;grid-template-columns:1fr 1fr}.gkol .gkol-foot{margin:0 -18px -14px;padding:8px 18px 10px;display:flex;flex-wrap:wrap}.gkol .gkol-bad{flex:1 0 100%}.gkol .gkol-go{flex:1}.gkol-wide{grid-column:1/-1}}
`;
/** The window of the lobby and of the door: run(setUp, dialog) shows it until finish(result). Its keys are not the game's. */
export function lobbyDialog() {
  injectCSS('online-lobby', CSS);
  const dialog = el('dialog', 'gkol'), head = el('header', '', dialog);
  dialog.setAttribute('aria-labelledby', 'gkol-title');
  el('small', '', head, $t`ONLINE · EN ÇOK ${MAX_PLAYERS} KİŞİ`);
  const close = el('button', 'gkol-x', head, '×'); close.type = 'button'; close.setAttribute('aria-label', $t('Kapat'));
  const form = el('form', '', dialog); form.noValidate = true;
  const run = (setUp) => new Promise((done) => {
    let over = false;
    // (a key pressed while nothing has the focus, after a click on the text or past the last button: not the game's, whose Tab leaves for the menu)
    const beside = (e) => { if (!dialog.contains(e.target) && !e.target?.closest?.('.gkwp')) e.stopImmediatePropagation(); };
    const finish = (r) => { if (over) return; over = true; removeEventListener('keydown', beside, true); dialog.close(); dialog.remove(); done(r); };
    dialog.addEventListener('keydown', (e) => e.stopPropagation()); addEventListener('keydown', beside, true);      // (a key let go is the game's too: one held when this opened must not stick)
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    document.body.append(dialog); dialog.showModal();
    setUp(finish, () => over);
  });
  return { dialog, head, form, close, run };
}

/** F-16C, A320neo, KAAN. */
export const shortName = (id) => (AIRCRAFT.find((a) => a.id === id)?.name || id).replace(/^(Airbus|Boeing|TUSAŞ) /, '').replace(/ (Fighting Falcon|Raptor|Black Hawk|Lightning II|2020 Terminator|2000)$/, '');

const MODE = 'gokyuzu.online.mode';
/** The way of flying chosen last, also in flight: the next room starts with it. */
export const lastMode = () => { try { const m = localStorage.getItem(MODE); return MODES.includes(m) ? m : 'unarmed'; } catch { return 'unarmed'; } };
export const keepMode = (m) => { try { localStorage.setItem(MODE, m); } catch { /* asked again next time */ } };

/** Show the opt-in rule before joining and when switching modes. */
export const fireRules = () => $t('Yalnız Silahlı moddaki savaş uçakları ve savaş botları çatışır. Takım arkadaşların korunur.');
/** Where the invitation works: a friend in another house cannot open it, and only this side can say so. */
export const homeOnly = () => $t('Davet linki yalnız aynı ev ağında (aynı Wi-Fi’de) çalışır, internetten çalışmaz.');
export const MODE_TEXT = {
  unarmed: { short: () => $t('Silahsız'), long: () => $t('Silahsız uçuyorsun.') },
  armed: { short: () => $t('Silahlı'), long: () => $t('F-16, F-22, F-35, F-4 ve KAAN ile havadayken 1 ile top, Backspace ile füze, Boşluk ile flare kullan. Ateş etmek için oda panelini kapat.') },
  ghost: { short: () => $t('Hayalet'), long: () => $t('Haritada görünmezsin. Yakınındakiler uçağını ve ismini görür.') },
};
/** The two teams of a room that has them. */
export const TEAM_TEXT = {
  blue: { letter: () => $t('M'), short: () => $t('Mavi'), long: () => $t('Mavi takım'), bot: () => $t('Maviye bot ekle'), move: () => $t('Maviye al') },
  red: { letter: () => $t('K'), short: () => $t('Kırmızı'), long: () => $t('Kırmızı takım'), bot: () => $t('Kırmızıya bot ekle'), move: () => $t('Kırmızıya al') },
};
export function modeButtons(parent, className, pick) {
  const group = el('div', className, parent); group.setAttribute('role', 'group'); group.setAttribute('aria-label', $t('Uçuş türü'));
  const buttons = MODES.map((mode) => { const b = el('button', '', group, MODE_TEXT[mode].short()); b.type = 'button'; b.dataset.mode = mode; b.onclick = () => pick(mode); return b; });
  return { group, buttons, show(mode) { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); } };
}
export function whyText(why) {
  switch (why) {
    case 'version': return $t('Oyunun bu sürümü odayla uyuşmuyor. Sayfayı yenile.');
    case 'gone': return $t('Bu oda artık yok.');
    case 'full': return $t('Oda dolu: en çok 8 kişi uçabilir.');
    case 'busy': return $t('Şu an oda açılamıyor: çok sayıda oda açık. Birkaç dakika sonra yeniden dene.');
    case 'elsewhere': return $t('Başka bir sekmeden veya cihazdan uçmaya başladın.');
    case 'pass': return $t('Oda şifreli. Doğru şifreyi yaz.');
    case 'sent-away': return $t('Odayı açan kişi seni odadan çıkardı.');
    case 'idle': return $t('Uzun süredir kıpırdamadığın için odadan çıkarıldın.');
    case 'member': return $t('Girişinin süresi doldu. Yeniden giriş yap.');
    case 'not-deleted': return $t('Oturumun kapanmış. Üyeliğin hâlâ duruyorsa yeniden giriş yapıp silebilirsin.');
    case 'mail': return $t('Bu e-posta adresine kod gönderilemedi. Adresi denetle, doğruysa biraz sonra yeniden dene.');
    case 'unknown': return $t('Bu adresle üyelik yok. Kayıt ol.');
    case 'taken': return $t('Bu adresle bir üyelik var. Giriş yap.');
    case 'code': return $t('Kod yanlış. E-postandaki kodu yeniden yaz.');
    case 'old-code': return $t('Kodun süresi doldu. Yeni kod iste.');
    case 'slow': return $t('Çok fazla deneme oldu. Biraz sonra yeniden dene.');
    case 'today': return $t('Bu adrese bugün gönderilebilecek giriş kodlarının hepsi istendi. Yarın yeniden dene.');
    case 'ours': return $t('Üyelik sistemi şu an çalışmıyor. Sorun bağlantında değil. Biraz sonra yeniden dene.');
    case 'closed': return $t('Şu an yeni üye alınamıyor. Daha sonra yeniden dene. Üyeysen giriş yapabilirsin.');
    case 'unfinished': return $t('Üyeliğin henüz tamamlanmadı ve şu an yeni kod gönderilemiyor. Daha sonra yeniden dene.');
    case 'outside': return $t('Bu odaya yalnız aynı ev ağından girilir. Aynı Wi-Fi’ye bağlan, VPN açıksa kapat.');
    case 'lost': case 'silent': return roomsAt() ? $t('Oda sunucusuna ulaşılamıyor. İnternet bağlantını denetle, biraz sonra yeniden dene.') : $t('Oda sunucusuna ulaşılamıyor. Aynı Wi-Fi’de olduğundan emin ol, VPN açıksa kapat.');
    default: return why && why.startsWith('name') ? $t('Bu ismi kullanamazsın. En çok 16 harf, rakam, boşluk, _ veya -. Link, telefon numarası ve kaba söz olmaz.') : $t('Odaya girilemedi.');
  }
}
/** What is kept of a member, for the sign-up window. */
export const memberText = () => [
  $t('Üyelik için e-posta adresin, ismin ve kayıt tarihin Amazon Web Services’in Frankfurt’taki sunucularında saklanır. E-postan yalnız giriş kodu göndermek için kullanılır, odadakiler onu görmez. Kaç giriş kodu istendiği, e-posta adresinden üretilen bir özetle birlikte birkaç gün tutulur, üyeliğini silsen de. Başkası senin adresine durmadan kod isteyip girişini engellerse ve kod sınırını yükseltirsek bu özet 90 güne kadar kalır.'),
  $t('Online uçarken bağlantını iyileştirmek için ismin, üye numaran, uçağın, uçuş türün, haritan, yaklaşık şehrin, internet sağlayıcın, tarayıcın ve cihaz türün, hangi odada ne zaman uçtuğun, kare hızın, gecikmen ve bağlantı kopmaların kaydedilir. E-postan ve IP adresin bu kayıtlara yazılmaz. Kayıtlar en geç 35 gün içinde silinir.'),
  $t('Üyeliğini oda penceresindeki “Üyeliği sil” ile istediğin an silebilirsin: e-postan ve ismin üyelikten hemen silinir, bağlantı kayıtlarındaki ismin en geç 35 gün içinde.'),
  $t('Her üyelik işleminde (kayıt, giriş, girişin kendiliğinden yenilenmesi, isim değiştirme, çıkış ve silme) Amazon, IP adresini, tarayıcını ve üye numaranı kendi güvenlik kaydında 90 gün tutar. Üyeliğini silsen de bu kayıt süresi dolana kadar kalır.'),
  $t('Sana gönderilen bir kod geri dönerse ya da istenmeyen posta diye bildirilirse Amazon, e-posta adresini engelleme listesine alır ve bu adrese bir daha giriş kodu gönderilmez. Üyeliğini silsen de adresin bu listeden kendiliğinden silinmez. Oyun da geri dönen kodları saymak için adresinin kendisini değil, ondan üretilen bir özeti yaklaşık bir hafta tutar.'),
];
/** Copies, also where the page has no clipboard of its own (plain http on the home network). */
export async function copyText(text, near) {
  try { await navigator.clipboard.writeText(text); near.querySelector('.gko-link')?.remove(); return true; } catch { /* the old way */ }
  const t = el('textarea', '', near); t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;opacity:0';
  t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { /* shown instead */ }
  t.remove();
  near.querySelector('.gko-link')?.remove();
  if (!ok) { const f = el('input', 'gko-link', near); f.value = text; f.readOnly = true; f.setAttribute('aria-label', $t('Davet linki')); f.select(); }
  return ok;
}
