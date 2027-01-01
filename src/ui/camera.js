// Camera rig: cockpit (head look, g-force head motion, runway rumble), chase (spring follow), orbit (free),
// flyby, tower (nearest airport), wing (rigid wingtip camera) and bird's-eye (straight down, north-up or track-up).
// All smoothing is exponential and frame-rate independent; nothing allocates per frame.
import * as THREE from 'three';
import { shared, loadRunways } from './shared.js';
import { activeMap } from '../maps/index.js';
import { clamp, damp, smoothstep, DEG, storageGet, storageSet } from './util.js';
import { CAMERA_ORDER, CAMERA_NAMES, BIRDSEYE_ORIENT } from './camera-modes.js';
import { $t } from '../i18n/index.js';

export { CAMERA_NAMES, CAMERA_ORDER } from './camera-modes.js';
const ORDER = CAMERA_ORDER;
const UP = new THREE.Vector3(0, 1, 0);
const MIN_CLEARANCE = 1.5;
const NEAR_IN = 0.05, NEAR_OUT = 0.5;
const HEAD_YAW_MAX = 150 * DEG, HEAD_PITCH_MAX = 80 * DEG;
// bird's-eye: height above the aircraft (m). Measured on low and ultra over downtown and SFO: every height up to 5 km
// costs less GPU time and fewer draw calls than the chase view at the same place (a high camera only coarsens the
// terrain / city LODs), with a few dozen tile requests per zoom step.
const BIRD_MIN = 150, BIRD_MAX = 5000, BIRD_FOV = 45;
const COCKPIT_FOV_MIN = 22, COCKPIT_FOV_MAX = 100;     // [deg], vertical
// Eye displacement on final, in aircraft metres. Lean forward in KAAN to see
// over the raised nose at restart. More lift alone hides the heading behind
// the canopy bow. F-35A needs room behind its instrument hood instead.
const APPROACH_EYE = {
  kaan: new THREE.Vector3(0, 0.15, -0.20),
  f35: new THREE.Vector3(0, 0.14, 0.06),
};
const BIRD_PAN = 0.8;              // the aircraft stays within 80 % of the half screen when the view is dragged
const BIRD_KEY = 'gokyuzu.birdseye';   // localStorage: { trackUp }

// Approximate control-tower cab positions (local meters) and eye heights above ground.
// KSFO: the 2016 tower between terminals 1 and 2 (landmarks.json sfo_tower); KOAK: south-field tower;
// KNGZ (fictional base): north apron. The eye sits a few meters off the cab, toward the field.
export const TOWERS = {
  KSFO: { x: -749, z: 301, h: 60 },
  KOAK: { x: 13979, z: -10536, h: 42 },
  KNGZ: { x: 5325, z: -19016, h: 36 },
};

