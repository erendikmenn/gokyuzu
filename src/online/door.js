// Who flies on the internet's rooms: members (member.js). Asks for an e-mail address and the code sent to it, before the room's own window.
//
//   await door(why, shown)   why: said at the start ('member': the session has ended); shown(): called just before a window opens (asking the members' side may take seconds), false: none any more
//     → { members } signed in | { members: null } where nobody has to be a member (the home network) | null (closed)
import { NAME_MAX, cleanName } from '../net/names.js';
import { el } from '../ui/util.js';
import { $t } from '../i18n/index.js';
import { createMembers } from './member.js';
import { membersAt, onlineReady, roomsAt } from './where.js';
import { lobbyDialog, memberText, whyText } from './words.js';

let members = null;
/** The members of this page's rooms; null where there are none to sign in to. Throws { why: 'silent' } when the rooms do not answer. */
export async function theMembers() {
  if (!roomsAt()) return null;
  if (!membersAt() && !await onlineReady()) throw Object.assign(new Error('online: silent'), { why: 'silent' });
  const at = membersAt();
  return at && (members ||= createMembers(at));
}

export async function door(why, shown = () => true) {
  let m, trouble = '';
  try { m = await theMembers(); } catch (e) { trouble = whyText(e.why); }
  if (m === null) return { members: null };
  if (m && m.now) { try { if (await m.session()) return { members: m }; why = 'member'; } catch { return { members: m }; } }   // (no line to the members' side: the room server says so at the button)
  return shown() ? ask(m, trouble, why) : null;
}

function ask(m, trouble, why) {
  const { dialog, head, form, close, run } = lobbyDialog();
  const title = el('h2', '', head), intro = el('p', '', head); title.id = 'gkol-title';
  const tabs = el('div', 'gkol-tabs gkol-wide', form); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', $t('Üyelik'));
  const tab = (text, go) => { const b = el('button', '', tabs, text); b.type = 'button'; b.onclick = () => { if (busy) return; step = go; draw(); };      // (an answer is on its way: pressed again, a second code would make the first one wrong)
    return b; };
  const tabNew = tab($t('Kayıt ol'), 'new'), tabIn = tab($t('Giriş yap'), 'in');
  const field = (text, o) => { const f = el('fieldset', 'gkol-wide', form); el('legend', '', f, text); const i = el('input', '', f); i.setAttribute('aria-label', text); Object.assign(i, o); return { f, i }; };
  const mail = field($t('E-POSTAN'), { type: 'email', name: 'email', autocomplete: 'email', maxLength: 254, spellcheck: false });
  const name = field($t('İSMİN'), { name: 'nickname', autocomplete: 'nickname', maxLength: NAME_MAX, spellcheck: false });
  el('p', 'gkol-say', name.f, $t('Odadakiler seni bu isimle görür. Sonra değiştirebilirsin.'));
  const code = field($t('KOD'), { name: 'code', autocomplete: 'one-time-code', inputMode: 'numeric', maxLength: 12 });
  const more = el('details', 'gkol-wide', form); el('summary', '', more, $t('Hangi bilgilerin saklanır?'));
  for (const t of memberText()) el('p', 'gkol-say', more, t);
  more.ontoggle = () => { if (more.open) more.scrollIntoView({ block: 'nearest' }); };
  const foot = el('div', 'gkol-foot gkol-wide', form), bad = el('p', 'gkol-bad', foot); bad.setAttribute('role', 'alert');
  const go = el('button', 'gkol-go', foot); go.type = 'submit';
  const again = el('button', 'gkol-link', foot, $t('Yeni kod iste')); again.type = 'button';
  const sent = m && m.waiting;      // (a phone that read its mail in between may have loaded the page again)
  let step = sent ? 'code' : why ? 'in' : 'new', from = sent || why ? 'in' : 'new', busy = false;
  if (sent) mail.i.value = sent;
  const label = () => (trouble ? $t('Yeniden dene') : step === 'code' ? $t('Devam et') : $t('Kod gönder'));
  function draw(note = '', good = false) {
    const wait = step === 'code';
    title.textContent = wait ? $t('Kodu yaz') : step === 'new' ? $t('Üye ol') : $t('Giriş yap');
    intro.textContent = wait ? $t`${mail.i.value.trim()} adresine kod gönderdik, 15 dakika içinde yaz. Adres doğru mu? Yanlışsa “Yeni kod iste” ile düzelt. Kod gelmediyse spam klasörüne bak. Orada da yoksa kod gönderimi şu an durmuş olabilir, daha sonra yeniden dene.` : $t('Online uçmak için üye olman gerekir. Şifre yok: e-postana gelen kodla girersin. Tek başına uçmak için üyelik gerekmez.');
    tabs.hidden = mail.f.hidden = wait || !!trouble; name.f.hidden = more.hidden = step !== 'new' || !!trouble; code.f.hidden = again.hidden = !wait;
    for (const [b, s] of [[tabNew, 'new'], [tabIn, 'in']]) b.setAttribute('aria-pressed', String(s === step));
    bad.textContent = trouble || note; bad.classList.toggle('gkol-good', good); go.textContent = label(); go.disabled = busy = false;
    (trouble ? go : wait ? code.i : mail.i).focus({ preventScroll: true });
  }
  again.onclick = () => { if (busy) return; code.i.value = ''; step = from; draw(); };
  return run((finish) => {
    close.onclick = () => finish(null);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      if (trouble) { location.reload(); return; }
      const to = mail.i.value.trim(), checked = cleanName(name.i.value);
      if (step !== 'code' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { bad.textContent = $t('Geçerli bir e-posta adresi yaz.'); mail.i.focus(); return; }
      if (step === 'new' && (!checked.ok || !checked.name)) { bad.textContent = checked.ok ? $t('Bir isim yaz.') : whyText(`name-${checked.reason}`); name.i.focus(); return; }
      if (step === 'code' && !/\d{4}/.test(code.i.value.replace(/\D/g, ''))) { bad.textContent = whyText('code'); code.i.focus(); return; }
      busy = go.disabled = true; bad.textContent = ''; bad.classList.remove('gkol-good'); go.textContent = $t('Bekle…');
      try {
        if (step === 'code') {
          if (await m.code(code.i.value)) { finish({ members: m }); return; }
          code.i.value = ''; draw($t('Adresin doğrulandı. Girmek için bir kod daha gönderdik.'), true); return;
        }
        if (step === 'new') await m.join(to, checked.name); else await m.signIn(to);
        from = step; step = 'code'; code.i.value = ''; draw();
      } catch (err) {
        if (err.why === 'taken') { step = 'in'; draw(whyText('taken')); return; }
        const text = whyText(err.why === 'line' ? 'silent' : err.why);
        if (step !== 'code' && m.waiting === to.toLowerCase() && ['today', 'slow', 'ours', 'line', 'closed', 'unfinished'].includes(err.why)) { from = step; step = 'code'; draw(`${text} ${$t('Bundan önce gelen son kod hâlâ geçerli olabilir, onu dene.')}`); return; }      // (the last one may still be good)
        bad.textContent = step === 'code' && err.why === 'slow' ? `${text} ${$t('Kodun hâlâ geçerli olabilir, yenisini istemeden önce onu dene.')}` : text; busy = go.disabled = false; go.textContent = label();
      }
    };
    draw(why && whyText(why));
  });
}
