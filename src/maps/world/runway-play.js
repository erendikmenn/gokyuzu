import { worldLeg } from './leg.js';
import { createInput } from '../../flight/input.js';
import { createFixedWingModel } from '../../flight/fixedwing.js';
import { loadCode } from '../../core/load-code.js';
import { fmtDec, fmtInt, KT } from '../../ui/util.js';
import { createTrial } from './runway-trial.js';
import { createRunwayView } from './runway-view.js';

const STEP = 1 / 60;

async function wasmFactory() {
  const { loadWasmFactories, fetchBytes } = await loadCode(() => import('../../flight/wasm-load.js'));
  const url = globalThis.irtifaStage?.wasm || '/rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm';
  return (await loadWasmFactories(url, fetchBytes)).fixedWing;
}

export async function play(dialog, strip, final, wasm, signal, spec) {
  const label = spec.id === 'a350' ? 'A350-900' : 'A320neo';
  const factory = wasm ? await wasmFactory() : createFixedWingModel;
  signal.throwIfAborted();
  const stage = document.createElement('div'), controls = document.createElement('div');
  stage.className = 'stage';
  stage.innerHTML = `
    <canvas tabindex="-1" aria-label="Pist ve ${label}"></canvas>
    <div class="instruments">
      <div class="tag"><small>Hız · kt</small><b></b></div>
      <div class="tag"><small>Piste göre · m</small><b></b></div>
      <div class="tag"><small>Dikey · m/s</small><b></b></div>
      <div class="tag"><small>Eşiğe · m</small><b></b></div>
    </div>
    <div class="callout"><div role="status"></div><small></small></div>`;
  controls.className = 'controls';
  controls.innerHTML = `
    <button class="primary">Tam gaz</button><button>Rölanti</button>
    <button>Burun ↑</button><button>Burun ↓</button><button>Fren</button>
    <button>Otopilot</button><button>Takım kamerası</button>
    <button>Duraklat</button><button>Yeniden dene</button>
    <small>0 Tam gaz · X/Z Gaz · S/W Burun yukarı/aşağı · A/D Yatış · Q/E Dümen · B Fren · O Otopilot · C Kamera · P Duraklat · R Yeniden dene · Esc Harita</small>`;
  const [full, idle, pull, push, brake, auto, camera, pause, retry] = controls.querySelectorAll('button');
  const canvas = stage.querySelector('canvas'), [speed, height, vs, distance] = stage.querySelectorAll('b');
  const status = stage.querySelector('[role=status]'), detail = stage.querySelector('.callout small');
  const view = await createRunwayView(canvas, strip, signal, spec);
  let flight, trial;
  try {
    signal.throwIfAborted();
    flight = factory(spec, { contacts: view.contacts });
    trial = createTrial(strip, flight, view.contacts, final);
  } catch (e) {
    flight?.dispose?.();
    view.dispose();
    throw e;
  }
  const attempt = () => worldLeg({ac:spec.id, phase:final?'approach':'takeoff',
    ...(final ? {to:strip.field.id} : {from:strip.field.id})});
  let leg = attempt();
  let paused = false, gear = false, animation, last = 0, elapsed = 0, reported = 0;
  signal.addEventListener('abort', () => {
    leg.close('quit');
    cancelAnimationFrame(animation);
    flight.dispose?.();
    view.dispose();
  }, { once: true });
  dialog.querySelector('.choices').remove();
  dialog.append(stage, controls);
  dialog.classList.add('active');
  dialog.querySelector('h2').textContent = strip.field.id + ' ' + strip.ends[0].ident + ' · ' +
    (final ? 'Son yaklaşma' : 'Kalkış') + ' · ' + label + ' · ' + (wasm ? 'WASM' : 'JS');
  canvas.focus();

  // Limit the regular game bindings to the modal. Leave native focus navigation,
  // Escape and keyboard button activation to the browser.
  dialog.addEventListener('keydown', e => {
    if (e.code === 'Escape' || e.code === 'Tab' || (e.code === 'Space' && e.target.matches('button'))) {
      e.stopImmediatePropagation();
    }
  }, true);
  const input = createInput(dialog);
  function syncThrottle() {
    if (flight.pendingThrottle != null) {
      input.setThrottle(flight.pendingThrottle);
      flight.pendingThrottle = null;
    }
  }
  function clear() {
    dialog.dispatchEvent(new Event('blur'));
    input.touch.brake = input.touch.pitch = 0;
    last = elapsed = reported = 0;
  }
  function reset() {
    clear();
    leg.close('restart');
    trial.reset();
    landingSummary = undefined;
    assistedTouch = false;
    leg = attempt();
    input.setAircraft(spec);
    syncThrottle();
    paused = false;
    canvas.focus();
    schedule();
  }
  function toggle() {
    if (trial.result) return;
    paused = !paused;
    clear();
    canvas.focus();
    schedule();
  }
  function changeCamera() {
    gear = !gear;
    camera.textContent = gear ? 'Takip kamerası' : 'Takım kamerası';
    canvas.focus();
    schedule();
  }
  function autopilot() {
    if (!trial.result && !paused) {
      flight.command('autopilot');
      syncThrottle();
      reported = 0;
    }
    canvas.focus();
  }
  input.setAircraft(spec);
  syncThrottle();
  input.on('pause', toggle);
  input.on('reset', reset);
  input.on('autopilot', autopilot);
  input.on('camera', changeCamera);
  retry.onclick = reset;
  pause.onclick = toggle;
  camera.onclick = changeCamera;
  auto.onclick = autopilot;
  full.onclick = () => { input.setThrottle(1); canvas.focus(); };
  idle.onclick = () => { input.setThrottle(0); canvas.focus(); };
  for (const [button, key, value] of [[pull, 'pitch', 1], [push, 'pitch', -1], [brake, 'brake', 1]]) {
    button.onpointerdown = e => {
      button.setPointerCapture(e.pointerId);
      input.touch[key] = value;
    };
    button.onlostpointercapture = () => { if (input.touch[key] === value) input.touch[key] = 0; };
  }
  window.addEventListener('blur', () => { if (!paused && !trial.result) toggle(); }, { signal });
  window.addEventListener('resize', () => { view.resize(); schedule(); }, { signal });

  let landingSummary, assistedTouch = false;
  function landingReport() {
    const t = trial.touchdown;
    const sink = Math.abs(t.verticalSpeed);
    const info = 'Eşikten ' + fmtInt(t.stationM) + ' m · Merkezden ' + fmtDec(t.offsetM) +
      ' m · İniş ' + fmtDec(t.verticalSpeed) + ' m/s';
    // Local-only best, separate by strip, model and mode at contact.
    const key = ['irtifa.world.best.v1',strip.field.id,strip.ends[0].ident,spec.id,
      assistedTouch ? 'auto' : 'manual'].join('.');
    try {
      const old = Number.parseFloat(localStorage.getItem(key));
      const better = !Number.isFinite(old) || sink < old;
      if (better) localStorage.setItem(key, String(sink));
      return info + ' · ' + (assistedTouch ? 'Otopilot' : 'Elle') +
        (better && Number.isFinite(old) ? ' · Yeni rekor' : ' · En yumuşak temas') +
        ' ' + fmtDec(better ? sink : old) + ' m/s';
    } catch { return info; }
  }
  function report(visual) {
    const { x, y, z } = flight.position, along = strip.station(x, z);
    const vr = flight.vSpeeds.vr, ap = flight.autopilot.on;
    speed.textContent = fmtInt(flight.ias * KT);
    height.textContent = fmtDec(Math.max(0, y - strip.elevation - flight.gearHeight));
    vs.textContent = fmtDec(flight.verticalSpeed);
    distance.previousElementSibling.textContent = along < 0 ? 'Eşiğe · m' : 'Kalan pist · m';
    distance.textContent = fmtInt(along < 0 ? -along : Math.max(0, strip.length - along));
    const cue = !final && !trial.liftoff ? (flight.ias < vr ? 'Kalkış · Vr ' + fmtInt(vr * KT) + ' kt' : 'Burnu kaldır · S') :
      !final ? 'Tırmanış' : trial.touchdown ? 'Pistte yavaşla' : 'Son yaklaşma';
    status.textContent = trial.result || (paused ? 'Duraklatıldı' : cue + (ap ? ' · Otopilot ' + flight.autopilot.mode : ' · Elle'));
    detail.textContent = 'Gaz %' + fmtInt(flight.throttle * 100) + ' · Fren %' + fmtInt(flight.brakes * 100) +
      ' · Temas ' + visual.gearCompression.filter(v => v > 0).length + '/' + view.contacts.length +
      (trial.touchdown ? ' · İniş ' + fmtDec(trial.touchdown.verticalSpeed) + ' m/s' : '');
    if (trial.result === 'İniş tamamlandı' && trial.touchdown) {
      landingSummary ??= landingReport();
      detail.textContent = 'Temas ' + visual.gearCompression.filter(v => v > 0).length + '/' + view.contacts.length + ' · ' + landingSummary;
    }
    auto.setAttribute('aria-pressed', String(ap));
    pause.textContent = paused ? 'Devam et' : 'Duraklat';
    pause.disabled = !!trial.result;
    for (const b of [full, idle, pull, push, brake, auto]) b.disabled = paused || !!trial.result;
  }

  function schedule() {
    if (!animation && !signal.aborted) animation = requestAnimationFrame(frame);
  }
  function frame(now) {
    animation = null;
    const dt = last ? Math.min(.1, (now - last) / 1000) : 0;
    last = now;
    if (!paused && !trial.result) {
      const x = flight.position.x, z = flight.position.z;
      let seconds = 0;
      elapsed += dt;
      while (elapsed >= STEP && !trial.result) {
        elapsed -= STEP;
        syncThrottle();
        input.update(STEP);
        const previousTouch = trial.touchdown, wasAuto = flight.autopilot.on;
        trial.step(STEP, input.state);
        if (trial.touchdown !== previousTouch) assistedTouch = wasAuto;
        seconds += STEP;
      }
      if (!document.hidden) leg.frame(dt,seconds,Math.hypot(flight.position.x-x,flight.position.z-z));
      if (trial.result) leg.close(flight.crashed ? 'crash' :
        trial.result === 'İniş tamamlandı' ? 'landed' : trial.result === 'Kalkış tamamlandı' ? 'done' : 'fail', trial.touchdown);
    }
    const visual = view.draw(flight, paused ? 0 : dt, gear);
    if (trial.result || paused || !reported || now - reported >= 100) {
      report(visual);
      reported = now;
    }
    if (!paused && !trial.result) schedule();
  }
  view.resize();
  schedule();
}
