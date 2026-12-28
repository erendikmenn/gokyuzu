import assert from 'node:assert/strict';
import { Color, Group, Matrix4, ShaderLib, SRGBColorSpace, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { sample } from './world-airfield-fixtures.mjs';

for (const id of ['SBGR','EGLL','LFPG','KJFK']) {
  const record=sample(id), utm=freeGrid(record);
  const {airport,field}=airportRecord(record,utm);
  for (const night of [0,1]) {
    globalThis.matchMedia=()=>({matches:night===1});
    const object=new Group(), site=gameAirfield(object,field,[airport],utm,night);
    const line=object.getObjectByName('gate-lead-in').material;
    assert.ok(night ? line.emissiveMap===line.map && line.emissive.r>0 : !line.emissiveMap,
      'reuse stop marks for night reflectance');
    for (const name of ['gate-sign-support','gate-fixed-bridge']) {
      const mesh=object.getObjectByName(name);
      if (!mesh) continue;
      const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
      mesh.material.onBeforeCompile(shader);
      assert.equal(!!shader.uniforms.uNightSky,!!night,'use SF night fill on parked parts only after dark');
      const glazed=!!night && name==='gate-fixed-bridge';
      assert.equal(!!shader.uniforms.bridgeGlass,glazed,'only the parked tunnel and cab have glowing windows');
      if (glazed) {
        assert.ok(mesh.material.defines.USE_UV && mesh.geometry.attributes.uv);
        assert.equal(shader.uniforms.bridgeNight.value,night);
        assert.match(shader.fragmentShader,/totalEmissiveRadiance \+= bridgeNight/);
        const glass=shader.uniforms.bridgeGlass.value, rgb=new Color(), matrix=new Matrix4();
        let windows=0;
        for (let i=0;i<mesh.count;i++) {
          mesh.getColorAt(i,rgb);
          if ((rgb.r-glass.r)**2+(rgb.g-glass.g)**2+(rgb.b-glass.b)**2>=1e-6) continue;
          mesh.getMatrixAt(i,matrix);
          assert.ok(Math.abs(matrix.elements[13]-5.35)<.02 && matrix.elements[5]<1.3,'glazing above the cab floor');
          windows++;
        }
        assert.equal(windows,2,'no light from wheels, collars or legs');
      }
    }
    const hall=object.getObjectByName('terminals');
    const {map}=hall.material;
    assert.ok(map?.isDataTexture,'resident daylight and window emission in a single tile');
    const {width,height,data}=map.image;
    assert.ok(data.byteLength<=256*256*4 && map.generateMipmaps);
    assert.equal(map.colorSpace,SRGBColorSpace);
    let lit=0, dark=0;
    for (let i=0;i<width*height;i++) {
      const v=Math.floor(i/width)/height, alpha=data[i*4+3];
      if (v<.38 || v>.91) assert.equal(alpha,0,'no light through the apron cladding or fascia');
      if (alpha>30) lit++;
      if (v>.42 && v<.88 && !alpha) dark++;
    }
    assert.ok(lit>width*height*.1 && dark>width*height*.04);
    // The SF interior has a brighter ceiling and a few dark shapes
    // behind the lower glazing. A flat emissive quadrilateral loses both.
    let ceiling=0,sill=0,shadows=0;
    for (let x=0;x<width;x++) {
      const at=y=>data[4*(y*width+x)+3];
      ceiling+=at(219);
      sill+=at(119);
      if (at(119)<=24 && at(185)>50) shadows++;
    }
    assert.ok(ceiling>1.7*sill && shadows>=15,'ceiling wash and silhouettes stay in the window mask');
    const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
    hall.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.airportNight.value,night);
    assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance +='));
    const {position,normal,detail,uv}=hall.geometry.attributes;
    if (id==='SBGR' || id==='KJFK') {
      let ribbed=0;
      for (let i=0;i<detail.count;i++) if (detail.getZ(i)===4) ribbed++;
      // Two four-corner halls and one ten-corner hall match the legacy
      // KJFK survey. Each wall uses four separate vertices in this batch.
      assert.ok(ribbed>=(id==='KJFK' ? 72 : 16),id+' plain apron walls in the same draw');
      assert.ok(shader.fragmentShader.includes('corrugated'));
    }
    assert.equal(uv.count,position.count);
    let walls=0, roofs=0;
    for (let i=0;i<position.count;i++) {
      assert.ok(Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i)));
      if (Math.abs(normal.getY(i))>.99) {
        assert.ok(normal.getY(i)>0);
        roofs++;
      } else if (detail.getZ(i)===3) {
        assert.ok(uv.getY(i)>=0 && uv.getY(i)<=1);
        walls++;
      }
    }
    assert.ok(roofs>70 && walls>150);
    const trim=hall.getObjectByName('terminal-frame');
    assert.ok(trim?.isInstancedMesh && trim.count>24 && trim.count<=(night?150:480));
    assert.ok(trim.receiveShadow && !trim.castShadow);
    const m=new Matrix4(), v=new Vector3(), g=site.gate;
    const c=Math.cos(g.heading), s=Math.sin(g.heading);
    for (let i=0;i<trim.count;i++) {
      trim.getMatrixAt(i,m);
      assert.ok(m.determinant()>0);
      for (const u of [-.5,.5]) {
        v.set(u,-.5,0).applyMatrix4(m);
        assert.ok(v.y>=2,'trim is carried by the building, not the ramp');
        const x=v.x+site.x-g.x, z=v.z+site.z-g.z;
        assert.ok(Math.abs(c*x+s*z)>=38 || c*z-s*x<-44 || c*z-s*x>100);
      }
    }
    site.update({x:site.x+site.radius+4000,z:site.z});
    assert.ok(!trim.visible && hall.visible);
    site.update(g);
    assert.ok(trim.visible);
    site.dispose();
  }
  console.log('PASS',id,'oriented roofs, day cladding, bounded emission mask and indexed terminal mesh');
}
