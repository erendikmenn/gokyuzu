// node tests/world-weather.test.mjs [--webgl]
import assert from 'node:assert/strict';
import { planClouds } from '../src/world-sf/cloud-plan.js';
import { BufferGeometry,Group,Mesh,MeshBasicMaterial,MeshStandardMaterial,ShaderLib } from 'three';

// Playwright needs the host's clock before the SF CPU fixture installs its own.
if (process.argv.includes('--webgl')) await import('./world-weather-webgl.mjs');
const { cloudFlight } = await import('./world-cloud-cpu.mjs');
const { seconds,net } = await import('./world-scene-cpu.mjs');
net.files.set('assets/lagoon/fethiye.webp',new Uint8Array(8));
globalThis.requestAnimationFrame = cb=>setImmediate(()=>cb(performance.now()));

const layerOf = (name,...materials)=>{
  const group = new Group();
  group.name = name;
  for (const m of materials) group.add(new Mesh(new BufferGeometry(),m));
  return group;
};
const clear = await cloudFlight();
try {
  const {clouds,camera,trace,draw,world,state} = clear;
  const u = clouds.march.march.uniforms;
  camera.position.set(8,27,112);
  camera.lookAt(0,3,-28);
  for (const h of [0,500,1800,2072,2073,2074,3200,7000]) {
    draw(h+27);
    assert.ok(trace.visible.includes(clouds.mesh));
    assert.equal(clouds.march.history.uniforms.uFresh.value,h===0 || h===7000);
    assert.equal(u.uCam.value.y,h+27);
  }
  assert.equal(clouds.field.rains,false);
  assert.ok(!clouds.rain && !clouds.near);
  // Without rain a runway that comes in flight is in the shade only.
  const dry = new MeshStandardMaterial({name:'apt-runway'});
  trace.dress(layerOf('field',dry));
  assert.match(dry.customProgramCacheKey(),/shade$/);

  // Native clouds use a second depth pass where a mountain intersects
  // the deck. A change of landscape does not hide the entire sky.
  const terrain = world.terrain, previous = terrain.getHeight;
  try {
    terrain.getHeight = ()=>4500;
    camera.position.x = 6000;
    draw(4900);
    draw(4900);
    assert.ok(u.uDepth.value && u.tDepth.value.isDepthTexture);
    assert.deepEqual(clouds.land.size,[320,180]);
    assert.equal(trace.passes.filter(p=>p.name==='cloud-land').length,1);
    terrain.getHeight = ()=>0;
    camera.position.x = 0;
    draw(200);
    draw(200);
    assert.equal(u.uDepth.value,false);
    assert.equal(u.tDepth.value,null);
  } finally { terrain.getHeight = previous; }
  camera.rotation.set(-.55,0,0);
  draw(200);
  const level = u.uCamRot.value.clone();
  camera.rotateZ(Math.PI/2);
  draw(200);
  assert.ok(trace.visible.includes(clouds.mesh));
  assert.ok(!u.uCamRot.value.equals(level));
  assert.ok(Math.abs(u.uCamRot.value.determinant()-1)<1e-12);
  state.halted = true;
  draw(200);
  assert.ok(!trace.visible.includes(clouds.mesh));
  state.halted = false;
  draw(200);
  assert.ok(trace.visible.includes(clouds.mesh));
} finally { clear.dispose(); }

