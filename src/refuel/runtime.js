import { createPanel } from './panel.js';
import { startMeeting } from './meeting.js';
import { createTankerArt } from './tanker.js';

function marker(ctx, X, Y, w, h, s) {
  const x = X(s.tank.x), y = Y(s.tank.z);
  if (!Number.isFinite(x+y) || (w && (x<0 || x>w || y<0 || y>h))) return;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(s.heading);
  ctx.fillStyle = s.captured ? '#83ffd1' : '#6fe7ff';
  ctx.strokeStyle = '#062231';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0,-10); ctx.lineTo(8,5); ctx.lineTo(0,2); ctx.lineTo(-8,5);
  ctx.closePath(); ctx.stroke(); ctx.fill();
  if (w) {
    ctx.rotate(-s.heading);
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = x < w-75 ? 'left' : 'right';
    const ox = x < w-75 ? 13 : -13;
    ctx.lineWidth = 3;
    ctx.strokeText('GÖK-01',ox,4);
    ctx.fillText('GÖK-01',ox,4);
  }
  ctx.restore();
}

export function createRefuel({state, scene, loader, hud, camera, navMap, navRoute}) {
  // F2 belongs to the room drawer. Keep the shortcut stable even if a
  // disconnected pilot continues this same free flight locally.
  const key = state.online ? 'F4' : 'F2';
  const panel = createPanel(hud,toggle,key);
  let art, flight=state.view, resets=flight.resets;
  let trip=null, loading=false, last=0, generation=0, receipt=false, delivered=0;
  const time = () => flight.visual?.time;
  const unavailable = () => state.def.spec.category !== 'fighter' || state.mission || state.duel || state.online?.tag;
  const blocked = () => unavailable() || state.online?.drawerOpen || state.paused ||
    state.helpVisible || state.warming || state.halted || state.leaving || navMap.isOpen || state.simHost.resetting;
  const challenge = () => state.ffc?.tracked || state.ffc?.entries?.some(e => e.status === 'run' || e.status === 'armed');
  const flying = () => flight && !flight.onGround && !flight.crashed && flight.agl>80;
  const message = (s, ms=2800) => hud.showFlightStatus(s,ms);
  function detach() {
    generation++;
    trip = null;
    loading = receipt = false;
    delivered=0;
    art?.hide();
    navMap.setRefuelOverlay(null);
    hud.invalidateMinimap();
  }
  function reset() {
    detach();
    state.refuelUsed = false;
    flight=state.view;
    resets=flight.resets;
  }
  function same(id) {
    return generation===id && flight===state.view && flight.resets===resets && !state.simHost.resetting;
  }
  function toggle() {
    if (blocked() || !state.readyAt) return;
    if (loading || trip) {
      if (receipt && delivered === null) return;
      if (!receipt) message('İkmal iptal edildi',1000);
      detach();
      return;
    }
    if (!flying()) return message('Havada ikmal için önce yüksel');
    if (challenge()) return message('İkmal için önce takip ettiğin görevi bitir veya bırak');
    flight=state.view;
    resets=flight.resets;
    const id = ++generation;
    loading=true;
    art ||= createTankerArt(scene,loader,state.night);
    art.load().then(() => {
      if (!same(id)) return;
      loading = false;
      if (!flying() || challenge() || unavailable()) {
        detach();
        if (!unavailable() && !flight.crashed) message('İkmal için serbest uçuşta yüksel');
        return;
      }
      trip=startMeeting(flight,navRoute,state.world);
      if (!trip) return message('Tanker için haritada yeterli mesafe yok');
      last=time();
      navMap.setRefuelOverlay((ctx,X,Y,w,h) => { if (trip) marker(ctx,X,Y,w,h,trip.state); });
      hud.invalidateMinimap();
      const where = trip.state.routed ? 'rotanda' : 'önünde';
      if (!state.touch.active) {
        message('GÖK-01 '+where+' · Turkuaz halkada 6 sn kal'+
          (state.fuelUnlimited ? ' · Prova' : state.ffc ? ' · İkmal sonrası skor kaydedilmez' : ''),4400);
      }
    }).catch(() => {
      if (!same(id)) return;
      detach();
      message('Tanker yüklenemedi. Bağlantıyı kontrol edip tekrar dene.');
    });
  }

  function award() {
    // Completion also covers the flyaway. Never send a second command.
    receipt=true;
    if (state.fuelUnlimited) {
      if (!state.touch.active) message('İkmal provası tamamlandı · Sınırsız yakıt',3600);
      return;
    }
    const id=generation, before=flight.fuel, used=state.refuelUsed;
    delivered=null;
    state.refuelUsed=true;
    const accepted=flight.command('refill');
    // Worker predictions don't carry the reward. Check the published model.
    state.simHost.afterSync(() => {
      if (!same(id)) return;
      const capacity=state.def.spec.mass.fuelCapacity;
      if (accepted===false || !Number.isFinite(flight.fuel) || flight.fuel < capacity*.995 ||
          (before < capacity-.01 && flight.fuel <= before)) {
        state.refuelUsed=used;
        detach();
        return message('İkmal gerçekleşmedi. Tekrar isteyebilirsin.');
      }
      delivered=Math.round(flight.fuel-before);
      if (!state.touch.active) message('İkmal tamamlandı'+(delivered>0?' · +'+delivered.toLocaleString('tr-TR')+' kg':'')+' · Depo dolu',3800);
    });
  }

  function update() {
    if (state.view!==flight) {
      // A replaced view can be a restored flight. Keep its unranked flag.
      detach();
      flight=state.view;
      resets=flight.resets;
    } else if (flight.resets!==resets) reset();
    if ((loading || trip) && (flight.crashed || flight.onGround || unavailable())) detach();
    const visible = !blocked() && !state.ffc?.panel?.isOpen && hud.mode!=='off';
    if (trip) {
      const now=time();
      const dt=Number.isFinite(now-last) && !state.paused && !state.warming ? now-last : 0;
      last=now;
      const phase=trip.advance(dt,flight);
      if (phase==='flying' || phase==='complete') {
        if (phase==='complete' && !receipt) award();
        if (trip) art.update(trip.state,dt,camera,hud.mode!=='off');
      } else {
        if (phase==='expired' || phase==='cancelled') message('GÖK-01 ayrıldı · Yeniden ikmal isteyebilirsin');
        detach();
      }
    }
    panel.update(trip?.state,loading, !!visible && !!(trip || loading || flying()),camera,state.fuelUnlimited,delivered);
  }
  return {
    key, update, toggle, reset,
    get active() { return !!trip || loading; },
    get meeting() { return trip?.state || null; },
    get practice() { return !!trip || !!state.refuelUsed; },
  };
}
