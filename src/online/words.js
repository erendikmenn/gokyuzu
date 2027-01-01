// What the online lobby and the panel in flight both say.
import { $t } from '../i18n/index.js';
import { el } from '../ui/util.js';
import { AIRCRAFT } from '../aircraft/registry.js';
import { MODES } from './protocol.js';

/** F-16C, A320neo, KAAN. */
export const shortName = (id) => (AIRCRAFT.find((a) => a.id === id)?.name || id).replace(/^(Airbus|Boeing|TUSAŞ) /, '').replace(/ (Fighting Falcon|Raptor|Black Hawk|Lightning II|2020 Terminator|2000)$/, '');

const MODE = 'gokyuzu.online.mode';
/** The way of flying chosen last, also in flight: the next room starts with it. */
export const lastMode = () => { try { const m = localStorage.getItem(MODE); return MODES.includes(m) ? m : 'unarmed'; } catch { return 'unarmed'; } };
export const keepMode = (m) => { try { localStorage.setItem(MODE, m); } catch { /* asked again next time */ } };

/** Said to everybody, whatever they choose: nothing is fired yet. */
export const noFire = () => $t('Bu sürümde kimse ateş edemez, kimse vurulamaz.');
/** Where the invitation works: a friend in another house cannot open it, and only this side can say so. */
export const homeOnly = () => $t('Davet linki yalnız aynı ev ağında (aynı Wi-Fi’de) çalışır, internetten çalışmaz.');
export const MODE_TEXT = {
  unarmed: { short: () => $t('Silahsız'), long: () => $t('Silahsız uçuyorsun.') },
  armed: { short: () => $t('Silahlı'), long: () => $t('F-16, F-22, F-35, F-4 ve KAAN’da menüden mühimmat seçebilirsin. Diğer pilotlar kanat altındaki yükleri görebilir.') },
  ghost: { short: () => $t('Hayalet'), long: () => $t('Haritada görünmezsin. Yakınındakiler uçağını ve ismini görür.') },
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
    case 'busy': return $t('Şu an yeni oda açılamıyor: çok sayıda oda açık. Birkaç dakika sonra yeniden dene.');
    case 'elsewhere': return $t('Bu odaya başka bir sekmeden girdin.');
    case 'outside': return $t('Bu odaya yalnız aynı ev ağından girilir. Aynı Wi-Fi’ye bağlan, VPN açıksa kapat.');
    case 'lost': case 'silent': return $t('Oda sunucusuna ulaşılamıyor. Aynı Wi-Fi’de olduğundan emin ol, VPN açıksa kapat.');
    default: return why && why.startsWith('name') ? $t('Bu ismi kullanamazsın. En çok 16 harf, rakam, boşluk, _ veya -. Link, telefon numarası ve kaba söz olmaz.') : $t('Odaya girilemedi.');
  }
}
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
