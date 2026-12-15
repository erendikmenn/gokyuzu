// Two-pilot light challenge. Only the server commits countdown, time,
// score, shield and rematch decisions. This file displays its last state.
import * as THREE from 'three';
import { injectCSS } from '../ui/styles.js';
import { GOAL } from '../duel/rules.js';
import { PILOTS, TAG_ARC } from './protocol.js';
import { hide, setText } from './markers.js';
import { seatColour } from './invite.js';

const CSS = `
.gko-game{position:absolute;inset:0;pointer-events:none}
.gko-score{position:absolute;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;
  top:clamp(48px,6vh,90px);left:50%;transform:translateX(-50%);border-radius:12px;padding:6px 13px;
  background:#081827ed;border:1px solid #7397ac70;box-shadow:0 4px 17px #07131a26}
.gko-score strong{display:flex;gap:9px;justify-content:space-between;align-items:center;
  white-space:nowrap;font-size:13px;color:var(--own)}
.gko-score strong:last-child{color:var(--peer)}
.gko-score b{font:750 21px var(--gk-mono)}
.gko-score time{font:780 17px var(--gk-mono);color:#fff;padding:4px 10px;background:#263c4d;border-radius:6px}
.gko-game .gko-count{position:absolute;left:50%;top:35%;transform:translate(-50%,-50%);
  color:white;font:800 64px var(--gk-display);text-shadow:0 4px 16px #142737}
.gko-tagcard{position:absolute;left:50%;top:50%;width:min(435px,87vw);transform:translate(-50%,-50%);
  padding:22px;border-radius:18px;border:1px solid #94cdd26b;background:#081827f5;
  box-shadow:0 12px 54px #00101a60;pointer-events:auto;text-align:center}
.gko-tagcard small{font:740 11px var(--gk-mono);letter-spacing:1.8px;color:#8aefde}
.gko-tagcard h2{font:790 28px/1.1 var(--gk-display);margin:9px 0;letter-spacing:-.7px}
.gko-tagcard p{font-size:14px;line-height:1.52;margin:0 0 17px;color:#c8ddeb}
.gko-tagcard div{display:flex;justify-content:center;gap:8px}
.gko-tagcard button{min-height:43px;padding:9px 15px}
.gko-tagcard button.gko-ready:not(:disabled){color:#10232a;background:#7ce9d4}
.gko-ring{position:absolute;top:0;left:0;width:160px;height:160px;border-radius:50%;border:2px dashed #f7ffffad;
  box-shadow:0 0 0 1px #07163455,inset 0 0 0 1px #07163455;will-change:transform}
.gko-ring.gko-locked{border:2px solid var(--own);box-shadow:0 0 16px #73f1dc55,inset 0 0 30px #73f1dc22}
.gko-points{position:absolute;bottom:max(24px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);
  display:grid;gap:5px;min-width:228px;background:#081827e0;border-radius:13px;padding:8px 10px;
  border:1px solid #91b7c76e;text-align:center}
.gko-points strong{font-size:13px;line-height:1.25}
.gko-points .gko-meter{height:5px;border-radius:4px;background:#66809480;overflow:hidden}
.gko-meter i{display:block;height:100%;background:var(--own);transform:scaleX(0);transform-origin:left}
.gko-points .gko-binds{display:grid;gap:6px;grid-template-columns:1fr 1fr}
.gko-points button{font-size:12px;min-height:36px;padding:6px 9px}
.gko-points [aria-pressed=true]{color:#7af4de;background:#1a4746;border-color:#79e6ca77}
.gko-points button[data-guard]{background:#25637c;color:white;opacity:1}
.gko-threat{position:absolute;left:50%;top:calc(clamp(48px,6vh,90px) + 50px);transform:translateX(-50%);
  color:#ffe2c7;font-size:13px;white-space:nowrap;padding:5px 10px;background:#552619e0;border-radius:8px}
.gko-touch .gko-score{gap:6px;top:29px;padding:3px 7px}
.gko-touch .gko-score b{font-size:17px}
.gko-touch .gko-score time{font-size:14px;padding:3px 5px}
.gko-touch .gko-score strong{font-size:11px;gap:5px}
.gko-touch .gko-threat{top:65px;font-size:11px}
.gko-touch .gko-tagcard{padding:15px}
.gko-touch .gko-tagcard p{font-size:13px;margin-bottom:12px}
.gko-touch .gko-tagcard h2{font-size:23px}
.gko-touch .gko-points{padding:5px 7px;gap:3px;min-width:196px;bottom:max(8px,env(safe-area-inset-bottom))}
.gko-touch .gko-points button{min-height:41px}
.gko-touch .gko-points strong{font-size:11px}
.gko-flight.gko-touch.gko-tag .gko-chip{left:calc(50% - 144px);width:41px;height:41px;top:auto;bottom:14px;
  min-width:41px;min-height:41px;padding:9px;justify-content:center}
.gko-touch.gko-tag .gko-chip :is(span,small){display:none}
/* A second tap at the room icon must never fall on the leave action underneath it. */
.gko-touch.gko-tag .gko-leave{justify-self:center;width:min(180px,100%)}
.gko-flight.gko-touch.gko-playing .gko-echo{top:auto;bottom:26%;left:50%;transform:translateX(-50%)}
@media(max-height:435px){
  .gko-tagcard{padding:12px;max-width:64vw}
  .gko-tagcard p{font-size:12px;margin-bottom:8px}
  .gko-tagcard h2{font-size:21px;margin:5px 0}
}
`;

