import * as THREE from 'three';
import { $t } from '../i18n/index.js';
import { el, wrap180 } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { HURT_URL, TARGETS_URL } from './index.js';
import { activeMap } from '../maps/index.js';
import { trainingRange } from './training.js';

const labels = { drone: $t('Hedef İHA'), ship: $t('Hedef gemi'), hangar: $t('Hangar maketi'), radar: $t('Radar maketi') };
const codes = { drone: $t('İHA'), ship: $t('GEMİ'), hangar: $t('HANGAR'), radar: $t('RADAR') };
const CSS = `
.gkw .gkw-lock {color:var(--gk-teal);background:#47e6d417}
.gkw .gkw-lock[aria-pressed=true] {color:#82ff9d;box-shadow:inset 0 0 0 1px #50ff7c80;background:#24ff531a}
.gkw-sight {--green:#60ff80;position:absolute;pointer-events:none;color:var(--green);transform:translate(-50%,-50%);
  filter:drop-shadow(0 1px 1px #001a06) drop-shadow(0 0 3px #06ff5c66); width:38px;height:38px;
  font:600 clamp(11px,1vw,15px)/1.16 var(--gk-mono);letter-spacing:.02em;text-align:left;}
.gkw-pipper:not([hidden]) {position:absolute;transform:translate(-50%,-50%);width:22px;height:22px;
  color:#7aff95;pointer-events:none;border:1.5px solid;border-radius:50%;filter:drop-shadow(0 1px 2px #001b0a)}
.gkw-pipper::before {content:'';position:absolute;inset:calc(50% - 1.5px);background:currentColor;border-radius:50%}
.gkw-pipper::after {content:'';position:absolute;background:currentColor;width:2px;height:6px;left:calc(50% - 1px);top:-5px}
.gkw-bearing:not([hidden]) {position:absolute;left:50%;top:36%;transform:translateX(-50%);pointer-events:none;
 color:#78ff96;text-shadow:0 1px 2px #001807,0 0 4px #000;font:700 clamp(11px,1vw,15px) var(--gk-mono);white-space:pre}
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
.gk-touch .gkw-sight.low span {right:auto;top:auto;transform:translateX(-50%);text-align:center;
  left:min(50%,calc(var(--gkw-right) - var(--gkx-arms-r) - 20px));
  bottom:max(calc(100% + 14px),calc(var(--gkx-arms-b) + 70px - var(--gkw-below)))}
.gk-touch .gkw-box::before,.gk-touch .gkw-box::after {width:42px}
`;

