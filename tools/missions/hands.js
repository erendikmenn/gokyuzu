// The pilot's hands: from what the head wants (pilot.js: pitch, roll, yaw, lever, brake, press) to what a player really touches. Three pairs,
// and none knows the flight model: 'keys' presses and lets go keyboard keys, 'pad' is a gamepad with the browser's standard layout, 'touch' puts
// fingers on the on-screen stick and slider. The game's own input code (src/flight/input.js, src/ui/touch.js) does the rest.
// No imports: runs in the page and in Node.
//
//   const h = createHands(kind, { target: window, state: () => input.state, detent: () => 0.9 | null, category, doc })
//   h.move(want)   every frame before the game's   ·   h.letGo()
const KEYS = {
  gear: 'KeyG', flapsDown: 'KeyF', flapsUp: 'KeyV', speedbrake: 'KeyK', autopilot: 'KeyO', reverser: 'KeyN', camera: 'KeyC', view: 'KeyT', emergency: 'KeyI', reset: 'KeyR', pause: 'KeyP', canopy: 'KeyU',
  refuel: 'F2', refuelPilot: 'F3', challenge: 'Enter',
};
const PAD = { flare: 0, flapsDown: 1, flapsUp: 2, camera: 3, LB: 4, RB: 5, LT: 6, RT: 7, reset: 8, pause: 9, reverser: 10, view: 11, gear: 12, speedbrake: 13, autopilot: 14, hud: 15 };
const TOUCH = { gear: 'TAKIM', flapsDown: 'FLAP ▼', flapsUp: 'FLAP ▲', speedbrake: 'H.FREN', autopilot: 'AP|ASKIDA TUT', camera: 'KAMERA', view: 'KOKPİT', emergency: 'ACİL', reverser: 'DUMAN|REV', flare: 'FLARE' };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** x with k·x + (1 − k)·x³ = v: what a stick must show for the input code's curve to give v. */
function uncurve(v, k) { const a = Math.min(1, Math.abs(v)); let x = a; for (let i = 0; i < 8; i++) x -= (k * x + (1 - k) * x * x * x - a) / (k + 3 * (1 - k) * x * x); return Math.sign(v) * clamp(x, 0, 1); }

function keys({ target, state, detent, Key }) {
  const down = new Set();
  const make = Key || ((type, code) => new KeyboardEvent(type, { code, key: code.replace(/^Key/, '').toLowerCase(), bubbles: true, cancelable: true }));
  const set = (code, on) => { if (on === down.has(code)) return; if (on) down.add(code); else down.delete(code); target.dispatchEvent(make(on ? 'keydown' : 'keyup', code)); };
  const tapped = [];
  /** A key held while the axis is short of what is wanted: with the ramp of input.js a tap is a small correction. */
  const axis = (v, now, plus, minus) => {
    const up = v > 0.06 && now < v - 0.04, dn = v < -0.06 && now > v + 0.04;
    set(plus, up); set(minus, dn);
  };
  let thr = 0, thrDown = 0;
  return {
    kind: 'keys', down,
    move(w) {
      const s = state();
      while (tapped.length) set(tapped.pop(), false);
      axis(w.pitch, s.pitch, 'KeyS', 'KeyW'); axis(w.roll, s.roll, 'KeyD', 'KeyA'); axis(w.yaw, s.yaw, 'KeyE', 'KeyQ');
      if (w.lever != null) {
        const d = w.lever - s.throttle, det = detent(), at = det != null && Math.abs(s.throttle - det) < 1e-6;
        let dirn = Math.abs(d) < 0.03 ? 0 : Math.sign(d);
        // through the afterburner's stop only with a fresh press
        if (at && dirn > 0 && thr > 0 && thrDown > 3) dirn = 0; if (at && dirn < 0 && thr < 0 && thrDown > 3) dirn = 0;
        thrDown = dirn === thr ? thrDown + 1 : 0; thr = dirn;
        set('KeyX', dirn > 0); set('KeyZ', dirn < 0);
      } else { set('KeyX', false); set('KeyZ', false); }
      set('KeyB', w.brake > 0.2);
      if (w.flare) { set('Space', true); tapped.push('Space'); }
      for (const p of w.press) if (KEYS[p]) { set(KEYS[p], true); tapped.push(KEYS[p]); }
    },
    letGo() { for (const c of [...down]) set(c, false); },
  };
}

