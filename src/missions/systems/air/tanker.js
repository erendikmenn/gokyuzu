// The free flight's tanker in a mission (mission.air.refuel): src/refuel/ as it is, which only asks not to be in a mission. It
// is created here with a view of the app's state that says so, and put where main.js looks for it (state.refuel): from there
// on its keys, its panel, the virtual pilot, the film and the fuel work as in free flight. The tanker's files are loaded
// and drawn once behind the loading screen, so calling it loads nothing.
//
//   t = await createTanker(o)     t.call()   t.trip   t.active   t.full: a refuelling has ended with full tanks   t.reset()
//   t.lead: somebody who refuels first (leader.js), null: nobody
import { createRefuel } from '../../../refuel/runtime.js';
import { loadTanker } from '../../../refuel/kc135-rig.js';
import { receiverFor } from '../../../refuel/receivers.js';
import { createSpray } from '../../../refuel/spray.js';
import { createLeader } from './leader.js';
import { $t } from '../../../i18n/index.js';

export async function createTanker(o) {
  const { state, scene, loader, hud, camera, input } = o;
  const free = new Proxy(state, {
    get: (t, k) => (k === 'duel' ? null : k === 'mission' ? (t.mission && t.mission.hold ? t.mission : null) : t[k]),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const warm = await loadTanker(loader, { night: !!o.mission.night });
  const st = o.plan.start; warm.root.position.set(st.x + Math.sin(st.heading) * 120, (st.altitude || 0) + 2, st.z - Math.cos(st.heading) * 120); warm.root.rotation.y = -st.heading;
  const door = receiverFor(state.def.id), spray = createSpray(!!o.mission.night);      // (the open receptacle and the puff of fuel: their programs too)
  if (door) door.openDoor(warm.root, 1);
  warm.root.add(spray.object);
  warm.setLod(100); warm.setBoom({ pitch: 0, yaw: 0, extend: 0, stowed: 0 });      // (as when somebody comes near: the operator's station is fetched now)
  scene.add(warm.root);                    // (in the frame drawn before the start; kept, so its programs and maps stay)
  if (o.compile) await o.compile(warm.root);
  const r = createRefuel({ state: free, scene, loader, hud, camera, input, navMap: { isOpen: false, setRefuelOverlay() {} }, track() {}, refused() {} });
  state.refuel = r;
  if (input && input.setExtraBindings) input.setExtraBindings(r.shortcuts);
  let was = null, full = false;
  const who = o.mission.air?.refuel, lead = typeof who === 'string' ? createLeader(who, () => r.trip) : null;
  return {
    lead,
    call() { if (!r.active) r.toggle(); },
    /** What calls it by hand: the key, or the button on a touch screen. */
    get key() { return typeof document !== 'undefined' && document.documentElement?.classList?.contains('gk-touch') ? $t('İKMAL') : 'F2'; },
    /** How the virtual pilot gets the controls back: the panel's key, or its button on a touch screen. */
    get auto() { return this.key === 'F2' ? $t("F3'e bas: ikmali otomatik pilot yapar") : $t('“Otomatik”e dokun: ikmali o yapar'); },
    get trip() { return r.trip; },
    get active() { return r.active; },
    get full() { return full; },
    /** Once a frame: whether the refuelling that has just ended filled the tanks. */
    watch(dt, air) { if (warm.root.parent) scene.remove(warm.root); if (r.trip) was = r.trip; else if (was) { full = full || was.full; was = null; } if (lead) lead.watch(dt, air); },
    reset() { was = null; full = false; },
  };
}
