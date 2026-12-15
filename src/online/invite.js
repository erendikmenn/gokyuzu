// Small reusable invitation strip, both before starting and in the air.
// A read-only field remains selectable on phones and on HTTP LANs where
// Clipboard.writeText may be unavailable or require a permission prompt.
import { displayCode, PILOTS } from './protocol.js';
import { inviteLink } from './address.js';
import { el } from '../ui/util.js';

const colours = ['#76eee0', '#ffb487', '#b5b8ff', '#f4d57b', '#95cdfb', '#ffacca', '#9ee29f', '#d8a5ff'];
export const seatColour = (id) => colours[id];
export const callsign = (id, own) => PILOTS[id] + (id === own ? ' (sen)' : '');
export const seatStatus = (p) => !p.connected ? 'Bağlanıyor' : p.away ? 'Uzakta' : p.flying ? 'Uçuşta' : 'Odada';
export const shortName = (entry) => entry ? entry.name.replace(/^(Airbus|Boeing) /, '')
  .replace(/ (Fighting Falcon|Raptor|Black Hawk|2000)$/, '') : 'Uçak';

export const INVITE_CSS = `
.gko-invite{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.gko-invite input{background:#0a1825;border:1px solid #3b5967;color:#8af2e0;
  font:700 16px var(--gk-mono);letter-spacing:1px;padding:10px 6px;text-align:center;
  border-radius:9px;min-width:136px;flex:1 1 0;width:0;user-select:text;-webkit-user-select:text}
.gko-invite button{font-size:13px;min-height:41px;padding:8px 11px}
.gko-invite button svg{display:inline-block;vertical-align:-3px;margin-right:5px;width:16px;height:16px}
.gko-invite input[data-url]{flex-basis:100%;text-align:left;font-size:14px;letter-spacing:0}
@media(max-width:435px),(max-height:540px) {
  .gko-invite{gap:4px}
  .gko-invite button{padding:7px;font-size:12px}
  .gko-invite button svg{display:none}
}
`;

export function mountInvite(container, session, tell) {
  const code = displayCode(session.code);
  const link = inviteLink(location, session.setup.map, session.code);
  const input = el('input', null, container);
  input.value = code;
  input.setAttribute('aria-label', 'Oda kodu');
  input.readOnly = true;
  input.addEventListener('click', () => input.select());
  let fallback = null;

  function copy(name, icon, value, label) {
    const button = el('button', null, container);
    button.type = 'button';
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' + icon + '</svg>';
    button.append(name);
    button.setAttribute('aria-label', label + ' kopyala');
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(value);
        fallback?.remove();
        fallback = null;
        tell(value === code ? 'Oda kodu kopyalandı.' : 'Davet bağlantısı kopyalandı.');
      } catch {
        if (!container.isConnected) return;
        if (value === link && !fallback) {
          fallback = el('input', null, container);
          fallback.readOnly = true;
          fallback.dataset.url = '';
          fallback.value = link;
          fallback.setAttribute('aria-label', 'Davet bağlantısı');
        }
        const field = value === code ? input : fallback;
        field.focus({ preventScroll: true });
        field.select();
        field.setSelectionRange(0, value.length);
        tell('Seçili metni kopyalayıp arkadaşına gönder.');
      }
    });
  }
  copy('Kodu al', '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16H3V3H16V4"/>', code, 'Oda kodunu');
  copy('Bağlantı al', '<path d="M7 10l-2 2a5 5 0 0 0 7 7l3-3M17 14l2-2a5 5 0 0 0-7-7L9 8M8 16l8-8"/>', link, 'Davet bağlantısını');
}
