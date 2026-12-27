import { worldLeg, CHART_RATES, CRUISE_RATES } from './leg.js';
import { startTelemetry, setTelemetryMap, telemetryEnabled } from '../../core/telemetry.js';
import { BASE_CSS, injectCSS } from '../../ui/styles.js';
import { fmtDec, fmtDist, fmtInt, KT } from '../../ui/util.js';
import { loadCode } from '../../core/load-code.js';
import { createJourney, SPEED_MPS } from './journey.js';
import { createAirportSource } from './airports.js';
import { cellAt, createCellStream } from './cells.js';
import { chartCell, createChart } from './chart.js';
import { openRouteSave } from './route-save.js';

const byId = id => document.getElementById(id);
const RANGE = [3000, 10000, 30000, 50000];
const CROSSINGS = {
  izmit:[{lat:40.75080,lon:29.90750},{lat:40.78280,lon:29.95350}],
  sydney:[{lat:-33.88480,lon:151.18600},{lat:-33.85280,lon:151.23200}],
  nairobi:[{lat:-1.30240,lon:36.79420},{lat:-1.27040,lon:36.84020}],
  rio:[{lat:-22.92810,lon:-43.23400},{lat:-22.89610,lon:-43.18800}],
  delhi:[{lat:28.59790,lon:77.18600},{lat:28.62990,lon:77.23200}],
  mersin:[{lat:36.77400,lon:34.58700},{lat:36.80600,lon:34.63300}],
  adana:[{lat:36.98400,lon:35.27700},{lat:37.01600,lon:35.32300}],
  harran:[{lat:37.09400,lon:38.77700},{lat:37.12600,lon:38.82300}],
  alacati:[{lat:38.33400,lon:26.28700},{lat:38.36600,lon:26.33300}],
  step:[{lat:37.54400,lon:32.47700},{lat:37.57600,lon:32.52300}],
  london:[{lat:51.49400,lon:-0.14600},{lat:51.52600,lon:-0.10000}],
  paris:[{lat:48.83900,lon:2.31700},{lat:48.87100,lon:2.36300}],
  tokyo:[{lat:35.64300,lon:139.73300},{lat:35.67500,lon:139.77900}],
  york:[{lat:40.72400,lon:-74.00300},{lat:40.75600,lon:-73.95700}],
  amsterdam:[{lat:52.35700,lon:4.86700},{lat:52.38900,lon:4.91300}],
  ararat:[{lat:39.68400,lon:44.27500},{lat:39.71600,lon:44.32100}],
  kackar:[{lat:40.83200,lon:41.13400},{lat:40.86400,lon:41.18000}],
  bosphorus:[{lat:41.015,lon:28.930},{lat:41.052,lon:29.111}],
  bogaz:[{lat:41.02900,lon:29.01600},{lat:41.06100,lon:29.05400}],
  kadikoy:[{lat:40.97600,lon:29.01000},{lat:41.00800,lon:29.04800}],
  bursa:[{lat:40.16657,lon:29.04850},{lat:40.19857,lon:29.08650}],
  bodrum:[{lat:37.01840,lon:27.41165},{lat:37.05040,lon:27.44965}],
  eskisehir:[{lat:39.75839,lon:30.50012},{lat:39.79039,lon:30.53812}],
  konya:[{lat:37.85673,lon:32.47344},{lat:37.88873,lon:32.51144}],
  gaziantep:[{lat:37.04683,lon:37.36026},{lat:37.07883,lon:37.39826}],
  trabzon:[{lat:40.98946,lon:39.71115},{lat:41.02146,lon:39.74915}],
  istanbul:[{lat:41.006,lon:28.956},{lat:41.026,lon:28.988}],
  ankara:[{lat:39.914,lon:32.836},{lat:39.936,lon:32.862}],
  izmir:[{lat:38.419,lon:27.127},{lat:38.441,lon:27.159}],
  antalya:[{lat:36.87557,lon:30.68702},{lat:36.89757,lon:30.71902}],
  cappadocia:[{lat:38.621,lon:34.793},{lat:38.682,lon:34.892}],
  erciyes:[{lat:38.495,lon:35.398},{lat:38.565,lon:35.503}],
  date: [{ lat: 10, lon: 179 }, { lat: 10, lon: -179 }],
  lagoon: [{ lat: 36.53, lon: 29.105 }, { lat: 36.68, lon: 29.12 }],
  bay: [{ lat:37.606, lon:-122.371 }, { lat:37.69, lon:-122.401 }],
  zurich: [{ lat:47.445, lon:8.551 }, { lat:47.538, lon:8.53 }],
  ice: [{ lat:46.535, lon:8.108 }, { lat:46.552, lon:8.209 }],
  alps: [{ lat:45.905, lon:6.83 }, { lat:45.983, lon:7.146 }],
  himalaya:[{lat:27.84,lon:86.8},{lat:28.11,lon:87.12}],
  andes:[{lat:-32.77,lon:-70.13},{lat:-32.5,lon:-69.91}],
  pole: [{ lat: 89, lon: 30 }, { lat: 89, lon: -150 }],
};
const surveys = {
  izmit:['İzmit · Körfez',1170],
  sydney:['Sydney · Liman',1150],
  nairobi:['Nairobi · Merkez',2750],
  rio:['Rio de Janeiro',1310],
  delhi:['Yeni Delhi',1410],
  mersin:['Mersin · Kıyı',930],
  adana:['Adana · Seyhan',1020],
  harran:['Şanlıurfa · Merkez',1420],
  alacati:['Çeşme · Yarımada',920],
  step:['Konya Ovası',1900],
  london:['Londra · Thames',1020],
  paris:['Paris · Seine',1050],
  tokyo:['Tokyo · Minato',1100],
  york:['New York · Manhattan',1050],
  amsterdam:['Amsterdam · Kanallar',870],
  ararat:['Ağrı Dağı',6100],
  kackar:['Kaçkar Dağları',4750],
  bosphorus:['Haliç → Boğaz geçişi',1270],
  bogaz:['İstanbul · Boğaz',1150],
  kadikoy:['İstanbul · Kadıköy',1130],
  bursa:['Bursa · Merkez',1270],
  bodrum:['Bodrum · Marina',1110],
  eskisehir:['Eskişehir · Porsuk',1850],
  konya:['Konya · Merkez',2050],
  gaziantep:['Gaziantep · Merkez',1940],
  trabzon:['Trabzon · Sahil',1110],
  istanbul:['İstanbul · Tarihî Yarımada',1100],
  ankara:['Ankara · Kızılay',1770],
  izmir:['İzmir · Kordon',1060],
  antalya:['Antalya · Kaleiçi',1080],
  cappadocia:['Kapadokya · Göreme',2200],
  erciyes:['Kayseri · Erciyes',4650],
  himalaya:['Himalaya · Everest',9950],
  andes:['And Dağları · Aconcagua',8200],
  lagoon:['Ölüdeniz → Fethiye',1250],
  bay:['San Francisco · Körfez',1200],
  zurich:['Zürih · Kloten',1650],
  ice:['İsviçre · Bern Alpleri',5080],
  alps:['Mont Blanc · Alpler',5600],
};
async function read(path) {
  const res = await fetch(new URL('../../../data/' + path, import.meta.url));
  if (!res.ok) throw new Error(path + ' ' + res.status);
  return res.json();
}

