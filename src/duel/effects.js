import * as THREE from 'three';
import { combatLoop } from '../audio/combat-loop.js';
import { inTime } from '../core/shadow-programs.js';
import { createFlares, dispenserPoints } from '../app/flares.js';
import { createFx } from '../weapons/fx/index.js';
import { createFxSound } from '../weapons/fx/sound.js';
import { STORES_URL } from '../weapons/hang.js';

export function warningTone({enemy,you}) {
  if (enemy.shot && !enemy.shot.diverted && !enemy.shot.lost) return 'launch';
  if (enemy.lock && !enemy.shot && !enemy.reload) return 'rwr-fighter';
  if (you.shot || !you.lock || !you.missiles) return null;
  return you.lock === 1 ? 'seeker-lock' : 'seeker-search';
}

// A fixed pair of meshes and the same bounded smoke, heat and sound pools
// used in free flight. Rendering and the audio clock never decide an impact.
export function duelEffects({scene,camera,state,audio,quality={},webgl,loader},rival) {
  const phone=quality.deviceClass==='phone';
  const fx=webgl ? createFx(scene,{quality,camera}) : null;
  const decoys=webgl ? createFlares(scene,{preset:phone?'phone':'desktop'}) : null;
  const points=dispenserPoints(state.rig?.bounds), opponent=dispenserPoints();
  const tone=combatLoop(audio);
  const nose=new THREE.Vector3(0,0,-1), dir=new THREE.Vector3(), vel=new THREE.Vector3(), tip=new THREE.Vector3();
  const start=new THREE.Vector3(), end=new THREE.Vector3(), velocity=new THREE.Vector3();
  const body=new THREE.CylinderGeometry(.04,.16,3,8).rotateX(-Math.PI/2);
  const material=new THREE.MeshStandardMaterial({color:0xdfe6e7});
  let sound, failed=false, locked=false, silenced=false;
  function muteMotor(value) {
    if (!sound || silenced===value) return;
    silenced=value;
    sound.bus.gain.setTargetAtTime(value?0:1,audio.context.currentTime,.012);
  }
  function channel(name) {
    const mesh=new THREE.Mesh(body,material);
    mesh.name=name;mesh.visible=false;scene.add(mesh);
    return {mesh,hits:0,salvos:0,spent:0,strikes:0};
  }
  const own=channel('duel-ir'), foe=channel('duel-incoming');
  if (loader) loader.loadGLTF(STORES_URL).then(({scene})=>{
    for (const ch of [own,foe]) {
      const id=ch===foe?'aim9x':({kaan:'bozdogan',f4:'aim9m'})[state.def.id]||'aim9x';
      const model=scene.getObjectByName(id);
      if (model) {ch.mesh.geometry=model.geometry;ch.mesh.material=model.material;}
    }
  }).catch(()=>{}); // The low-detail body also covers offline flights.
  function stop(ch) {
    ch.motor?.end();ch.voice?.end();
    ch.motor=ch.voice=null;
    ch.mesh.visible=false;
  }
  function stopGun(ch) {
    ch.flash?.end();ch.gun?.end();
    ch.flash=ch.gun=null;
  }
  function shoot(ch,a,source,target,v) {
    const t=a.trace;
    if (ch.spent!==a.spent) {
      ch.spent=a.spent;
      dir.set(t.dx,t.dy,t.dz);
      start.set(t.x,t.y,t.z);
      fx?.tracer(start,end.copy(start).addScaledVector(dir,t.length),.11,.12);
      if (a.strikes!==ch.strikes) {
        ch.strikes=a.strikes;
        fx?.airBurst(target,null,.2,0);
      }
    }
    if (!a.burst) {stopGun(ch);return;}
    ch.flash??=fx?.gun();
    ch.gun??=sound?.cannon();
    // Tracers start at the pulse position, but the emitter moves with
    // the airframe between pulses, even at high speed or low frame rates.
    dir.copy(nose).applyQuaternion(source.quaternion);
    start.copy(source.position).addScaledVector(dir,7);
    start.y-=.35;
    ch.flash?.move(start,dir,1);
    ch.gun?.move(start,v,1);
  }
  function draw(ch,a,target,down) {
    const {mesh}=ch, m=a.shot;
    if (down || ch.hits!==a.hits) {
      ch.hits=a.hits;
      fx?.airBurst(target,null,down?1.7:.8);
      if (down) fx?.debris(target,null,1);
      sound?.explosion(target,down?1.7:.8);
    }
    if (!m) {if (mesh.visible) stop(ch);return;}
    mesh.position.set(m.x,m.y,m.z);
    if (!mesh.visible) {
      mesh.visible=true;
      ch.motor=fx?.motor();ch.voice=sound?.motor();
      if (ch===own) sound?.clunk(mesh.position);
    }
    vel.set(m.vx,m.vy,m.vz);
    dir.copy(vel).normalize();
    mesh.quaternion.setFromUnitVectors(nose,dir);
    tip.copy(mesh.position).addScaledVector(dir,-1.5);
    ch.motor?.move(tip,dir,1);
    ch.voice?.move(tip,vel,1);
  }
  function update(s,dt) {
    if (!sound && !failed && audio.context && audio.input) {
      try {
        sound=createFxSound({context:audio.context,out:audio.input,phone});
        sound.ready.catch(e=>console.warn('[duel] sound buffers',e));
      } catch(e) { failed=true;console.warn('[duel] audio unavailable',e); }
    }
    const {you,enemy}=s, f=state.view;
    muteMotor(false);
    if (you.lock===1 && !locked) audio.radarLock?.();
    locked=you.lock===1;
    tone.update(s.result?null:warningTone(s));
    if (own.salvos!==you.salvos) {
      own.salvos=you.salvos;
      audio.play('flare');
      audio.flares?.({left:you.flares,limited:!s.unlimited});
      if (state.rig) decoys?.salvo(state.rig.object,vel.copy(f.velocity),points);
    }
    if (foe.salvos!==enemy.salvos) {
      foe.salvos=enemy.salvos;
      decoys?.salvo(rival,vel.copy(nose).applyQuaternion(rival.quaternion).multiplyScalar(s.bot.speed),opponent);
    }
    shoot(own,you,f,rival.position,f.velocity);
    shoot(foe,enemy,rival,f.position,velocity.copy(nose).applyQuaternion(rival.quaternion).multiplyScalar(s.bot.speed));
    draw(own,you,rival.position,!enemy.hp);
    draw(foe,enemy,f.position,!you.hp && s.result?.reason==='down');
    animate(dt,s.elapsed);
  }
  function animate(dt,time) {
    const f=state.view;
    decoys?.update(dt,time);
    fx?.update(dt,f.position);
    sound?.update(camera,f.velocity,state.cameraRig.view==='cockpit',dt);
  }
  function impact(s,dt,age) {
    muteMotor(false);
    stopGun(own);stopGun(foe);
    if (!s.enemy.hp) {
      const b=s.bot;
      const speed=b.speed*Math.cos(b.pitch);
      rival.position.x=b.x+Math.sin(b.heading)*speed*age;
      rival.position.y=b.y+Math.min(0,b.speed*Math.sin(b.pitch))*age-27*age*age;
      rival.position.z=b.z-Math.cos(b.heading)*speed*age;
      rival.rotation.set(b.pitch-age*.45,-b.heading,b.roll+age*1.8,'YXZ');
      foe.smoke??=fx?.trail({wide:1.5,dark:1});
      foe.smoke?.move(rival.position,dir.copy(nose).applyQuaternion(rival.quaternion),1);
    }
    animate(dt,s.elapsed+age);
  }
  function clear() {
    for(const ch of [own,foe]) {
      stop(ch);stopGun(ch);
      ch.smoke?.end();ch.smoke=null;
      ch.hits=ch.spent=ch.strikes=ch.salvos=0;
    }
    locked=false;
    tone.stop();fx?.clear();decoys?.clear();sound?.clear();
  }
  async function prepare() {
    const tones=tone.prepare(['seeker-search','seeker-lock','rwr-fighter','launch']);
    if (fx && state.renderer) {
      try { await inTime(fx.prepare(state.renderer)); }
      catch(e) { console.warn('[duel] effect warmup',e); }
    }
    await tones;
  }
  return {prepare,update,impact,clear,silence(){tone.stop();muteMotor(true);}};
}
