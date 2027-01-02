// Online flight controls, sight and effects. The only messages sent are
// buttons. Draw a shot, change health or restart only on the room's word.
import { Vector3 } from 'three';
import { $t } from '../i18n/index.js';
import { el } from '../ui/util.js';
import { shared } from '../ui/shared.js';
import { injectCSS } from '../ui/styles.js';
import { createFx } from '../weapons/fx/index.js';
import { createFxSound } from '../weapons/fx/sound.js';
import { createRadar, radarStyle } from './radar.js';
import { createLoss } from './loss.js';
import { MAX_PLAYERS } from './protocol.js';
import { GUN, MISSILE, FLARE, GUN_MS, RELOAD_MS, armed } from './armament.js';

const style = `
.gko-arms:not([hidden]){position:absolute;display:flex;align-items:center;gap:5px;right:calc(16px * var(--ps,1));top:calc(109px * var(--ps,1));padding:4px;border:1px solid #bddef03d;border-radius:6px;background:#05111dc9;pointer-events:auto;box-shadow:0 3px 15px #0004}
.gko-arms button{display:flex;align-items:center;gap:6px;min-height:34px;position:relative;border-radius:3px;touch-action:none;user-select:none;-webkit-touch-callout:none;background:#e5f6ff0d;color:#dff6ff;border:1px solid #d1e2ea30;font-weight:750;padding:0 10px}
.gko-arms button:active,.gko-arms button[data-on=yes]{background:#ffb068;color:#101a1f}
.gko-arms button:disabled{color:#a0b0bc}
.gko-arms button:last-child:after{content:'';position:absolute;bottom:0;left:0;right:0;height:2px;background:#8effd3;transform-origin:left;transform:scaleX(var(--reload,1))}
.gko-arms kbd{color:inherit;font:600 12px var(--gk-mono);border:1px solid currentColor;border-radius:4px;padding:1px 4px}
.gko-hull{text-align:center;font:700 13px var(--gk-mono);color:#a8f3da;padding:0 6px}
.gko-hull small{display:block;font-size:10px;color:#b8cbd0}
.gko-hull[data-low=yes]{color:#ff967d}
.gko-aim{position:absolute;width:21px;height:21px;left:0;top:0;box-sizing:border-box;border:1.5px solid #ceffec;border-radius:50%;filter:drop-shadow(0 1px 2px #00171a);pointer-events:none}
.gko-aim:before{content:'';position:absolute;left:50%;top:50%;width:3px;height:3px;border-radius:50%;background:#ceffec;transform:translate(-50%,-50%)}
.gko-aim[data-lock=yes]{border-color:#ffae72;box-shadow:0 0 0 3px #ff742640}
.gko-aim span{position:absolute;top:26px;left:50%;transform:translateX(-50%);white-space:nowrap;color:#ffd5a3;font:700 12px var(--gk-mono);text-shadow:0 1px 3px #000}
.gko-alert{position:absolute;top:24%;left:50%;transform:translateX(-50%);color:#ffe0bd;background:#631d16df;padding:6px 10px;border-radius:6px;white-space:nowrap}
.gk-touch .gko-arms{top:auto;bottom:var(--gkx-arms-b);right:var(--gkx-arms-r)}
.gk-touch .gko-arms kbd{display:none}
.gk-touch .gko-arms button{padding:0 8px;min-height:44px}
.gk-touch .gko-hull{font-size:11px;padding:0 3px}
`;

