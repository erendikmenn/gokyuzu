// A compact visual surround for the flat, isolated A350 proving strip.
// No streamed terrain or collision surfaces. Two instanced batches for the apron.
import * as THREE from 'three';

export function addAirfield(scene, runway) {
  let state = 350900;
  function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }

  function grain(size, lo, span, u, v) {
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < data.length; i += 4) {
      const c = lo + span * rand();
      data[i] = data[i+1] = data[i+2] = c;
      data[i+3] = 255;
    }
    const tex = new THREE.DataTexture(data, size, size);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(u, v);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }
  // A detail map with independent repeat leaves the runway markings in metres.
  const roughness = grain(256, 122, 132, 5, 320);
  runway.material.roughnessMap = roughness;
  runway.material.roughness = .97;
  runway.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\n diffuseColor.rgb *= .58 + .42 * texelRoughness.g;');
  };
  const meadow = new THREE.Mesh(new THREE.PlaneGeometry(48000,48000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x878054, map: grain(256, 99, 156, 460, 460) }));
  meadow.position.y = -.06;
  meadow.receiveShadow = true;
  scene.add(meadow);

  const boxes = [], lamps = [];
  function box(x,y,z,w,h,d,c) { boxes.push([x,y,z,w,h,d,c]); }
  // Runway shoulders, distance boards, edge lights and a parallel taxiway.
  for (const s of [-1,1]) {
    box(s*35,-.022,-1920,6,.032,4096,0x45474b);
    for (let i = 0; i < 68; ++i) {
      const z = 118-i*60;
      box(s*32.55,.13,z,.17,.26,.17,0xf8b43b);
      lamps.push([s*32.55,.32,z,.24,.15,.24,i > 57 ? 0xffbe5d : 0xfff5d3]);
      if (i%5 === 2) box(s*42,.55,z,1.7,1.1,.22,0x303332);
    }
  }
  box(162,-.036,-1870,32,.05,4200,0x636362);
  box(162,.002,-1870,.27,.01,4200,0xf0b521);
  for (let i=0;i<6;i++) {
    const z = 52-i*753;
    box(92,-.021,z,120,.04,26,0x646666);
    box(97,.004,z,130,.008,.27,0xf0b521);
    box(90,.46,z-20,4,.92,.29,0xc3691d);
  }

  // Glazed pier, alternating service doors, aluminium trim and apron masts.
  box(417,-.036,-910,410,.05,2800,0x828281);
  for (let i=0;i<28;i++) {
    const z=410-i*68, h=14+2*Math.sin(i*.57);
    box(456,h/2,z,92,h,67,0xb4b7b4);
    box(409,h*.64,z,4,6,66,0x32586b);
    box(452,h+.32,z,102,.64,68,0xe1ded4);
    box(408,2.9,z,5,5.8,17,0x727875);
    for (let j=-3;j<=3;j++) box(406,h*.61,z+j*9.6,2,8,1,0xabb4b8);
    box(316,11,z, .58,22,.58,0x505965);
    box(316,22,z,1.5,1.5,6,0xa9ada7);
  }
  box(283,28,-103,8.6,56,8.6,0x9b9fa5);
  box(283,55,-103,15,3,15,0x646c72);
  box(283,59,-103,18,5,18,0x203d4e);
  box(283,62,-103,20,1.6,20,0xd3d4ca);
  box(283,68,-103,.6,12,.6,0x714745);
  for (let i=0;i<36;i++) {
    const h = 7+rand()*17;
    box(-640-rand()*250,h/2,400-i*120,60,h,55+rand()*56,0x93999d);
  }
  function batch(entries, material) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, entries.length);
    const tmp = new THREE.Matrix4();
    entries.forEach(([x,y,z,w,h,d,c], i) => {
      mesh.setMatrixAt(i, tmp.makeScale(w,h,d).setPosition(x,y,z));
      mesh.setColorAt(i, new THREE.Color(c));
    });
    scene.add(mesh);
  }
  batch(boxes, new THREE.MeshStandardMaterial());
  batch(lamps, new THREE.MeshBasicMaterial({toneMapped:false}));

  // Layered ridges beyond the test strip with an open approach and departure.
  const pos = [], colors = [];
  for (let l=0;l<3;l++) {
    const points=[];
    for (let i=0;i<448;i++) {
      const a=i*2*Math.PI/448, r=4370+1850*l+60*rand();
      const h=(.45+.22*Math.sin(a*9+l)+.105*Math.sin(a*25+3*l)+.05*Math.cos(a*57)+.052*rand())*(245+l*245);
      points.push([Math.cos(a)*r, h*Math.min(1,Math.abs(Math.cos(a))*3.5), Math.sin(a)*r-1800]);
    }
    const shade = new THREE.Color([0x697c71,0x6b7f85,0x7b8d9c][l]);
    points.forEach((p,i)=>{
      const q=points[(i+1)%points.length];
      const a=[p[0]*.73,-40,(p[2]+1800)*.73-1800], b=[q[0]*.73,-40,(q[2]+1800)*.73-1800];
      const tint=shade.clone().multiplyScalar(.88+.085*rand());
      for (const v of [a,p,q,a,q,b]) {pos.push(...v); colors.push(tint.r,tint.g,tint.b);}
    });
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  scene.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})));
}