// First lock requests the models. Flying unarmed or firing freely incurs no target asset download.
export function createSight({ state, mode, hasSurface, selectSurface, scene, camera, hud, holy, loader, button, blocked, announce, onSound }) {
  injectCSS('gkw-sight', CSS);
  const reticle = el('div', 'gkw-sight', hud.element), info = el('span', null, reticle);
  el('div', 'gkw-box', reticle);
  const caption = el('strong', null, info), health = el('b', null, el('i', null, info));
  reticle.hidden = true;
  const bearing = el('div','gkw-bearing',hud.element);
  bearing.hidden = true;
  const pipper = el('div','gkw-pipper',hud.element);
  pipper.hidden = true;
  const projected = new THREE.Vector3();
  let range, pending = false, sequence = 0, last = null, capture = 0;
  const caution = text => announce($t('Emniyet'), text, 'caution', 2.5);
  const onHit = t => {
    announce(t.live ? $t('İsabet') : $t('Hedef imha edildi'),
      labels[t.kind] + (t.live ? ' · ' + Math.ceil(100 * t.hp / t.max) + '%' : ''));
  };
  let tracking;
  async function prepare() {
    if (pending) return false;
    if (range) return true;
    const request = ++sequence;
    pending = true;
    try {
      const [gltf, worn] = await Promise.all([loader.loadGLTF(TARGETS_URL), loader.loadGLTF(HURT_URL)]);
      if (request !== sequence) return false;
      range = trainingRange({scene,world:state.world,holy,gltf,worn,onHit,map:activeMap()});
      return true;
    } catch (error) {
      console.warn('[targets]',error);
      if (request === sequence) announce($t('Hedefler yüklenemedi. Tekrar dene.'), '', 'caution');
      return false;
    } finally { if (request === sequence) pending = false; }
  }
  const pinned = () => mode() === 'ground' && range?.marked;
  const contact = () => pinned() || (tracking === mode() ? range?.lock : null);
  function turn(t) {
    const p = state.view.position;
    return wrap180(Math.atan2(t.point.x-p.x,p.z-t.point.z)*180/Math.PI - state.view.heading);
  }
  function outside(t) {
    return t.point.distanceTo(state.view.position)>6000 || Math.abs(turn(t))>80;
  }
  state.navMap.setTargeting?.({
    get available() { return hasSurface() && !state.unarmed && !state.mission && !state.duel; },
    get point() { return range?.marked?.point; },
    clear() { range?.unmark(); },
    async pick(x,z,current) {
      if (!this.available || !await prepare() || !current() || !state.navMap.isOpen || !this.available) return false;
      if (!range.designate(x,z)) return false;
      selectSurface();
      tracking = 'ground';
      onSound(true);
      return true;
    },
  });
  async function cycle() {
    const view = state.view;
    if (blocked() || pending || !mode()) return;
    if (view.onGround) return caution($t('Hedef kilidi için önce havalan.'));
    if (holy(view.position.x,view.position.z)) return caution($t('Kutsal yerlerin yakınında silahlar kapalı.'));
    if (pinned()) {
      range.unmark();
      onSound(false);
      return announce($t('Serbest nişan'), '', 'info');
    }
    if (!range) {
      announce($t('Eğitim hedefleri hazırlanıyor…'), '', 'info');
      if (!await prepare() || blocked()) return;
    }
    tracking = mode();
    const t = range.cycle(view,tracking==='ground',tracking==='ir');
    if (t && tracking==='ir') {
      capture = .65;
      announce($t('Isı aranıyor'), 'IR · ACQ', 'info', .65);
      return;
    }
    onSound(!!t);
    if (t) announce($t('Kilitlendi'), labels[t.kind]);
    else announce($t('Serbest nişan'), '', 'info');
  }
  function update(dt, hide) {
    if (tracking !== mode()) {
      range?.unlock();
      tracking = mode();
    }
    range?.update(dt, state.view);
    if (hide || mode() !== 'gun' || state.view.onGround) pipper.hidden = true;
    else {
      camera.updateMatrixWorld();
      projected.set(-.36,-.35,-1000).applyQuaternion(state.view.quaternion).add(state.view.position).project(camera);
      pipper.hidden = projected.z > 1 || projected.z < -1 || Math.abs(projected.x) > .95 || Math.abs(projected.y) > .92;
      pipper.style.left = (50 + projected.x*50) + '%';
      pipper.style.top = (50 - projected.y*50) + '%';
    }
    const t = contact();
    const mark = pinned();
    if (!mark || hide) bearing.hidden = true;
    if (last !== t) {
      button.setAttribute('aria-pressed', String(!!t));
      capture = tracking === 'ir' ? .65 : .48;
      last = t;
    }
    const seeking = capture > 0;
    capture = Math.max(0, capture - dt);
    if (t && seeking && capture === 0 && tracking==='ir') announce($t('Isı kilidi'),labels[t.kind]);
    if (!t || hide) { if (!reticle.hidden) reticle.hidden = true; return; }
    camera.updateMatrixWorld();
    projected.copy(t.point).project(camera);
    const offscreen = projected.z > 1 || projected.z < -1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1;
    reticle.hidden = offscreen;
    if (mark) {
      bearing.hidden = !offscreen && !outside(mark);
      if (!bearing.hidden) {
        const angle = turn(mark), km = mark.point.distanceTo(state.view.position)/1000;
        const arrow = Math.abs(angle)<2 ? '↑' : angle<0 ? '←' : '→';
        bearing.textContent = 'TGT  ' + arrow + ' ' + Math.round(Math.abs(angle)) + '°  ' + km.toFixed(1) + ' KM';
      }
    }
    if (offscreen) return;
    reticle.classList.toggle('left', projected.x > .39 || (projected.y < -.1 && projected.x > -.4));
    // Keep the box on the target, but lift its caption above the touch weapon row.
    reticle.classList.toggle('low', projected.y < -.05);
    if (projected.y < -.05) {
      reticle.style.setProperty('--gkw-below', (50 + projected.y * 50) + 'dvh');
      reticle.style.setProperty('--gkw-right', (50 - projected.x * 50) + 'dvw');
    }
    reticle.classList.toggle('deck', state.cameraRig.view === 'cockpit');
    reticle.classList.toggle('seek', capture > 0);
    reticle.style.left = (50 + projected.x * 50) + '%';
    reticle.style.top = (50 - projected.y * 50) + '%';
    const id = String(range.targets.indexOf(t) + 1).padStart(2, '0');
    const tag = mark ? 'TGT' : (tracking==='ir' ? 'IR ' : '') + (capture > 0 ? 'ACQ' : 'TRK');
    const distance = (t.point.distanceTo(state.view.position) / 1000).toFixed(1);
    const text = state.cameraRig.view === 'cockpit' ? tag + ' ' + id + '\n' + distance + ' KM'
      : tag + ' ' + id + '\n' + codes[t.kind] + '\n' + distance + ' KM';
    if (caption.textContent !== text) caption.textContent = text;
    health.style.width = (100 * t.hp / t.max) + '%';
  }
  function reset() { ++sequence; pending = false; range?.clear(); reticle.hidden = bearing.hidden = pipper.hidden = true; }
  return { cycle, update, reset, get lock() { return contact(); },
    get marked() { return range?.marked; },
    get outside() { const mark = pinned(); return mark && outside(mark); },
    get acquiring() { return !!this.lock && tracking==='ir' && capture > 0; }, get pending() { return pending; },
    hit: (point, strength) => range?.hit(point, strength), dispose() { reset(); state.navMap.setTargeting?.(null); reticle.remove(); bearing.remove(); pipper.remove(); } };
}
