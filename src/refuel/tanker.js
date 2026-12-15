import * as THREE from 'three';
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
  group.add(plane, guide);
  const lamps=night ? nightLamps() : null;
  if (lamps) plane.add(lamps);
  let attached = false, far = null, near = null, flight = null, detail = null;
  let lastYaw, roll = 0, warmAt = 0;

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
  const outline = mesh(new THREE.RingGeometry(radius-2.4, radius+.48, 96), 0x61e8ed, .79);
  const fill = mesh(new THREE.RingGeometry(radius-6.3, radius-3.2, 96, 1, Math.PI/2), 0xffce80, .94);
  const ticks = new THREE.BufferGeometry();
  const positions = [];
  for (let i=0; i<24; i++) {
    const a = i*Math.PI/12, d = i%6 ? .017 : .065;
    const r = radius + (i%6 ? 4 : 8);
    for (const [theta, len] of [[a-d,r],[a,radius+1],[a+d,r]]) {
      positions.push(Math.cos(theta)*len,Math.sin(theta)*len,0);
    }
  }
  ticks.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const pointers=mesh(ticks,0xf4fffe,.95);
  function add(root) {
    root.visible = false;
    root.traverse(m => {
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = false;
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
        .then(asset => (far = add(asset.scene)))
        .catch(ensureNear)
        .catch(error => { flight = null; throw error; });
    }
    return flight;
  }
  function hide() {
    if (attached) group.removeFromParent();
    attached = false;
    roll = 0; lastYaw = undefined;
    warmAt = 0;
  }
  function update(s, dt, camera, hud) {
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
    if (lamps) {
      lamps.material.opacity=.94-.62*THREE.MathUtils.smoothstep(range,160,1400);
      lamps.material.size=7.5-3.5*THREE.MathUtils.smoothstep(range,160,710);
    }
    plane.position.set(t.x,t.y,t.z);
    if (dt > 0) {
      const change = s.heading-(lastYaw ?? s.heading);
      const turn = Math.atan2(Math.sin(change),Math.cos(change));
      roll += (THREE.MathUtils.clamp(-turn/dt*.7,-.39,.39)-roll)*(1-Math.exp(-dt*3.4));
    }
    lastYaw = s.heading;
    plane.rotation.set(0,-s.heading,roll,'YXZ');
    guide.visible = hud && s.status === 'flying' && s.distance>88;
    if (guide.visible) {
      guide.position.set(s.zone.x,s.zone.y,s.zone.z);
      guide.rotation.y = -s.heading;
      const fade = THREE.MathUtils.smoothstep(s.distance,88,230);
      outline.material.opacity = fade*(.77+.11*Math.sin(3.8*s.elapsed));
      pointers.material.opacity = .95*fade;
      fill.material.opacity = .94*fade;
      outline.material.color.setHex(s.captured ? 0x78ffd0 : 0x58dbff);
      fill.geometry.setDrawRange(0,6*Math.floor(s.progress*96));
    }
  }
  return {load, update, hide, group};
}
