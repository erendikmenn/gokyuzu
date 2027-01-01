import * as THREE from 'three';
import { $t } from '../i18n/index.js';
import { el } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { TARGETS_URL } from './index.js';
import { trainingRange } from './training.js';

const label = kind => ({ drone: $t('Hedef İHA'), ship: $t('Hedef gemi'), hangar: $t('Hangar maketi'), radar: $t('Radar maketi') })[kind];
const CSS = `
.gkw .gkw-lock {color:var(--gk-teal);background:#47e6d417}
.gkw .gkw-lock[aria-pressed=true] {color:#ffcf86;box-shadow:inset 0 0 0 1px #ffbf6860;background:#ffbf681a}
.gkw-sight {position:absolute;pointer-events:none;color:#ffda7d;transform:translate(-50%,-50%);
  filter:drop-shadow(0 1px 1px #000b); width:38px;height:38px;box-sizing:border-box;
  border:2px solid currentColor; border-radius:50%; box-shadow:0 0 0 1px #0005}
.gkw-sight::before,.gkw-sight::after {content:'';position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  height:2px;width:50px;background:linear-gradient(to right,currentColor 22%,transparent 22% 78%,currentColor 78%)}
.gkw-sight::after {transform:translate(-50%,-50%) rotate(90deg)}
.gkw-sight span {position:absolute;bottom:calc(100% + 12px);left:50%;transform:translateX(-50%);font:700 12px var(--gk-sans);
  color:#ffe2a2;background:#101b29eb;white-space:nowrap;border-radius:6px;padding:4px 7px}
.gkw-sight i {display:block;height:3px;margin-top:4px;background:#647689;border-radius:2px;overflow:hidden}
.gkw-sight b {display:block;height:100%;background:var(--gk-teal)}
.gk-touch .gkw-sight span {font-size:10px}
.gk-touch .gkw-sight.low span {bottom:50%;left:-14px;transform:translate(-100%,50%)}
`;

// First lock requests the models. Flying unarmed or firing freely incurs no target asset download.
export function createSight({ state, scene, camera, hud, holy, loader, button, blocked, onSound }) {
  injectCSS('gkw-sight', CSS);
  const reticle = el('div', 'gkw-sight', hud.element), info = el('span', null, reticle);
  const caption = el('strong', null, info), health = el('b', null, el('i', null, info));
  reticle.hidden = true;
  const projected = new THREE.Vector3();
  let range, pending = false, sequence = 0, last = null;
  const say = text => hud.showMessage(text, 1900);
  const onHit = t => {
    say(label(t.kind) + ' · ' + (t.live ? $t('İsabet') + ' · %' + Math.ceil(100 * t.hp / t.max) : $t('Hedef imha edildi')));
  };
  async function cycle(surface) {
    const view = state.view;
    if (blocked() || pending || !state.stores.selected) return;
    if (view.onGround) return say($t('Hedef kilidi için önce havalan.'));
    if (holy(view.position.x, view.position.z)) return say($t('Kutsal yerlerin yakınında silahlar kapalı.'));
    if (!range) {
      const request = ++sequence;
      pending = true;
      say($t('Eğitim hedefleri hazırlanıyor…'));
      try {
        const gltf = await loader.loadGLTF(TARGETS_URL);
        if (request !== sequence || blocked()) return;
        range = trainingRange({ scene, world: state.world, holy, gltf, onHit });
      } catch (error) {
        console.warn('[targets]', error);
        if (request === sequence) say($t('Hedefler yüklenemedi. Tekrar dene.'));
        return;
      } finally { if (request === sequence) pending = false; }
    }
    const t = range.cycle(view, surface);
    onSound();
    say(t ? $t('Kilitlendi') + ' · ' + label(t.kind) : $t('Serbest nişan'));
  }
  function update(dt, hide) {
    range?.update(dt, state.view);
    const t = range?.lock;
    if (last !== t) { button.setAttribute('aria-pressed', String(!!t)); last = t; }
    if (!t || hide) { reticle.hidden = true; return; }
    camera.updateMatrixWorld();
    projected.copy(t.point).project(camera);
    reticle.hidden = projected.z > 1 || projected.z < -1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1;
    if (reticle.hidden) return;
    reticle.classList.toggle('low', projected.y < -.15 && projected.x > -.4);
    reticle.style.left = (50 + projected.x * 50) + '%';
    reticle.style.top = (50 - projected.y * 50) + '%';
    const text = label(t.kind) + ' · ' + (t.point.distanceTo(state.view.position) / 1000).toFixed(1) + ' km';
    if (caption.textContent !== text) caption.textContent = text;
    health.style.width = (100 * t.hp / t.max) + '%';
  }
  function reset() { ++sequence; pending = false; range?.clear(); reticle.hidden = true; }
  return { cycle, update, reset, get lock() { return range?.lock; }, get pending() { return pending; },
    hit: (point, strength) => range?.hit(point, strength), dispose() { reset(); reticle.remove(); } };
}
