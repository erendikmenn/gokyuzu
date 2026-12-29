import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { regionMatrix } from '../src/maps/world/region-stream.js';
import { createSurveyLens } from '../src/maps/world/survey-lens.js';

const ist={lon:28.97,lat:41.02},sf={lon:-122.4,lat:37.78};
let hits=0;
for(const [site,from,to] of [['ist',sf,ist],['sf',ist,sf]]) {
  const grid=regionalGrid(JSON.parse(await readFile('data/'+site+'/region.json','utf8')));
  for (const utm of [routeProjection(from,to), freeGrid(to)]) {
    const [x,n]=utm.fwd(to.lon,to.lat);
    const toLocal=regionMatrix(new Matrix4(),grid.transform(utm,x,-n));
    const toRoute=toLocal.clone().invert();
    const lens=createSurveyLens();
    for (const yaw of [-3.11,-1.54,-.01,.66,1.13,2.32]) for (const bank of [-.82,0,1.21]) {
      for (const pitch of [-1.44,-.15,0,.39,1.33]) {
        const direct=new PerspectiveCamera(60,1360/768,.3,95000);
        const p=grid.position(to);
        direct.position.set(p.x,309,p.z);
        direct.rotation.set(pitch,yaw,bank,'YXZ');
        direct.updateMatrixWorld();
        const camera=direct.clone(), local=direct.clone();
        const ray=new Vector3(Math.sin(yaw),0,Math.cos(yaw)).transformDirection(toRoute);
        camera.position.set(x,309,-n);
        camera.rotation.set(pitch,Math.atan2(ray.x,ray.z),bank,'YXZ');
        camera.updateMatrixWorld();
        local.matrixWorld.multiplyMatrices(toLocal,camera.matrixWorld);
        const frame={camera:local,blend:1};
        const original=camera.projectionMatrix.clone(), inv=camera.projectionMatrixInverse.clone();
        const pose=camera.matrixWorld.clone();
        lens.apply(camera,frame);
        const once=camera.projectionMatrix.clone();
        lens.apply(camera,frame);
        assert.ok(camera.projectionMatrix.equals(once),'the correction never accumulates');
        assert.ok(camera.matrixWorld.equals(pose),'nothing moved on the flight grid');
        for(const sample of [[20,34,-600],[-120,-55,-325],[170,-30,-5310]]) {
          const origin=new Vector3(...sample).applyMatrix4(direct.matrixWorld);
          const projected=origin.clone().applyMatrix4(toRoute).project(camera);
          assert.ok(origin.clone().project(direct).distanceTo(projected)<1e-8);
          assert.ok(projected.unproject(camera).applyMatrix4(toLocal).distanceTo(origin)<1e-5);
          hits++;
        }
        // Three detects a perspective lens with an exact mat4[2][3] test.
        // At the edge of the SF survey the old value rounded to -1 in
        // float32 only in the final few metres of an otherwise smooth fade.
        for(const blend of [1,.9,.5,.01,.0005,.0001,.00001,1e-8]){
          lens.apply(camera,{camera:local,blend});
          const m=camera.projectionMatrix;
          assert.equal(Math.fround(m.elements[11]),-1,`${site} perspective depth at ${blend}`);
          const point=new Vector3(-21,42,-1380).applyMatrix4(pose);
          const back=point.clone().project(camera).unproject(camera);
          assert.ok(point.distanceTo(back)<1e-5,'picking rays follow the corrected lens');
        }
        lens.apply(camera,{camera:null,blend:0});
        assert.ok(camera.projectionMatrix.equals(original));
        assert.ok(camera.projectionMatrixInverse.equals(inv));
        lens.apply(camera,frame);
        camera.fov=47;camera.aspect=1.4;camera.updateProjectionMatrix();
        const changed=camera.projectionMatrix.clone();
        lens.restore();
        assert.ok(camera.projectionMatrix.equals(changed),'zoom and resize survive a restore');
        for(const pitch of [-Math.PI/2,Math.PI/2]) {
          camera.rotation.set(pitch,.45,-1.3,'YXZ');camera.updateMatrixWorld();
          local.matrixWorld.multiplyMatrices(toLocal,camera.matrixWorld);
          lens.apply(camera,frame);
          assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
          lens.restore();
        }
      }
    }
  }
}
console.log('PASS',hits,'survey projections and inverse rays, both route ends, free flight, roll, zoom and vertical views');