function pad({ state, detent, category }) {
  const DEAD = 0.12, buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }));
  const P = { id: 'test pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons, timestamp: 0 };
  const curve = (v) => (Math.abs(v) < 0.005 ? 0 : Math.sign(v) * (DEAD + (1 - DEAD) * Math.abs(uncurve(v, 0.35))));
  const btn = (i, v) => { buttons[i].value = v; buttons[i].pressed = v > 0.1; };
  let rest = 0;
  const nav = globalThis.navigator;
  try { Object.defineProperty(nav, 'getGamepads', { configurable: true, value: () => [P, null, null, null] }); } catch { /* the caller hands it over */ }
  return {
    kind: 'pad', pad: P,
    move(w) {
      const s = state(); P.timestamp++;
      P.axes[0] = curve(w.roll); P.axes[1] = curve(w.pitch); P.axes[2] = curve(w.yaw);
      let rt = 0, lt = 0;
      if (w.lever != null) {
        const d = w.lever - s.throttle, det = detent(), at = det != null && Math.abs(s.throttle - det) < 1e-6;
        const v = clamp(d * (category === 'helicopter' ? 28 : 14), -1, 1);
        if (Math.abs(d) > 0.004) { if (v > 0) rt = Math.max(0.08, v); else lt = Math.max(0.08, -v); }
        if (at && Math.abs(d) > 0.02) { if (++rest < 4) rt = lt = 0; else if (rest > 12) rest = 0; else if (d > 0) rt = 1; else lt = 1; } else rest = 0;   // (the trigger let go, then again: through the stop)
      }
      btn(PAD.RT, rt); btn(PAD.LT, lt);
      for (const k of ['flapsDown', 'flapsUp', 'camera', 'reverser', 'view', 'gear', 'speedbrake', 'autopilot', 'reset', 'pause']) btn(PAD[k], w.press.includes(k) ? 1 : 0);
      btn(PAD.flare, w.flare || w.brake > 0.2 ? clamp(Math.max(w.brake, w.flare ? 1 : 0), 0, 1) : 0);
    },
    letGo() { P.axes.fill(0); for (const b of buttons) { b.value = 0; b.pressed = false; } },
  };
}

function touch({ target, state, detent, doc }) {
  const DEAD = 0.06, q = (s) => doc.querySelector(s), curve = (v) => (Math.abs(v) < 0.01 ? 0 : Math.sign(v) * (DEAD + (1 - DEAD) * Math.abs(uncurve(v, 0.4))));
  const ev = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, bubbles: true, cancelable: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
  let stick = null, slide = null, ped = null; const held = [];
  const byText = (t) => { for (const one of t.split('|')) for (const b of doc.querySelectorAll('.gkx-btn')) if (b.textContent.trim().startsWith(one) && b.getBoundingClientRect().width > 4) return b; return null; };
  return {
    kind: 'touch', missing: new Set(),
    move(w) {
      const s = state(), zone = q('.gkx-zone'), thr = q('.gkx-thr');
      while (held.length) { const h = held.pop(); ev(h.b, 'pointerup', h.id, h.x, h.y); }
      if (zone) {
        const vx = curve(w.roll), vy = curve(w.pitch), r = zone.getBoundingClientRect(), el = q('.gkx-stick'), R = el ? el.getBoundingClientRect().width / 2 : 60;
        if (!stick) { if (vx || vy) { stick = { x: r.left + r.width * 0.5, y: r.top + r.height * 0.6 }; ev(zone, 'pointerdown', 11, stick.x, stick.y); } }
        if (stick) ev(target, 'pointermove', 11, stick.x + vx * (this.R || R), stick.y + vy * (this.R || R));
      } else this.missing.add('stick');
      if (thr && w.lever != null) {
        const H = (q('.gkx-track') || thr).getBoundingClientRect(), d = w.lever - s.throttle, det = detent(), at = det != null && Math.abs(s.throttle - det) < 1e-6;
        if (Math.abs(d) > 0.02) {
          if (!slide) { slide = { x: H.left + H.width / 2, y: H.top + H.height / 2, n: 0 }; ev(thr, 'pointerdown', 12, slide.x, slide.y); }
          slide.y -= clamp(d, -0.05, 0.05) * H.height * (at ? 2 : 1); ev(target, 'pointermove', 12, slide.x, slide.y);
          if (slide.y < H.top - 80 || slide.y > H.bottom + 80 || ++slide.n > 90) { ev(target, 'pointerup', 12, slide.x, slide.y); slide = null; }
        } else if (slide) { ev(target, 'pointerup', 12, slide.x, slide.y); slide = null; }
      } else if (!thr) this.missing.add('throttle');
      const strip = q('.gkx-ped');
      if (strip && strip.getBoundingClientRect().width > 4 && (w.yaw || ped)) { const r = strip.getBoundingClientRect(), x = r.left + r.width / 2 + w.yaw * (r.width / 2 - 22), y = r.top + r.height / 2; if (!ped) { ped = true; ev(strip, 'pointerdown', 13, x, y); } ev(target, 'pointermove', 13, x, y); if (!w.yaw) { ev(target, 'pointerup', 13, x, y); ped = null; } }
      const want = [...w.press]; if (w.flare) want.push('flare');
      for (const p of want) { const b = TOUCH[p] && byText(TOUCH[p]); if (!b) { this.missing.add(p); continue; } const r = b.getBoundingClientRect(), h = { b, id: 20 + held.length, x: r.left + r.width / 2, y: r.top + r.height / 2 }; ev(b, 'pointerdown', h.id, h.x, h.y); held.push(h); }
      const br = byText('FREN'); if (br) { const on = w.brake > 0.2; if (on !== !!this.braking) { const r = br.getBoundingClientRect(); ev(br, on ? 'pointerdown' : 'pointerup', 14, r.left + 5, r.top + 5); this.braking = on; } }
    },
    letGo() { if (stick) ev(target, 'pointerup', 11, stick.x, stick.y); if (slide) ev(target, 'pointerup', 12, slide.x, slide.y); stick = slide = null; },
  };
}

export function createHands(kind, o) { return (kind === 'pad' ? pad : kind === 'touch' ? touch : keys)({ detent: () => null, ...o }); }
