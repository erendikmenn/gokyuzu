import * as THREE from 'three';
import { $t } from '../i18n/index.js';
import { el } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { TARGETS_URL } from './index.js';
import { trainingRange } from './training.js';

const label = kind => ({ drone: $t('Hedef İHA'), ship: $t('Hedef gemi'), hangar: $t('Hangar maketi'), radar: $t('Radar maketi') })[kind];
const CSS = `
.gkw .gkw-lock {color:var(--gk-teal);background:#47e6d417}
.gkw .gkw-lock[aria-pressed=true] {color:#82ff9d;box-shadow:inset 0 0 0 1px #50ff7c80;background:#24ff531a}
.gkw-sight {--green:#60ff80;position:absolute;pointer-events:none;color:var(--green);transform:translate(-50%,-50%);
  filter:drop-shadow(0 1px 1px #001a06) drop-shadow(0 0 3px #06ff5c66); width:38px;height:38px;
  font:600 clamp(11px,1vw,15px)/1.16 var(--gk-mono);letter-spacing:.02em;text-align:left;}
.gkw-box {position:absolute;inset:0;border:2px solid currentColor;box-sizing:border-box}
.gkw-box::before,.gkw-box::after {content:'';position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  height:2px;width:52px;background:linear-gradient(to right,currentColor 15%,transparent 15% 85%,currentColor 85%)}
.gkw-box::after {transform:translate(-50%,-50%) rotate(90deg)}
.gkw-sight.seek .gkw-box {clip-path:polygon(0 0,28% 0,28% 28%,72% 28%,72% 0,100% 0,100% 28%,72% 28%,72% 72%,100% 72%,100% 100%,72% 100%,72% 72%,28% 72%,28% 100%,0 100%,0 72%,28% 72%,28% 28%,0 28%);animation:gkw-capture .48s ease-out both}
@keyframes gkw-capture {from{transform:scale(1.85)}to{transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.gkw-sight.seek .gkw-box{animation:none}}
.gkw-sight span {position:absolute;left:calc(100% + 14px);top:50%;transform:translateY(-50%);white-space:pre;}
.gkw-sight.left span {left:auto;right:calc(100% + 14px);text-align:right}
.gkw-sight strong {font:inherit}
.gkw-sight i {display:block;height:3px;margin-top:4px;background:#153a2370;box-shadow:0 0 0 1px #60ff8099}
.gkw-sight b {display:block;height:100%;background:currentColor}
.gkw-sight.deck {width:23px;height:23px;color:#45ff65;font-size:10px}
.gkw-sight.deck .gkw-box {border-width:1.5px}
.gkw-sight.deck .gkw-box::before,.gkw-sight.deck .gkw-box::after {width:33px;height:1px}
.gkw-sight.deck span {left:50%;right:auto;top:calc(100% + 8px);transform:translateX(-50%);text-align:center}
.gkw-sight.deck i {height:2px;margin-top:2px}
.gk-touch .gkw-sight {width:30px;height:30px;font-size:10px}
.gk-touch .gkw-box::before,.gk-touch .gkw-box::after {width:42px}
`;

// First lock requests the models. Flying unarmed or firing freely incurs no target asset download.
export function createSight({ state, mode, scene, camera, hud, holy, loader, button, blocked, announce, onSound }) {
  injectCSS('gkw-sight', CSS);
  const reticle = el('div', 'gkw-sight', hud.element), info = el('span', null, reticle);
  el('div', 'gkw-box', reticle);
  const caption = el('strong', null, info), health = el('b', null, el('i', null, info));
  reticle.hidden = true;
  const projected = new THREE.Vector3();
  let range, pending = false, sequence = 0, last = null, capture = 0;
  const caution = text => announce($t('Emniyet'), text, 'caution', 2.5);
  const onHit = t => {
    announce(t.live ? $t('İsabet') : $t('Hedef imha edildi'),
      label(t.kind) + (t.live ? ' · ' + Math.ceil(100 * t.hp / t.max) + '%' : ''));
  };
  let tracking;
  async function cycle() {
    const view = state.view;
    if (blocked() || pending || !mode()) return;
    if (view.onGround) return caution($t('Hedef kilidi için önce havalan.'));
    if (holy(view.position.x, view.position.z)) return caution($t('Kutsal yerlerin yakınında silahlar kapalı.'));
    if (!range) {
      const request = ++sequence;
      pending = true;
      announce($t('Eğitim hedefleri hazırlanıyor…'), '', 'info');
      try {
        const gltf = await loader.loadGLTF(TARGETS_URL);
        if (request !== sequence || blocked()) return;
        range = trainingRange({ scene, world: state.world, holy, gltf, onHit });
      } catch (error) {
        console.warn('[targets]', error);
        if (request === sequence) announce($t('Hedefler yüklenemedi. Tekrar dene.'), '', 'caution');
        return;
      } finally { if (request === sequence) pending = false; }
    }
    tracking = mode();
    const t = range.cycle(view,tracking==='ground',tracking==='ir');
    if (t && tracking==='ir') {
      capture = .65;
      announce($t('Isı aranıyor'), 'IR · ACQ', 'info', .65);
      return;
    }
    onSound(!!t);
    if (t) announce($t('Kilitlendi'), label(t.kind));
    else announce($t('Serbest nişan'), '', 'info');
  }
  function update(dt, hide) {
    if (tracking !== mode()) range?.unlock();
    range?.update(dt, state.view);
    const t = range?.lock;
    if (last !== t) {
      button.setAttribute('aria-pressed', String(!!t));
      capture = tracking === 'ir' ? .65 : .48;
      last = t;
    }
    const seeking = capture > 0;
    capture = Math.max(0, capture - dt);
    if (t && seeking && capture === 0 && tracking==='ir') announce($t('Isı kilidi'),label(t.kind));
    if (!t || hide) { if (!reticle.hidden) reticle.hidden = true; return; }
    camera.updateMatrixWorld();
    projected.copy(t.point).project(camera);
    const outside = projected.z > 1 || projected.z < -1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1;
    if (reticle.hidden !== outside) reticle.hidden = outside;
    if (outside) return;
    reticle.classList.toggle('left', projected.x > .39 || (projected.y < -.1 && projected.x > -.4));
    reticle.classList.toggle('deck', state.cameraRig.view === 'cockpit');
    reticle.classList.toggle('seek', capture > 0);
    reticle.style.left = (50 + projected.x * 50) + '%';
    reticle.style.top = (50 - projected.y * 50) + '%';
    const id = String(range.targets.indexOf(t) + 1).padStart(2, '0');
    const tag = (tracking==='ir' ? 'IR ' : '') + (capture > 0 ? 'ACQ' : 'TRK');
    const distance = (t.point.distanceTo(state.view.position) / 1000).toFixed(1);
    const text = state.cameraRig.view === 'cockpit' ? tag + ' ' + id + '\n' + distance + ' KM'
      : tag + ' ' + id + '\n' + t.kind.toUpperCase() + '\n' + distance + ' KM';
    if (caption.textContent !== text) caption.textContent = text;
    health.style.width = (100 * t.hp / t.max) + '%';
  }
  function reset() { ++sequence; pending = false; range?.clear(); reticle.hidden = true; }
  return { cycle, update, reset, get lock() { return tracking === mode() ? range?.lock : null; },
    get acquiring() { return !!this.lock && tracking==='ir' && capture > 0; }, get pending() { return pending; },
    hit: (point, strength) => range?.hit(point, strength), dispose() { reset(); reticle.remove(); } };
}