async function rainFlight(night) {
  const game = await cloudFlight({kind:'yagmur',night});
  const {clouds,scene,draw,trace,state,camera} = game;
  const {rain,near,march} = clouds;
  const drops = near.mesh, shafts = scene.getObjectByName('clouds-rain');
  const u = drops.material.uniforms, v = rain.veil.uniforms;
  try {
    camera.position.set(8,47,112);
    camera.rotation.x = -.17;
    draw(47);
    assert.equal(state.audio,undefined);
    assert.equal(scene.children.filter(o=>o.name==='rain-near').length,1);
    for (const mesh of [shafts,drops]) {
      assert.ok(trace.visible.includes(mesh));
      assert.ok(mesh.material.depthTest && !mesh.material.depthWrite);
    }
    assert.equal(shafts.material,rain.composite);
    assert.ok(drops.geometry.isInstancedBufferGeometry);
    assert.equal(drops.geometry.getAttribute('aSeed').count,2600);
    assert.equal(drops.geometry.instanceCount,Math.round(2600*(.25+.9*clouds.falls.rate)));
    const wetPasses = trace.passes.filter(p=>p.name?.startsWith('cloud-rain'));
    assert.deepEqual(wetPasses.map(p=>p.name),['cloud-rain','cloud-rain-smooth']);
    for (const {target} of wetPasses) assert.deepEqual([target.width,target.height],[160,90]);
    assert.equal(v.tDepth.value,march.march.uniforms.tDepth.value);
    assert.ok(v.uDepth.value && v.tDepth.value.isDepthTexture);
    assert.equal(v.uOwn.value,march.march.uniforms.uOwn.value);
    assert.equal(v.tFine.value,clouds.noise.fine);
    assert.equal(v.tSky.value,u.tSky.value);
    assert.equal(v.tSky.value,march.sky.texture);
    assert.equal(v.uRainLight.value.w,night?0:.16);
    const signature = {light:v.uKeyLow.value.length(),rate:clouds.falls.rate,
      map:v.tRain.value.image.data.slice(),seeds:drops.geometry.getAttribute('aSeed').array.slice()};
    assert.ok(signature.rate>.02);
    assert.ok(signature.map.some((x,i)=>i%4===0 && x>100));

    const first = u.uAt.value.clone(), still = u.uStreak.value.clone();
    await seconds(.2);
    draw(47,.2);
    assert.deepEqual(u.uAt.value,first);
    assert.deepEqual(u.uStreak.value,still);
    state.paused = false;
    await seconds(1/60);
    camera.position.z -= 4;
    draw(47,1/60);
    assert.ok(u.uStreak.value.z>still.z+3);
    assert.ok(u.uAt.value.y>first.y);
    assert.equal(u.uNear.value,.6);
    state.cameraRig = {view:'cockpit'};
    camera.rotation.set(-.8,0,0);
    for (let i=0; i<200; i++) {
      await seconds(16/60);
      draw(100,16/60);
      assert.ok(u.uAt.value.toArray().every(v=>v>=0 && v<46));
      assert.ok(u.uStreak.value.length()<=5.000001);
      assert.ok(drops.geometry.instanceCount<=2600);
    }
    assert.equal(u.uNear.value,3.4);
    assert.ok(trace.visible.includes(drops));
    for (const [y,snow] of [[200,0],[2100,0],[2450,.5],[2800,1]]) {
      draw(y);
      assert.ok(clouds.falls.rate>0 && trace.visible.includes(drops));
      assert.equal(clouds.falls.snow,snow);
      assert.equal(u.uSnow.value,snow);
    }
    draw(10668);
    assert.equal(clouds.falls.rate,0);
    assert.ok(!trace.visible.includes(drops));
    assert.ok(trace.visible.includes(shafts) && trace.visible.includes(clouds.mesh));
    draw(200);
    assert.ok(trace.visible.includes(drops));
    let released = 0;
    const targets = trace.passes.filter(p=>p.name?.startsWith('cloud-rain'));
    for (const {target} of targets) target.addEventListener('dispose',()=>released++);
    const dim = state.world.environment.sun.intensity;
    state.quality.id = 'low';
    draw(200);
    draw(200);
    assert.equal(released,2);
    assert.equal(rain.map.uRainAt.value.w,0);
    assert.deepEqual([clouds.ground.uCloudAt.value.w,clouds.ground.uCloudSun.value.z],[0,1]);
    assert.ok(state.world.environment.sun.intensity>dim*3);
    assert.ok(!trace.visible.includes(drops) && !trace.visible.includes(shafts));
    state.quality.id = 'high';
    draw(200);
    assert.equal(rain.map.uRainAt.value.w,1);
    assert.equal(clouds.ground.uCloudAt.value,clouds.volume.shade.at);
    assert.equal(clouds.ground.uCloudAt.value.w,1);
    assert.ok(trace.visible.includes(drops) && trace.visible.includes(shafts));
    assert.equal(scene.children.filter(o=>o.name==='clouds-rain').length,1);
    // A region that comes in flight: its hall is in the clouds' shade and
    // its runway gets wet before their programs are linked.
    const hall = new MeshStandardMaterial(), runway = new MeshStandardMaterial({name:'apt-runway'});
    const tower = new MeshBasicMaterial({name:'world-painted'});
    trace.dress(layerOf('field',hall,runway,tower));
    // The lamps on a landmark do not care about the clouds.
    assert.equal(/shade$/.test(tower.customProgramCacheKey()),!night);
    const storm = {uniforms:{},vertexShader:'',fragmentShader:ShaderLib.standard.fragmentShader};
    hall.onBeforeCompile(storm,null);
    assert.ok(storm.fragmentShader.includes('stormLight( cloudAt'));
    // With the clouds off a hall is dressed as well, like its stand-ins.
    const late = new MeshStandardMaterial(), yard = layerOf('ground-ops',late);
    scene.add(yard);
    state.quality.id = 'low';
    draw(200);
    assert.match(late.customProgramCacheKey(),/shade$/);
    yard.removeFromParent();
    assert.match(hall.customProgramCacheKey(),/shade$/);
    assert.match(runway.customProgramCacheKey(),/shadewet$/);
    const resources = [rain.veil,rain.composite,drops.geometry,drops.material];
    const freed = [];
    for (const o of resources) o.addEventListener('dispose',()=>freed.push(o));
    near.dispose();
    rain.dispose();
    assert.equal(freed.length,resources.length);
    assert.equal(new Set(freed).size,resources.length);
    assert.equal(drops.parent,null);
    return signature;
  } finally { game.dispose(); }
}
// The pavements that are there when the clouds come are wet before anything is
// linked: World's are somewhere below its one layer, the other maps have a
// layer of airports. Whatever else is called airports has no say there.
for (const world of [true,false]) {
  const tar = new MeshStandardMaterial({name:'apt-runway'}), airports = layerOf('airports',tar);
  const game = await cloudFlight({kind:'yagmur',before({scene}) {
    const earth = scene.getObjectByName('world-terrain');
    if (world) { scene.children.unshift(layerOf('x').add(layerOf('airports'))); earth.add(layerOf('native-region-tr').add(airports)); }
    else { earth.name = 'sf-terrain'; scene.add(airports); }
  }});
  assert.match(tar.customProgramCacheKey(),/shadewet$/,world ? 'World' : 'a map of its own');
  game.dispose();
}
// The game tells the world of its clouds before it is made (main.js). Then
// nothing changes its program when they come, and every uniform a program
// has got hold of is the one that is filled in. Another hour or weather
// than planned: as if there had been no plan.
for (const [kind,night] of [['parcali',false],['yagmur',false],['firtina',true]]) {
  const plan = planClouds({kind,seed:5}), hall = new MeshStandardMaterial(), tar = new MeshStandardMaterial({name:'apt-runway'});
  const programs = [], look = m=>[m.version,m.customProgramCacheKey()];
  let all;
  const game = await cloudFlight({kind,night,plan,before({scene}) {
    plan.begin(scene,night);
    for (const [key,v] of [['uCloudAt',0],['uCloudSun',1],['uRainAt',0]]) {
      const u = plan.uniforms[key]?.value;
      if (u) assert.equal(key==='uCloudSun' ? u.z : u.w,v,key+' says nothing yet');
    }
    scene.getObjectByName('world-terrain').add(layerOf('native-region-tr').add(layerOf('airports',hall,tar)));
    plan.dress();
    all = new Set();
    scene.traverse(o=>{ for (const m of [].concat(o.material||[])) all.add(m); });
    all = [...all].map(m=>[m,look(m)]);
    const shader = {uniforms:{},vertexShader:'',fragmentShader:ShaderLib.standard.fragmentShader};
    hall.onBeforeCompile(shader,null);
    programs.push(shader.uniforms);
  }});
  assert.match(tar.customProgramCacheKey(),kind==='parcali' ? /[^t]shade$/ : /shadewet$/);
  for (const [m,was] of all) assert.deepEqual(look(m),was,m.name+' is not linked again');
  assert.equal(game.clouds.ground,plan.uniforms);
  game.draw(300);
  const [u] = programs, {shade} = game.clouds.volume;
  assert.ok(u.uCloudShade.value===shade.texture && u.uCloudAt.value===shade.at && u.uCloudAt.value.w===1);
  if (game.clouds.rain) assert.ok(u.tRain===game.clouds.rain.map.tRain && u.tRain.value?.image && u.uRainAt.value.w===1);
  assert.equal(!!u.uBolt,kind!=='parcali');
  game.dispose();
}
for (const begun of [['yagmur',false],['parcali',true]]) {
  const plan = planClouds({kind:begun[0],seed:5});
  const game = await cloudFlight({kind:'parcali',plan,before:({scene})=>plan.begin(scene,begun[1])});
  assert.notEqual(game.clouds.ground,plan.uniforms);
  game.dispose();
}
assert.equal(planClouds({kind:'levha',seed:1}),null);
const day = await rainFlight(false), night = await rainFlight(true);
assert.ok(night.light>0 && night.light<day.light*.5);
assert.equal(day.rate,night.rate);
assert.deepEqual(day.map,night.map);
assert.deepEqual(day.seeds,night.seeds);
assert.equal(net.asked('/_e'),0);
console.log('PASS  game sky, bank, mountain depth, rain and snow, pause, speed, night and resources');
process.exit(0);
