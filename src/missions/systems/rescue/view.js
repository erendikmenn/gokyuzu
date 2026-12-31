// What the rescue missions look like (index.js says what happens): fire and water (fire-view.js), people (people-view.js), the
// water bucket under the belly, the rings that lead over the fire, the phone's own button for the water.
import * as THREE from 'three';
import { createMarkers } from '../../../world-sf/markers.js';
import { snowRise } from '../../../world-sf/terrain-material.js';
import { materials, bucketGeometry, linesGeometry } from './props.js';
import { TANK } from './water.js';
import { BUCKET, HOOK, LENGTH, REACH } from './bucket.js';
import { createVeil, snowLight } from './fx.js';
import { clamp } from '../../util.js';
import { loadCode } from '../../../core/load-code.js';
import { $t } from '../../../i18n/index.js';

export async function createRescueView(o) {
  const { sys, spec, scene, state, compile } = o, line = o.mission.air && o.mission.air.snowLine, mats = materials(!!line), parts = [];
  const fire = sys.fire ? await (await loadCode(() => import('./fire-view.js'))).createFireView(o) : null;
  const people = spec.scene && spec.scene.kind !== 'forest' ? (await loadCode(() => import('./people-view.js'))).createPeopleView(o, mats) : null;
  if (mats.bounce) snowLight(mats.bounce.value);                            // (the rotor blows snow up where the ground is drawn white)
  if (line && o.world) o.world.snowAt = (x, z, h) => h > line + snowRise.at(x, z) + 60;
  let craft = null, shell = null, lines = null, water = null, marks = null, wash = 0, button = null, shown = false, at = -1;
  if (fire) {
    craft = new THREE.Group(); craft.name = 'rescue_craft';
    shell = new THREE.Mesh(bucketGeometry(BUCKET), mats.cloth); lines = new THREE.Mesh(linesGeometry(BUCKET), mats.cloth);
    water = new THREE.Mesh(new THREE.CircleGeometry(BUCKET.radius * 0.95, 18).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x1b3036 }));
    for (const m of [shell, lines]) { m.castShadow = true; m.receiveShadow = true; craft.add(m); }
    shell.add(water); craft.position.set(0, HOOK.y, HOOK.z);
    marks = createMarkers(scene); parts.push(craft, fire.group);
    if (o.touch && typeof document !== 'undefined') button = waterButton(() => sys.drop());
  }
  if (people) parts.push(people.group, people.craft);
  if (spec.veil) { const v = createVeil(spec.veil); scene.add(v); parts.push(v); }
  if (compile) {                                                          // (everything seen once before the flight: no first draw in it)
    const loose = parts.filter((g) => !g.parent); for (const g of loose) scene.add(g);
    await Promise.all(parts.map((g) => compile(g)));
    for (const g of loose) scene.remove(g);
  }
  const q = new THREE.Quaternion(), way = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), tip = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), RIM = LENGTH - BUCKET.shell;
  /** The bucket where bucket.js says it hangs: on the ground it stands and its lines are slack, empty in the water it lies on its side. */
  function hang(l, s, rig) {
    const b = sys.bucket; way.set(-b.x, Math.sqrt(Math.max(1, LENGTH * LENGTH - b.x * b.x - b.z * b.z)), -b.z).normalize();
    craft.quaternion.copy(rig.quaternion).invert().multiply(q.setFromUnitVectors(Y, way));
    const room = sys.overWater ? LENGTH : clamp(s.agl + 1.55 + HOOK.y, 0.6, LENGTH), high = Math.min(BUCKET.shell, room * 0.8), rim = Math.min(RIM, room - high);      // (agl: over the wheels)
    lines.scale.set(1, Math.max(0.05, rim), 1);
    shell.position.y = -rim; const full = 0.88 + 0.12 * l; shell.scale.set(full, high / BUCKET.shell, full);                                                       // (empty its sides fall in a little)
    shell.quaternion.copy(tip.setFromAxisAngle(X, 0.9 * b.sub * Math.max(0, 1 - l * 4)));
    water.visible = l > 0.04; water.position.y = -1.08 + 0.95 * l;
  }

  return {
    reset() { if (fire) fire.reset(); if (people) people.reset(); },
    update(dt, s, phase, cur) {
      const f = o.flight(), rig = state.rig && state.rig.object;
      // the rotor's wind on what lies under it: what matters is the height and that it carries the machine
      wash = clamp((38 - s.agl) / 28, 0, 1) * clamp((26 - s.gs) / 16, 0, 1) * (s.onGround ? 0.45 : 1);
      if (mats.bounce) snowLight(mats.bounce.value);
      if (people) people.update(dt, s, phase, cur, wash);
      if (!fire) return;
      fire.update(dt, s, wash, phase === 'brief');
      if (rig && craft.parent !== rig) rig.add(craft);
      const l = sys.tank.litres / TANK.litres;
      if (rig) hang(l, s, rig);
      const ringsOn = phase === 'brief' || !!cur && cur.def.type === 'drop' && !sys.dropped && phase === 'run';
      if (ringsOn !== shown) { shown = ringsOn; if (!shown) marks.setActiveGate(-1); at = -1; }
      if (shown && at !== sys.ring) { at = sys.ring; marks.setActiveGate(at); }
      marks.update(dt, o.camera);
      if (button) button.set(ringsOn && phase === 'run' && l > 0.05 ? 'on' : sys.tank.litres > 50 && !sys.tank.dropping ? 'dim' : '');
    },
    finish() { if (marks) marks.setActiveGate(-1); if (button) button.set(''); },
    setRings(rings, d) { if (marks) { marks.setGates('ring', rings.map((p) => ({ x: p.x, y: p.y, z: p.z, r: 17, nx: d.x, nz: d.z }))); marks.setActiveGate(shown ? sys.ring : -1); at = shown ? sys.ring : -1; } },
    steam(p) { if (fire) fire.steam(p); },
    sheet(s, vx, vz, tf) { if (fire) fire.sheet(s.x + sys.bucket.x, s.y - REACH, s.z + sys.bucket.z, vx, vz, tf); },
  };
}

