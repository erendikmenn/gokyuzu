// "Sinematik": the refuelling as a film. The boom operator's window and a few outside cameras, cut like an editor would:
// the operator for the moments that matter, the others in between. It only overrides the finished camera of the frame, so
// the player's own camera mode is untouched and simply back when it ends.
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

const DEG = Math.PI / 180, UP = new Vector3(0, 1, 0);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const LABEL = { operator: 'Bom operatörü', wing: 'Tanker kanadı', spine: 'Alıcının sırtı', side: 'Yandan', below: 'Alttan', arrival: 'Yaklaşma', escort: 'GÖK-01' };
const CUTS = {
  join: ['escort', 'arrival', 'below'], near: ['operator', 'arrival', 'below', 'side'], link: ['operator', 'spine', 'wing', 'operator', 'side', 'below'],
  leave: ['operator', 'side', 'wing'], home: ['homeSide', 'homeFront', 'homeHigh'],
};
const HOLD = { operator: 13, spine: 8, wing: 8, side: 9, below: 8, arrival: 9, escort: 9, homeSide: 11, homeFront: 9, homeHigh: 11 };

const CSS = `
.gkrf-cine { position:absolute; inset:0; pointer-events:none; color:#eef6fb; font-family:var(--gk-sans,system-ui,sans-serif); z-index:3 }
.gkrf-cine[hidden] { display:none }
.gkrf-cine i { position:absolute; left:0; right:0; height:9.5%; background:#000 }
.gkrf-cine i:first-child { top:0 } .gkrf-cine i:nth-child(2) { bottom:0 }
.gkrf-cine p { position:absolute; margin:0; left:calc(26px + env(safe-area-inset-left,0px)); bottom:3%; font-size:13px; letter-spacing:.05em; opacity:.86 }
.gkrf-cine p b { font-weight:650; margin-right:10px } .gkrf-cine p span { opacity:.72; font-variant-numeric:tabular-nums }
.gkrf-cine button { position:absolute; right:calc(20px + env(safe-area-inset-right,0px)); bottom:2.2%; pointer-events:auto; cursor:pointer; font:600 12px/1 var(--gk-sans,system-ui,sans-serif);
  color:inherit; background:#ffffff14; border:1px solid #ffffff38; border-radius:8px; padding:8px 12px; touch-action:manipulation }
.gkrf-cine button kbd { font:700 10px/1 var(--gk-mono,monospace); opacity:.7; margin-left:7px }
html.gk-touch .gkrf-cine button kbd { display:none }
html.gk-touch .gkrf-cine button { padding:11px 14px } html.gk-touch .gkrf-cine p { font-size:11px }
html.gk-refuel-cine .gkh > *:not(.gkrf-cine) { visibility:hidden!important }
html.gk-refuel-cine .gkh > *:not(.gkrf-cine) * { visibility:hidden!important; pointer-events:none!important }
html.gk-refuel-cine .gk-birdmark { display:none!important }
`;

