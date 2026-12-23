// What the rescue missions look like (index.js says what happens): fire and water (fire-view.js), people (people-view.js), the
// water tank with its snorkel, the rings that lead over the fire, the phone's own button for the water.
import * as THREE from 'three';
import { createMarkers } from '../../../world-sf/markers.js';
import { snowRise } from '../../../world-sf/terrain-material.js';
import { materials, tankGeometry, hoseGeometry, pumpGeometry } from './props.js';
import { TANK } from './water.js';
import { clamp } from '../../util.js';

export async function createRescueView(o) {
  const { sys, spec, scene, state, compile } = o, mats = materials(), parts = [];
  const fire = sys.fire ? await (await import('./fire-view.js')).createFireView(o) : null;
  const people = spec.scene && spec.scene.kind !== 'forest' ? (await import('./people-view.js')).createPeopleView(o, mats) : null;
  const line = o.mission.air && o.mission.air.snowLine;                    // (the rotor blows snow up where the ground is drawn white)
  if (line && o.world) o.world.snowAt = (x, z, h) => h > line + snowRise.at(x, z) + 60;
  let craft = null, tank = null, hose = null, pump = null, marks = null, wash = 0, out = 0, button = null;
  if (fire) {
    craft = new THREE.Group(); craft.name = 'rescue_craft';
    tank = new THREE.Mesh(tankGeometry(), mats.body); tank.position.y = -0.95; hose = new THREE.Mesh(hoseGeometry(), new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.7 })); pump = new THREE.Mesh(pumpGeometry(), mats.body);
    for (const m of [tank, hose, pump]) { m.castShadow = true; m.receiveShadow = true; craft.add(m); }
    marks = createMarkers(scene); parts.push(craft, fire.group);
    if (o.touch && typeof document !== 'undefined') button = waterButton(() => sys.drop());
  }
  if (people) parts.push(people.group, people.craft);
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
      fire.update(dt, s, wash);
      if (rig && craft.parent !== rig) rig.add(craft);
      const l = sys.tank.litres / TANK.litres, k = 0.52 + 0.48 * l; tank.scale.y += (k - tank.scale.y) * Math.min(1, dt * 3 + (phase === 'brief' ? 1 : 0));   // (its sides are cloth: it hangs down as it fills)
      // the hose goes down on the way to the water and comes up after
      const want = cur && cur.def.type === 'hover' && sys.tank.litres < TANK.litres - 1 && s.agl < 40 && s.gs < 22 ? 1 : 0;
      if (out > 0.5 && !want && dt > 0 && !stowed) { stowed = true; sys.play('snorkel-stow'); } if (want) stowed = false;
      out = clamp(out + (want ? dt / 2.2 : -dt / 2.6), 0, 1);
      hose.visible = pump.visible = out > 0.02 || phase === 'brief';
      if (hose.visible && rig) {
        const L = out * clamp(Math.min(7.5, s.agl + 0.55), 1, 7.5);                 // (to just under the surface; it is not longer than that)
        q.copy(rig.quaternion).invert(); down.copy(Y).applyQuaternion(q); const lag = f && f.velocity ? clamp(s.gs * 0.02, 0, 0.5) : 0; down.x -= 0; down.z -= lag; down.normalize();
        hose.position.set(0.86, -1.05, -1.2); hose.scale.set(1, Math.max(0.05, L), 1); hose.quaternion.setFromUnitVectors(Y, down);
        pump.position.copy(hose.position).addScaledVector(down, -L); pump.quaternion.copy(hose.quaternion);
      }
      const ringsOn = !!cur && cur.def.type === 'drop' && !sys.dropped && phase === 'run';
      if (ringsOn !== shown) { shown = ringsOn; if (!shown) marks.setActiveGate(-1); at = -1; }
      if (shown && at !== sys.ring) { at = sys.ring; marks.setActiveGate(at); }
      marks.update(dt, o.camera);
      if (button) button.set(ringsOn && l > 0.05 ? 'on' : sys.tank.litres > 50 && !sys.tank.dropping ? 'dim' : '');
    },
    finish() { if (marks) marks.setActiveGate(-1); if (button) button.set(''); },
    setRings(rings, d) { if (marks) { marks.setGates('ring', rings.map((p) => ({ x: p.x, y: p.y, z: p.z, r: 17, nx: d.x, nz: d.z }))); marks.setActiveGate(shown ? sys.ring : -1); at = shown ? sys.ring : -1; } },
    steam(p) { if (fire) fire.steam(p); },
    sheet(s, vx, vz, vy, l, tf) { if (fire) fire.sheet(s, vx, vz, l, tf); },
  };
}
let shown = false, at = -1, stowed = true;

/** The phone's button for the water, over the lever's thumb (touch.js has none for it: only this mission does). */
function waterButton(press) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'rescue-water'; b.textContent = 'SU BIRAK'; b.setAttribute('aria-label', 'Suyu bırak');
  b.style.cssText = 'position:fixed;z-index:30;right:calc(env(safe-area-inset-right,0px) + 118px);bottom:calc(env(safe-area-inset-bottom,0px) + 22px);min-width:74px;height:52px;padding:0 12px;border-radius:14px;border:1.5px solid rgba(255,178,87,.85);background:rgba(14,20,28,.62);color:#ffe3bd;font:600 13px/1 system-ui,sans-serif;letter-spacing:.04em;touch-action:none;display:none';
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); press(); });
  document.body.appendChild(b);
  let now = null;
  return { set(v) { if (v === now) return; now = v; b.style.display = v ? 'block' : 'none'; b.style.opacity = v === 'on' ? '1' : '.55'; } };
}
