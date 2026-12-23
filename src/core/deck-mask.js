// WebGL draw order for the cockpit view: the player's own aircraft first, the world behind it is then not shaded (three
// orders opaque objects by material, so the cockpit came last, over a finished city). Use the actual opaque interior
// as an occluder. A fixed screen rectangle would be wrong when looking down,
// leaning, zooming or rotating the phone. No extra geometry or depth pass.
import { AlwaysStencilFunc, EqualStencilFunc, KeepStencilOp, ReplaceStencilOp } from 'three';

const opaque = m => m && m.visible && !m.transparent && !m.transmission &&
  m.depthWrite && m.depthTest && m.colorWrite && !m.stencilWrite;

function scenery(object, scene) {
  // Only distant, static layers. Never cut another aircraft, a ground vehicle,
  // cockpit glass, an overlay or the player's exterior model out of a frame.
  let root = object;
  while (root.parent && root.parent !== scene) root = root.parent;
  return root.name === 'sf-sky-dome' || root.name === 'sf-terrain' || root.name === 'city';
}

/** ?deckmask=order forces opaque aircraft before the sky (order -1000).
 * ?deckmask=0 bypasses the automatic Windows path. ?deckmask=1 additionally
 * tests the stencil of the normal MSAA canvas for controlled comparisons.
 * The reversed-depth target has no stencil attachment. It can still sort. */
export function installDeckMask(renderer, state, stencil) {
  const stats = { enabled: true, stencil, active: false, written: 0, tested: 0 };
  const render = renderer.render;
  const aircraft = [], moved = [];
  let root, deck, members, direct, seen = false;

  function maskedDraw(camera, scene, geometry, m, object, group) {
    if (camera !== state.camera || scene !== state.scene || m.stencilWrite || !m.depthTest || m.transparent)
      return direct.call(this, camera, scene, geometry, m, object, group);
    const write = members.has(object) && opaque(m);
    if (!write && !scenery(object, scene)) return direct.call(this, camera, scene, geometry, m, object, group);
    if (write) stats.written++; else stats.tested++;
    // Set only this draw's stencil state. Shared materials must retain their
    // normal behavior in shadows, previews, exterior views and later flights.
    const mask = m.stencilWriteMask, func = m.stencilFunc, ref = m.stencilRef, pass = m.stencilZPass;
    m.stencilWrite = true;
    m.stencilWriteMask = write ? 1 : 0;
    m.stencilFunc = write ? AlwaysStencilFunc : EqualStencilFunc;
    m.stencilRef = write ? 1 : 0;
    m.stencilZPass = write ? ReplaceStencilOp : KeepStencilOp;
    try {
      return direct.call(this, camera, scene, geometry, m, object, group);
    } finally {
      m.stencilWrite = false;
      m.stencilWriteMask = mask;
      m.stencilFunc = func;
      m.stencilRef = ref;
      m.stencilZPass = pass;
    }
  }

  renderer.render = function (scene, camera) {
    if (moved.length || scene !== state.scene || camera !== state.camera || renderer.getRenderTarget())
      return render.call(this, scene, camera);
    const again = seen;   // (the frame before was drawn this way: the lists still hold)
    seen = stats.active = false;
    stats.written = stats.tested = 0;
    const { view, rig, cameraRig } = state;
    if (!again || root !== rig?.object) { root = deck = members = null; aircraft.length = 0; }
    if (!stats.enabled || cameraRig?.view !== 'cockpit' || !rig?.cockpitReady || view?.crashed ||
        view?.onGround || !(view?.agl > 30)) return render.call(this, scene, camera);

    if (root !== rig.object) {
      root = rig.object;
      deck = root.getObjectByName('interior');
      members = new Set();
      root.traverse(o => { if (o.isMesh && !Array.isArray(o.material)) aircraft.push(o); });
      deck?.traverse(o => { if (o.isMesh && !Array.isArray(o.material)) members.add(o); });
    }
    if (deck?.visible === false || (stencil && !members.size)) return render.call(this, scene, camera);

    seen = stats.active = true;
    // Move all opaque parts together. Changing the relative order of the
    // shell and deck changes equal-depth pixels at the window edges on 737.
    // Only the interior writes the mask. Transparent order stays intact.
    for (const o of aircraft) if (o.visible && opaque(o.material)) {
      moved.push(o, o.renderOrder);
      o.renderOrder -= 2048;
    }
    if (stencil) {
      direct = renderer.renderBufferDirect;
      renderer.renderBufferDirect = maskedDraw;
    }
    try {
      return render.call(this, scene, camera);
    } finally {
      if (stencil) { renderer.renderBufferDirect = direct; direct = null; }
      for (let i = 0; i < moved.length; i += 2) moved[i].renderOrder = moved[i + 1];
      moved.length = 0;
    }
  };
  return stats;
}
