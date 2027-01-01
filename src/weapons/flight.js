// Free-flight stores only. The mission, duel and multiplayer controllers keep their own keys and rules.
import { $t } from '../i18n/index.js';
import { shared } from '../ui/shared.js';
import { el } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { shortName } from '../avionics/stores-page.js';
import { annunciator } from './annunciator.js';
import { rearmPanel } from './rearm-panel.js';
import { inventory, showRemaining } from './hang.js';
import { changeLoad } from './loaded-spec.js';
import { createFx } from './fx/index.js';
import { createFxSound } from './fx/sound.js';
import { infrared, seekerAudio } from './seeker.js';
import { createCannon } from './cannon.js';
import { createSight } from '../targets/sight.js';
import { powered, releasedStores } from './released.js';

const CSS = `
.gkw:not([hidden]) { display: flex; position: absolute; right: calc(14px * var(--ps)); top: calc(106px * var(--ps));
  padding: 3px; gap: 4px; background:#071714ed; border:1px solid #9bdcb659; border-radius:5px;
  box-shadow: 0 5px 16px #0003; pointer-events: auto; }
.gkw button { display:flex; align-items:center; justify-content:center; gap:6px; cursor:pointer; touch-action:manipulation;
  font: 700 clamp(11px, calc(13px * var(--ps)), 16px) var(--gk-sans); color:var(--gk-fg);
  border:0; background:transparent; border-radius:3px; min-height:32px; padding: 0 8px; }
.gkw kbd { background:#ffffff12; border:1px solid #ffffff26; border-radius:4px; padding:1px 4px; font:600 11px var(--gk-mono); }
.gkw b { color:var(--gk-teal); font:700 1em var(--gk-mono); }
.gkw.empty .gkw-select {color:#ffcf72;font-family:var(--gk-mono)}
.gkw .gkw-fire { touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none; background:#ff8a432b; color:#ffb583; box-shadow:inset 0 0 0 1px #ff9c6652; }
.gkw button:enabled:hover { background:#ffffff20; }
.gkw .gkw-fire:enabled:active { color:#14181d; background:#ffac73; }
.gkw button:focus-visible { outline:2px solid var(--gk-teal); }
.gkw button:disabled { cursor:default; }
.gkw .gkw-fire:disabled { opacity:.55; }
.gk-touch .gkw { top:auto; bottom:var(--gkx-arms-b); right:var(--gkx-arms-r); }
.gk-touch .gkw button { min-height:42px; padding:0 7px; font-size:11px; gap:4px; }
.gk-touch .gkw kbd { display:none; }
.gk-touch .gkw-select:enabled::after { content:'↻'; color:var(--gk-dim); font-size:15px; }
`;

