import { BAG, BAGS } from './gate-load.js';
import { baggageRun } from './baggage-transfer.js';
import { straightTow, wheelbase } from './tow-path.js';
import { EASE, guidance, PUSH, stopAssist } from './guidance.js';
import { $t } from '../i18n/index.js';

// Compressed service times, in simulation seconds. Baggage is part of the actual
// zero-fuel weight. Only bags moved and fuel delivered count, even on cancellation.
const idle = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };

export function turnaround(f, stop, { unlimited, canTow, planTow, watchTow, planDeparture, planInbound, manifest = {}, load, easeThrottle }) {
  const mass = f.spec.mass;
  const cmd = (op, value) => f.command('ground', { op, value });
  const t = {
    phase: 'taxi', stop, guide: guidance(f, stop), reason: '', progress: 0, planned: !!load,
    dock: 0, carts: 0, tanker: 0, tug: 0, moved: 0, bags: 0, count: 0,
    path:null, alternate:null, towAngle:0, towSpeed:0, fuelTarget: 0, act, control, cancel,
  };
  let elapsed = 0, zfw, fuel, stopped = false, towOpen, clearTime, pedal;
  const enter = (phase) => {
    if(phase!=='taxi')t.manualGuide=null;
    t.phase = phase; elapsed = t.progress = 0;
  };
  const time = (seconds) => (t.progress = Math.min(1, elapsed / seconds));
  const safe = () => f.parkingBrake && f.engines.every((e) => e.out && e.n1 <= 0.05);
  const atStand = () => guidance(f, stop).ready;
  // Begin cleanup only after the driver has verified the whole airframe
  // clear and set the brake. Send normal lever commands, so the same FDM
  // travel times, flap sounds and pilot overrides apply in JS and WASM.
  let flaps, cleaned=false;
  function selectFlaps(target) {
    if(Number.isInteger(target) && f.flapsIndex!==target)
      flaps={target,expected:f.flapsIndex,wait:0};
  }
  function moveFlaps(dt) {
    if(!flaps || (flaps.wait-=dt)>0)return;
    const {target,expected}=flaps;
    if(!t.driver || t.driver.blocked || f.flapsIndex!==expected || t.manual || t.aborting){
      flaps=null;
      return;
    }
    if(expected===target){
      cleaned=target===0;
      flaps=null;
      return;
    }
    const down=expected<target;
    f.command(down?'flapsDown':'flapsUp');
    flaps.expected+=down?1:-1;
    flaps.wait=1.2;
  }
  function releaseArrival(note='',follow=false) {
    flaps=null;
    const d=t.driver;
    const cleared=t.atc?.cleared || t.phase==='taxiIn' || t.phase==='taxiStop';
    t.manualGuide=follow && cleared && d && t.leg && !d.blocked && d.current() ? d.guide(t.leg) : null;
    t.leg=t.driver=t.lane=null;
    t.inboundHint=note;
    enter('taxi');
  }
  function routeChanged() {
    if(!t.driver || t.driver.blocked)return false;
    const invalid=t.returnGuard?.();
    if(!invalid && t.driver.current())return false;
    t.driver.pause(invalid || $t('Taksi yolu verisi değişti'),true);
    if(!['taxiOut','lineUp','taxiIn'].includes(t.phase))enter('taxiStop');
    return true;
  }
  function nextLeg() {
    const legs=t.lane.legs;
    if(t.lane.inbound && t.leg?.phase==='vacate' && f.flapsIndex>0)
      selectFlaps(0);
    t.leg=legs[legs.indexOf(t.leg)+1];
    if(!t.leg) {
      if(!t.lane.inbound)return enter('holdShort');
      releaseArrival($t('Duruş çizgisine elle hizalan.'));
      if(t.guide.ready)enter('parked');
      return;
    }
    t.remaining=t.leg.goal-t.driver.travelled;
    enter(t.leg.phase);
  }
  if(load) {
    if (manifest.resets !== f.resets || manifest.offloaded == null) {
      manifest.resets=f.resets;
      manifest.offloaded=load.count;
    }
    t.fuelTarget=load.fuel;
    t.count=load.count;
    t.bags=load.count-manifest.offloaded;
  }

  function transfer(loading) {
    if (!t.count) return enter('loaded');
    t.transfer = baggageRun(f.spec.id, t.count, loading ? 0 : t.count - t.bags);
    t.transfer.seek(loading, 0);
    enter(loading ? 'loading' : 'unloading');
  }

  function plan() {
    const p=guidance(f,stop).p;
    const result=planTow?.(p);
    if(Array.isArray(result))return result;
    if(result)return [result];
    return canTow(p,PUSH) ? [straightTow(p,wheelbase(f.spec),PUSH)] : [];
  }

  function cancel(reason = '') {
    if (t.phase === 'done') return;
    if (stopped && !f.crashed) {
      cmd('brake', 1);
      cmd('engines', 1);
    }
    t.reason = reason;
    enter('done');
  }

  function departManually(note='') {
    t.returnGuard=null;
    t.manual=true;
    t.reason=note;
    t.returnFrom=t.phase;
    enter('done');
  }
  // A rejoin asks Ground for a new route clearance. The previous driver
  // can only resume the same leg after its new readback and brake check.
  t.rejoin = ticket => {
    t.manual=false;
    t.returnFrom=null;
    t.remaining=ticket.remaining();
    t.returnGuard=ticket.inspect;
    t.reason='';
    t.guide=guidance(f,stop);
    enter('route');
  };

  function act(action) {
    if (t.phase === 'done') return;
    if (action==='planIn' && t.phase==='taxi' && planInbound && f.groundSpeed<=5.5 &&
        f.throttle<.05 && !f.reverserCmd && !atStand()) {
      enter('brakeIn');
      pedal=-1;
      return;
    }
    if (action==='manual' && (t.phase==='brakeIn' || t.lane?.inbound)) return releaseArrival('',true);
    if (t.driver) {
      const d=t.driver;
      if (action==='manual') return departManually();
      if (routeChanged())return;
      if (action==='depart' && t.phase==='ready') return enter('done');
      if ((action==='stop'||action==='cancel') && ['taxiOut','lineUp','taxiIn'].includes(t.phase)) {
        d.pause();
        return;
      }
      if ((action==='autoTaxi' && t.phase==='route') ||
          (action==='autoIn' && t.phase===t.leg?.phase && (t.lane.inbound || t.phase==='cross')) ||
          (action==='lineUp' && t.phase==='holdShort') ||
          (action==='resume' && t.phase==='taxiStop')) {
        const final=action==='lineUp' || d.lineUp;
        if (d.start(guidance(f,stop).p,final,t.leg?.goal)) {
          t.returnGuard=null;
          if(cleaned && !t.lane.inbound){
            if(f.flapsIndex===0)selectFlaps(f.spec.takeoffFlapIndex);
            cleaned=false;
          }
          t.remaining=d.remaining;
          enter(t.lane.inbound?'taxiIn':final?'lineUp':'taxiOut');
        } else if(d.blocked)enter('taxiStop');
        return;
      }
    }
    if (action === 'direction') {
      if (t.phase === 'push' && t.alternate && safe())
        [t.path,t.alternate]=[t.alternate,t.path];
      return;
    }
    if (action === 'cancel') {
      if (t.aborting || t.phase === 'starting') return;
      if (stopped && (t.dock || t.carts || t.tanker || t.tug)) {
        // Keep the reservation and engine cut until the last vehicle clears.
        cmd('brake',1);
        t.aborting=true;
        t.releaseFrom=t.tug;
        // Keep the hatch open and the lift deployed until every case in
        // transit is back on its own side. No further weight commands.
        if (t.transfer) {
          clearTime = t.transfer.clear(t.bags);
          if (clearTime > 0) return;
          t.transfer = null;
        }
        enter(t.tug?'unhook':'disconnect');
        return;
      }
      return cancel();
    }
    if (action === 'skip' && stopped && ['connect', 'unload', 'empty', 'refuel', 'load', 'loaded'].includes(t.phase)) {
      if(load) {
        if(!safe())return;
        // Explicit fast service still has to load the flight's planned fuel
        // and baggage. A cancellation preserves only completed transfers.
        if(!unlimited && load.fuel>f.fuel && cmd('fuel',load.fuel)===false)return cancel($t('Yakıt aktarımı durdu.'));
        if(cmd('zfw',load.zfw)===false)return cancel($t('Bagaj aktarımı durdu.'));
        t.bags=t.count;
        manifest.offloaded=0;
      }
      enter('disconnect');
      return;
    }
    if (action !== 'next' && !(action === 'noFuel' && t.phase === 'empty')) return;
    switch (t.phase) {
      case 'taxi':
        if (!atStand()) return;
        if (cmd('brake', 1) === false) return cancel($t('Park freni uygulanamadı.'));
        enter('parked');
        break;
      case 'parked':
        if (!atStand() || !f.parkingBrake) return;
        if (!load && cmd('engines', 0) === false) return cancel($t('Motorlar durdurulamadı.'));
        stopped = true;
        enter(load && safe()?'connect':'rundown');
        break;
      case 'connect':
        if (!safe()) return;
        // Reopening the panel after a cancellation must not unload the same
        // bags twice. A flight reset, unlike a new reservation, restores the load.
        if (manifest.resets !== f.resets) { manifest.resets = f.resets; manifest.offloaded = 0; }
        zfw = load?.zfw ?? (f.mass - f.fuel + BAG * (manifest.offloaded || 0));
        t.count = Math.max(0, Math.min(BAGS, Math.floor((zfw - mass.empty) / BAG)));
        t.bags = Math.max(0, t.count - (manifest.offloaded || 0));
        fuel = f.fuel;
        t.fuelTarget = unlimited ? fuel : load?.fuel ?? Math.max(fuel, Math.min(mass.fuelCapacity, mass.mtow - zfw));
        enter('docking');
        break;
      case 'unload': transfer(false); break;
      case 'empty':
        if (!unlimited && fuel < t.fuelTarget && action !== 'noFuel') enter('refuel');
        else enter('load');
        break;
      case 'load': transfer(true); break;
      case 'loaded': enter('disconnect'); break;
      case 'push': {
        if (!safe()) return;
        // If a vehicle blocks a previewed exit, never release the brake
        // into a different turn or a straight fallback without confirmation.
        const choices=plan(), prev=t.path?.exit;
        const selected=choices.find(p=>prev && p.kind===t.path.kind && p.signedTurnRadius===t.path.signedTurnRadius &&
          Math.hypot(p.exit.x-prev.x,p.exit.z-prev.z)<3 &&
          Math.cos((p.exit.h-prev.h)*Math.PI/180)>.998);
        if (!selected) {
          if (!choices.length) return cancel($t('Geri itme yolu kapalı. Park freni çekili.'));
          [t.path,t.alternate=null]=choices;
          t.replanned=true;
          return;
        }
        t.path=selected;
        t.alternate=null;
        towOpen=watchTow?.(selected);
        if (cmd('brake', 0) === false) return cancel($t('Park freni bırakılamadı.'));
        enter('towing');
        break;
      }
      case 'start': enter('starting'); break;
      case 'route':
        // A free-taxi handover must keep taxi thrust under pilot control,
        // including at fields without an automatic route.
        departManually();
        break;
    }
  }

  let aided;   // the stop assist's own lever, while it works
  function control(input, dt) {
    if (t.phase === 'done') return input;
    if (f.crashed || !f.onGround || f.ditched) { cancel(); return input; }
    t.guide = guidance(f, stop);
    routeChanged();
    if (t.phase === 'taxi') {
      const m=t.manualGuide;
      if(m && (!m.current() || m.locate(t.guide.p)>12 || m.travelled>m.leg.goal+3)){
        t.manualGuide=null;
        t.inboundHint=$t('Hat değişti. Durup yeniden izin iste.');
      }
      const out=stopAssist(f, t.guide, input, dt, aided ?? input.throttle+EASE*dt);
      aided=out===input ? undefined : out.throttle;
      if(out.throttle<input.throttle)t.eased=true;
      return out;
    }
    if (t.phase==='brakeIn') {
      // The player requested an automatic taxi. Bring the rollout to a
      // standstill before planning, so a slow readback cannot miss an exit.
      if (input.throttle>.05 || Math.abs(input.yaw)>.1 || f.reverserCmd) {
        releaseArrival();
        return input;
      }
      elapsed+=dt;
      if (elapsed>10) {
        releaseArrival($t('Dur ve tekrar dene.'));
        return input;
      }
      if (f.groundSpeed>=.09 || f.throttle>=.05) { pedal=elapsed; return {...idle,brake:1}; }
      // Letting go of the pedals releases a parking brake that was already
      // on, set by the landing assist at walking pace. Look only after that.
      if (elapsed-pedal<.3) return {...idle};
      if (!f.parkingBrake) {
        if(cmd('brake',1)===false)releaseArrival($t('Park freni uygulanamadı.'));
        return {...idle};
      }
      const plan=planInbound(t.guide.p);
      if (!plan) releaseArrival($t('Buradan kesintisiz yol yok. Taksi çizgilerini elle izle.'));
      else {
        t.lane=plan.lane;
        t.driver=plan.driver;
        nextLeg();
      }
      return {...idle};
    }
    if (t.phase==='taxiOut' || t.phase==='lineUp' || t.phase==='taxiIn') {
      const d=t.driver;
      // main.js feeds the last automatic lever position back into the input.
      // Only a change to that position is a new pilot throttle command.
      const lever=Math.abs((input.throttle??d.power)-d.power)>.0001;
      if (lever || Math.abs(input.yaw)>.10 || input.brake>.05) {
        if(t.lane.inbound) releaseArrival($t('Taksi kontrolü sende.'),true);
        else departManually($t('Taksi kontrolü sende.'));
        // The pedals cut the thrust. Steering alone leaves the lever where the
        // driver had it, to be eased back until the pilot moves it.
        if(input.brake>0)return {...input,throttle:0};
        if(!lever)easeThrottle();
        return input;
      }
      moveFlaps(dt);
      const cmd=d.control(t.guide.p,dt,t.leg);
      t.remaining=d.remaining;
      t.progress=d.travelled/t.lane.length;
      if (d.parked) {
        if(d.reason)enter('taxiStop');
        else if(t.leg)nextLeg();
        else enter(d.lineUp?'ready':'holdShort');
      }
      return cmd;
    }
    moveFlaps(dt);
    if (f.engines.some((e) => e.fire || e.failed)) { cancel($t('Motor arızası. Yer hizmetleri durdu.')); return input; }
    if (f.reverserCmd) f.command('reverser');
    dt = Math.min(0.25, Math.max(0, dt));
    elapsed += dt;
    if (t.phase !== 'towing' && !f.parkingBrake && elapsed > 0.5) {
      cancel($t('Park freni bırakıldı.'));
      return input;
    }
    switch (t.phase) {
      case 'rundown':
        if (safe()) enter('connect');
        else if (elapsed > 15) cancel($t('Motorlar durmadı.'));
        break;
      case 'docking':
        t.dock = t.carts = Math.min(1, time(15.25)*15.25/12);
        if (t.progress === 1) enter(t.bags ? 'unload' : 'empty');
        break;
      case 'unloading': case 'loading': {
        const run = t.transfer, loading = t.phase === 'loading';
        if (t.aborting) {
          run.rewind += dt * run.rate;
          if (run.rewind >= clearTime) {
            t.transfer = null;
            enter('disconnect');
          }
          break;
        }
        // The belt moves continuously. The displayed fraction advances
        // with the same completed crossings as the counter and dry weight.
        const fraction = elapsed >= run.duration - 1e-9 ? 1 : elapsed / run.duration;
        const aboard = run.seek(loading, fraction);
        if (aboard !== t.bags) {
          if (cmd('zfw', zfw - BAG * (t.count - aboard)) === false) { cancel($t('Bagaj aktarımı durdu.')); break; }
          t.bags = aboard;
          manifest.offloaded = t.count - aboard;
        }
        const initial = t.count - run.first;
        t.progress = (loading ? aboard : initial - aboard) / initial;
        if (fraction === 1) {
          t.transfer = null;
          enter(loading ? 'loaded' : 'empty');
        }
        break;
      }
      case 'refuel': {
        const k = time(30);
        t.tanker = Math.min(1, k * 3, (1 - k) * 3);
        const target = fuel + (t.fuelTarget - fuel) * Math.max(0, Math.min(1, 3 * k - 1));
        if (target > f.fuel && cmd('fuel', target) === false) { cancel($t('Yakıt aktarımı durdu.')); break; }
        if (k === 1) enter('load');
        break;
      }
      case 'disconnect':
        if(t.dock && elapsed<3.25) { t.progress=elapsed/15.25; break; }
        t.dock = t.carts = Math.max(0, t.dock - dt / 12);
        t.tanker = Math.max(0, t.tanker - dt / 10);
        if (time(15.25) === 1 || !t.dock && !t.tanker) {
          t.dock = t.carts = t.tanker = 0;
          enter(t.aborting?'start':'hook');
        }
        break;
      case 'hook':
        t.tug = time(8);
        if (t.progress === 1) { [t.path,t.alternate=null]=plan(); enter('push'); }
        break;
      case 'towing': {
        const {length,parts,base}=t.path;
        const left=length-t.moved;
        if (left < .001) {
          t.towSpeed=t.towAngle=0;
          if (cmd('brake', 1)===false) { cancel($t('Park freni uygulanamadı.')); break; }
          enter('unhook');
          break;
        }
        if (elapsed > 15+length || (elapsed > .6 && f.parkingBrake)) { cancel($t('Geri itme durdu.')); break; }
        if (f.parkingBrake || !dt) break;
        if(towOpen && !towOpen(t.moved)){
          t.towSpeed=t.towAngle=0;
          t.reason=$t('Geri itme yolu kapandı. Park freni çekili.');
          act('cancel');
          break;
        }
        // Smoothly approach walking speed in the bend and brake before
        // disconnecting. No frame can move the airframe more than 0.7 m.
        const curve=parts.length>1 && t.moved>parts[0].end-6 && t.moved<parts.at(-2).end+1;
        const target=Math.min(curve ? 1.48 : 2.35, Math.sqrt(1.45*left));
        t.towSpeed+=Math.max(-.85*dt,Math.min(.62*dt,target-t.towSpeed));
        const step=Math.min(left,t.towSpeed*dt);
        let yaw=0, from=t.moved;
        // Keep the exact integrated angle for the flight model. The visible
        // bogie follows a continuous steering rack over a 3 m footprint.
        const mid=t.moved+step*.5, lo=mid-1.5, hi=mid+1.5;
        let steering=0, start=0;
        for (const part of parts) {
          const to=Math.min(part.end,t.moved+step);
          if (to>from) { yaw+=part.k*(to-from); from=to; }
          steering+=part.k*Math.max(0,Math.min(part.end,hi)-Math.max(start,lo));
          start=part.end;
          if (part.end>=hi) break;
        }
        const curvature=step>0 ? yaw/step : 0;
        t.towAngle=-Math.atan(steering/3*base);
        if (step>0 && f.command('ground',{op:'tow',value:step,curvature})===false) { cancel($t('Geri itme durdu.')); break; }
        t.moved+=step;
        t.progress=Math.min(1,t.moved/length);
        break;
      }
      case 'starting': {
        const k=time(9), idleN1=f.spec.engine?.n1Idle ?? .22;
        if (cmd('starter',idleN1*k*k*(3-2*k))===false) return cancel($t('Motorlar çalıştırılamadı.')) || idle;
        if (k===1) {
          if(cmd('engines',1)===false) return cancel($t('Motorlar çalıştırılamadı.')) || idle;
          stopped=false;
          if(!t.aborting && planDeparture) {
            const plan=planDeparture(t.guide.p);
            if(plan) {
              t.lane=plan.lane;
              t.departure=plan.lane.end;
              t.driver=plan.driver;
              t.remaining=t.driver.remaining;
            }
          }
          if(t.lane?.legs)nextLeg();
          else enter(t.aborting?'done':'route');
        }
        break;
      }
      case 'unhook':
        t.tug = (t.releaseFrom ?? 1)*(1 - time(9));
        if (t.progress === 1) enter('start');
        break;
    }
    return { ...idle };
  }
  return t;
}