export function createCameraRig(camera, dom, world) {
  // ---------- aircraft ----------
  let rig = null, def = null, category = 'airliner';
  const bounds = { length: 15, span: 12, height: 4, radius: 8 };
  const eye = new THREE.Vector3(0, 1, -3);

  // ---------- state ----------
  let mode = 'chase', lastExterior = 'chase';
  let snap = true;
  let time = 0;
  const prevPos = new THREE.Vector3(), prevVel = new THREE.Vector3();
  const moved = new THREE.Vector3();               // what the aircraft moved since the last frame (0 while paused, whatever its velocity)
  let havePrev = false;
  const vel = new THREE.Vector3();                 // aircraft velocity (world)
  const acc = new THREE.Vector3();                 // smoothed kinematic acceleration (world)
  let moveSpeed = 0;                               // smoothed actual displacement speed (0 while paused)
  let wasOnGround = true;
  let impact = 0;                                  // touchdown jolt envelope

  let fov = camera.fov || 60, near = camera.near || 0.5;

  // chase
  const smFwd = new THREE.Vector3(0, 0, -1), smUp = new THREE.Vector3(0, 1, 0);
  const lag = new THREE.Vector3();
  let chaseDist = 30, chaseZoom = 1, chaseFov = 58;
  let cYaw = 0, cPitch = 0, cYawT = 0, cPitchT = 0, cIdle = 0;
  let aside = 0, held = false;       // rad the chase and cockpit views are turned to the left by a mission: glance(); held: the player looks where he wants, nothing turns the view back
  let introOn = false;                             // the opening shot (intro()) is still swung round
  const endIntro = () => { if (introOn) { introOn = false; cYaw = cYawT = 0; cPitch = cPitchT = 0; } };

  // cockpit / wing head look
  let hYaw = 0, hPitch = 0, hYawT = 0, hPitchT = 0, hIdle = 0;
  let cockpitFov = COCKPIT_FOV_MAX, cockpitFovT = COCKPIT_FOV_MAX;
  const headOff = new THREE.Vector3(), headVel = new THREE.Vector3(), headTarget = new THREE.Vector3();
  const cockpitEyeOffset = new THREE.Vector3();  // final displacement from eye.pilot in aircraft coordinates, metres
  let approachEye = null, approachBlend = 0;
  let lookBackOn = false, lookBackT = 0;

  // orbit
  let oYaw = 0, oPitch = 0.3, oDist = 40, oYawT = 0, oPitchT = 0.3, oDistT = 40, orbitInit = true;

  // flyby
  const flyPos = new THREE.Vector3();
  let flyValid = false, flySide = 1, flyFovMul = 1;

  // tower
  let towerKey = null, towerCheck = 0, towerFovMul = 1;
  const towerPos = new THREE.Vector3();
  const towerLook = new THREE.Vector3();
  let towerLookInit = false;

  // bird's-eye: height bH (target bHT), screen-up bearing bRot (rad, 0 = north, clockwise), pan offset in fractions of
  // the half screen height (bPanX right, bPanY up; the aircraft appears at −offset)
  let bH = 0, bHT = 0, bRot = 0, bPanX = 0, bPanY = 0, bPanXT = 0, bPanYT = 0, bY = 0;
  let bTrackUp = !!(storageGet(BIRD_KEY) || {}).trackUp;

  // scratch
  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), Qi = new THREE.Quaternion();
  const fwd = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3();
  const tFwd = new THREE.Vector3(), tUp = new THREE.Vector3(), hUp = new THREE.Vector3();
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const off = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, 'YXZ');

  shared.camera = camera;
  shared.cameraMode = mode;
  let requestedRunways = false;

  // ---------- pointer input on the canvas ----------
  let dragging = false, pid = null, lx = 0, ly = 0, sx = 0, sy = 0;
  const fingers = new Map();   // pointerId → [x, y] of every finger on the picture: with two the view stays (src/ui/touch.js zooms with them)
  let stayed = false;            // one of two fingers left: it turns the view again once it moves on (not while it, too, is being lifted)
  const lookModes = new Set(['cockpit', 'wing', 'chase', 'orbit', 'birdseye']);
  if (dom && dom.addEventListener) {
    dom.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        if (e.isPrimary) fingers.clear();   // (the first finger on the glass: none can be left from before)
        fingers.set(e.pointerId, [e.clientX, e.clientY]);
        stayed = false;
        if (fingers.size > 1) { dragging = false; pid = null; return; }
      }
      if (!lookModes.has(mode) || (e.button !== 0 && e.button !== 2)) return;
      dragging = true; pid = e.pointerId; lx = sx = e.clientX; ly = sy = e.clientY;
      try { dom.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    dom.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId);
      if (f) { f[0] = e.clientX; f[1] = e.clientY; }
      if (stayed && e.pointerId === pid && Math.hypot(e.clientX - lx, e.clientY - ly) > 12) { stayed = false; dragging = true; lx = e.clientX; ly = e.clientY; return; }
      if (!dragging || e.pointerId !== pid) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      const h = dom.clientHeight || window.innerHeight || 900;
      const k = 1.9 / h;                                  // ≈ full screen height drag = 110°
      if (aside && !held && (mode === 'chase' || mode === 'cockpit')) {      // (from where the mission had turned the view: no jump)
        if (Math.hypot(e.clientX - sx, e.clientY - sy) < 6) return;      // (a tap that slips is no look around)
        held = true; if (mode === 'chase') cYawT += aside; else hYawT = clamp(hYawT + aside, -HEAD_YAW_MAX, HEAD_YAW_MAX);
        aside = 0;
      }
      if (mode === 'cockpit' || mode === 'wing') {
        const z = (mode === 'cockpit' ? cockpitFov : 60) / 70;
        hYawT = clamp(hYawT - dx * k * z, -HEAD_YAW_MAX, HEAD_YAW_MAX);
        hPitchT = clamp(hPitchT - dy * k * z, -HEAD_PITCH_MAX, HEAD_PITCH_MAX);
        hIdle = 0;
      } else if (mode === 'chase') {
        cYawT -= dx * k * 1.6;
        cPitchT = clamp(cPitchT + dy * k * 1.2, -0.5, 1.2);
        cIdle = 0;
      } else if (mode === 'orbit') {
        oYawT -= dx * k * 1.8;
        oPitchT = clamp(oPitchT + dy * k * 1.4, -0.6, 1.5);
      } else if (mode === 'birdseye') {
        // the ground follows the pointer (1 px = 2/h of the half screen height at the aircraft's depth)
        const ax = BIRD_PAN * (camera.aspect || 1.6);
        bPanXT = clamp(bPanXT - dx * 2 / h, -ax, ax);
        bPanYT = clamp(bPanYT + dy * 2 / h, -BIRD_PAN, BIRD_PAN);
      }
    });
    const end = (e) => {
      if (fingers.delete(e.pointerId) && fingers.size === 1 && lookModes.has(mode)) {
        const [[id, [x, y]]] = fingers;
        stayed = true; pid = id; lx = x; ly = y;
        return;
      }
      if (e.pointerId !== pid) return;
      dragging = false; pid = null; stayed = false;
      try { dom.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    dom.addEventListener('pointerup', end);
    dom.addEventListener('pointercancel', end);
    dom.addEventListener('wheel', (e) => {
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const z = Math.exp(clamp(dy, -200, 200) * 0.0012);
      if (mode === 'cockpit') cockpitFovT = clamp(cockpitFovT * z, COCKPIT_FOV_MIN, COCKPIT_FOV_MAX);
      else if (mode === 'orbit') oDistT = clamp(oDistT * z, bounds.radius * 1.25, 8000);
      else if (mode === 'chase') chaseZoom = clamp(chaseZoom * z, 0.55, 4);
      else if (mode === 'flyby') flyFovMul = clamp(flyFovMul * z, 0.35, 3);
      else if (mode === 'tower') towerFovMul = clamp(towerFovMul * z, 0.25, 4);
      else if (mode === 'birdseye') bHT = clamp(bHT * z * z, BIRD_MIN, BIRD_MAX);   // ≈ 25 % per wheel notch
      else return;
      e.preventDefault();
    }, { passive: false });
    // Safari trackpad pinch (gesture events): zoom instead of scaling the page
    let gScale = 1;
    dom.addEventListener('gesturestart', (e) => { e.preventDefault(); gScale = e.scale || 1; });
    dom.addEventListener('gesturechange', (e) => {
      e.preventDefault();
      const sc = e.scale || 1;
      const z = clamp(gScale / sc, 0.5, 2);
      gScale = sc;
      if (mode === 'cockpit') cockpitFovT = clamp(cockpitFovT * z, COCKPIT_FOV_MIN, COCKPIT_FOV_MAX);
      else if (mode === 'orbit') oDistT = clamp(oDistT * z, bounds.radius * 1.25, 8000);
      else if (mode === 'chase') chaseZoom = clamp(chaseZoom * z, 0.55, 4);
      else if (mode === 'flyby') flyFovMul = clamp(flyFovMul * z, 0.35, 3);
      else if (mode === 'tower') towerFovMul = clamp(towerFovMul * z, 0.25, 4);
      else if (mode === 'birdseye') bHT = clamp(bHT * z * z, BIRD_MIN, BIRD_MAX);
    });
    dom.addEventListener('gestureend', (e) => e.preventDefault());
    dom.addEventListener('dblclick', () => {
      if (mode === 'cockpit' || mode === 'wing') { hYawT = 0; hPitchT = mode === 'cockpit' ? restPitch() : 0; cockpitFovT = defaultCockpitFov(); }
      else if (mode === 'chase') { cYawT = 0; cPitchT = 0; chaseZoom = 1; }
      else if (mode === 'orbit') orbitInit = true;
      else if (mode === 'tower') towerFovMul = 1;
      else if (mode === 'flyby') { flyFovMul = 1; flyValid = false; }
      else if (mode === 'birdseye') { bPanXT = bPanYT = 0; bHT = birdDefault(); }
    });
    dom.addEventListener('contextmenu', (e) => { if (lookModes.has(mode)) e.preventDefault(); });
  }

  // ---------- helpers ----------
  function groundAt(x, z) {
    try {
      const h = world && typeof world.getGroundHeight === 'function' ? world.getGroundHeight(x, z) : 0;
      return Number.isFinite(h) ? h : 0;
    } catch { return 0; }
  }
  function clampAboveGround(p) {
    const g = groundAt(p.x, p.z) + MIN_CLEARANCE;
    if (p.y < g) p.y = g;
  }
  // Spring arm against world solids (buildings, bridge towers): pull the camera toward the aircraft until the
  // camera sphere is clear. Uses world.hitTest (from the proxy, or the full world once main.js has it).
  let arm = 1;
  const armFrom = new THREE.Vector3(), armTo = new THREE.Vector3();
  function fullWorld() {
    if (world && typeof world.hitTest === 'function') return world;
    const w = globalThis.__game && globalThis.__game.world;
    return w && typeof w.hitTest === 'function' ? w : null;
  }
  function blocked(w, p) {
    try { return !!w.hitTest(p.x, p.y, p.z, 0.8); } catch { return false; }
  }
  function armCollide(dt, from, p) {
    const w = fullWorld();
    let target = 1;
    if (w && blocked(w, p)) {
      armFrom.copy(from); armTo.copy(p);
      let lo = 0, hi = 1;
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        tmp2.lerpVectors(armFrom, armTo, mid);
        if (blocked(w, tmp2)) hi = mid; else lo = mid;
      }
      target = Math.max(0.08, lo * 0.97);
      p.copy(armTo);
    }
    // shorten instantly (never clip), lengthen smoothly
    arm = target < arm || snap ? target : arm + (target - arm) * damp(1.8, dt);
    if (arm < 0.999) p.lerpVectors(from, p, arm);
  }

  function setLens(n, f) {
    let dirty = false;
    if (Math.abs(camera.near - n) > 1e-5) { camera.near = n; dirty = true; }
    if (Math.abs(camera.fov - f) > 1e-3) { camera.fov = f; dirty = true; }
    if (dirty) camera.updateProjectionMatrix();
  }
  function lookFrom(eyePos, target, upv) {
    camera.position.copy(eyePos);
    if (eyePos.distanceToSquared(target) < 1e-8) return;
    m4.lookAt(eyePos, target, upv);
    camera.quaternion.setFromRotationMatrix(m4);
  }
  // resting head pitch in the cockpit: airliner/helicopter pilots glance down enough to see the main displays
  function restPitch() {
    // The airshow jets' panoramic screens extend below the standard narrow
    // glareshield. A gentle downward glance keeps both sill and horizon in view.
    if (def?.id === 'kaan') return -6.5 * DEG;
    if (def?.id === 'f35') return -5.4 * DEG;
    if (def?.id === 'f22') return -5 * DEG;             // hands on stick and throttle in sight
    if (def?.id === 'f16') return -6 * DEG;             // the same, over lower consoles
    if (def?.id === 'a320neo') return -19 * DEG;      // (both hands, side stick and thrust levers in the first view)
    if (def?.id === 'b737') return -24 * DEG;         // (the same: wheel, tablet and thrust levers)
    return category === 'airliner' ? -12 * DEG : category === 'helicopter' ? -8 * DEG : -2 * DEG;
  }
  // The cockpit opens at its widest view, in every aircraft (owner's choice, 2026-12-22): sills, consoles and the pilot's
  // hands are in sight. The wheel or a pinch moves in from there; the view reset comes back to it.
  function defaultCockpitFov() { return COCKPIT_FOV_MAX; }
  // smooth pseudo-random shake: sum of incommensurate sines (a pure function of time → no frame-rate dependency)
  function noise(t, seed) {
    return Math.sin(t * 31.7 + seed) * 0.5 + Math.sin(t * 53.3 + seed * 2.1) * 0.3 + Math.sin(t * 89.9 + seed * 3.7) * 0.2;
  }
  function slowNoise(t, seed) {
    return Math.sin(t * 0.37 + seed) * 0.6 + Math.sin(t * 0.83 + seed * 1.9) * 0.4;
  }
  function airports() {
    // The camera is built before the menu has selected a map. The old
    // eager fallback loaded the Bay even for Istanbul or a World flight.
    const rw = world?.runways || globalThis.__game?.world?.runways || activeMap().runways || shared.runways;
    if (!rw && !requestedRunways) { requestedRunways = true; loadRunways(); }
    if (rw && !shared.runways) shared.runways = rw;
    return rw && Array.isArray(rw.airports) ? rw.airports : [];
  }

  // ---------- per-frame shared kinematics ----------
  function kinematics(dt, f) {
    const src = rig && rig.object ? rig.object : f;
    P.copy(src.position);
    Q.copy(src.quaternion);
    Qi.copy(Q).invert();
    if (f.velocity && Number.isFinite(f.velocity.x)) vel.copy(f.velocity);
    else if (havePrev && dt > 1e-4) vel.subVectors(P, prevPos).divideScalar(dt);
    fwd.set(0, 0, -1).applyQuaternion(Q);
    up.set(0, 1, 0).applyQuaternion(Q);
    right.set(1, 0, 0).applyQuaternion(Q);

    if (havePrev) {
      const jump = P.distanceTo(prevPos);
      if (jump > Math.max(40, vel.length() * dt * 4 + 15)) { snap = true; endIntro(); }   // (a teleport, e.g. "Son yaklaşmaya git")
    }
    if (!havePrev || snap) {
      acc.set(0, 0, 0); moveSpeed = vel.length(); flyValid = false; towerLookInit = false;
    } else if (dt > 1e-4) {
      tmp.subVectors(vel, prevVel).divideScalar(dt);
      if (tmp.lengthSq() > 200 * 200) tmp.setLength(200);
      acc.lerp(tmp, damp(9, dt));
      const ds = P.distanceTo(prevPos) / dt;
      moveSpeed += (ds - moveSpeed) * damp(12, dt);
    }
    // touchdown jolt
    const onGround = !!f.onGround;
    if (onGround && !wasOnGround && !snap) {
      const vs = Math.abs(Number.isFinite(f.verticalSpeed) ? f.verticalSpeed : 1.5);
      impact = Math.max(impact, clamp(0.25 + vs * 0.35, 0.25, 1.6));
      headVel.y -= clamp(0.08 + vs * 0.09, 0.08, 0.6);
    }
    wasOnGround = onGround;
    impact = Math.max(0, impact - dt * 2.2);
    if (havePrev) moved.subVectors(P, prevPos); else moved.set(0, 0, 0);
    prevPos.copy(P); prevVel.copy(vel); havePrev = true;
  }

  // ---------- chase ----------
  // The passenger deck is above a usable lane. Bend the follow arm
  // down under it without changing zoom, its spring length or collision
  // tests. Manual look fades out this correction instead of snapping.
  function followUnderpass(from, eye, glance) {
    const fields = world?.terrain?.fields;
    if (!fields || glance >= .35) return;
    for (let i = 0; i < fields.length; i++) {
      const ceiling = fields[i]?.chaseCeiling;
      if (!ceiling) continue;
      const cap = ceiling(from, eye);
      if (!(cap < eye.y)) continue;
      const y = cap + (eye.y - cap) * smoothstep(0, .35, glance);
      const dx = eye.x - from.x, dz = eye.z - from.z, r2 = dx * dx + dz * dz;
      if (r2 < 1) continue;
      const scale = Math.sqrt(1 + (eye.y - y) * (eye.y + y - 2 * from.y) / r2);
      eye.set(from.x + dx * scale, y, from.z + dz * scale);
    }
  }
  function updateChase(dt, f) {
    const speed = vel.length();
    tFwd.copy(fwd);
    if (!f.onGround && speed > 25) {
      tmp.copy(vel).normalize();
      if (tmp.dot(fwd) > 0.2) tFwd.lerp(tmp, 0.4).normalize();
    }
    // camera up: mostly level with the horizon keeping ~30% of the bank; fades to the aircraft's up when
    // near vertical or inverted so loops and rolls stay continuous
    hUp.copy(UP).addScaledVector(tFwd, -tFwd.y);
    const hl = hUp.length();
    let w = 0;
    if (hl > 1e-3) {
      hUp.divideScalar(hl);
      w = 0.7 * clamp(hl * hl, 0, 1) * clamp((up.y + 0.1) / 0.4, 0, 1);
      if (f.onGround || f.crashed) w = 1;            // on the ground (or wrecked) keep the camera level
    }
    tUp.copy(up).multiplyScalar(1 - w).addScaledVector(hUp, w).normalize();

    const R = bounds.radius;
    const distT = (R * 2.2 + 7) * chaseZoom + clamp(speed, 0, 300) * 0.018 * Math.sqrt(R / 8);
    const height = (bounds.height * 0.5 + R * 0.34) * Math.sqrt(chaseZoom);
    if (snap) {
      smFwd.copy(tFwd); smUp.copy(tUp); chaseDist = distT; lag.set(0, 0, 0);
      cYaw = cYawT; cPitch = cPitchT;
    } else {
      smFwd.lerp(tFwd, damp(4.4, dt)).normalize();
      smUp.lerp(tUp, damp(3.4, dt));
      chaseDist += (distT - chaseDist) * damp(2.2, dt);
    }
    smUp.addScaledVector(smFwd, -smUp.dot(smFwd));
    if (smUp.lengthSq() < 1e-6) smUp.copy(up);
    smUp.normalize();

    // spring lag: the camera falls behind under acceleration (kinematic offset −a/ω², ω ≈ 4 rad/s)
    tmp.copy(acc).multiplyScalar(-1 / 16);
    const maxLag = chaseDist * 0.16;
    if (tmp.lengthSq() > maxLag * maxLag) tmp.setLength(maxLag);
    lag.lerp(tmp, snap ? 1 : damp(3, dt));

    // mouse look-around (springs back when idle) and look-back
    cIdle += dt;
    if (introOn && (dragging || cIdle > 1.6)) introOn = false;
    if (!dragging && cIdle > 1.6 && !lookBackOn && !held) {
      const turns = Math.PI * 2 * Math.round(cYawT / (Math.PI * 2));   // (once round the aircraft is behind it again: no way back)
      cYawT -= turns; cYaw -= turns;
      cYawT -= cYawT * damp(2.2, dt); cPitchT -= cPitchT * damp(2.2, dt);
    }
    const yawGoal = cYawT + (lookBackOn ? Math.PI : aside);
    cYaw += (yawGoal - cYaw) * (snap ? 1 : damp(7, dt));
    cPitch += (cPitchT - cPitch) * (snap ? 1 : damp(7, dt));

    // offset in the smoothed frame
    off.copy(smFwd).multiplyScalar(-chaseDist).addScaledVector(smUp, height);
    const looking = Math.abs(cYaw) > 1e-4 || Math.abs(cPitch) > 1e-4;
    if (looking) {
      tmp.crossVectors(smFwd, smUp).normalize();          // right
      qA.setFromAxisAngle(smUp, cYaw);
      qB.setFromAxisAngle(tmp, -cPitch);
      qA.multiply(qB);
      off.applyQuaternion(qA);
    }
    pos.copy(P).add(off).add(lag);
    if (f.onGround && !f.crashed) followUnderpass(P, pos, Math.abs(cPitch) + Math.abs(cYaw));
    armCollide(dt, P, pos);
    clampAboveGround(pos);
    // look-ahead: the view leads into turns (blend of the lagged frame toward the current flight path)
    tmp.copy(smFwd).lerp(tFwd, 0.35).normalize();
    tmp2.copy(tmp).multiplyScalar(chaseDist * 3).addScaledVector(smUp, height * 0.62);
    if (looking) tmp2.applyQuaternion(qA);
    look.copy(P).add(tmp2).addScaledVector(lag, 0.5);
    lookFrom(pos, look, smUp);

    chaseFov = 57 + smoothstep(50, 330, speed) * 12;
    fov += (chaseFov - fov) * (snap ? 1 : damp(1.4, dt));
    setLens(NEAR_OUT, fov);
  }

  // ---------- cockpit ----------
  function headLook(dt, allowReturn) {
    hIdle += dt;
    if (allowReturn && !dragging && hIdle > 3 && !lookBackOn && !held) {
      hYawT -= hYawT * damp(1.6, dt);
      hPitchT -= (hPitchT - (mode === 'cockpit' ? restPitch() : 0)) * damp(1.6, dt);
    }
    const yGoal = lookBackOn ? (hYawT >= -0.3 ? HEAD_YAW_MAX : -HEAD_YAW_MAX) : mode === 'cockpit' && aside ? clamp(hYawT + aside, -HEAD_YAW_MAX, HEAD_YAW_MAX) : hYawT;
    const pGoal = lookBackOn ? 10 * DEG : hPitchT;
    const k = snap ? 1 : damp(lookBackOn || lookBackT > 0 ? 7 : 16, dt);
    hYaw += (yGoal - hYaw) * k;
    hPitch += (pGoal - hPitch) * k;
    lookBackT = Math.max(0, lookBackT - dt);
  }

  function updateHeadSpring(dt, f) {
    // body-frame acceleration drives a small damped head displacement (eyes sag under g, lurch on thrust)
    const g = Number.isFinite(f.gForce) ? f.gForce : 1;
    tmp.copy(acc).applyQuaternion(Qi);
    headTarget.set(
      clamp(-tmp.x * 0.0035, -0.05, 0.05),
      clamp(-(g - 1) * 0.011, -0.075, 0.035),
      clamp(-tmp.z * 0.004, -0.05, 0.07),
    );
    const omega = 10, zeta = 0.55;
    let t = dt;
    while (t > 1e-6) {
      const h = Math.min(t, 1 / 120);
      tmp.subVectors(headTarget, headOff).multiplyScalar(omega * omega).addScaledVector(headVel, -2 * zeta * omega);
      headVel.addScaledVector(tmp, h);
      headOff.addScaledVector(headVel, h);
      t -= h;
    }
    if (snap) { headOff.copy(headTarget); headVel.set(0, 0, 0); }
  }

  function shakeAmount(f) {
    // runway rumble grows with ground roll speed; stall buffet; helicopter rotor vibration; touchdown jolt
    const gs = moveSpeed;
    let a = f.onGround ? Math.pow(clamp(gs / 70, 0, 1), 0.7) * (gs > 0.5 ? 1 : 0) : 0;
    const stalled = !!f.stalled || !!(f.warnings && f.warnings.stall);
    if (stalled && !f.onGround) a = Math.max(a, 0.8);
    const rpm = Number.isFinite(f.rotorRPM) ? f.rotorRPM : 0;
    if (category === 'helicopter' && rpm > 0.3 && gs > 0.01) a = Math.max(a, 0.18 * clamp(rpm, 0, 1.2));
    const hiQ = !f.onGround && gs > 0 ? smoothstep(250, 420, vel.length()) * 0.25 : 0;
    return Math.max(a, hiQ) + impact;
  }

  function updateCockpit(dt, f) {
    headLook(dt, true);
    updateHeadSpring(dt, f);
    cockpitFov += (cockpitFovT - cockpitFov) * (snap ? 1 : damp(10, dt));

    const sh = shakeAmount(f);
    const rx = noise(time, 1.3) * 0.0026 * sh, ry = noise(time, 4.1) * 0.0018 * sh, rz = noise(time, 7.7) * 0.0022 * sh;
    const g = Number.isFinite(f.gForce) ? f.gForce : 1;
    const gPitch = clamp(-(g - 1) * 0.0045, -0.03, 0.012);

    // Ease back to the normal eye position for a side or rearward glance.
    const ay = Math.abs(hYaw);
    let raised = 0;
    if (approachEye) {
      let target = 0;
      if (!f.onGround && !f.crashed && f.gear > 0.8) {
        if (f.assist?.app?.stage === 'final') target = 1;
        else if (f.agl < 750) {
          target = smoothstep(0.1, 1.5, -vel.y) * (1 - smoothstep(550, 750, f.agl));
          // Keep the view steady as a manual flare arrests the descent.
          if (!snap && f.agl < 30 && vel.y < 1) target = Math.max(target, approachBlend);
        }
      }
      approachBlend += (target - approachBlend) * (snap ? 1 : damp(target > approachBlend ? 3 : 1.4, dt));
      raised = approachBlend * (1 - smoothstep(0.5, 1.3, Math.max(ay, Math.abs(hPitch))));
    }
    // neck pivot 10 cm behind the eyes + lean to the side when looking far back
    const pitch = hPitch - raised * 3 * DEG;
    const lean = smoothstep(1.3, 2.6, ay) * 0.11 * Math.sign(hYaw);
    tmp.set(0, 0, -0.1);
    eul.set(pitch, hYaw, 0, 'YXZ');
    qA.setFromEuler(eul);
    tmp.applyQuaternion(qA);
    tmp.z += 0.1;
    tmp.x -= lean;
    tmp.add(headOff);
    if (raised) tmp.addScaledVector(approachEye, raised);
    tmp.x += noise(time, 9.2) * 0.003 * sh;
    tmp.y += noise(time, 2.6) * 0.004 * sh;
    cockpitEyeOffset.copy(tmp);
    pos.copy(eye).add(cockpitEyeOffset).applyQuaternion(Q).add(P);
    camera.position.copy(pos);
    eul.set(pitch + gPitch + rx, hYaw + ry, rz, 'YXZ');
    qA.setFromEuler(eul);
    camera.quaternion.copy(Q).multiply(qA);
    setLens(NEAR_IN, cockpitFov);
  }

  // ---------- wing ----------
  const wingEye = new THREE.Vector3(), wingTarget = new THREE.Vector3();
  function layoutWing() {
    const { length: L, span: S, height: H } = bounds;
    if (category === 'helicopter') {
      wingEye.set(Math.max(2.4, S * 0.2), -H * 0.02, -L * 0.02);
      wingTarget.set(0, -H * 0.05, -L * 0.42);
    } else if (category === 'fighter') {
      // just inboard of the wingtip rail, above the wing, looking forward-inboard at the canopy
      wingEye.set(S * 0.5 * 0.86, H * 0.1 + 1.0, L * 0.16);
      wingTarget.set(0, H * 0.1, -L * 0.3);
    } else {
      // inboard of the wingtip device (sharklet / winglet), above the outer wing, looking at the engine + nose
      wingEye.set(S * 0.5 * 0.82, H * 0.07 + 1.7, L * 0.2);
      wingTarget.set(0, H * 0.02, -L * 0.28);
    }
  }
  function updateWing(dt, f) {
    headLook(dt, true);
    const g = Number.isFinite(f.gForce) ? f.gForce : 1;
    const flex = category === 'helicopter' ? 0 : clamp((g - 1) * bounds.span * 0.004, -0.4, 1.0);
    const sh = shakeAmount(f) * 1.3;
    pos.copy(wingEye);
    pos.y += flex + noise(time, 5.5) * 0.012 * sh;
    // local look direction → quaternion
    m4.lookAt(pos, wingTarget, UP);
    qA.setFromRotationMatrix(m4);
    eul.set(hPitch + noise(time, 3.3) * 0.002 * sh, hYaw, noise(time, 8.8) * 0.002 * sh, 'YXZ');
    qB.setFromEuler(eul);
    qA.multiply(qB);
    camera.quaternion.copy(Q).multiply(qA);
    pos.applyQuaternion(Q).add(P);
    clampAboveGround(pos);
    camera.position.copy(pos);
    fov += (60 - fov) * (snap ? 1 : damp(6, dt));
    setLens(NEAR_OUT, fov);
  }

  // ---------- orbit ----------
  function initOrbit() {
    tmp.subVectors(camera.position, P);
    const d = tmp.length();
    const R = bounds.radius;
    if (d < R * 1.3 || d > R * 40 || mode === 'cockpit') {
      oYawT = oYaw = Math.atan2(-fwd.x, -fwd.z) + 0.6;
      oPitchT = oPitch = 0.26;
      oDistT = oDist = R * 3.2 + 8;
    } else {
      oYawT = oYaw = Math.atan2(tmp.x, tmp.z);
      oPitchT = oPitch = clamp(Math.asin(clamp(tmp.y / d, -1, 1)), -0.6, 1.5);
      oDistT = oDist = d;
    }
    orbitInit = false;
  }
  function updateOrbit(dt) {
    if (orbitInit) initOrbit();
    const k = snap ? 1 : damp(10, dt);
    oYaw += (oYawT - oYaw) * k;
    oPitch += (oPitchT - oPitch) * k;
    oDist += (oDistT - oDist) * (snap ? 1 : damp(7, dt));
    const cp = Math.cos(oPitch);
    pos.set(Math.sin(oYaw) * cp, Math.sin(oPitch), Math.cos(oYaw) * cp).multiplyScalar(oDist).add(P);
    armCollide(dt, P, pos);
    clampAboveGround(pos);
    lookFrom(pos, P, UP);
    fov += (55 - fov) * (snap ? 1 : damp(5, dt));
    setLens(NEAR_OUT, fov);
  }

  // ---------- flyby ----------
  function placeFlyby(f) {
    const speed = vel.length();
    const R = bounds.radius;
    if (speed > 5) tmp.copy(vel); else tmp.copy(fwd);
    tmp.y *= 0.5;
    if (tmp.lengthSq() < 1e-6) tmp.set(0, 0, -1);
    tmp.normalize();
    const ahead = speed > 5 ? clamp(speed * 4.2, R * 7, R * 7 + 700) : R * 5;
    tmp2.crossVectors(tmp, UP);
    if (tmp2.lengthSq() < 1e-6) tmp2.set(1, 0, 0);
    tmp2.normalize();
    flySide = -flySide;
    const side = flySide * (R * 1.4 + ahead * 0.1);
    flyPos.copy(P).addScaledVector(tmp, ahead).addScaledVector(tmp2, side);
    const agl = Number.isFinite(f.agl) ? f.agl : 50;
    flyPos.y = P.y + tmp.y * ahead - clamp(agl * 0.12, 1.2, 14) + (Math.sin(time * 7.3) * 0.5 + 0.2) * R * 0.4;
    const g = groundAt(flyPos.x, flyPos.z);
    flyPos.y = Math.max(flyPos.y, g + 1.8);
    flyValid = true;
  }
  function updateFlyby(dt, f) {
    const speed = vel.length();
    const R = bounds.radius;
    if (!flyValid) placeFlyby(f);
    tmp.subVectors(P, flyPos);
    const d = tmp.length();
    const leaving = speed > 5 && tmp.dot(vel) > 0;
    if ((leaving && d > Math.max(R * 14, speed * 5)) || d > Math.max(2500, R * 120) || (speed <= 5 && d > R * 18)) { placeFlyby(f); tmp.subVectors(P, flyPos); }
    pos.copy(flyPos);
    clampAboveGround(pos);
    // hand-held feel: slow drift of the aim point
    look.copy(P);
    const dist = Math.max(1, pos.distanceTo(P));
    const wob = dist * 0.004;
    look.x += slowNoise(time, 1) * wob; look.y += slowNoise(time, 2) * wob; look.z += slowNoise(time, 3) * wob;
    lookFrom(pos, look, UP);
    const target = clamp((2 * Math.atan((R * 2.4 * flyFovMul) / dist)) / DEG, 7, 62);
    fov += (target - fov) * (snap ? 1 : damp(3, dt));
    setLens(NEAR_OUT, fov);
  }

  // ---------- tower ----------
  function pickTower(force) {
    const list = airports();
    let best = null, bestD = Infinity, curD = Infinity;
    const cand = [];
    // exact cab eye points from the airports layer when available (absolute y → height above ground)
    const wt = Array.isArray(world.towers) ? world.towers : [];
    for (const t of wt) cand.push({ key: `${t.icao}:${t.name}`, icao: t.icao, x: t.x, z: t.z, h: t.y - groundAt(t.x, t.z) });
    if (!cand.length) for (const a of list) {
      const t = TOWERS[a.icao];
      let x, z, h = 40;
      if (t) { x = t.x; z = t.z; h = t.h; }
      else if (a.center) { x = a.center.x; z = a.center.z; }
      else continue;
      cand.push({ key: a.icao, x, z, h });
    }
    if (!cand.length) for (const [k, t] of Object.entries(TOWERS)) cand.push({ key: k, ...t });
    for (const c of cand) {
      const d = Math.hypot(c.x - P.x, c.z - P.z);
      if (c.key === towerKey) curD = d;
      if (d < bestD) { bestD = d; best = c; }
    }
    if (!best) return;
    if (!force && towerKey && best.key !== towerKey && bestD > curD * 0.8) return;   // hysteresis
    if (best.key !== towerKey || force) {
      towerKey = best.key;
      const apt = list.find((a) => a.icao === (best.icao || best.key));
      let ox = 0, oz = 0;
      if (apt && apt.center) {
        const dx = apt.center.x - best.x, dz = apt.center.z - best.z, d = Math.hypot(dx, dz);
        if (d > 30) { ox = dx / d * 14; oz = dz / d * 14; }
      }
      towerPos.set(best.x + ox, groundAt(best.x, best.z) + best.h, best.z + oz);
      towerLookInit = false;
    }
  }
  // Far from every airport the tower is just haze: a ground spotter with a long lens takes over, standing
  // ahead of the aircraft's track (on a hillside, a beach or a boat) and re-positioning after it passes.
  const spotPos = new THREE.Vector3();
  let spotValid = false, spotting = false;
  function nearestTowerDist() {
    let best = Infinity;
    const list = airports();
    const wt = Array.isArray(world.towers) ? world.towers : [];
    const cand = wt.length ? wt : list.length ? list.map((a) => TOWERS[a.icao] || a.center).filter(Boolean) : Object.values(TOWERS);
    for (const c of cand) best = Math.min(best, Math.hypot(c.x - P.x, c.z - P.z));
    return best;
  }
  let f0 = {};
  function placeSpotter() {
    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 3) tmp.set(vel.x, 0, vel.z).normalize(); else tmp.set(fwd.x, 0, fwd.z).normalize();
    if (tmp.lengthSq() < 1e-6) tmp.set(0, 0, -1);
    tmp2.set(-tmp.z, 0, tmp.x);                        // right of the track
    const ahead = clamp(speed * 7, 300, 1400);
    const side = (Math.random() < 0.5 ? -1 : 1) * clamp(ahead * 0.3, 150, 450);
    spotPos.copy(P).addScaledVector(tmp, ahead).addScaledVector(tmp2, side);
    // a little below the aircraft (a hilltop / another aircraft's photographer), never under the ground
    const agl = Number.isFinite(f0.agl) ? f0.agl : 100;
    spotPos.y = Math.max(groundAt(spotPos.x, spotPos.z) + 2.2, P.y - clamp(agl * 0.35, 15, 160));
    spotValid = true;
    towerLookInit = false;
  }
  function updateTower(dt, f) {
    f0 = f;
    towerCheck -= dt;
    if (!towerKey || towerCheck <= 0 || snap) {
      pickTower(!towerKey); towerCheck = 2;
      const far = nearestTowerDist();
      const want = spotting ? far > 7500 : far > 9000;    // hysteresis
      if (want !== spotting) { spotting = want; spotValid = false; towerLookInit = false; }
      shared.cameraSub = spotting ? 'spotter' : null;
    }
    if (spotting) {
      const d = spotValid ? Math.hypot(P.x - spotPos.x, P.z - spotPos.z) : Infinity;
      tmp.set(P.x - spotPos.x, 0, P.z - spotPos.z);
      const leaving = spotValid && tmp.dot(vel) > 0;
      if (!spotValid || (leaving && d > 3200) || d > 6000) placeSpotter();
      pos.copy(spotPos);
    } else pos.copy(towerPos);
    clampAboveGround(pos);
    // an operator tracks with a little lag but leads the target (by what it moved → no steady-state error; by its velocity
    // the view ran ahead of a paused aircraft, off the screen for a fighter)
    if (!towerLookInit || snap) { towerLook.copy(P); towerLookInit = true; }
    else { towerLook.add(moved); towerLook.lerp(P, damp(5, dt)); }
    tmp.subVectors(P, towerLook);
    if (tmp.length() > bounds.radius * 6) towerLook.copy(P).addScaledVector(tmp.normalize(), -bounds.radius * 6);
    lookFrom(pos, towerLook, UP);
    const dist = Math.max(1, pos.distanceTo(P));
    const target = clamp((2 * Math.atan((bounds.radius * 2.6 * towerFovMul) / dist)) / DEG, 0.3, 55);
    fov += (target - fov) * (snap ? 1 : damp(2.2, dt));
    setLens(NEAR_OUT, fov);
  }

  // ---------- bird's-eye ----------
  // Straight down on the aircraft, north-up (default) or track-up. Wheel / pinch = height above the aircraft (log-space
  // smoothing), drag = pan offset kept in screen fractions (zooming keeps the aircraft where it is on screen),
  // double-click = centre + default height. The world streams from this camera like from any other: terrain by
  // screen-space error, city / landmarks / airports by distance, so a high camera only lowers their detail.
  function birdDefault() {
    return clamp(bounds.length * 6.7, BIRD_MIN, 400);   // the aircraft ≈ 18 % of the screen height (fighters: more)
  }
  const wrapPi = (a) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
  function birdGoal() {
    if (!bTrackUp) return 0;
    if (Math.hypot(vel.x, vel.z) > 6) return Math.atan2(vel.x, -vel.z);   // ground track
    return Math.hypot(fwd.x, fwd.z) > 0.05 ? Math.atan2(fwd.x, -fwd.z) : bRot;   // slow: nose heading
  }
  function updateBirdseye(dt) {
    if (!(bHT > 0)) bHT = birdDefault();
    if (snap || !(bH > 0)) bH = bHT;
    else bH *= Math.exp(Math.log(bHT / bH) * damp(6, dt));
    bRot = wrapPi(bRot + wrapPi(birdGoal() - bRot) * (snap ? 1 : damp(2.2, dt)));
    const kp = snap ? 1 : damp(12, dt);
    bPanX += (bPanXT - bPanX) * kp;
    bPanY += (bPanYT - bPanY) * kp;
    fov += (BIRD_FOV - fov) * (snap ? 1 : damp(6, dt));
    const t = Math.tan(fov * DEG / 2);
    // aircraft height with velocity feed-forward: no lag in a steady climb, gear bounces are smoothed
    if (snap) bY = P.y;
    else { if (moveSpeed > 0.5) bY += vel.y * dt; bY += (P.y - bY) * damp(6, dt); }   // (no feed-forward while paused)
    // screen axes on the ground: up = bearing bRot, right = bRot + 90°
    const ux = Math.sin(bRot), uz = -Math.cos(bRot);
    const half = bH * t;                                   // half screen height in meters at the aircraft
    pos.set(P.x + (bPanX * -uz + bPanY * ux) * half, bY + bH, P.z + (bPanX * ux + bPanY * uz) * half);
    const floor = groundAt(pos.x, pos.z) + 20;
    if (pos.y < floor) pos.y = floor;
    tmp.set(pos.x, pos.y - 1, pos.z);
    hUp.set(ux, 0, uz);
    lookFrom(pos, tmp, hUp);
    setLens(NEAR_OUT, fov);
    updateMark(Math.max(1, pos.y - P.y), t, ux, uz);
  }

  // Bird's-eye marker: a thin ring around the aircraft with a heading pointer, as an SVG overlay above the canvas (crisp,
  // constant stroke width at any size, under the HUD). Clearly visible while the aircraft is small, faint when it is big
  // (a grey fighter over grey roofs still stands out); hidden with the HUD ("Kapalı").
  const SVGNS = 'http://www.w3.org/2000/svg';
  let mark = null, markRing = null, markHalo = null, markPtr = null, markOn = false, markKey = '';
  function ensureMark() {
    if (mark || !dom || !dom.parentElement || typeof document === 'undefined' || !document.createElementNS) return mark;
    const svg = (tag, attrs, parent) => {
      const e = document.createElementNS(SVGNS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (parent) parent.appendChild(e);
      return e;
    };
    mark = svg('svg', { class: 'gk-birdmark', width: '1', height: '1', 'aria-hidden': 'true' });
    mark.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none;display:none;will-change:transform';
    markHalo = svg('circle', { r: '22', fill: 'none', stroke: 'rgba(2,8,16,0.45)', 'stroke-width': '4' }, mark);
    markRing = svg('circle', { r: '22', fill: 'none', stroke: '#5cf2c8', 'stroke-width': '1.8' }, mark);
    markPtr = svg('path', { d: 'M0 -9L6 0H-6Z', fill: '#5cf2c8', stroke: 'rgba(2,8,16,0.5)', 'stroke-width': '1.5', 'stroke-linejoin': 'round' }, mark);
    dom.parentElement.appendChild(mark);
    return mark;
  }
  function showMark(on) {
    if (on === markOn) return;
    markOn = on;
    if (mark) mark.style.display = on ? '' : 'none';
  }
  function updateMark(depth, t, ux, uz) {
    if (shared.hudVisible === false || !ensureMark()) { showMark(false); return; }
    const w = dom.clientWidth || 1440, hPx = dom.clientHeight || 900;
    const px = Math.max(bounds.length, bounds.span) / (2 * depth * t) * hPx;   // aircraft size on screen
    camera.updateMatrixWorld();
    tmp.copy(P).project(camera);
    const x = (tmp.x + 1) * 0.5 * w, y = (1 - tmp.y) * 0.5 * hPx;
    const r = clamp(px * 0.62 + 7, 20, 170);
    const a = 0.95 - 0.65 * smoothstep(40, 130, px);
    // nose direction on screen: clockwise angle from screen-up (SVG rotate is clockwise)
    const deg = Math.atan2(fwd.x * -uz + fwd.z * ux, fwd.x * ux + fwd.z * uz) / DEG;
    mark.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    const key = `${Math.round(r * 2)}|${Math.round(deg * 2)}|${Math.round(a * 50)}`;
    if (key !== markKey) {
      markKey = key;
      markHalo.setAttribute('r', r.toFixed(1));
      markRing.setAttribute('r', r.toFixed(1));
      markPtr.setAttribute('transform', `rotate(${deg.toFixed(1)}) translate(0 ${(-r - 2).toFixed(1)})`);
      mark.style.opacity = a.toFixed(2);
    }
    showMark(true);
  }
  function setTrackUp(on) {
    bTrackUp = !!on;
    storageSet(BIRD_KEY, { trackUp: bTrackUp });
    return `${CAMERA_NAMES.birdseye}: ${bTrackUp ? BIRDSEYE_ORIENT.track : BIRDSEYE_ORIENT.north}`;
  }

  // ---------- mode switching ----------
  function setMode(m) {
    if (!ORDER.includes(m)) return CAMERA_NAMES[mode];
    if (m === mode) return CAMERA_NAMES[mode];
    if (m === 'orbit') orbitInit = true;
    if (m === 'flyby') flyValid = false;
    if (m === 'tower') { towerKey = null; towerFovMul = 1; spotValid = false; }
    shared.cameraSub = null;
    held = false;      // (in another view a mission may turn it again)
    if (m === 'cockpit' || m === 'wing') { hYaw = hYawT = 0; hPitch = hPitchT = m === 'cockpit' ? restPitch() : 0; }
    if (m === 'chase') { cYaw = cYawT = 0; cPitch = cPitchT = 0; }
    introOn = false;
    if (mode !== 'cockpit') lastExterior = mode;
    mode = m;
    if (mode !== 'cockpit') lastExterior = mode;
    dragging = false;
    snap = true;
    shared.cameraMode = mode;
    return CAMERA_NAMES[mode];
  }

  const api = {
    cockpitEyeOffset,
    get mode() { return mode; },
    set mode(m) { setMode(m); },
    get modeName() { return CAMERA_NAMES[mode]; },
    get view() { return mode === 'cockpit' ? 'cockpit' : 'exterior'; },
    modes: ORDER.slice(),
    names: CAMERA_NAMES,
    setMode,
    setAircraft(r, d) {
      approachEye = APPROACH_EYE[d?.id];
      approachBlend = 0;
      rig = r || null; def = d || null;
      category = (d && d.spec && d.spec.category) || (d && d.category) || 'airliner';
      const b = (r && r.bounds) || {};
      bounds.length = Number.isFinite(b.length) && b.length > 0 ? b.length : 15;
      bounds.span = Number.isFinite(b.span) && b.span > 0 ? b.span : bounds.length * 0.8;
      bounds.height = Number.isFinite(b.height) && b.height > 0 ? b.height : bounds.length * 0.3;
      bounds.radius = Number.isFinite(b.radius) && b.radius > 0 ? b.radius : Math.max(bounds.length, bounds.span) * 0.5;
      const e = r && r.eye && r.eye.pilot;
      if (e && Number.isFinite(e.x)) eye.copy(e);
      else eye.set(0, bounds.height * 0.25, -bounds.length * 0.3);
      cockpitFov = cockpitFovT = defaultCockpitFov();
      layoutWing();
      orbitInit = true; flyValid = false; towerKey = null;
      bHT = 0; bPanXT = bPanYT = 0;                        // bird's-eye: default height for this aircraft
      snap = true; havePrev = false;
    },
    next() { const i = ORDER.indexOf(mode); return setMode(ORDER[(i + 1) % ORDER.length]); },
    prev() { const i = ORDER.indexOf(mode); return setMode(ORDER[(i - 1 + ORDER.length) % ORDER.length]); },
    /**
     * Direct camera selection (Alt / Option + 1 … 7, HUD camera selector). Selecting the active bird's-eye view again
     * flips north-up / track-up. Returns the message for the HUD ("Kamera: Kule", "Kuşbakışı: Kuzey yukarıda").
     */
    select(m) {
      if (m === 'birdseye' && mode === 'birdseye') return setTrackUp(!bTrackUp);
      return $t`Kamera: ${setMode(m)}`;
    },
    /** Bird's-eye orientation: false = north-up (default), true = track-up. Persisted. */
    get trackUp() { return bTrackUp; },
    set trackUp(v) { setTrackUp(v); },
    /** Bird's-eye state for tests / the HUD: height above the aircraft (target and current), limits, pan offset. */
    get birdseye() { return { height: bHT, current: bH, min: BIRD_MIN, max: BIRD_MAX, trackUp: bTrackUp, pan: [bPanXT, bPanYT], bearing: bRot }; },
    /** Set the bird's-eye height above the aircraft (m, clamped); `now` skips the smoothing. */
    setBirdseyeHeight(h, now = false) { bHT = clamp(Number(h) || birdDefault(), BIRD_MIN, BIRD_MAX); if (now) bH = bHT; return bHT; },
    toggleView() { return setMode(mode === 'cockpit' ? (lastExterior && lastExterior !== 'cockpit' ? lastExterior : 'chase') : 'cockpit'); },
    /** lookBack(true) on press, lookBack(false) on release; repeated presses without a release toggle. */
    lookBack(on) {
      const now = performance.now();
      endIntro();   // (look back from behind the aircraft, not from the opening shot's angle)
      if (held && on !== false) { held = false; cYawT = cPitchT = 0; hYawT = 0; }      // (straight back, not from where he had turned the view to)
      if (on === false) lookBackOn = false;
      else if (lookBackOn && now - (api._lbT || 0) > 250) lookBackOn = false;
      else lookBackOn = true;
      api._lbT = now;
      lookBackT = 0.6;
      shared.lookingBack = lookBackOn;
    },
    get lookingBack() { return lookBackOn; },
    /** Chase and cockpit: the resting direction, rad to the left of the nose (an aircraft beside us in a mission); 0 = ahead. The caller
     *  moves it gently. Once the player looks around himself, his is the view, and it stays until there is nothing to turn to (0). */
    glance(yaw = 0) {
      const y = Number.isFinite(yaw) ? yaw : 0;
      if (!y) held = false; else if (dragging && !aside) held = true;      // (his finger was there first)
      aside = held ? 0 : y;
    },
    /** Snap the camera next frame (after a reset / teleport). */
    reset() { snap = true; havePrev = false; endIntro(); },
    /**
     * Opening shot of the chase view (a display livery at the start of a flight): the camera starts swung round to a
     * front three-quarter view and, after `hold` seconds, swings back behind the aircraft by the chase view's own
     * look-around spring (any mouse look takes over). No effect in the other views.
     */
    intro({ yaw = 2.35, pitch = 0.12, hold = 3.5 } = {}) {
      if (mode !== 'chase') return false;
      cYaw = cYawT = yaw; cPitch = cPitchT = pitch;
      cIdle = 1.6 - hold;
      introOn = true;
      return true;
    },
    update(dt, f) {
      if (!f || (!rig && !f.position)) return;
      if (!(rig && rig.object) && !(f.position && f.quaternion)) return;
      dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      time += dt;
      kinematics(dt, f);
      switch (mode) {
        case 'cockpit': updateCockpit(dt, f); break;
        case 'wing': updateWing(dt, f); break;
        case 'orbit': updateOrbit(dt); break;
        case 'flyby': updateFlyby(dt, f); break;
        case 'tower': updateTower(dt, f); break;
        case 'birdseye': updateBirdseye(dt); break;
        default: updateChase(dt, f);
      }
      if (mode !== 'birdseye') showMark(false);
      shared.birdseyeBearing = bRot;
      shared.birdseyeTrackUp = bTrackUp;
      snap = false;
      shared.cameraMode = mode;
    },
  };
  return api;
}