export function createWeapons({ state, scene, camera, hud, audio, quality, holy, webgl, loader, rehang }) {
  const note = annunciator(hud), announce = note.show;
  let s = state.stores;
  // Limit per-frame collision work without retiring earlier shots in flight.
  const maxAirborne = quality.deviceClass === 'phone' ? 32 : 64;
  const fx = webgl ? createFx(scene, { quality, camera }) : null;
  const rounds = releasedStores({ scene, world: state.world, holy, fx, hit: (p, damage) => sight.hit(p, damage),
    obstructed(t) {
      if (sight.marked === t) announce($t('Engele çarptı'), $t('Hedef kayıtlı'), 'caution', 2.5);
    } });
  // A direct link or a muted start may have no AudioContext until the first gesture.
  let sound, soundFailed = false;
  function connectSound() {
    if (sound || soundFailed || !audio.context || !audio.input) return;
    try {
      sound = createFxSound({ context: audio.context, out: audio.input, phone: quality.deviceClass === 'phone' });
      sound.ready.catch(e => console.warn('[stores] sound buffers', e));
      rounds.setSound(sound);
    } catch (e) {
      soundFailed = true;
      console.warn('[stores] sound unavailable', e);
    }
  }
  connectSound();
  const blocked = () => !state.readyAt || state.halted || state.leaving || state.paused || state.warming || state.view.crashed ||
    state.helpVisible || state.navMap.isOpen || state.ffc?.panel?.isOpen || shared.modalOpen || state.simHost.resetting ||
    state.mission || state.duel || state.online || state.unarmed || state.refuel?.filming;
  injectCSS('gkw', CSS);
  const bar = el('div', 'gkw', hud.element);
  bar.hidden = true;
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', $t('Mühimmat'));
  const select = el('button', 'gkw-select', bar);
  select.title = $t('Sıradaki mühimmat');
  select.setAttribute('aria-keyshortcuts', 'F7');
  const name = el('span', null, select), count = el('b', null, select);
  el('kbd', null, select, 'F7');
  const lock = el('button', 'gkw-lock', bar, $t('KİLİT'));
  lock.title = $t('Eğitim hedefine kilitlen veya hedef değiştir');
  lock.setAttribute('aria-keyshortcuts', 'F8');
  el('kbd', null, lock, 'F8');
  let gunMode = false;
  const usingGun = () => s.gun > 0 && (gunMode || !s.selected);
  const surface = id => !powered(id) || id.startsWith('som');
  const mode = () => usingGun() ? 'gun' : !s.selected ? null : infrared(s.selected.id) ? 'ir' :
    surface(s.selected.id) ? 'ground' : 'air';
  const seeker = seekerAudio(audio);
  const sight = createSight({ state, mode,
    hasSurface: () => s.findType(surface) >= 0,
    selectSurface() {
      if (mode() !== 'ground') {
        gunMode = false;
        gun.stop();
        s.selectType(s.findType(surface));
        draw();
      }
    }, scene, camera, hud, holy, loader, button: lock, blocked, announce,
    onSound: locked => { if (!locked || !audio.radarLock?.()) audio.play('switch'); } });
  const target = () => sight.cycle();
  lock.addEventListener('click', target);
  const fire = el('button', 'gkw-fire', bar), label = el('span', null, fire);
  fire.title = $t('Füze ateşle veya bomba bırak') + ' (Backspace)';
  fire.setAttribute('aria-keyshortcuts', 'Backspace');
  el('kbd', null, fire, '⌫');
  for (const b of [select, lock, fire]) {
    b.type = 'button';
    b.addEventListener('mousedown', e => e.preventDefault());
  }

  const gun = createCannon({fx,world:state.world,holy,sound:()=>sound,hit:sight.hit});
  function deliver(text) {
    const next = inventory(s.aircraft, text);
    if (!next?.armed) return false;
    if (state.simHost.kind === 'worker') {
      const order = base.order;
      return state.simHost.commandResult('rearm', next.flight).then(accepted => {
        if (!accepted || base.order !== order || !changeLoad(state.def.spec, next.flight, null, true)) return false;
        return install(next, text);
      });
    }
    return state.view.command('rearm', next.flight) === true && install(next, text);
  }
  function install(next, text) {
    state.stores = s = Object.assign(next, { id:text, hang:s.hang, url:s.url, gltf:s.gltf, rig:s.rig });
    gun.reset(); gunMode = false;
    rehang?.();
    draw();
    return true;
  }
  const base = rearmPanel({ state, camera, hud, bar, audio, blocked, deliver, announce });
  function showGun() {
    // The cockpit shares the local load. Gun bursts need no simulation command.
    if (state.def.spec.load) state.def.spec.load.gun = s.gun;
  }
  function draw() {
    showGun();
    const cannon = usingGun(), a = s.selected;
    name.textContent = cannon ? $t('TOP','weapon') : a ? shortName(a.name) : $t('Mühimmat bitti');
    count.textContent = s.unlimited ? '∞' : cannon ? '×' + s.gun : a ? '×' + a.count : '';
    label.textContent = cannon || !a || powered(a.id) ? $t('ATEŞ') : $t('BIRAK');
    fire.title = cannon ? $t('Seri atış için basılı tut') : $t('Füze ateşle veya bomba bırak') + ' (Backspace)';
    bar.classList.toggle('empty', !a && !cannon);
    select.disabled = !a || (!s.gun && s.typesLeft < 2);
    lock.hidden = lock.disabled = !a && !cannon;
    fire.hidden = fire.disabled = !a && !cannon;
  }
  draw();
  function sync() {
    state.view.command('stores', s.flight);
    // The worker owns a separate copy. Keep the cockpit's copy in step with it.
    if (state.simHost.kind === 'worker') changeLoad(state.def.spec, s.flight);
    for (const rig of [state.rig, state.upgrade?.rig]) showRemaining(rig?.object.getObjectByName('stores_lod'), s.load, s.spent);
    draw();
  }
  function cycle() {
    if (blocked() || select.disabled) return;
    gun.stop();
    gunMode = !gunMode && s.gun > 0 && s.lastType;
    if (!gunMode) s.next();
    audio.play('switch');
    draw();
    announce(name.textContent, gunMode ? $t('Seri atış için basılı tut') : count.textContent, 'info', 1.3);
  }
  let emptyNotice = false;
  function showEmpty() {
    emptyNotice = false;
    announce(s.gun ? $t('Füze ve bombalar tükendi') : $t('Mühimmat bitti'), 'F9 · ' + $t('ÜSSE DÖN'), 'caution', 2.5);
  }
  function release() {
    if (blocked()) return;
    const f = state.view, p = f.position;
    if (sight.pending) return announce($t('Eğitim hedefleri hazırlanıyor…'), '', 'info', 1.2);
    if (sight.outside) return announce($t('Hedef kayıtlı'),$t('Hedefe dön ve 6 km içine gir.'),'caution');
    if (sight.acquiring) return announce($t('Isı aranıyor'), 'IR · ACQ', 'info', .65);
    if (!s.selected && !usingGun()) return showEmpty();
    if (f.onGround) return announce($t('Emniyet'), $t('Yalnızca havada ateş edebilirsin.'), 'caution');
    if (holy(p.x, p.z)) return announce($t('Emniyet'), $t('Kutsal yerlerin yakınında silahlar kapalı.'), 'caution', 3);
    connectSound();
    sound?.update(camera, f.velocity, state.cameraRig.view === 'cockpit', 0);
    if (usingGun()) {
      gun.press(f,s);
      updateMagazine();
      return;
    }
    if (s.unlimited && rounds.count >= maxAirborne) {
      return announce($t('Atış için bekle'), $t`Havada ${maxAirborne} mühimmat var`, 'caution', 1.5);
    }
    const locked = sight.lock;
    const what = shortName(s.selected.name), piece = s.take();
    if (!s.unlimited) sync();
    rounds.launch(piece, f, s.gltf, locked);
    emptyNotice = !s.selected;
    announce(powered(piece.model) ? $t('Ateşlendi') : $t('Bırakıldı'), what, 'info', 1.25);
  }
  function updateMagazine() {
    showGun();
    if (!s.gun) {
      gunMode = false;
      draw();
      announce($t('Top mermisi bitti'), 'F9 · ' + $t('ÜSSE DÖN'), 'caution');
    } else if (!s.unlimited) count.textContent = '×' + s.gun;
  }
  function key(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing ||
        e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || blocked()) return;
    if (e.code === 'F9' && (s.canRearm || base.order)) {
      e.preventDefault();
      if (!e.repeat) base.open();
      return;
    }
    if (e.code !== 'F8' && e.code !== 'F7' && e.code !== 'Backspace') return;
    e.preventDefault();
    if (!e.repeat) (e.code === 'F8' ? target : e.code === 'F7' ? cycle : release)();
  }
  window.addEventListener('keydown', key);
  select.addEventListener('click', cycle);
  const keyUp = e => { if (e.code === 'Backspace') gun.release(); };
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', gun.stop);
  let gunPointer = false;
  fire.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    gunPointer = usingGun();
    if (!gunPointer) return;
    fire.setPointerCapture?.(e.pointerId);
    release();
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) fire.addEventListener(event,gun.release);
  fire.addEventListener('click', e => {
    if (gunPointer && e.detail) { gunPointer = false; return; }
    if (usingGun()) {
      if (!e.detail) { release(); gun.release(); } // keyboard activation
    } else release();
  });
  return {
    prepare: () => fx?.prepare(state.renderer),
    get order() { return base.order; },
    get target() { return sight.lock; },
    get count() { return rounds.count; },
    update(dt) {
      if (!sound) connectSound();
      const hide = !!blocked() || hud.mode === 'off';
      if (bar.hidden !== hide) bar.hidden = hide;
      base.update(state.view.crashed ? 0 : dt, hide);
      const returning = !s.selected && !!base.order;
      if (hide || state.view.onGround) gun.stop();
      const before = s.gun;
      gun.update(dt,state.view,s);
      if (before !== s.gun) updateMagazine();
      select.hidden = returning && !s.gun;
      sight.update(dt, hide);
      seeker.update(!hide && !base.speaking && mode()==='ir' && sight.lock && (sight.acquiring ? 'search' : 'lock'));
      rounds.update(dt, state.view, camera, state.cameraRig.view === 'cockpit');
      if (returning || s.selected) emptyNotice = false;
      // Let the release message finish. An impact can still replace this cue.
      if (emptyNotice && !hide && !base.speaking && note.idle) showEmpty();
      note.update(dt, hide || base.speaking);
    },
    reset() { seeker.stop(); gun.reset(); gunMode = false; emptyNotice = false; note.reset(); base.reset(); sight.reset(); rounds.clear(); s.reset(); sync(); },
    dispose() {
      window.removeEventListener('keyup',keyUp);
      window.removeEventListener('blur',gun.stop);
      seeker.stop(); gun.reset();
      window.removeEventListener('keydown', key); bar.remove(); note.dispose(); base.dispose(); sight.dispose(); rounds.dispose(); },
  };
}