export function createCombat({ client, state, root, self, others, scene, camera, canvas, quality, audio, hud, navMap, restart, webgl, view, panel }) {
  injectCSS('online-combat', style + radarStyle);
  const bar = el('div', 'gko-arms', root), hull = el('div', 'gko-hull', bar);
  const health = el('b', '', hull), tally = el('small', '', hull);
  function button(label, key, code) {
    const b = el('button', '', bar);
    b.type = 'button'; b.setAttribute('aria-keyshortcuts', code);
    el('span', '', b, label); el('kbd', '', b, key);
    b.addEventListener('mousedown', (e) => e.preventDefault());
    return b;
  }
  const select = button($t('KİLİT'), '↵', 'Enter');
  const gun = button($t('TOP','weapon'), '1', '1'), rocket = button($t('FÜZE'), '⌫', 'Backspace');
  const aim = el('div', 'gko-aim', root), alert = el('div', 'gko-alert', root);
  alert.setAttribute('role', 'status');
  bar.hidden = aim.hidden = alert.hidden = true;
  const dir = new Vector3(), a = new Vector3(), b = new Vector3();
  const channels = Array.from({ length: MAX_PLAYERS }, () => ({ pos: new Vector3(), to: new Vector3(), velocity: new Vector3(), live: false, until: 0 }));
  const fx = webgl ? createFx(scene, { quality, camera }) : null;
  let held = false, next = 0, ready = 0, sound, tried = false, down = false, gone = false;
  const at = (slot) => slot === client.slot ? state.view.position : others.get(slot)?.pose.pos;
  const blocked = () => !state.readyAt || state.leaving || state.paused || state.halted || state.helpVisible || navMap.isOpen ||
    state.ffc?.panel?.isOpen || shared.modalOpen || state.simHost.resetting || document.hidden || client.link !== 'on' || !armed(self());
  const canDefend = () => !blocked() && !self()?.runway && !self()?.protectedMs && !state.view.crashed && !state.view.onGround && self()?.hp > 0;
  const can = () => canDefend() && !panel();
  const loaded = (t) => t >= ready && !channels[client.slot]?.live;
  const release = () => { held = false; gun.dataset.on = 'no'; };
  function shoot() {
    const t = performance.now();
    if (t >= next && client.action(GUN)) next = t + GUN_MS + 4;
  }
  function press() { if (can()) { held = true; gun.dataset.on = 'yes'; shoot(); } }
  function launch() {
    if (!can() || !loaded(performance.now())) return;
    const slot = radar.fire();
    if (slot == null) say($t('Hedefi burnunun önüne al · en fazla 6 km'));
    else client.action(MISSILE, slot);
  }
  function key(e) {
    const fire = e.code === 'Digit1' || e.code === 'Numpad1';
    if (fire && e.type === 'keyup') release();
    const acquire = e.code === 'Enter' || e.code === 'NumpadEnter';
    if (acquire && e.target?.tagName === 'BUTTON') return;
    if ((!fire && !acquire && e.code !== 'Backspace') || e.isComposing || e.altKey || e.metaKey || e.target?.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || !can()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) { if (fire) press(); else if (acquire) radar.toggle(); else launch(); }
  }
  for (const k of ['keydown', 'keyup']) window.addEventListener(k, key, true);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);
  for (const k of ['pointerdown', 'mousedown', 'touchstart']) bar.addEventListener(k, (e) => e.stopPropagation());
  gun.addEventListener('pointerdown', (e) => { if (e.button === 0) { gun.setPointerCapture?.(e.pointerId); press(); } });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) gun.addEventListener(k, release);
  gun.onclick = (e) => { if (!e.detail && can()) shoot(); gun.blur(); };
  select.onclick = () => { radar.toggle(); select.blur(); };
  rocket.onclick = () => { launch(); rocket.blur(); };

  function end(ch) {
    ch.motor?.end(); ch.voice?.end();
    ch.live = false; ch.motor = ch.voice = null;
  }
  function stop(ch) {
    ch.flash?.end(); ch.sound?.end();
    ch.until = 0; ch.flash = ch.sound = null;
  }
  function clear() {
    release(); ready = 0;
    for (const ch of channels) { stop(ch); end(ch); }
    fx?.clear(); sound?.clear();
  }
  const say = (s) => hud.showMessage(s, 1800);
  const radar = createRadar({ client, state, root, self, others, camera, canvas, aim, can, loaded, say });
  const loss = createLoss({ root, client, others, state, fx, camera });
  let protectedUntil = performance.now() + (self()?.protectedMs || 0);
  client.on('players', () => { protectedUntil = performance.now() + (self()?.protectedMs || 0); });
  client.on('link', (link) => { if (link !== 'on') clear(); });
  client.on('combat', (m) => {
    if (gone) return;
    const ch = channels[m.from], p = at(m.from), target = at(m.to), own = m.from === client.slot;
    switch (m.kind) {
      case 'no-lock': say($t('Hedefi burnunun önüne al · en fazla 6 km')); break;
      case 'gun':
        if (!p) break;
        b.fromArray(m.end); dir.subVectors(b,p).normalize();
        fx?.tracer(a.copy(p).addScaledVector(dir, 7), b, .11, .15);
        ch.until = performance.now() + 145; ch.flash ??= fx?.gun(); ch.sound ??= sound?.cannon();
        break;
      case 'launch':
        end(ch); ch.pos.fromArray(m.pos); ch.to.copy(ch.pos); ch.velocity.setScalar(0);
        ch.live = true; ch.expires = performance.now() + 9000; ch.target = m.to; ch.motor = fx?.motor(); ch.voice = sound?.motor();
        if (own) { ready = performance.now() + RELOAD_MS; sound?.clunk(ch.pos); }
        break;
      case 'flight': if (ch.live) ch.to.fromArray(m.pos); break;
      case 'end': end(ch); break;
      case 'flare': if (p && !own) fx?.airBurst(p, null, .22, 0); break;
      case 'hit':
        if (!m.hp) loss.hit(m);
        if (target) {
          fx?.airBurst(target, null, m.hp ? .35 : 1.6, m.hp ? 0 : .65);
          if (!m.hp) fx?.debris(target, null, 1);
          sound?.explosion(target, m.hp ? .35 : 1.6);
        }
        if (own && !m.hp) say($t('Hedef düştü'));
        if (m.to === client.slot) { if (!m.hp) { down = true; release(); } else say($t('Vuruldun') + ' · ' + m.hp + '%'); }
        break;
      case 'return':
        others.get(m.to)?.track.again();
        if (m.to === client.slot) { down = false; release(); restart(m.runway); }
        break;
    }
  });

  function show(dt, list) {
    const f = state.view, me = self(), t = performance.now();
    if (!tried && audio?.context && audio.input) {
      tried = true;
      try {
        sound = createFxSound({ context: audio.context, out: audio.input, phone: quality.deviceClass === 'phone' });
        sound.ready.catch(() => {});
      } catch { /* no sound device */ }
    }
    const active = can();
    if (held) { if (active) shoot(); else release(); }
    down = me?.hp === 0;
    bar.hidden = !active || hud.mode === 'off';
    loss.frame(me, list);
    hud.element.classList.toggle('gko-down', down);
    radar.update(!bar.hidden, t);
    if (!bar.hidden) {
      const text = me.hp + '%', score = '✦ ' + me.score;
      if (health.textContent !== text) { health.textContent = text; hull.dataset.low = me.hp <= 30 ? 'yes' : 'no'; }
      if (tally.textContent !== score) tally.textContent = score;
      rocket.disabled = !loaded(t);
      rocket.style.setProperty('--reload', Math.min(1, Math.max(0, 1 - (ready - t) / RELOAD_MS)));
      select.dataset.on = me.mark != null ? 'yes' : 'no';
      const labelLock = me.mark != null ? $t('Bırak') : $t('KİLİT');
      if (select.firstChild.textContent !== labelLock) select.firstChild.textContent = labelLock;
    }
    let incoming = false;
    for (let i = 0; i < channels.length; i++) {
      const ch = channels[i];
      if (ch.until) {
        const p = at(i), q = i === client.slot ? f.quaternion : others.get(i)?.pose.quat;
        if (t >= ch.until || !p || !q) stop(ch);
        else {
          dir.set(0,0,-1).applyQuaternion(q);
          a.copy(p).addScaledVector(dir, 7); a.y -= .35;
          ch.flash?.move(a, dir, 1); ch.sound?.move(a, i === client.slot ? f.velocity : others.get(i).pose.vel, 1);
        }
      }
      if (ch.live && (t >= ch.expires || (!at(i) || !at(ch.target)) || (i !== client.slot && !others.get(i)?.player.here))) end(ch);
      if (ch.live) {
        incoming ||= ch.target === client.slot;
        a.copy(ch.pos); ch.pos.lerp(ch.to, 1 - Math.exp(-dt * 23));
        ch.velocity.subVectors(ch.pos, a).multiplyScalar(1 / Math.max(.001, dt));
        dir.copy(ch.velocity).normalize();
        ch.motor?.move(ch.pos, dir, 1); ch.voice?.move(ch.pos, ch.velocity, 1);
      }
    }
    const threat = !down && !blocked() && client.players.find(p => p.here && p.mark === client.slot && p.hp > 0 && (!me.team || p.team !== me.team) && armed(p));
    const safe = me?.runway || me?.protectedMs;
    alert.hidden = down || !(safe || incoming || threat);
    if (!alert.hidden) {
      alert.dataset.danger = incoming ? 'yes' : 'no';
      alert.dataset.safe = safe ? 'yes' : 'no';
      const text = me.runway ? $t`Kalkış · ${me.runway} · Pist sende` :
        me.protectedMs ? $t`Görünmez · ${Math.max(0, Math.ceil((protectedUntil - t) / 1000))} sn` :
        incoming ? $t('Füze geliyor · Boşluk / FLARE') : $t`RADAR KİLİDİ · ${threat.name}`;
      if (alert.textContent !== text) alert.textContent = text;
    }
    fx?.update(dt, f.position);
    sound?.update(camera, f.velocity, view() === 'cockpit', dt);
  }
  return {
    show, release,
    flare() { if (canDefend()) client.action(FLARE); },
    async prepare() { if (fx && state.renderer) await fx.prepare(state.renderer); },
    dispose() {
      gone = true; radar.dispose(); loss.clear(); clear(); sound?.dispose(); fx?.dispose();
      for (const k of ['keydown', 'keyup']) window.removeEventListener(k, key, true);
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', release);
    },
  };
}
