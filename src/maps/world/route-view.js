import * as THREE from 'three';
import { runwaySurface } from './runway-surface.js';
import { localFrame } from './geo.js';
import { SPEED_MPS } from './journey.js';
import { pilotSeat } from './pilot-seat.js';
import { createRouteClouds } from './route-clouds.js';
import { detectDevice } from '../../core/gpu-device.js';
import { exterior, sky } from './runway-view.js';
import { createWorldFloor } from './surface-view.js';
import { model, createRig } from '../../aircraft/a350/model.js';

// Keep motion-only data local to the exterior. The kinematic journey has
// no wind model: use its speed solely to drive the rig's lift animation.
export function routeAirframe() {
  const visual = { gear:0, onGround:false, gForce:1, engines:[{ n1:.8 },{ n1:.8 }] };
  const lights = { nav:true, beacon:true, landing:false, taxi:false };
  const nightFlight = {};
  let time = 0;
  return (rig, point, dt, bank, flight, night) => {
    time += dt;
    let state = visual;
    if (flight) {
      state = flight.getVisualState();
      // Preserve the FDM's own time and switches. Reuse the override on
      // subsequent frames instead of spreading two objects every night tick.
      if (night) state = Object.assign(nightFlight, state);
    } else {
      visual.gear = point.gear ?? 0;
      visual.flaps = visual.slats = point.flap ?? 0;
      visual.airspeed = point.speedMps ?? SPEED_MPS;
      // Approximate load factor in a coordinated, level turn.
      visual.gForce = 1 / Math.cos(THREE.MathUtils.clamp(point.bankRad ?? bank, -.38, .38));
      visual.lights = null;
    }
    if (night) {
      lights.landing = point.altitudeM < 2000;
      lights.taxi = state.gear > .98;
      state.time = time;
      state.lights = lights;
    }
    rig.update(dt, state);
  };
}

