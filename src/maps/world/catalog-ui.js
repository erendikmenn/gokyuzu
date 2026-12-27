import { injectCSS } from '../../ui/styles.js';
import { catalogRoute, searchAirports } from './catalog.js';

const CSS = `
  #picker { width: min(470px, 94vw); max-height: 90dvh; padding: 18px; color: var(--gk-fg);
    background: #101c2e; border: 1px solid var(--gk-line); border-radius: 16px; overflow-wrap: anywhere }
  #picker::backdrop { background: #030913ba }
  #picker h2 { color: var(--gk-fg); font: 750 18px var(--gk-display); letter-spacing: normal; margin: 0 }
  #picker .pair { align-items: center }
  #picker form { padding: 14px 0; border-bottom: 1px solid var(--gk-line) }
  #picker label, #picker small { display: block; font-weight: 600; line-height: 1.5 }
  #picker input { height: 42px; border: 1px solid var(--gk-line); border-radius: 9px; padding: 8px;
    background: #080f1d; color: inherit; font: 16px var(--gk-sans); cursor: text; min-width: 0 }
  #picker form .pair { margin-top: 6px }
  #picker small:not(:empty) { margin-top: 6px }
  #picker .results { max-height: 25dvh; overflow: auto }
  #picker .results button { display: block; width: 100%; text-align: left; margin: 6px 0; font-weight: 500 }
  #picker .results button:focus-visible { outline-offset: -2px }
  #picker .results b { display: block; margin-bottom: 3px }
  #picker .warning { color: #ffbf7e }
  #picker .fly { margin-top: 12px; width: 100%; color: #1c0e06; background: linear-gradient(120deg,#ff7241,#ffae59) }
`;
const NOTICE = 'Yalnızca harita rotası. İniş simüle edilmez, pist uygunluğu doğrulanmaz.';
const strips = f => f.runways.length ? f.runways.length + ' pist' : 'Pist çizgisi yok';
const description = f => [f.name, f.country, strips(f)].filter(Boolean).join(' · ');

// Share the selected identifiers and preview switches, never the current
// preset, camera coordinates, debug options or unrelated query parameters.
function routeLink([from, to]) {
  const url = new URL(location.origin + location.pathname);
  const current = new URLSearchParams(location.search);
  url.search = new URLSearchParams({ map: 'world', experimental: '1', catalog: '1', telemetry: '0',
    from: from.id, to: to.id });
  for (const key of ['widebody', 'runway'])
    if (current.get(key) === '1') url.searchParams.set(key, '1');
  const surface = current.get('worldSurface');
  if (['1', 'local'].includes(surface)) url.searchParams.set('worldSurface', surface);
  if (current.get('view') === 'terrain') url.searchParams.set('view', 'terrain');
  return url.href;
}

export function chooseRoute(current, service=null) {
  const show = f=>description(f)+(service?' · '+service(f):'');
  const notice = service ? 'Önce rotayı aç. A350 için uygun pist varsa Tam uçuş ile kalkış ve iniş yapabilirsin.' : NOTICE;
  injectCSS('world-picker', CSS);
  const dialog = document.createElement('dialog');
  dialog.id = 'picker';
  dialog.setAttribute('aria-labelledby', 'picker-title');
  dialog.innerHTML = `
    <div class="pair"><h2 id="picker-title">Meydan seç</h2><button>Kapat</button></div>
    <div class="fields"></div>
    <div class="share" hidden>
      <div class="pair">
        <label for="route-link">Rota bağlantısı</label>
        <input id="route-link" readonly autocomplete="off">
      </div>
    </div>
    <small class="warning" role="status"></small>
    <button class="fly" disabled>Rotayı uç</button>`;
  const full=document.createElement('button');
  if (service) {
    full.textContent='A350 ile pistten kalk';
    full.className='fly service';
    dialog.append(full);
    dialog.querySelector('.fly').textContent='Havadan rota önizlemesi';
  }
  const selected = current ? [...current.fields] : [];
  const fly = dialog.querySelector('.fly'), warning = dialog.querySelector('.warning');
  const share = dialog.querySelector('.share'), link = dialog.querySelector('#route-link');
  link.onfocus = link.onclick = () => link.select();
  let route, result;
  function update() {
    route = catalogRoute(...selected);
    link.value = route ? routeLink(route.fields) : '';
    share.hidden = !route;
    fly.disabled = !route;
    if (service) full.disabled=!route || !route.fields.every(f=>service(f).startsWith('A350 · '));
    warning.textContent = !route && selected[0] && selected[1] ? 'İki farklı meydan seçin.' : notice;
  }
  function addField(id, label, index) {
    const form = document.createElement('form');
    form.innerHTML = `
      <label for="${id}">${label}</label>
      <div class="pair">
        <input type="search" id="${id}" placeholder="ICAO, IATA veya ad" maxlength="100" autocomplete="off" spellcheck="false">
        <button>Ara</button>
      </div>
      <small role="status"></small>
      <div class="results"></div>`;
    dialog.querySelector('.fields').append(form);
    const input = form.querySelector('input'), submit = form.querySelector('button');
    const status = form.querySelector('small'), results = form.querySelector('.results');
    let version = 0;
    function select(field) {
      version++;
      selected[index] = field;
      results.replaceChildren();
      submit.textContent = 'Ara';
      if (field) input.value = field.id;
      submit.disabled = !input.value.trim();
      status.textContent = field ? (field.codes || field.id) + ' · ' + show(field) : '';
      update();
    }
    select(selected[index]);
    input.oninput = () => select(null);
    // Explicit submit avoids fetching the name index on partial codes. Each side invalidates its own requests.
    form.onsubmit = async e => {
      e.preventDefault();
      const query = input.value.trim();
      if (!query || submit.disabled) return;
      select(null);
      const request = version;
      submit.disabled = true;
      status.textContent = 'Aranıyor…';
      let fields;
      try {
        fields = await searchAirports(query);
      } catch {
        if (!dialog.open || request !== version) return;
        submit.disabled = false;
        submit.textContent = 'Tekrar dene';
        status.textContent = 'Yerel katalog okunamadı. Rota değişmedi.';
        return;
      }
      if (!dialog.open || request !== version) return;
      submit.disabled = false;
      status.textContent = fields.length ? 'Listeden bir meydan seçin.' : 'Meydan bulunamadı.';
      for (const field of fields) {
        const button = document.createElement('button'), codes = document.createElement('b');
        button.type = 'button';
        codes.textContent = field.codes;
        button.append(codes, show(field));
        button.onclick = () => {
          select(field);
          if (route) fly.focus();
          else dialog.querySelectorAll('input')[1 - index].focus();
        };
        results.append(button);
      }
    };
  }
  addField('departure', 'Kalkış', 0);
  addField('arrival', 'Varış', 1);
  dialog.querySelector('button').onclick = () => dialog.close();
  full.onclick=()=>{ if (route && !full.disabled) { route.takeoff=true; fly.click(); } };
  fly.onclick = () => {
    result = route;
    result.summary = route.fields.map(f => f.id + ' · ' + strips(f)).join(' → ') + '  —  ' + notice;
    dialog.close();
  };
  document.body.append(dialog);
  // Native search fields consume Escape when they contain a value. Give
  // the picker the same single-key dismissal both empty and pre-filled.
  dialog.addEventListener('keydown',event=>{
    if (event.key==='Escape' && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
    }
  });
  dialog.showModal();
  dialog.querySelector(selected[0] && !selected[1] ? '#arrival' : 'input').focus();
  return new Promise(resolve => {
    dialog.onclose = () => { dialog.remove(); resolve(result); };
  });
}