export async function start() {
  injectCSS('base', BASE_CSS);
  const params = new URLSearchParams(location.search), preset = params.get('route');
  const enabled = params.get('widebody')==='1' && params.get('catalog')==='1' &&
    params.get('runway')==='1' && ['1','local'].includes(params.get('worldSurface'));
  const linked = params.get('catalog') === '1' && (params.has('from') || params.has('to'));
  const directory = (enabled || linked) && await loadCode(() => import('./catalog.js'));
  if (directory) {
    const {regionalWidths}=await loadCode(() => import('./widths.js'));
    try { directory.configureWidths(regionalWidths((await read('tr/airfields.json')).airfields)); }
    catch { /* still usable with the global measurements */ }
  }
  const entry = linked && await directory.routeEntry(params);
  const lookup = async id => (await directory.searchAirports(id)).find(f=>f.id===id);
  const airports = await createAirportSource(read,enabled ? lookup : undefined);
  const makeStream = source => createCellStream(async id => chartCell(id, await source.inCell(id)));
  let source = airports, stream = makeStream(source), catalog, picking = false;
  const chart = createChart(document.querySelector('canvas'));
  const routes = byId('route'), rate = byId('rate'), progress = byId('progress');
  for (const option of rate.options) { option.value = option.textContent; option.textContent += '×'; }
  const runway = params.get('catalog') === '1' && params.get('runway') === '1' && byId('runway');
  const surface = byId('surface'), chartCanvas = document.querySelector('section canvas');
  const experiment = ['1','local'].includes(params.get('worldSurface'));
  let terrain, active = false, satellite, controller, service, slot, session, goals, ownsTrip=false;
  const full = byId('full-trip'), arrival = byId('start-arrival'), exitTrip = byId('exit-trip');
  const expedition = byId('expedition'), message = byId('trip-note'), restoreTrip = byId('trip-resume');
  let book;
  function refreshHistory() {
    const rows=book.history(), element=byId('history');
    element.hidden=!rows.length;
    const flights=rows.filter(r=>r.from);
    const total=flights.reduce((m,r)=>m+r.metres,0);
    element.querySelector('summary').textContent='Uçuş defteri · '+flights.length+' uçuş · '+fmtDist(total);
    element.querySelector('ol').replaceChildren(...rows.map(r=>{
      const li=document.createElement('li');
      li.textContent=(r.from ? r.from+' → ' : 'Yaklaşma · ')+r.to+' · '+fmtDist(r.metres)+' · '+
        Math.floor(r.sim/60)+' dk · '+fmtDec(r.sink,2)+' m/s';
      return li;
    }));
  }
  if (enabled) {
    const { flightBook } = await loadCode(() => import('./logbook.js'));
    book=flightBook();
    refreshHistory();
    session = await loadCode(() => import('./service.js'));
    slot = session.serviceSave();
    window.addEventListener('storage',event=>{
      if (event.key && event.key!=='irtifa.world.service.1') return;
      if (service) {
        ownsTrip=false;
        saveStatus('Kayıt başka sekmede değişti. Uçuş bu sekmede devam ediyor.');
      } else { slot.refresh(); offerTrip(); }
    });
    const { createChallenges } = await loadCode(() => import('./challenges.js'));
    goals = createChallenges(byId('challenge'));
  }
  const speeds = experiment ? CRUISE_RATES : CHART_RATES;
  const initial = speeds.includes(Number(rate.value)) ? rate.value : '1';
  rate.replaceChildren(...speeds.map(n=>new Option(n+'×',String(n))));
  rate.value = initial;
  if (experiment) {
    surface.hidden = false;
    const camera = byId('perspective');
    camera.onchange = () => { terrain?.setPerspective(camera.value); camera.blur(); };
    const lat=Number(params.get('lat')), lon=Number(params.get('lon'));
    if (params.get('lat') && params.get('lon') && Math.abs(lat)<89.96 && Math.abs(lon)<179.96) {
      CROSSINGS.custom=[{lat:lat-.016,lon:lon-.023},{lat:lat+.016,lon:lon+.023}];
      surveys.custom=[lat.toFixed(3)+'°, '+lon.toFixed(3)+'°',Math.max(1000,Math.min(12000,Number(params.get('height'))||2600))];
    }
    for (const [id,[label]] of Object.entries(surveys)) routes.add(new Option(label,id));
    // A persisted trip can be opened as soon as the chart appears, while
    // the initial WebGL context is still loading. Join that activation.
    let pendingSurface;
    surface.onclick = () => pendingSurface ??= changeSurface().finally(() => { pendingSurface=null; });
    async function changeSurface() {
      surface.disabled = true;
      try {
        if (!terrain) {
          controller = new AbortController();
          const { routeView } = await loadCode(() => import('./route-view.js'));
          satellite = document.createElement('canvas');
          satellite.setAttribute('aria-label','A350 ile deneysel dünya uçuşu');
          chartCanvas.after(satellite);
          terrain = await routeView(satellite,controller.signal);
          satellite.addEventListener('terrain-unavailable', () => {
            if (service) { checkpoint(); endService(); reset(); paused=true; }
            if (active) surface.click();
            controller.abort();
            terrain.dispose();
            satellite.remove();
            terrain = null;
            surface.textContent = 'Zemini yeniden dene';
          },{ once:true });
          satellite.addEventListener('webglcontextlost',()=>{
            if (active) { paused=true; checkpoint(); releaseControls(); dirty=true; }
          });
        }
        if (wide) changeView();
        active = !active;
        surface.setAttribute('aria-pressed',String(active));
        surface.textContent = active ? 'Haritaya dön' : 'Uydu zemini · Deneysel';
        camera.hidden = !active;
        terrain.setPerspective(camera.value);
        const look = byId('landscape');
        look.hidden = !active;
        look.value = terrain.stats.landscape ? 'nature' : 'classic';
        look.onchange = () => { terrain.setLandscape(look.value==='nature'); look.blur(); dirty=true; };
        const live = byId('live-tiles');
        live.hidden = !active || !terrain.supported;
        live.setAttribute('aria-pressed',String(!!globalThis.irtifaWorldLive));
        live.textContent = globalThis.irtifaWorldLive ? 'Canlı doku açık' : 'Canlı doku';
        live.onclick = () => {
          globalThis.irtifaWorldLive = !globalThis.irtifaWorldLive;
          live.setAttribute('aria-pressed',String(globalThis.irtifaWorldLive));
          live.textContent = globalThis.irtifaWorldLive ? 'Canlı doku açık' : 'Canlı doku';
          live.blur();
        };
        const night=byId('night');
        night.hidden=!active;
        night.setAttribute('aria-pressed',String(terrain.stats.night));
        night.onclick=()=>{
          terrain.setNight(!terrain.stats.night);
          night.setAttribute('aria-pressed',String(terrain.stats.night));
          night.blur();
          dirty=true;
        };
        const clouds = byId('clouds');
        clouds.hidden = !active || !terrain.supported;
        clouds.setAttribute('aria-pressed',String(terrain.stats.clouds));
        const rain=byId('rain');
        rain.hidden=clouds.hidden;
        rain.setAttribute('aria-pressed',String(!!terrain.stats.rain));
        rain.onclick=()=>{
          terrain.setRain(!terrain.stats.rain);
          rain.setAttribute('aria-pressed',String(terrain.stats.rain));
          clouds.setAttribute('aria-pressed',String(terrain.stats.clouds));
          rain.blur();
        };
        clouds.onclick = () => {
          terrain.setClouds(!terrain.stats.clouds);
          clouds.setAttribute('aria-pressed',String(terrain.stats.clouds));
          rain.setAttribute("aria-pressed",String(terrain.stats.rain));
          clouds.blur();
        };
        satellite.hidden = !active;
        chartCanvas.hidden = active;
        byId('credits').hidden = !active;
        byId('overview').hidden = active;
        document.querySelector('.zoom').hidden = active;
        serviceButtons();
        if (active) terrain.resize();
        else chart.resize();
        dirty = true;
      } catch (err) {
        console.error(err);
        satellite?.remove();
        surface.textContent = 'Zemini yeniden dene';
      } finally { surface.disabled = false; surface.blur(); }
    }
  }

  let flight, paused = false, wide = false, zoom = 2, last = 0, reported = 0, dirty = true, visible;
  const keys = new Set(), held = new Set();
  const presets = new Map(Object.entries(CROSSINGS));
  for (const { value } of routes.options) {
    if (!presets.has(value)) presets.set(value, value.split('-').map(id => airports.get(id)));
  }
  if (enabled) {
    const pairs = [
      ['LTFM','LTAC','İstanbul → Ankara'], ['LTFM','LTFJ','İstanbul → Sabiha Gökçen'],
      ['LTAC','LTBJ','Ankara → İzmir'], ['LTFM','LTAI','İstanbul → Antalya'],
      ['LTFM','LTCG','İstanbul → Trabzon'], ['LTAC','KJFK','Ankara → New York'],
      ['LTFM','LSZH','İstanbul → Zürih'], ['KJFK','KSFO','New York → San Francisco'],
    ];
    const fixes = new Map();
    await Promise.all([...new Set(pairs.flatMap(p=>p.slice(0,2)))].map(async id=>{
      try { fixes.set(id,airports.get(id) || await lookup(id)); } catch { /* optional local directory */ }
    }));
    for (const [from,to,title] of pairs) {
      const fields = [fixes.get(from),fixes.get(to)];
      if (!fields.every(Boolean)) continue;
      const id=from+'-'+to;
      presets.set(id,fields);
      routes.add(new Option(title,id));
    }
  }
  if (Array.from(routes.options).some(o=>o.value===preset)) routes.value=preset;
  const store = openRouteSave(presets);
  const save = byId('save'), resume = byId('resume'), status = byId('save-status');
  const catalogOption = new Option('', 'catalog');
  let leg, runwayFields;
  let practice=false;
  let flightId, unsaved = false, elapsed = 0, restarted = false;

  function label(id, [a, b]) {
    return a.id ? a.id + ' → ' + b.id : surveys[id]?.[0] ?? (id === 'date' ? 'TARİH ÇİZGİSİ' : 'KUZEY KUTBU');
  }
  function offerTrip() {
    const record = slot?.read();
    restoreTrip.hidden = !record || !!service;
    if (record) restoreTrip.textContent = 'A350 kaydını aç · '+record.from+' → '+record.to;
  }
  function saveStatus(message = '') {
    offerTrip();
    if (service) {
      save.disabled = service.state.arrived;
      save.textContent = ownsTrip ? 'Kaydet ve duraklat' : 'A350 kaydının üzerine yaz';
      resume.hidden=true;
      status.textContent = message || (ownsTrip ? 'Tam uçuş · ayrı yerel kayıt' : 'Önceki A350 kaydı korunuyor · otomatik kayıt kapalı');
      return;
    }
    const pending = store.pending;
    const warning = {
      invalid: 'Rota kaydı okunamadı.',
      storage: 'Tarayıcı kayda izin vermedi. Depolama alanını kontrol edin.',
      changed: 'Kayıt başka bir sekmede değişti. Sayfayı yenileyin.',
    }[store.problem];
    const offer = pending ? 'Kayıt · ' + label(pending.id, pending.fields) + ' · ' + fmtDist(pending.flight.remainingM) + ' kaldı' : '';
    status.classList.toggle('warning', !!warning);
    status.textContent = warning || offer || message || 'Bu tarayıcıda otomatik kayıt';
    resume.hidden = !pending;
    resume.disabled = store.problem === 'changed';
    save.disabled = flight.arrived || store.problem === 'changed';
    save.textContent = store.protected ? 'Üzerine kaydet' : 'Kaydet ve duraklat';
  }
  function checkpoint(explicit = false) {
    elapsed = 0;
    if (service) {
      if (service.state.arrived) { if (ownsTrip) slot.finish(); saveStatus(service.state.result); }
      else if (explicit || (ownsTrip && unsaved)) {
        const ok = slot.save({...service.snapshot(),view:byId('perspective').value});
        if (ok) ownsTrip=true;
        if (ok && explicit) service.save();
        saveStatus(ok ? 'A350 uçuşu bu tarayıcıya kaydedildi.' : 'A350 kaydedilemedi. Diğer sekmeyi ve depolama iznini kontrol et.');
        unsaved=!ok;
      }
      return;
    }
    if (flight.arrived) {
      store.finish();
      unsaved = false;
      saveStatus('Rota tamamlandı.');
    } else if (explicit || (unsaved && !store.protected)) {
      if (store.save(flightId, flight, source.fields, explicit)) {
        unsaved = false;
        if (explicit) leg.save();
      }
      saveStatus(explicit ? 'Bu tarayıcıya kaydedildi.' : 'Otomatik kaydedildi.');
    }
  }
  function releaseControls() {
    keys.clear();
    held.clear();
    last = 0;
  }
  function endService() {
    service?.close();
    service=null;
    slot?.refresh();
    ownsTrip=false;
    surface.disabled=false;
    byId('tips').textContent='Yön tuşları · G Hedef · R Baştan · Boşluk Duraklat';
    byId('direct').parentElement.hidden=false;
    exitTrip.hidden=true;
    full.hidden=arrival.hidden=false;
    message.textContent='';
  }
  const nearby=byId('nearby'),nearInfo=byId('near-info');
  let suggestion, query=0;
  nearby.onclick=async()=>{
    if (suggestion) {
      const route=directory.catalogRoute(...suggestion);
      if (!route) return;
      route.summary='Yakın piste otomatik yaklaşma · A350-900';
      selectCatalog(route);
      switchRoute();
      beginService('arrival');
      return;
    }
    const id=++query;
    nearby.disabled=true;
    nearInfo.hidden=false;
    nearInfo.textContent='Pist genişliği, uzunluğu ve eşikleri kontrol ediliyor…';
    try {
      const result=session.nearestPavement(await directory.nearbyFields(flight.point,180));
      if (query!==id) return;
      if (!result) { nearInfo.textContent='180 km içinde uygun pist bulunamadı.'; return; }
      const {field,strip}=result;
      const from=airports.get(field.id==='LTFM'?'KJFK':'LTFM');
      suggestion=[from,field];
      nearby.textContent=field.id+' '+strip.ends[0].ident+' · Yaklaşmayı uç';
      nearInfo.textContent=[field.name,fmtDist(field.distanceM)+' uzakta','Yeni bir alçalma denemesi başlatır.'].filter(Boolean).join(' · ');
    } catch {
      if (query===id) nearInfo.textContent='Meydan verileri açılamadı.';
    } finally { if (query===id) nearby.disabled=false; }
  };
  function serviceButtons() {
    ++query;
    suggestion=null;
    nearby.hidden=!enabled || !active || !!runwayFields;
    nearby.disabled=false;
    nearby.textContent='Yakında uygun pist ara';
    nearInfo.hidden=true;
    expedition.hidden= !enabled || !runwayFields || !active;
    if (!expedition.hidden && !service) {
      message.textContent='A350-900 · Otomatik kalkış, seyir ve iniş. Alçalmadan başlarsan yalnızca son bölümü uçarsın.';
    }
  }
  function beginService(mode,record=null) {
    if (!active || !runwayFields) return;
    const next=session.createService(runwayFields,mode,record);
    if (next.error) { message.textContent=next.error; return; }
    if (service) service.close('restart');
    else { if (store.owned) checkpoint(); store.leave(); leg.close('quit'); }
    ownsTrip=!!record || !slot.read() || (!!service && ownsTrip);
    service=next;
    releaseControls();
    exitTrip.hidden=false;
    full.hidden=arrival.hidden=true;
    byId('direct').parentElement.hidden=true;
    runway.hidden=true;
    surface.disabled=true;
    byId('tips').textContent='Otomatik uçuş · C Kamera · R Yeniden uç · Boşluk Duraklat';
    elapsed=0;
    unsaved=false;
    paused=!!record;
    if (record) {
      rate.value='1';
      if (['aerial','trail','wing','pilot'].includes(record.view)) {
        byId('perspective').value=record.view;
        terrain.setPerspective(record.view);
      }
    }
    saveStatus(record ? 'Kayıt açıldı · Hız 1× · Devam et ile uç.' : '');
    dirty=true;
  }
  full.onclick=()=>beginService('full');
  arrival.onclick=()=>beginService('arrival');
  exitTrip.onclick=()=>{ checkpoint(); reset(); paused=true; };
  restoreTrip.onclick=async()=>{
    const record=slot?.read();
    if (!record) { slot.refresh(); offerTrip(); return; }
    if (picking) return;
    picking=true;
    restoreTrip.disabled=true;
    try {
      const fields=await Promise.all([directory.airportById(record.from),directory.airportById(record.to)]);
      if (!fields.every(Boolean)) throw Error('catalog');
      if (!slot.read()) { slot.refresh(); offerTrip(); return; }
      const route=directory.catalogRoute(...fields);
      if (!route) throw Error('route');
      route.summary='A350-900 · Kayıtlı uçuş';
      selectCatalog(route);
      switchRoute();
      if (!active) await surface.onclick();
      if (!active) throw Error('terrain');
      beginService(record.mode,record);
    } catch { status.textContent='Kayıtlı A350 rotası yüklenemedi.'; }
    finally { picking=false; restoreTrip.disabled=false; last=0; }
  };
  function reset(saved) {
    endService();
    practice=!!saved?.practice;
    const id = routes.value;
    const next = id === 'catalog' ? catalog : airports;
    const fields = next.fields || presets.get(id), [a, b] = fields;
    // Even the same cell can have different marks in the directory and the preset.
    runwayFields = a.id && b.id && !next.fixesOnly ? fields : null;
    if (runway && experiment) {
      runway.hidden = false;
      runway.textContent = runwayFields ? 'Kalkış ve iniş' : 'İniş için meydan seç';
    }
    serviceButtons();
    byId('leg-result').hidden = true;
    byId('catalog').textContent='Meydan seç';
    byId('catalog-info').hidden = next === airports;
    if (next !== source) {
      stream.dispose();
      source = next;
      stream = makeStream(source);
      if (runway && !experiment) runway.hidden = source === airports || source.fixesOnly;
      resize();
    }
    leg?.close('quit');
    leg = worldLeg({ from:a.id, to:b.id, resumed:!!saved });
    flightId = id;
    flight = saved ? saved.flight : createJourney(a, b, surveys[id]?.[1]);
    progress.value = Math.round(10000 * flight.snapshot().alongM / flight.route.distanceM);
    byId('leg').textContent = label(id, fields);
    byId('start').textContent = saved?.direct ? 'Konum' : a.id || 'Başlangıç';
    byId('end').textContent = b.id || 'Hedef';
    chart.clearTrail();
    releaseControls();
    paused = !!saved;
    if (saved) rate.value = '1';
    unsaved = false;
    elapsed = 0;
    restarted = false;
    saveStatus(saved ? 'Kayıt açıldı · 1× · Uçmak için “Devam et”e basın.' : '');
    dirty = true;
  }
  function restart() {
    if (service) return beginService(service.mode);
    leg.close('restart');
    store.finish();
    reset();
    // A new page can replace this document without a final storage write.
    // Re-arm the cleared slot as soon as this explicit restart gets moving.
    restarted = true;
  }
  function switchRoute() {
    if (service || store.owned) checkpoint();
    store.leave();
    reset();
  }
  function catalogSummary(fields) {
    return fields.map(f => f.id + ' · ' + f.runways.length + ' pist').join(' → ') +
      (enabled ? ' · Uygun pistlerde A350 ile tam uçuş.' : ' — Yalnızca harita rotası. İniş simüle edilmez, pist uygunluğu doğrulanmaz.');
  }
  function selectCatalog(route) {
    catalog = route;
    catalogOption.textContent = label('catalog', route.fields);
    if (!catalogOption.parentNode) routes.add(catalogOption);
    routes.value = catalogOption.value;
    byId('catalog-info').textContent = route.summary || catalogSummary(route.fields);
    if (wide) changeView();
    zoom = 1;
  }
  // The chart can resume immediately. Only attach optional strips for the same fixes, and
  // never reset the journey or switch the selected route when the lookup finishes.
  async function restoreStrips(route) {
    try {
      const { searchAirports } = await loadCode(() => import('./catalog.js'));
      const fields = await Promise.all(route.fields.map(async fix => {
        const matches = await searchAirports(fix.id);
        return matches.find(f => f.id === fix.id && f.lat === fix.lat && f.lon === fix.lon);
      }));
      if (catalog !== route || !fields.every(Boolean)) return;
      route.fields = fields;
      route.fixesOnly = false;
      byId('catalog-info').textContent = catalogSummary(fields);
      if (source !== route) return;
      stream.dispose();
      stream = makeStream(route);
      runwayFields = fields;
      serviceButtons();
      if (runway) { runway.hidden = false; runway.textContent = 'Kalkış ve iniş'; }
      resize();
    } catch { /* The saved fixes still support the whole chart flight. */ }
  }
  save.onclick = () => {
    releaseControls();
    paused = true;
    checkpoint(true);
    save.blur();
    dirty = true;
  };
  resume.onclick = () => {
    const saved = store.resume();
    if (!saved) return saveStatus();
    if (saved.id === 'catalog') {
      // A saved pair is sufficient for the chart, even without the optional local directory.
      selectCatalog({
        fields: saved.fields.map(f => ({ ...f, codes: f.id, runways: [] })),
        fixesOnly: true,
        inCell(id) { return this.fields.filter(f => cellAt(f) === id); },
        summary: 'Kayıtlı rota · Harita pist bilgileri olmadan gösteriliyor.',
      });
      if (params.get('catalog') === '1') restoreStrips(catalog);
    } else {
      if (!Array.from(routes.options).some(o => o.value === saved.id))
        routes.add(new Option(label(saved.id, saved.fields), saved.id));
      routes.value = saved.id;
    }
    reset(saved);
    byId('pause').focus({ preventScroll: true });
  };
  function toggle() {
    if ((service?.state || flight).arrived) return restart();
    paused = !paused;
    last = 0;
    if (paused) checkpoint();
    else saveStatus();
    dirty = true;
  }
  function direct() {
    if (service || flight.guided) return;
    flight.direct();
    byId('start').textContent = 'Konum';
    unsaved = true;
    checkpoint();
    dirty = true;
  }
  function resize() { if (active) terrain.resize(); else chart.resize(); dirty = true; }
  function changeView() {
    if (active) return;
    wide = !wide;
    byId('overview').setAttribute('aria-pressed', String(wide));
    byId('overview').textContent = wide ? 'Yerel' : 'Tüm rota';
    document.querySelector('.zoom').hidden = wide;
    document.querySelector('section').setAttribute('aria-label', wide ? 'Kuzey yukarı, tüm rota' : 'Uçuş yönünde yerel izdüşüm');
    dirty = true;
  }
  function changeRange(n) { zoom = Math.max(0, Math.min(RANGE.length - 1, zoom + n)); dirty = true; }
  if (runway) runway.onclick = async () => {
    if (picking) return;
    if (!runwayFields) { byId('catalog').click(); return; }
    const wasPaused = paused, main = document.querySelector('main');
    keys.clear();
    held.clear();
    main.inert = picking = paused = dirty = true;
    runway.textContent = 'Pistler hazırlanıyor…';
    try {
      const { showTrials } = await loadCode(() => import('./runway-ui.js'));
      runway.textContent = flight.arrived ? 'Varış pistinde iniş dene' : 'Kalkış ve iniş';
      await showTrials(runwayFields, params.get('fdm') === 'wasm', params.get('widebody') === '1', flight.arrived);
    } catch {
      runway.textContent = 'Pistler açılamadı · Yeniden dene';
    } finally {
      main.inert = picking = false;
      paused = wasPaused;
      last = 0;
      resize();
      byId('pause').focus({ preventScroll: true });
    }
  };
  if (params.get('catalog') === '1') {
    const button = byId('catalog');
    button.hidden = false;
    button.onclick = async () => {
      let picker;
      button.disabled = true;
      try {
        picker = await loadCode(() => import('./catalog-ui.js'));
      } catch {
        button.textContent = 'Katalog açılamadı · Yeniden dene';
        resize();
        return;
      } finally {
        button.disabled = false;
      }
      button.textContent = 'Meydan seç';
      const wasPaused = paused;
      keys.clear();
      held.clear();
      picking = paused = dirty = true;
      let route;
      try {
        const arrived = service?.state.phase==='complete';
        const pair = arrived ? {fields:[runwayFields[1],null]} : (catalog || (enabled && runwayFields ? {fields:runwayFields} : null));
        route = await picker.chooseRoute(pair,enabled ? session.pavementDescription : null);
      } finally {
        picking = false;
        paused = wasPaused;
        resize();
      }
      if (!route) return;
      selectCatalog(route);
      switchRoute();
      rate.value='1';
      button.blur();
      if (route.takeoff) {
        if (!active) await surface.onclick();
        if (active) beginService('full');
      }
    };
  }
  routes.onchange = () => { switchRoute(); routes.blur(); };
  rate.onchange = () => rate.blur();
  byId('restart').onclick = restart;
  byId('pause').onclick = toggle;
  byId('direct').onclick = direct;
  byId('overview').onclick = changeView;
  byId('in').onclick = () => changeRange(-1);
  byId('out').onclick = () => changeRange(1);
  byId('retry').onclick = () => { stream.retry(); dirty = true; };
  progress.oninput = () => {
    practice=true;
    flight.practice=true;
    flight.seek(flight.route.distanceM * (progress.valueAsNumber / 10000));
    chart.clearTrail();
    paused = true;
    unsaved = true;
    if (flight.arrived) checkpoint();
    else saveStatus();
    dirty = true;
  };
  progress.onchange = () => {
    if (leg.closed && !flight.arrived) {
      const [from,to] = source.fields || presets.get(flightId);
      leg = worldLeg({ from:from.id, to:to.id });
    }
    leg.seek();
    if (flight.arrived) leg.close('aborted');
    checkpoint();
  };
  progress.onpointerup = () => progress.blur();
  const buttons = document.querySelectorAll('[data-key]');
  for (const btn of buttons) {
    let pressed = 0;
    const tap = () => {
      if (paused || picking || flight.arrived) return;
      const key = btn.dataset.key;
      const yaw = key==='ArrowLeft' ? -3 : key==='ArrowRight' ? 3 : 0;
      if (yaw) flight.turn(yaw);
      else flight.point.altitudeM = Math.max(1000,Math.min(18000,flight.point.altitudeM + (key==='ArrowUp'?5:-5)));
      unsaved = dirty = true;
    };
    btn.onpointerdown = e => { pressed = performance.now(); btn.setPointerCapture(e.pointerId); held.add(btn.dataset.key); };
    btn.onpointerup = () => { if (performance.now()-pressed < 80) tap(); };
    btn.onclick = e => { if (e.detail===0) tap(); };
    btn.onlostpointercapture = () => held.delete(btn.dataset.key);
  }
  const down = key => keys.has(key) || held.has(key);
  window.addEventListener('keydown', e => {
    // Disabling a search button while loading can leave focus on the body inside a modal session.
    if (picking || e.ctrlKey || e.altKey || e.metaKey || e.target.matches('select, #catalog, #runway, #save, #resume')) return;
    if (e.target === progress && e.code.startsWith('Arrow')) return;
    if (e.code === 'KeyC' && active && !e.repeat) {
      const menu = byId('perspective');
      menu.selectedIndex = (menu.selectedIndex+1)%menu.options.length;
      menu.onchange();
      e.preventDefault();
      return;
    }
    if (e.code.startsWith('Arrow')) keys.add(e.code);
    else if (e.code === 'Space') { if (!e.repeat) toggle(); }
    else if (e.code === 'KeyG') direct();
    else if (e.code === 'KeyV') { if (!e.repeat) changeView(); }
    else if (e.code === 'KeyR') { if (!e.repeat) restart(); }
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', releaseControls);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    releaseControls();
    if (document.hidden) checkpoint();
  });
  window.addEventListener('pagehide', e => {
    releaseControls();
    checkpoint();
    if (!e.persisted) { service?.close(); leg.close('quit'); stream.dispose(); controller?.abort(); terrain?.dispose(); }
  });
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    releaseControls();
    paused = dirty = true;
    rate.value = '1';
  });

  function reportService() {
    const { state:t, totals }=service;
    const p=t.point;
    const phases={takeoff:'Kalkış',climb:'Tırmanış',cruise:'Seyir',descent:'Alçalma',final:'Son yaklaşma',complete:'İniş tamamlandı',failed:'Uçuş sona erdi'};
    const minutes=s=>Math.floor(s/60)+' dk '+Math.floor(s%60)+' sn';
    byId('pause').textContent=t.arrived?'Tekrar uç':paused?'Devam et':'Duraklat';
    byId('mode').textContent=paused?'Duraklatıldı':phases[t.phase];
    byId('left').textContent=fmtDist(t.remainingM);
    byId('speed').textContent=fmtInt(p.speedMps*KT);
    byId('course').textContent=String((Math.round(p.headingDeg)+360)%360).padStart(3,'0')+'°';
    byId('alt').textContent=fmtInt(p.altitudeM);
    byId('lat').textContent=fmtDec(Math.abs(p.lat),5)+(p.lat<0?'° G':'° K');
    byId('lon').textContent=fmtDec(Math.abs(p.lon),5)+(p.lon<0?'° B':'° D');
    byId('xyz').textContent=t.physical ? ['x','y','z'].map(k=>Math.round(t.physical.position[k])).join(' / ') : '—';
    byId('rebases').textContent='—';
    byId('cell').textContent=stream.center;
    progress.disabled=true;
    progress.value=Math.round(10000*(1-t.remainingM/t.distanceM));
    message.textContent='A350-900 · '+phases[t.phase]+(t.strip?' · '+t.strip.field.id+' '+t.strip.ends[0].ident:'')+
      ' · '+fmtDist(totals.metres)+' uçuldu · '+minutes(totals.sim)+' simülasyon';
    const summary=byId('leg-result');
    summary.hidden=!t.arrived;
    if (t.arrived) {
      const touch=t.touchdown;
      if (t.phase==='complete') byId('catalog').textContent=runwayFields[1].id+' kalkışlı yeni rota';
      summary.textContent=t.result+' · Gerçek süre '+minutes(totals.real)+
        (touch?' · Temas '+fmtDec(Math.abs(touch.verticalSpeed),2)+' m/s · Merkezden '+fmtDec(touch.offsetM,1)+' m':'')+
        '. Yeni rota için üst menüden meydan seç.';
    }
  }

  function report() {
    goals?.update({id:flightId,point:flight.point,active:active&&!service,practice,paused,rate:Number(rate.value),arrived:flight.arrived});
    if (service) return reportService();
    const { point: p, pose, rebases, guided, arrived } = flight, pos = pose.position;
    byId('pause').textContent = arrived ? 'Tekrar uç' : paused ? 'Devam et' : 'Duraklat';
    byId('mode').textContent = arrived ? 'Hedef üzeri' : paused ? 'Duraklatıldı' : guided ? 'Rota takibi' : 'Elle uçuş';
    byId('direct').disabled = guided;
    byId('left').textContent = fmtDist(flight.remainingM);
    byId('speed').textContent = arrived ? '—' : fmtInt(SPEED_MPS * KT);
    const pole = Math.abs(p.lat) > 89.999999;
    byId('course').textContent = pole ? '—' : String(Math.round(p.headingDeg) % 360).padStart(3, '0') + '°';
    byId('alt').textContent = fmtInt(p.altitudeM);
    byId('lat').textContent = fmtDec(Math.abs(p.lat), 5) + (p.lat < 0 ? '° G' : '° K');
    byId('lon').textContent = pole ? '—' : fmtDec(Math.abs(p.lon), 5) + (p.lon < 0 ? '° B' : '° D');
    byId('xyz').textContent = Math.round(pos.x) + ' / ' + Math.round(pos.y) + ' / ' + Math.round(pos.z);
    byId('rebases').textContent = fmtInt(rebases);
    byId('cell').textContent = stream.center + ' · ' + stream.visible.size + ' yüklü';
    byId('retry').hidden = !stream.missing;
    let runways = 0;
    for (const cell of stream.visible.values()) for (const a of cell.fields) runways += a.strips.length;
    byId('source').textContent = !stream.current ?
      (stream.missing ? 'Veri eksik' : 'Hücreler yükleniyor') + (stream.visible.size ? ' · Önceki hücreler' : '') :
      wide ? 'Büyük daire · ' + fmtDist(flight.route.distanceM) : runways ? 'Hücrelerde ' + runways + ' pist' : 'Hücrelerde pist verisi yok';
    byId('range').textContent = fmtDist(RANGE[zoom]);
    byId('in').disabled = !zoom;
    byId('out').disabled = zoom === RANGE.length - 1;
    progress.disabled = !guided;
    const summary = byId('leg-result');
    summary.hidden = !arrived;
    if (arrived) {
      const totals = leg.totals;
      const duration = sec => Math.floor(sec/3600)+' sa '+Math.floor(sec/60)%60+' dk '+Math.floor(sec)%60+' sn';
      summary.textContent = (runwayFields && runway ? 'Seyir tamamlandı. Yaklaşma için varış pistini seç. ' : '') + (totals.jumps ? 'Sarma kullanıldı. ' : '')+'Bu bölümde '+fmtDist(totals.metres)+' uçuldu. Gerçek süre '+duration(totals.real)+', simülasyon '+duration(totals.sim)+'.';
    }
    if (runway && runwayFields && !picking && !runway.disabled)
      runway.textContent = arrived ? 'Varış pistinde iniş dene' : 'Kalkış ve iniş';
    if (guided) progress.value = Math.round(10000 * (1 - flight.remainingM / flight.route.distanceM));
    for (const btn of buttons) btn.classList.toggle('on', down(btn.dataset.key));
  }

  function frame(now) {
    const dt = last ? Math.min(.1, (now - last) / 1000) : 0;
    last = now;
    const current = service?.state || flight;
    const moving = !document.hidden && !paused && !picking && !current.arrived;
    if (moving && service) {
      service.frame(dt,Number(rate.value));
      unsaved ||= dt>0;
      elapsed+=dt;
      if (elapsed>=15 || current.arrived) checkpoint();
      if (current.arrived) {
        if (book.record(service,runwayFields)) refreshHistory();
        dirty=true;
      }
    } else if (moving) {
      const turn = down('ArrowRight') - down('ArrowLeft'), climb = down('ArrowUp') - down('ArrowDown');
      const multiplier = Number(rate.value);
      const seconds = flight.guided && !turn ? Math.min(dt*multiplier,flight.remainingM/SPEED_MPS) : dt*multiplier;
      // Coordinated 22-degree bank at cruise speed. The 2D chart retains
      // its quicker cursor-like steering for route planning.
      const yaw = active && enabled ? 9.81*Math.tan(.38)/SPEED_MPS*180/Math.PI*multiplier : 55;
      flight.step(dt * multiplier, turn * yaw * dt, climb * 12);
      leg.frame(dt,seconds,seconds*SPEED_MPS,multiplier);
      if (flight.arrived) leg.close('arrived');
      if (dt > 0) unsaved = true;
      elapsed += dt;
      if (flight.arrived || elapsed >= 15 || (restarted && elapsed >= .25)) {
        restarted = false;
        checkpoint();
      }
    }
    if (moving || dirty) stream.update(current.point);
    if (visible !== stream.visible) { visible = stream.visible; dirty = true; }
    if (active && !picking) {
      terrain.draw(current.point, dt,service?.state);
      if (params.has('probe')) satellite.dataset.stats = JSON.stringify(terrain.stats);
    }
    if (!active && (moving || dirty)) chart.draw(flight, visible, RANGE[zoom], wide && byId('start').textContent, wide && byId('end').textContent);
    if (dirty || (active && now-reported >= 200) || (moving && (flight.arrived || now - reported >= 100)) || (stream.missing && byId('retry').hidden)) {
      report();
      if (active) {
        const s = terrain.stats;
        byId('source').textContent = (s.survey?.startsWith('city-') ? 'Kent dokusu · yol ve çatılar' : s.survey === 'ksfo' ? 'Hava fotoğrafı · NAIP' : s.survey === 'lszh' || s.survey === 'aletsch' ? 'Hava fotoğrafı · SWISSIMAGE' : s.cover && s.landscape ? 'Yakın çevre · OSM' : s.loaded ? (s.loaded === 20 ? 'Yakın uydu' : s.loaded === 4 ? 'Bölgesel uydu' : 'Geniş uydu') :
          s.pending ? 'Ayrıntılar yükleniyor…' : 'Genel harita') + (params.has('debugMap') ? ' · ' + s.crossings + ' geçiş' : '');
        if (s.recovering) byId('source').textContent = 'Görüntü yeniden hazırlanıyor…';
        else if (!s.survey && !s.cover && !s.loaded && s.skipped && !s.pending)
          byId('source').textContent = s.fallback ? 'Düşük çözünürlük · Yakın veri yok' : (s.globalRelief ? 'Dünya rölyefi · Yerel ayrıntı yok' : 'Genel harita · Uydu verisi yok');
      }
      reported = now;
      dirty = false;
    }
    requestAnimationFrame(frame);
  }

  if (telemetryEnabled()) {
    setTelemetryMap('world');
    startTelemetry({build:{ version:'world-exp' }, quality:'auto', state:()=>null});
  }
  // A mission panel or a saved-flight banner can change the canvas size
  // without firing window.resize. Keep a 1:1 aspect on mobile and desktop.
  if (enabled && globalThis.ResizeObserver) new ResizeObserver(resize).observe(chartCanvas.parentElement);
  document.querySelector('main').hidden = false;
  if (entry?.route) selectCatalog(entry.route);
  reset();
  // A link previews the pair (or the fallback preset) without claiming either save slot.
  if (linked) {
    paused = true;
    rate.value = '1';
    if (entry.error) {
      const info = byId('catalog-info');
      info.textContent = entry.error;
      info.hidden = false;
    }
  }
  resize();
  if (experiment && params.get('view') === 'terrain') surface.click();
  requestAnimationFrame(frame);
}
