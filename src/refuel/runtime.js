import { createTransfer } from './transfer.js';
import { createPanel } from './panel.js';
import { startMeeting } from './meeting.js';
import { createTankerArt } from './tanker.js';

function marker(ctx, X, Y, w, h, s, onward=false) {
  const x = X(s.tank.x), y = Y(s.tank.z);
  if (!Number.isFinite(x+y) || (w && (x<0 || x>w || y<0 || y>h))) return;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(s.heading);
  ctx.fillStyle = onward ? '#b7c8d3' : s.captured ? '#83ffd1' : '#6fe7ff';
  ctx.strokeStyle = '#062231';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0,-10); ctx.lineTo(8,5); ctx.lineTo(0,2); ctx.lineTo(-8,5);
  ctx.closePath(); ctx.stroke(); ctx.fill();
  if (w) {
    ctx.rotate(-s.heading);
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = x < w-(onward?135:75) ? 'left' : 'right';
    const ox = x < w-(onward?135:75) ? 13 : -13;
    ctx.lineWidth = 3;
    const text = onward ? 'GÖK-01 · Rotada' : 'GÖK-01';
    ctx.strokeText(text,ox,4);
    ctx.fillText(text,ox,4);
  }
  ctx.restore();
}

export function createRefuel({state, scene, loader, hud, camera, navMap, navRoute}) {
  // F2 belongs to the room drawer. Keep the shortcut stable even if a
  // disconnected pilot continues this same free flight locally.
  const key = state.online ? 'F4' : 'F2';
  const panel = createPanel(hud,toggle,key);
  let art, flight=state.view, resets=flight.resets;
  let trip=null, traffic=null, transfer=null, loading=false, dismissed=false, last=0, generation=0;
  const time = () => flight.visual?.time;
  const unavailable = () => state.def.spec.category !== 'fighter' || state.mission || state.duel || state.online?.tag;
  const blocked = () => unavailable() || state.online?.drawerOpen || state.paused ||
    state.helpVisible || state.warming || state.halted || state.leaving || navMap.isOpen || state.simHost.resetting;
  const challenge = () => state.ffc?.tracked || state.ffc?.entries?.some(e => e.status === 'run' || e.status === 'armed');
  const flying = () => flight && !flight.onGround && !flight.crashed && flight.agl>80;
  const message = (s, ms=2800) => hud.showFlightStatus(s,ms);
  const overlay = (ctx,X,Y,w,h) => {
    if (traffic) marker(ctx,X,Y,w,h,traffic.state,true);
    if (trip) marker(ctx,X,Y,w,h,trip.state);
  };
  function refreshMap() {
    navMap.setRefuelOverlay(trip || traffic ? overlay : null);
    hud.invalidateMinimap();
  }
  function detach(all=false) {
    generation++;
    trip = transfer = null;
    dismissed = loading = false;
    art?.hide();
    if (all) {
      traffic = null;
      art?.clearOnward();
    }
    refreshMap();
  }
  function reset() {
    detach(true);
    state.refuelUsed = false;
    flight=state.view;
    resets=flight.resets;
  }
  function same(id) {
    return generation===id && flight===state.view && flight.resets===resets && !state.simHost.resetting;
  }
  function release() {
    // The chart and the 3D scene continue following the same moving NPC.
    // It no longer owns the button, fuel commands or practice state.
    traffic=trip;
    art.continueOnward();
    detach();
  }
  function toggle() {
    if (blocked() || !state.readyAt) return;
    if (loading || trip) {
      // Dismiss the receipt without cutting the animated line short.
      if (transfer?.done) { dismissed=true; return; }
      if (trip && trip.state.status!=='flying') return;
      message('İkmal iptal edildi',1000);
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
      transfer=createTransfer({
        state, flight, current:()=>same(id),
        failed() {
          detach();
          message('Yakıt aktarımı durdu · Tekrar isteyebilirsin');
        },
        completed(kg) {
          if (state.touch.active) return;
          if (state.fuelUnlimited) message('İkmal provası tamamlandı · GÖK-01 rotasında',3800);
          else message('İkmal tamamlandı'+(kg>0?' · +'+kg.toLocaleString('tr-TR')+' kg':'')+' · GÖK-01 rotasında',3800);
        },
      });
      last=time();
      refreshMap();
      const where = trip.state.routed ? 'rotanda' : 'önünde';
      const km=(trip.state.range/1000).toFixed(1).replace('.',',');
      if (!state.touch.active) {
        message('GÖK-01 '+where+' · '+km+' km'+
          (state.fuelUnlimited ? ' · Prova' : state.ffc ? ' · Yakıt alınca skor kapanır' : ''),4400);
      }
    }).catch(() => {
      if (!same(id)) return;
      detach();
      message('Tanker yüklenemedi. Bağlantıyı kontrol edip tekrar dene.');
    });
  }
  function update() {
    if (state.view!==flight) {
      // A replaced view can be a restored flight. Keep its unranked flag.
      detach(true);
      flight=state.view;
      resets=flight.resets;
    } else if (flight.resets!==resets) reset();
    if ((loading || trip || traffic) && (flight.crashed || flight.onGround || unavailable() || challenge())) detach(true);
    const visible = !dismissed && !blocked() && !state.ffc?.panel?.isOpen && hud.mode!=='off';
    if (trip || traffic) {
      const now=time();
      const dt=Number.isFinite(now-last) && !state.paused && !state.warming ? now-last : 0;
      last=now;
      if (traffic) {
        const phase=traffic.advance(dt,flight);
        if (phase==='transit' || phase==='complete') art.updateOnward(traffic.state,dt,camera);
        else {
          art.clearOnward();
          traffic=null;
          refreshMap();
        }
      }
      if (trip) {
        const phase=trip.advance(dt,flight);
        if (phase==='flying' || phase==='complete' || phase==='transit') {
          transfer.advance(trip.state.held,trip.state.captured || phase!=='flying');
          // The in-thread host may have synchronously rejected a command.
          if (trip) {
            art.update(trip.state,dt,camera,hud.mode!=='off',state.rig?.object,flight.position);
            if (phase==='transit' && transfer.done) release();
          }
        } else {
          if (phase==='expired' || phase==='cancelled') message('GÖK-01 ayrıldı · Yeniden ikmal isteyebilirsin');
          detach();
        }
      }
    }
    const awaiting = trip && trip.state.status!=='flying' && !transfer.done;
    panel.update(trip?.state,loading, !!visible && !!(trip || loading || flying()),camera,
      state.fuelUnlimited,awaiting ? null : transfer?.delivered || 0);
  }
  return {
    key, update, toggle, reset,
    get active() { return !!trip || loading; },
    get meeting() { return trip?.state || null; },
    get traffic() { return traffic?.state || null; },
    get practice() { return !!trip || !!state.refuelUsed; },
  };
}