export async function routeView(canvas, signal) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer:true });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(48,1,.5,118000);
  const env = sky(), sun = new THREE.DirectionalLight(0xffe2bc,2.58);
  scene.background = env;
  scene.environment = env;
  scene.environmentIntensity = .65;
  const hemi=new THREE.HemisphereLight(0xe5f5ff,0x908172,.74);
  scene.add(sun,hemi);
  sun.position.set(-45,29,22);
  const airfield = new THREE.Vector4(), localPosition = new THREE.Vector3();
  let ground, runway, frame;
  function removeStrip() {
    if (!ground) return;
    scene.remove(ground);
    const resources = new Set();
    ground.traverse(o=>{
      if (o.geometry) resources.add(o.geometry);
      if (o.isInstancedMesh) resources.add(o);
      if (o.material) for (const mat of [].concat(o.material)) {
        resources.add(mat);
        for (const resource of Object.values(mat)) if (resource?.isTexture) resources.add(resource);
      }
    });
    for (const r of resources) r.dispose();
    ground = runway = frame = null;
  }
  function fieldAt(point,trip) {
    if (trip?.strip !== runway) removeStrip();
    const strip = trip?.strip;
    if (!strip) return null;
    if (!ground) {
      frame = localFrame(strip.origin);
      runway = strip;
      ground = runwaySurface(strip);
      scene.add(ground);
    }
    const local = trip.physical?.position || frame.toLocal(point,localPosition);
    ground.position.set(-local.x,strip.elevation,-local.z);
    const mid = strip.at(strip.length/2);
    airfield.set(mid.x-local.x,mid.z-local.z,strip.elevation,strip.length/2+420);
    ground.visible = Math.hypot(airfield.x,airfield.y)<10500;
    return ground.visible ? airfield : null;
  }
  let floor = createWorldFloor(renderer,scene,0);
  const updateAirframe = routeAirframe();
  const target = new THREE.Vector3(), axis = new THREE.Vector3(0,1,0);
  const device = detectDevice();
  const lightGPU=['integrated','integrated-fast'].includes(device.tier);
  const supported = device.kind === 'desktop' &&
    (lightGPU || ['apple','apple-pro','midrange','discrete'].includes(device.tier));
  // Back off only after sustained slow frames. Do not sacrifice sharpness
  // for a single upload, a background tab or a GL context restoration.
  let scale=1, slow=0, fast=0;
  function adapt(dt) {
    if (!dt || document.hidden) return;
    slow=dt>.038 ? slow+1 : Math.max(0,slow-2);
    fast=dt<.019 ? fast+1 : 0;
    if (slow>=24 && scale>.65) {
      scale=scale===1?.82:.65;
      slow=fast=0;
      resize();
    } else if (fast>=450 && scale<1) {
      scale=scale===.65?.82:1;
      slow=fast=0;
      resize();
    }
  }
  let seat=pilotSeat(scene,renderer);
  let rig, clouds, lost = false, timer, disposed = false, rebuilding = false, recoveries = 0;
  let landscape = new URLSearchParams(location.search).get('look') !== 'classic';
  function setLandscape(on) {
    landscape = on;
    floor.setLandscape(on);
    clouds?.setLandscape(on);
    floor.stats.landscape = on;
  }
  let rain=false, overcast=0;
  let night=new URLSearchParams(location.search).get('night')==='1';
  function setNight(on){
    night=!!on;
    floor.setNight(night);
    floor.stats.night=night;
    clouds?.setNight(night);
    sun.color.set(night ? 0xa8ccff : 0xffe2bc);
    hemi.color.set(night ? 0x99bfff : 0xe5f5ff);
    hemi.groundColor.set(night ? 0xf2a36d : 0x908172);
    hemi.intensity=night ? .21 : .74;
  }
  function setRain(on) {
    rain=on && supported;
    if (rain && !clouds) setClouds(true);
    clouds?.setRain(rain);
    floor.stats.rain=rain;
  }
  function setClouds(on) {
    if (!on) rain=false;
    if (lost && !rebuilding) { floor.stats.clouds = on && supported; return; }
    if (on && supported) clouds ??= createRouteClouds(renderer,scene,lightGPU?480*270:undefined);
    else { clouds?.dispose(); clouds = null; }
    floor.stats.clouds = !!clouds;
    setNight(night);
    floor.setCloudCover(!!clouds);
    floor.stats.weatherPixels=clouds ? (lightGPU?480*270:800*450) : 0;
    floor.stats.rain = rain;
    if (rain) clouds?.setRain(true);
    setLandscape(landscape);
  }
  setClouds(new URLSearchParams(location.search).get('clouds') !== '0');
  // Array slots and the uploaded aerial strips live only on the GPU. After a
  // loss the original texture objects no longer represent resident cells.

  function lostContext(event) {
    event.preventDefault();
    lost = true;
    clearTimeout(timer);
    floor.stats.recovering = true;
    // Dispose against the invalidated context. Deleting old handles on the
    // newly restored context would generate INVALID_OPERATION.
    clouds?.dispose(); clouds = null;
    seat.dispose();
    floor.dispose();
    releaseAircraft();
    timer = setTimeout(fallback,8000);
  }
  function fallback() {
    if (!disposed && lost) canvas.dispatchEvent(new Event('terrain-unavailable'));
  }
  function restoredContext() {
    if (disposed || !lost) return;
    clearTimeout(timer);
    const enabled = floor.stats.clouds;
    try {
      const replacement = createWorldFloor(renderer,scene,0);
      floor = replacement;
      seat=pilotSeat(scene,renderer);
      rebuilding = true;
      setClouds(enabled);
      floor.stats.recoveries = ++recoveries;
      resize();
      lost = rebuilding = false;
    } catch { fallback(); }
  }
  canvas.addEventListener('webglcontextlost',lostContext);
  canvas.addEventListener('webglcontextrestored',restoredContext);
  function dispose() {
    disposed = true;
    clearTimeout(timer);
    canvas.removeEventListener('webglcontextlost',lostContext);
    canvas.removeEventListener('webglcontextrestored',restoredContext);
    if (!lost || rebuilding) { seat.dispose(); clouds?.dispose(); floor.dispose(); releaseAircraft(); }
    renderer.dispose(); renderer.forceContextLoss();
  }
  function releaseAircraft() {
    // Three.js keeps the CPU geometry and the materials. Releasing their old
    // listeners here lets the next draw lazily rebuild only current handles.
    removeStrip();
    env.dispose();
    const resources = new Set();
    scene.traverse(o => {
      if (o.geometry) resources.add(o.geometry);
      if (o.material) for (const m of [].concat(o.material)) resources.add(m);
    });
    for (const r of resources) r.dispose();
  }
  try {
    resize();
    const warm = clouds?.warm(camera).catch(()=>{});
    const deckReady=supported && globalThis.irtifaCockpit ? seat.preload() : null;
    const aircraft = await exterior(renderer,signal,model);
    await warm;
    signal.throwIfAborted();
    rig = createRig(aircraft);
    rig.setView('exterior');
    scene.add(rig.object);
    if (deckReady && await deckReady) {
      signal.throwIfAborted();
      // Prepare actual cockpit materials and panel uploads behind the loading
      // screen. A detached 16px target avoids a flash of the interior.
      const old=renderer.getRenderTarget();
      const target=new THREE.WebGLRenderTarget(16,16);
      const start={lat:0,lon:0,headingDeg:0,altitudeM:0,speedMps:0};
      try {
        seat.update(rig,camera,start,0,true);
        renderer.setRenderTarget(target);
        await renderer.compileAsync(scene,camera);
        signal.throwIfAborted();
        renderer.render(scene,camera);
        floor.stats.deckReady=true;
      } finally {
        renderer.setRenderTarget(old);
        target.dispose();
        seat.update(rig,camera,start,0,false);
      }
    }
  } catch (err) { dispose(); throw err; }
  function resize() {
    const w = Math.max(1,canvas.clientWidth), h = Math.max(1,canvas.clientHeight);
    const s = Math.min(devicePixelRatio,1920/w,1080/h)*scale;
    floor.stats.scale=scale;
    renderer.setSize(Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s)),false);
    camera.aspect = w/h;
    camera.updateProjectionMatrix();
  }
  let previousHeading, bank=0, perspective='aerial';
  function setPerspective(view) { perspective = view; }
  function draw(point, dt, trip) {
    if (lost || disposed) return;
    adapt(dt);
    const angle = -point.headingDeg*Math.PI/180;
    const turn = ((point.headingDeg-(previousHeading ?? point.headingDeg)+540)%360)-180;
    previousHeading = point.headingDeg;
    bank += (THREE.MathUtils.clamp(-turn/Math.max(dt,.001)*.006,-.38,.38)-bank)*(1-Math.exp(-4*dt));
    const altitude = point.altitudeM;
    rig.object.position.set(0,altitude,0);
    const field = fieldAt(point,trip);
    const fit = trip?.physical;
    if (fit) rig.object.quaternion.copy(fit.quaternion);
    else rig.object.rotation.set(point.pitchRad ?? .04,angle,point.bankRad ?? bank,'YXZ');
    updateAirframe(rig,point,dt,bank,fit,night);
    floor.stats.phase = trip?.phase || null;
    floor.stats.field = field ? trip.strip.field.id : null;
    const d = Math.max(1,1.42/camera.aspect);
    if (perspective==='trail') {
      camera.position.set(8*d,27*d,112*d);
      target.set(0,3,-28);
    } else if (perspective==='wing') {
      camera.position.set(-3.32,1.32,-10);
      target.set(-25,-3,4);
    } else {
      camera.position.set(39*d,105*d,105*d);
      target.set(0,6,-17);
    }
    if (perspective==='wing') {
      camera.position.applyQuaternion(rig.object.quaternion);
      target.applyQuaternion(rig.object.quaternion);
    } else {
      camera.position.applyAxisAngle(axis,angle);
      target.applyAxisAngle(axis,angle);
    }
    camera.position.add(rig.object.position);
    target.add(rig.object.position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const cockpit = seat.update(rig,camera,point,dt,perspective==='pilot',trip,night);
    floor.update(point,dt,field);
    const height=Math.max(point.altitudeM,floor.stats.meanHeight||0);
    const wet=rain ? 1.-THREE.MathUtils.smoothstep(height,2700,4700) : 0;
    overcast+=(wet-overcast)*(1.-Math.exp(-3.2*dt));
    floor.setRain(overcast);
    sun.intensity=night ? .52-.32*overcast : 2.58-2.02*overcast;
    scene.environmentIntensity=night ? .063 : .65-.31*overcast;
    clouds?.update(point,dt,camera,floor.stats.meanHeight,cockpit);
    renderer.render(scene,camera);
  }
  return { draw, resize, dispose, supported, setClouds, setRain, setNight, setLandscape, setPerspective, get stats(){return floor.stats;} };
}