const seconds = (ms) => Math.max(0, Math.ceil(ms / 1000));
const pad = (s) => String(s).padStart(2, '0');
const stamp = (s) => pad(Math.floor(s / 60)) + ':' + pad(s % 60);
const radius = Math.tan(TAG_ARC * Math.PI / 180);

export function tagOverlay({ state, session, touch, leave, shield, ready, hud }) {
  injectCSS('online-tag', CSS);
  // A phase change can land between touchstart and click. Keep the room button in the same place throughout.
  hud.root.classList.add('gko-tag');
  const me = session.id, peer = 1 - me;
  const game = document.createElement('div');
  game.className = 'gko-game';
  game.style.setProperty('--own', seatColour(me));
  game.style.setProperty('--peer', seatColour(peer));
  game.innerHTML = `
    <div class="gko-ring" hidden></div>
    <div class="gko-score" hidden>
      <strong>SEN <b>0</b></strong><time>02:00</time>
      <strong><b>0</b> ${PILOTS[peer]}</strong>
    </div>
    <div class="gko-count" role="status" hidden></div>
    <div class="gko-tagcard" hidden>
      <small>IŞIK DÜELLOSU</small>
      <h2 role="status"></h2><p></p>
      <div>
        <button class="gko-exit">Menüye dön</button>
        <button class="gko-share">Davet et</button>
        <button class="gko-ready">Hazırım</button>
      </div>
    </div>
    <div class="gko-points" hidden>
      <strong></strong><div class="gko-meter"><i></i></div>
      <div class="gko-binds">
        <button class="gko-light"></button>
        <button class="gko-shield">Kalkan</button>
      </div>
    </div>
    <div class="gko-threat" hidden></div>`;
  hud.root.appendChild(game);
  const q = (s) => game.querySelector(s);
  const card = q('.gko-tagcard'), count = q('.gko-count'), steps = q('.gko-points'), score = q('.gko-score');
  const status = q('.gko-points strong'), meter = q('.gko-meter i'), clock = q('time');
  const mine = q('.gko-score b'), other = q('.gko-score strong:last-child b');
  const alert = q('.gko-threat'), action = q('.gko-ready'), invite = q('.gko-share');
  const heading = q('h2'), info = q('p'), light = q('.gko-light'), barrier = q('.gko-shield');
  const ring = q('.gko-ring');
  const point = new THREE.Vector3(), camera = state.camera;
  let automatic = touch, active = false, size = 0, old = null;
  function setAuto(value) {
    automatic = value;
    light.setAttribute('aria-pressed', String(value));
    setText(light, value ? 'Işık · oto' : touch ? 'Işığı aç' : 'Işık · Boşluk');
    light.title = 'Otomatik ışığı aç veya kapat';
  }
  setAuto(automatic);
  light.addEventListener('click', () => setAuto(!automatic));
  barrier.addEventListener('click', shield);
  action.addEventListener('click', ready);
  invite.addEventListener('click', () => hud.toggle(true, true));
  q('.gko-exit').addEventListener('click', leave);

  function refresh() {
    const r = session.round, phase = session.online && r ? r.phase : session.status;
    const running = phase === 'run', waiting = phase === 'waiting', result = phase === 'result';
    const countdown = phase === 'countdown';
    active = running || countdown;
    hud.root.classList.toggle('gko-playing', active);
    hide(card, active);
    hide(count, !countdown);
    hide(steps, !running);
    hide(score, !(active || result));
    hide(ring, !running);
    hide(alert, !running);
    if (r) {
      setText(clock, (r.extra ? '+' : '') + stamp(seconds(countdown ? 0 : r.time)));
      hide(clock, countdown);
      setText(mine, String(r.score[me]));
      setText(other, String(r.score[peer]));
      if (running && old?.phase === 'run' && old.round === r.round &&
          (old.score[me] !== r.score[me] || old.score[peer] !== r.score[peer])) {
        hud.tell(old.score[me] < r.score[me] ? 'Bir puan aldın!' : PILOTS[peer] + ' bir puan aldı.');
      }
      old = r;
    }
    if (countdown) {
      setText(count, String(Math.max(1, seconds(r.time))));
      return;
    }
    if (!running) {
      hide(invite, !waiting || session.pilots.length >= 2);
      hide(action, !(waiting || result) || r.ready[me]);
      setText(action, result ? 'Tekrar oyna' : 'Hazırım');
      if (result) {
        const win = r.result.winner;
        setText(heading, win === -1 ? 'Berabere' : win === me ? 'Kazandın!' : PILOTS[peer] + ' kazandı');
        const hint = r.ready[me] ? 'Yeni tur için diğer pilot bekleniyor.'
          : r.ready[peer] ? PILOTS[peer] + ' yeni tura hazır.' : 'Tekrar oynamak için iki pilotun da hazır olması gerekir.';
        setText(info, (r.result.reason === 'crash' ? 'Bir pilotun uçuşu sona erdi. ' : '') + hint);
      } else if (waiting) {
        setText(heading, r.ready[me] ? 'Diğer pilot bekleniyor' : 'Yeni tura hazır mısın?');
        setText(info, 'Diğer pilotu çemberde tut.' + (touch ? ' Işık otomatik yanar. Kalkanla korun.' :
          ' Işık için Boşluk tuşunu basılı tut. Enter ile kalkanı aç.') + ' İlk ' + GOAL + ' puanı alan kazanır.');
      } else if (phase === 'closed') {
        setText(heading, 'Oturum sona erdi'); setText(info, session.message);
      } else {
        setText(heading, phase === 'retry' ? 'Bağlantı yenileniyor…' : 'Uçuş beklemede');
        setText(info, 'İki pilot da geri dönünce tur devam edecek.');
      }
      return;
    }
    const protectedNow = r.shield[me] > 0;
    const warn = r.shield[peer] > 0 ? 'Diğer pilotun kalkanı açık' : r.aligned[peer] ? 'Çemberdesin · Kalkanı kullan' : '';
    hide(alert, !warn);
    if (warn) setText(alert, warn);
    setText(status, protectedNow ? 'Kalkan açık' : r.cooldown > 0 ? 'Işık yenileniyor' : !r.aligned[me] ?
      'Diğer pilotu çemberde tut' : automatic || r.meter[me] ? 'Işık · ' + r.meter[me] + '%' : 'Boşluk tuşunu basılı tut');
    meter.style.transform = 'scaleX(' + r.meter[me] / 100 + ')';
    ring.classList.toggle('gko-locked', r.aligned[me]);
    barrier.disabled = r.rest[me] > 0;
    barrier.toggleAttribute('data-guard', protectedNow);
    setText(barrier, protectedNow ? 'Açık · ' + seconds(r.shield[me]) + ' sn' : barrier.disabled
      ? 'Kalkan · ' + seconds(r.rest[me]) + ' sn' : touch ? 'Kalkan' : 'Kalkan · Enter');
  }

  function update() {
    if (!active || session.round?.phase !== 'run') return;
    const f = state.view;
    // The light follows the aircraft's visual axis, even in an orbit view.
    point.set(0, 0, -550).applyQuaternion(f.quaternion).add(f.position);
    point.applyMatrix4(camera.matrixWorldInverse);
    const behind = point.z >= -.1;
    hide(ring, behind);
    if (behind) return;
    point.applyMatrix4(camera.projectionMatrix);
    const d = Math.round(Math.min(innerHeight * .74, innerHeight * camera.projectionMatrix.elements[5] * radius));
    if (d !== size) { ring.style.height = ring.style.width = d + 'px'; size = d; }
    ring.style.transform = 'translate3d(' + Math.round((1 + point.x) * innerWidth / 2 - d / 2) + 'px,'
      + Math.round((1 - point.y) * innerHeight / 2 - d / 2) + 'px,0)';
  }
  return { refresh, update, get automatic() { return automatic; } };
}
