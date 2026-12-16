import * as THREE from 'three';
import { createServiceLine } from './service-line.js';
import { ZONE_RADIUS } from './meeting.js';

// The model's small glowing bulbs are sub-pixel on a phone. Give the four
// bulbs a soft footprint in one draw, shared by the distance and close models.
function nightLamps() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=32;
  const ctx=canvas.getContext('2d');
  const glow=ctx.createRadialGradient(16,16,0,16,16,16);
  glow.addColorStop(0,'#fff');
  glow.addColorStop(.17,'#fffffff5');
  glow.addColorStop(.32,'#ffffff69');
  glow.addColorStop(.58,'#ffffff20');
  glow.addColorStop(1,'#ffffff00');
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,32,32);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute([
    -24.76,3.77,8.69, 24.76,3.77,8.69, 0,10.37,22.84, 0,1.46,24.25,
  ],3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute([
    1,.13,.07, .13,1,.75, .62,.75,.85, 1,.86,.66,
  ],3));
  const lights=new THREE.Points(geo,new THREE.PointsMaterial({
    map:new THREE.CanvasTexture(canvas), vertexColors:true, size:7, sizeAttenuation:false,
    toneMapped:false, fog:false, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  }));
  lights.name='gok01-lights';
  return lights;
}

// Loaded on demand. One instance of each LOD belongs to this flight. The
// chart and the capture meter always read the same target as the 3D ring.
export function createTankerArt(scene, loader, night=false) {
  const group = new THREE.Group(), plane = new THREE.Group(), guide = new THREE.Group();
  group.name = 'gok01-activity';
  plane.name = 'gok01';
  guide.name = 'gok01-zone';
  const service=createServiceLine(night);
  group.add(plane, guide, service.line);
  const lamps=night ? nightLamps() : null;
  if (lamps) plane.add(lamps);
  let attached = false, far = null, near = null, flight = null, detail = null;
  let lastYaw, roll = 0, warmAt = 0;
  const distant = new Set();

  function mesh(geometry, color, alpha) {
    const material = new THREE.MeshBasicMaterial({
      color, transparent:true, opacity:alpha, toneMapped:false, fog:false,
      depthWrite:false, side:THREE.DoubleSide,
    });
    material.forceSinglePass = true;
    const object = new THREE.Mesh(geometry, material);
    guide.add(object);
    return object;
  }
  const radius = ZONE_RADIUS;
  const outline = mesh(new THREE.RingGeometry(radius-.68, radius+.12, 96), 0x61e8ed, .79);
  const fill = mesh(new THREE.RingGeometry(radius-2.1, radius-1.05, 96, 1, Math.PI/2), 0xffce80, .94);
  const ticks = new THREE.BufferGeometry();
  const positions = [];
  for (let i=0; i<24; i++) {
    const a = i*Math.PI/12, d = i%6 ? .017 : .065;
    const r = radius + (i%6 ? 1.5 : 2.9);
    for (const [theta, len] of [[a-d,r],[a,radius+1],[a+d,r]]) {
      positions.push(Math.cos(theta)*len,Math.sin(theta)*len,0);
    }
  }
  ticks.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const pointers=mesh(ticks,0xf4fffe,.95);
  function add(root, fade=false) {
    root.visible = false;
    root.traverse(m => {
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = false;
      // Give the white livery some reflected skylight without adding a
      // scene light or washing out the painted windows and gold lamps.
      const mat=m.material;
      if (night && mat?.isMeshStandardMaterial && mat.emissiveMap) {
        mat.color.setRGB(2.1,2.35,2.65);
        mat.emissiveIntensity=1.6;
      }
      if (fade && m.material && !Array.isArray(m.material)) {
        m.material.transparent=true;
        m.material.forceSinglePass=true;
        distant.add(m.material);
      }
      m.updateMatrix();
      m.matrixAutoUpdate = false;
    });
    plane.add(root);
    return root;
  }
  function ensureNear() {
    if (!detail) {
      detail = loader.loadGLTF('assets/tr/support/gok01.glb',{cache:false})
        .then(asset => (near = add(asset.scene)))
        .catch(error => { detail = null; throw error; });
    }
    return detail;
  }
  function load() {
    if (!flight) {
      flight = loader.loadGLTF('assets/tr/support/gok01_lod.glb',{cache:false})
        .then(asset => (far = add(asset.scene,true)))
        .catch(ensureNear)
        .catch(error => { flight = null; throw error; });
    }
    return flight;
  }
  // The service layer can be called again while the previous aircraft is
  // still in sight. Share geometry and textures. Only the fading materials
  // need their own uniforms so a new request cannot fade the old jet.
  let onward=null;
  function clearOnward() {
    if (onward) {
      onward.root.removeFromParent();
      for (const mat of onward.privateMaterials) mat.dispose();
    }
    onward=null;
  }
  function continueOnward() {
    clearOnward();
    const root=new THREE.Group(), low=far?.clone(), high=near?.clone(), lights=lamps?.clone();
    const privateMaterials = [];
    function independentOpacity(mesh) {
      if (!mesh.material || Array.isArray(mesh.material)) return;
      const mat = mesh.material.clone();
      mat.opacity = 1;
      mesh.material = mat;
      privateMaterials.push(mat);
    }
    low?.traverse(independentOpacity);
    if (lights) independentOpacity(lights);
    root.name='gok01-onward';
    root.position.copy(plane.position);
    root.quaternion.copy(plane.quaternion);
    if (low) root.add(low);
    if (high) root.add(high);
    if (lights) root.add(lights);
    scene.add(root);
    onward={root,low,high,lights,yaw:lastYaw,bank:roll,privateMaterials};
  }
  function updateOnward(s,dt,camera) {
    if (!onward) return;
    const {root,low,high,lights}=onward;
    root.position.set(s.tank.x,s.tank.y,s.tank.z);
    const distance=camera.position.distanceTo(root.position);
    const close=high && (!low || distance<(high.visible ? 820 : 710));
    if (low) low.visible=!close;
    if (high) high.visible=!!close;
    if (lights) {
      lights.visible=distance<4500;
      fadeLamps(lights,distance,1);
    }
    onward.bank=bank(s.heading,onward.yaw,onward.bank,dt);
    onward.yaw=s.heading;
    root.rotation.set(0,-s.heading,onward.bank,'YXZ');
  }
  function fadeLamps(points,range,visible) {
    points.material.opacity=visible*(.94-.62*THREE.MathUtils.smoothstep(range,160,1400));
    points.material.size=7.5-3.5*THREE.MathUtils.smoothstep(range,160,710);
  }
  function bank(yaw,previous,value,dt) {
    if (!(dt>0)) return value;
    const change=yaw-(previous ?? yaw);
    const turn=Math.atan2(Math.sin(change),Math.cos(change));
    return value+(THREE.MathUtils.clamp(-turn/dt*.7,-.39,.39)-value)*(1-Math.exp(-dt*3.4));
  }
  function hide() {
    if (attached) group.removeFromParent();
    attached = false;
    roll = 0; lastYaw = undefined;
    warmAt = 0;
  }
  function update(s, dt, camera, hud, rig, position) {
    if (!far && !near) return;
    if (!attached) { scene.add(group); attached = true; }
    const t = s.tank;
    const range = Math.hypot(camera.position.x-t.x, camera.position.y-t.y, camera.position.z-t.z);
    if (!near && !detail && range < 1780 && s.elapsed >= warmAt) {
      warmAt = s.elapsed+15;
      ensureNear().catch(() => {}); // the available distance model is usable on its own
    }
    const close = !!near && (!far || range < (near.visible ? 820 : 710));
    if (near) near.visible = close;
    if (far) far.visible = !close;
    const visible = THREE.MathUtils.smoothstep(s.elapsed,.05,1.35);
    if (!close) for (const mat of distant) mat.opacity=visible;
    if (lamps) fadeLamps(lamps,range,visible);
    plane.position.set(t.x,t.y,t.z);
    roll=bank(s.heading,lastYaw,roll,dt);
    lastYaw = s.heading;
    plane.rotation.set(0,-s.heading,roll,'YXZ');
    service.update(s,plane,range,rig,position);
    guide.visible = hud && s.status === 'flying' && !s.captured && s.distance>42 && s.distance<1900;
    if (guide.visible) {
      guide.position.set(s.zone.x,s.zone.y,s.zone.z);
      guide.rotation.y = -s.heading;
      const fade = THREE.MathUtils.smoothstep(s.distance,42,130)*(1-THREE.MathUtils.smoothstep(s.distance,900,1900));
      outline.material.opacity = fade*(.55+.07*Math.sin(3.1*s.elapsed));
      pointers.material.opacity = .95*fade;
      fill.material.opacity = .94*fade;
      outline.material.color.setHex(s.captured ? 0x78ffd0 : 0x58dbff);
      fill.geometry.setDrawRange(0,6*Math.floor(s.progress*96));
    }
  }
  return {load, update, hide, group, continueOnward, updateOnward, clearOnward};
}
