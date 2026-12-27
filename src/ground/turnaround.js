import { guidance, PUSH, stopAssist } from './guidance.js';

// Compressed service times, in simulation seconds. Baggage is part of the actual
// zero-fuel weight. Only bags moved and fuel delivered count, even on cancellation.
const BAG = 20, BAGS = 60;
const idle = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };

export function turnaround(f, stop, { unlimited, canTow, manifest = {} }) {
  const mass = f.spec.mass;
  const cmd = (op, value) => f.command('ground', { op, value });
  const t = {
    phase: 'taxi', stop, guide: guidance(f, stop), reason: '', progress: 0,
    dock: 0, carts: 0, tanker: 0, tug: 0, moved: 0, bags: 0, count: 0,
    fuelTarget: 0, act, control, cancel,
  };
  let elapsed = 0, zfw, fuel, start, stopped = false, arriving;
  const enter = (phase) => { t.phase = phase; elapsed = t.progress = 0; };
  const time = (seconds) => (t.progress = Math.min(1, elapsed / seconds));
  const safe = () => f.parkingBrake && f.engines.every((e) => e.out && e.n1 <= 0.05);
  const atStand = () => guidance(f, stop).ready;

  function cancel(reason = '') {
    if (t.phase === 'done') return;
    if (stopped && !f.crashed) {
      cmd('brake', 1);
      cmd('engines', 1);
    }
    t.reason = reason;
    enter('done');
  }

  function act(action) {
    if (t.phase === 'done') return;
    if (action === 'cancel') return cancel();
    if (action === 'skip' && stopped && ['connect', 'unload', 'empty', 'refuel', 'load', 'loaded'].includes(t.phase)) {
      enter('disconnect');
      return;
    }
    if (action !== 'next' && !(action === 'noFuel' && t.phase === 'empty')) return;
    switch (t.phase) {
      case 'taxi':
        if (!atStand()) return;
        if (cmd('brake', 1) === false) return cancel('Park freni uygulanamadı.');
        enter('parked');
        break;
      case 'parked':
        if (!atStand() || !f.parkingBrake) return;
        if (cmd('engines', 0) === false) return cancel('Motorlar durdurulamadı.');
        stopped = true;
        enter('rundown');
        break;
      case 'connect':
        if (!safe()) return;
        // Reopening the panel after a cancellation must not unload the same
        // bags twice. A flight reset, unlike a new reservation, restores the load.
        if (manifest.resets !== f.resets) { manifest.resets = f.resets; manifest.offloaded = 0; }
        zfw = f.mass - f.fuel + BAG * (manifest.offloaded || 0);
        t.count = Math.max(0, Math.min(BAGS, Math.floor((zfw - mass.empty) / BAG)));
        arriving = t.bags = Math.max(0, t.count - (manifest.offloaded || 0));
        fuel = f.fuel;
        t.fuelTarget = unlimited ? fuel : Math.max(fuel, Math.min(mass.fuelCapacity, mass.mtow - zfw));
        enter('docking');
        break;
      case 'unload': enter('unloading'); break;
      case 'empty':
        if (!unlimited && fuel < t.fuelTarget && action !== 'noFuel') enter('refuel');
        else enter('load');
        break;
      case 'load': enter('loading'); break;
      case 'loaded': enter('disconnect'); break;
      case 'push':
        start = f.position.clone();
        if (!canTow(guidance(f, stop).p, PUSH)) return cancel('Geri itme yolu kapalı. Park freni çekili.');
        if (cmd('brake', 0) === false) return cancel('Park freni bırakılamadı.');
        enter('towing');
        break;
      case 'start':
        if (cmd('engines', 1) === false) return cancel('Motorlar çalıştırılamadı.');
        stopped = false;
        enter('route');
        break;
      case 'route': enter('done'); break;
    }
  }

  function control(input, dt) {
    if (t.phase === 'done') return input;
    if (f.crashed || !f.onGround || f.ditched) { cancel(); return input; }
    t.guide = guidance(f, stop);
    if (t.phase === 'taxi') return stopAssist(f, t.guide, input);
    if (f.engines.some((e) => e.fire || e.failed)) { cancel('Motor arızası. Yer hizmetleri durdu.'); return input; }
    if (f.reverserCmd) f.command('reverser');
    dt = Math.min(0.25, Math.max(0, dt));
    elapsed += dt;
    if (t.phase !== 'towing' && !f.parkingBrake && elapsed > 0.5) {
      cancel('Park freni bırakıldı.');
      return input;
    }
    switch (t.phase) {
      case 'rundown':
        if (safe()) enter('connect');
        else if (elapsed > 15) cancel('Motorlar durmadı.');
        break;
      case 'docking':
        t.dock = t.carts = time(3);
        if (t.progress === 1) enter(arriving ? 'unload' : 'empty');
        break;
      case 'unloading': case 'loading': {
        const load = t.phase === 'loading', n = Math.floor(time(5) * (load ? t.count : arriving));
        const aboard = load ? n : arriving - n;
        if (aboard !== t.bags) {
          if (cmd('zfw', zfw - BAG * (t.count - aboard)) === false) { cancel('Bagaj aktarımı durdu.'); break; }
          t.bags = aboard;
          manifest.offloaded = t.count - aboard;
        }
        if (t.progress === 1) enter(load ? 'loaded' : 'empty');
        break;
      }
      case 'refuel': {
        const k = time(10);
        t.tanker = Math.min(1, k * 5, (1 - k) * 5);
        const target = fuel + (t.fuelTarget - fuel) * Math.max(0, Math.min(1, (k - 0.2) / 0.6));
        if (target > f.fuel && cmd('fuel', target) === false) { cancel('Yakıt aktarımı durdu.'); break; }
        if (k === 1) enter('load');
        break;
      }
      case 'disconnect':
        t.dock = t.carts = Math.max(0, t.dock - dt / 3);
        t.tanker = Math.max(0, t.tanker - dt / 2);
        if (time(3) === 1) { t.dock = t.carts = t.tanker = 0; enter('hook'); }
        break;
      case 'hook':
        t.tug = time(2);
        if (t.progress === 1) enter('push');
        break;
      case 'towing': {
        t.moved = Math.hypot(f.position.x - start.x, f.position.z - start.z);
        t.progress = Math.min(1, t.moved / PUSH);
        const left = PUSH - t.moved;
        if (left < 0.05) { cmd('brake', 1); enter('unhook'); break; }
        if (elapsed > 32 || (elapsed > 0.6 && f.parkingBrake)) { cancel('Geri itme durdu.'); break; }
        const speed = Math.min(2.8, 0.4 + elapsed * 2, Math.sqrt(left * 3));
        if (!f.parkingBrake && dt && cmd('tow', Math.min(left, speed * dt)) === false) cancel('Geri itme durdu.');
        break;
      }
      case 'unhook':
        t.tug = 1 - time(2);
        if (t.progress === 1) enter('start');
        break;
    }
    return { ...idle };
  }
  return t;
}
