import { Euler, MathUtils, Matrix4 } from 'three';

// The oblique route uses spherical metres. Each survey uses a local UTM
// grid. Their differential is close to a rotation, but the remaining
// ~0.4% shear moves the edges of a 1360 px image by several pixels. That is
// enough to merge individual approach lights. Cancel it in the projection,
// never by moving the runway relative to the aircraft, traffic or ground.
export function createSurveyLens() {
  const base = new Matrix4(), inverse = new Matrix4(), applied = new Matrix4();
  const fix = new Matrix4(), attitude = new Euler(0,0,0,'YXZ');
  let owner = null;

  function restore() {
    // A changed FOV, aspect, reversed depth mode or clip plane already
    // supplied a fresh projection. Never put an old lens on top of it.
    if (owner && owner.projectionMatrix.equals(applied)) {
      owner.projectionMatrix.copy(base);
      owner.projectionMatrixInverse.copy(inverse);
    }
    owner = null;
  }

  function apply(camera, frame) {
    restore();
    if (!frame.camera || !(frame.blend>0) || !camera.isPerspectiveCamera || camera.isArrayCamera) return;
    // frame.camera maps the eye to the original survey, including scale
    // and shear. Preserve the pilot's pitch and bank and use the heading
    // of that same viewing ray on the local grid. At the vertical use the
    // right axis, which remains defined when the heading disappears.
    const eye = frame.camera.matrixWorld, m = eye.elements;
    attitude.setFromRotationMatrix(camera.matrixWorld);
    attitude.y = Math.hypot(m[8],m[10])>1e-3 ? Math.atan2(m[8],m[10]) : Math.atan2(-m[2],m[0]);
    fix.makeRotationFromEuler(attitude).transpose().multiply(eye).setPosition(0,0,0);

    // A teleported or off-chart view may have no useful local metric.
    // Ease out of the correction there and with the regional imagery.
    const f = fix.elements;
    let deviation = 0;
    for (let j=0;j<11;j++) deviation=Math.max(deviation,Math.abs(f[j]-(j%5===0?1:0)));
    if (!(deviation>1e-8 && deviation<.03)) return;
    const weight=frame.blend*(1-MathUtils.smoothstep(deviation,.01,.03));
    if (weight<1) for(let j=0;j<11;j++) {
      const identity = j%5===0 ? 1 : 0;
      f[j]=identity+(f[j]-identity)*weight;
    }

    owner=camera;
    base.copy(camera.projectionMatrix);
    inverse.copy(camera.projectionMatrixInverse);
    applied.multiplyMatrices(base,fix);
    // Three's isPerspectiveMatrix checks mat4[2][3] for exactly -1.
    // The survey shear changes that term, toggling log depth and terrain
    // occlusion when the last metres of the fade round back to -1. Scale
    // all four clip coordinates equally to preserve every projected ray.
    const w=applied.elements[11];
    if(w!==-1 && w<0){
      applied.multiplyScalar(-1/w);
      applied.elements[11]=-1;
    }
    camera.projectionMatrix.copy(applied);
    camera.projectionMatrixInverse.copy(applied).invert();
  }

  return { restore, apply };
}
