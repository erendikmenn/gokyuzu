// Visual only. The room has already removed the aircraft from combat.
// Integrate from the last rendered pose, including its current roll and speed.
import { Vector3, Quaternion } from 'three';
import { $t } from '../i18n/index.js';
import { el } from '../ui/util.js';
import { shortName } from './words.js';
import { RETURN_MS } from './armament.js';

const roll = new Vector3(0, 0, 1), pitch = new Vector3(1, 0, 0);
export function createLoss({ root, client, others, state, fx, camera }) {
  const films = new Map(), direction = new Vector3(), delta = new Quaternion();
  const card = el('div', 'gko-loss', root), title = el('strong', '', card);
  const by = el('em', '', card);
  const cause = el('span', '', card), queue = el('b', '', card);
  card.hidden = true;
  card.setAttribute('role', 'status');
  let hiding = false;
  function hit(m) {
    const mine = m.to === client.slot, o = others.get(m.to);
    if (mine) {
      const shooter = client.players.find(p => p.slot === m.from);
      const name = shooter?.name;
      by.textContent = $t('VURAN PİLOT');
      title.textContent = name || $t('Uçağın düştü');
      cause.textContent = [shooter && shortName(shooter.aircraft), m.weapon === 'gun' ? $t('TOP','weapon') : m.weapon === 'missile' ? $t('FÜZE') : '',
        m.tracked != null ? $t`Hedef takibi · ${m.tracked} sn` : ''].filter(Boolean).join('  /  ');
    }
    if (!mine && !o?.seen) return;
    const f = state.view, pos = (mine ? f.position : o.pose.pos).clone();
    const vel = (mine ? f.velocity : o.pose.vel).clone();
    const quat = (mine ? f.quaternion : o.pose.quat).clone();
    films.set(m.to, { pos, vel, quat, start: performance.now(), o, offset: new Vector3(17, 6, 27).applyQuaternion(quat),
      trail: fx?.motor({ radius: .6, length: 5, smoke: 1.5, dark: 1, wide: 2 }) });
  }
  function remove(slot) { films.get(slot)?.trail?.end(); films.delete(slot); }
  function frame(me, list) {
    const down = me?.hp === 0 && client.link !== 'over';
    card.hidden = !down;
    if (down) {
      if (!title.textContent) { by.textContent = ''; title.textContent = $t('Uçağın düştü'); }
      const text = me.queue ? $t`Kalkış sırası · ${me.queue}` : $t('Vuruldun · yeniden başlıyorsun');
      if (text !== queue.textContent) queue.textContent = text;
    } else if (title.textContent) { title.textContent = cause.textContent = ''; }
    const now = performance.now();
    for (const [slot, k] of films) {
      const mine = slot === client.slot, age = (now - k.start) / 1000;
      if (mine ? !down : others.get(slot) !== k.o || k.o.player.hp !== 0) { remove(slot); continue; }
      const { pos, vel, quat } = k;
      let left = Math.min(age, RETURN_MS / 1000) - (k.age || 0);
      k.age = age;
      while (!k.end && left > 0) {
        const dt = Math.min(left, 1 / 30);
        vel.multiplyScalar(Math.exp(-.13 * dt));
        vel.y -= 9.81 * dt;
        pos.addScaledVector(vel, dt);
        quat.multiply(delta.setFromAxisAngle(pitch, -.32 * dt));
        quat.multiply(delta.setFromAxisAngle(roll, dt * Math.min(2.6, .65 + age)));
        left -= dt;
        const floor = Math.max(0, state.world.getGroundHeight(pos.x, pos.z) || 0);
        if (pos.y <= floor + 1 || age >= RETURN_MS / 1000 - .35) {
          pos.y = Math.max(pos.y, floor + 1); k.end = true; k.trail?.end();
          fx?.airBurst(pos, null, 2.2, .9); fx?.debris(pos, null, 1);
        }
      }
      if (!k.end) k.trail?.move(pos, direction.set(0, 0, -1).applyQuaternion(quat), .8, 1);
      if (mine) {
        camera.position.copy(pos).addScaledVector(k.offset, 1 + Math.min(age, 5) * .12);
        camera.position.y = Math.max(camera.position.y, pos.y + 5, (state.world.getGroundHeight(camera.position.x, camera.position.z) || 0) + 4);
        camera.lookAt(pos); camera.updateMatrixWorld();
        state.rig.object.position.copy(pos); state.rig.object.quaternion.copy(quat);
      } else if (!k.end) {
        list.push({ aircraft: k.o.player.aircraft, slot, pos, quat, flags: 0, gear: 0, burner: 0, throttle: 0, rotor: 0, stores: k.o.stores });
      } else remove(slot);
    }
    const hidden = down && (!films.has(client.slot) || films.get(client.slot).end);
    if (hiding !== hidden) { state.rig.object.visible = !hidden; hiding = hidden; }
  }
  return { hit, frame, clear() { for (const slot of films.keys()) remove(slot); } };
}