export function createCinema(hud, close, hotkey) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'gkrf-cine'; root.hidden = true;
  root.innerHTML = `<i></i><i></i><p><b></b><span></span></p><button type="button" data-qa="refuel-cine-close">Sinematikten çık<kbd>${hotkey}</kbd></button>`;
  hud.mountLayer(root);
  const title = root.querySelector('b'), text = root.querySelector('span'), button = root.querySelector('button');
  button.addEventListener('pointerdown', (e) => e.stopPropagation());
  button.addEventListener('click', (e) => { e.stopPropagation(); button.blur(); close(); });

  const eye = new Vector3(), look = new Vector3(), a = new Vector3(), b = new Vector3(), up = new Vector3(), q = new Quaternion(), qi = new Quaternion(), m4 = new Matrix4(), e = new Euler(0, 0, 0, 'YXZ');
  let shot = null, left = 0, age = 0, list = null, at = 0, clock = 0, shown = false, gazeX = 0, gazeY = 0;

  function cut(name) { shot = name; left = HOLD[name]; age = 0; }
  /** The next angle now (the camera key while the film runs). */
  function next() { if (!list) return; at = (at + 1) % list.length; cut(list[at]); }

  /** Rig point → world. */
  const rig = (s, x, y, z, out) => s.frame.world(out.set(x, y, z), out);
  /** Point of the receiver's model → world. */
  const own = (s, x, y, z, out) => out.set(x, y, z).applyQuaternion(s.view.quaternion).add(s.view.position);

  function aim(s) {
    const t = age, port = s.port, C = s.boom.contact;
    let fov = 45, near = 0.5;
    up.copy(UP);
    switch (shot) {
      case 'operator': {
        // he lies on his stomach and looks out of the pod's window; his head follows the receptacle a little
        const o = s.rig.anchors.operatorEye;
        o.updateWorldMatrix(true, false);
        o.matrixWorld.decompose(eye, q, a);
        const p = s.near ? port : s.view.position;
        b.copy(p).lerp(s.near ? s.tip : p, 0.35).sub(eye).applyQuaternion(qi.copy(q).invert());
        const yaw = clamp(Math.atan2(-b.x, -b.z), -0.3, 0.3), pitch = clamp(Math.atan2(b.y, Math.hypot(b.x, b.z)), -0.2, 0.2);
        const k = t === 0 ? 1 : 1 - Math.exp(-s.dt / 0.9);
        gazeX += (yaw * 0.6 - gazeX) * k; gazeY += (pitch * 0.5 - gazeY) * k;
        e.set(gazeY + Math.sin(clock * 1.7) * 0.0012, gazeX + Math.sin(clock * 1.1) * 0.0015, Math.sin(clock * 0.8) * 0.001);
        s.camera.position.copy(eye); s.camera.quaternion.copy(q).multiply(qi.setFromEuler(e));
        lens(s.camera, 62, 0.03);
        return;
      }
      case 'spine':   // from the top of his fin, over the open receptacle, up at the boom and the tanker
        own(s, 0.5, s.fin + 0.75, s.length * 0.42 + 1.6, eye);
        rig(s, 0, C.y * 0.36, C.z - 9, look); look.lerp(port, 0.2);
        up.set(0, 1, 0).applyQuaternion(s.frame.quaternion); fov = 66;
        break;
      case 'wing':    // under the tanker's left wing, looking aft along the engines
        rig(s, -12.6 + Math.sin(t * 0.1) * 0.3, -3.4, 5.5, eye); look.copy(s.tip).lerp(port, 0.6);
        up.set(0, 1, 0).applyQuaternion(s.frame.quaternion).lerp(UP, 0.5); fov = 44;
        break;
      case 'side':
        rig(s, 37 - t * 0.5, -4.5 + t * 0.25, 27 - t * 0.7, eye); rig(s, 0, -3.6, 15, look); look.lerp(port, 0.3); fov = 50;
        break;
      case 'below':
        rig(s, -13 + t * 0.35, -15.5, 45 - t * 0.5, eye); rig(s, 0, -2.5, 15, look); look.lerp(port, 0.35); fov = 52;
        break;
      case 'arrival': // from the tanker: the fighter grows out of the distance
        rig(s, 15, -1.2, 9, eye); look.copy(s.view.position);
        fov = clamp(2 * Math.atan(26 / Math.max(eye.distanceTo(look), 10)) / DEG, 1.6, 52);
        break;
      case 'homeSide': rig(s, -46 + t, Math.max(3, 6 - t * 0.2), 26 - t * 1.6, eye); rig(s, 0, 0.6, 0, look); fov = 46; break;
      case 'homeFront': rig(s, 17, 1.8, -48 + t * 0.6, eye); rig(s, 0, 0.8, -4, look); fov = 42; break;
      case 'homeHigh': rig(s, 24, 17, 58 - t, eye); rig(s, 0, 0, -14, look); fov = 50; break;
      default:        // escort: beside the receiver, the tanker somewhere ahead
        own(s, 13 - t * 0.35, 2.6, -9 - t * 0.3, eye); own(s, 0, 0.4, -0.5, look); fov = 48;
    }
    const floor = s.ground(eye.x, eye.z) + 2;
    if (eye.y < floor) eye.y = floor;
    s.camera.position.copy(eye);
    s.camera.quaternion.setFromRotationMatrix(m4.lookAt(eye, look, up));
    lens(s.camera, fov, near);
  }
  function lens(camera, fov, near) {
    // a tall phone screen sees as much to the sides as a wide one
    const f = camera.aspect < 1.4 ? 2 * Math.atan(Math.tan(fov * DEG / 2) * 1.4 / camera.aspect) / DEG : fov;
    if (camera.fov !== f || camera.near !== near) { camera.fov = f; camera.near = near; camera.updateProjectionMatrix(); }
  }

  return {
    next,
    get shot() { return shown ? shot : null; },
    /** Hides the instruments and shows the bars (off: everything is as it was). */
    show(on) {
      if (on === shown) return;
      shown = on; root.hidden = !on;
      document.documentElement.classList.toggle('gk-refuel-cine', on);
      if (!on) { list = null; shot = null; }
    },
    /** scene: { stage: 'join' | 'near' | 'link' | 'leave' | 'home', dt, camera, frame, rig, boom, tip, port, view, … }. */
    frame(s, caption) {
      clock += s.dt; age += s.dt; left -= s.dt;
      const want = CUTS[s.stage];
      if (want !== list) { const first = !list || s.stage !== 'leave'; list = want; at = 0; if (first || !shot) cut(list[0]); }
      else if (left <= 0) next();
      aim(s);
      const name = LABEL[shot] || 'GÖK-01';
      if (title.textContent !== name) title.textContent = name;
      if (text.textContent !== caption) text.textContent = caption;
    },
    dispose() { style.remove(); root.remove(); document.documentElement.classList.remove('gk-refuel-cine'); },
  };
}
