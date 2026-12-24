// What the rescue missions look like (index.js says what happens): fire and water (fire-view.js), people (people-view.js), the
// water tank with its snorkel, the rings that lead over the fire, the phone's own button for the water.
import * as THREE from 'three';
import { createMarkers } from '../../../world-sf/markers.js';
import { snowRise } from '../../../world-sf/terrain-material.js';
import { materials, tankGeometry, hoseGeometry, pumpGeometry } from './props.js';
import { TANK } from './water.js';
import { createVeil } from './fx.js';
import { clamp } from '../../util.js';
import { loadCode } from '../../../core/load-code.js';

export async function createRescueView(o) {
  const { sys, spec, scene, state, compile } = o, mats = materials(), parts = [];
  const fire = sys.fire ? await (await loadCode(() => import('./fire-view.js'))).createFireView(o) : null;
  const people = spec.scene && spec.scene.kind !== 'forest' ? (await loadCode(() => import('./people-view.js'))).createPeopleView(o, mats) : null;
  const line = o.mission.air && o.mission.air.snowLine;                    // (the rotor blows snow up where the ground is drawn white)
  if (line && o.world) o.world.snowAt = (x, z, h) => h > line + snowRise.at(x, z) + 60;
  let craft = null, tank = null, hose = null, pump = null, marks = null, wash = 0, out = 0, button = null, shown = false, at = -1, stowed = true;
  if (fire) {
    craft = new THREE.Group(); craft.name = 'rescue_craft';
    tank = new THREE.Mesh(tankGeometry(), mats.body); tank.position.y = -0.95; hose = new THREE.Mesh(hoseGeometry(), new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.7 })); pump = new THREE.Mesh(pumpGeometry(), mats.body);
    for (const m of [tank, hose, pump]) { m.castShadow = true; m.receiveShadow = true; craft.add(m); }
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
  const q = new THREE.Quaternion(), down = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);

  return {
    reset() { if (fire) fire.reset(); if (people) people.reset(); out = 0; },
    update(dt, s, phase, cur) {
      const f = o.flight(), rig = state.rig && state.rig.object;
      // the rotor's wind on what lies under it: what matters is the height and that it carries the machine
      wash = clamp((38 - s.agl) / 28, 0, 1) * clamp((26 - s.gs) / 16, 0, 1) * (s.onGround ? 0.45 : 1);
      if (people) people.update(dt, s, phase, cur, wash);
      if (!fire) return;
      fire.update(dt, s, wash, phase === 'brief');
      if (rig && craft.parent !== rig) rig.add(craft);
      const l = sys.tank.litres / TANK.litres, k = 0.52 + 0.48 * l; tank.scale.y += (k - tank.scale.y) * Math.min(1, dt * 3 + (phase === 'brief' ? 1 : 0));   // (its sides are cloth: it hangs down as it fills)
      // the hose goes down on the way to the water and comes up after
      const want = cur && cur.def.type === 'hover' && sys.tank.litres < TANK.litres - 1 && s.agl < 40 && s.gs < 22 ? 1 : 0;
      if (out > 0.5 && !want && dt > 0 && !stowed) { stowed = true; sys.play('snorkel-stow'); } if (want) stowed = false;
      out = clamp(out + (want ? dt / 2.2 : -dt / 2.6), 0, 1);
      hose.visible = pump.visible = out > 0.02 || phase === 'brief';
      if (hose.visible && rig) {
        const L = out * clamp(s.agl + 0.55, 1, 9.2);                                 // (to just under the surface, as high as the hover may be; the real one ends at 6 m)
        q.copy(rig.quaternion).invert(); down.copy(Y).applyQuaternion(q); const lag = f && f.velocity ? clamp(s.gs * 0.02, 0, 0.5) : 0; down.x -= 0; down.z -= lag; down.normalize();
        hose.position.set(0.86, -1.05, -1.2); hose.scale.set(1, Math.max(0.05, L), 1); hose.quaternion.setFromUnitVectors(Y, down);
        pump.position.copy(hose.position).addScaledVector(down, -L); pump.quaternion.copy(hose.quaternion);
      }
      const ringsOn = phase === 'brief' || !!cur && cur.def.type === 'drop' && !sys.dropped && phase === 'run';
      if (ringsOn !== shown) { shown = ringsOn; if (!shown) marks.setActiveGate(-1); at = -1; }
      if (shown && at !== sys.ring) { at = sys.ring; marks.setActiveGate(at); }
      marks.update(dt, o.camera);
      if (button) button.set(ringsOn && phase === 'run' && l > 0.05 ? 'on' : sys.tank.litres > 50 && !sys.tank.dropping ? 'dim' : '');
    },
    finish() { if (marks) marks.setActiveGate(-1); if (button) button.set(''); },
    setRings(rings, d) { if (marks) { marks.setGates('ring', rings.map((p) => ({ x: p.x, y: p.y, z: p.z, r: 17, nx: d.x, nz: d.z }))); marks.setActiveGate(shown ? sys.ring : -1); at = shown ? sys.ring : -1; } },
    steam(p) { if (fire) fire.steam(p); },
    sheet(s, vx, vz, vy, l, tf) { if (fire) fire.sheet(s, vx, vz, l, tf); },
  };
}

/** The phone's button for the water, in the look of the others and beside the brake (touch.js has none for it: only this
 *  mission needs one). */
function waterButton(press) {
  const root = document.querySelector('.gkx') || document.body, b = document.createElement('button');
  b.type = 'button'; b.className = 'gkx-btn gkx-glass hot'; b.setAttribute('aria-label', 'Suyu bırak'); b.style.display = 'none';
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c3.6 4.4 5.6 7.4 5.6 10.2a5.6 5.6 0 0 1-11.2 0C6.4 10.4 8.4 7.4 12 3z"/><path d="M12 16.2a2.8 2.8 0 0 0 2.8-2.8"/></svg><span>SU BIRAK</span>';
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