/** The phone's button for the water, in the look of the others and beside the brake (touch.js has none for it: only this
 *  mission needs one). */
function waterButton(press) {
  const root = document.querySelector('.gkx') || document.body, b = document.createElement('button');
  b.type = 'button'; b.className = 'gkx-btn gkx-glass hot'; b.setAttribute('aria-label', $t('Suyu bırak')); b.style.display = 'none';
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c3.6 4.4 5.6 7.4 5.6 10.2a5.6 5.6 0 0 1-11.2 0C6.4 10.4 8.4 7.4 12 3z"/><path d="M12 16.2a2.8 2.8 0 0 0 2.8-2.8"/></svg><span>' + $t('SU BIRAK') + '</span>';
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); press(); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => b.classList.remove('down'));
  root.appendChild(b);
  const lay = () => {
    const t = document.querySelector('.gkx-thr'), p = document.querySelector('.gkx-ped'); if (!t || !p) return;
    const u = parseFloat(getComputedStyle(root).getPropertyValue('--u')) || 1, B = parseFloat(getComputedStyle(root).getPropertyValue('--b')) || 48, w = Math.round(B * 1.5);
    b.style.width = `${w}px`; b.style.left = `${Math.round(t.offsetLeft - 16 * u - B - w)}px`; b.style.top = `${Math.round(p.offsetTop - 8 * u - B)}px`;
  };
  window.addEventListener('resize', () => setTimeout(lay, 60));
  let now = null;
  return { set(v) { if (v === now) return; now = v; if (v) lay(); b.style.display = v ? '' : 'none'; b.style.opacity = v === 'on' ? '1' : '.6'; } };
}
