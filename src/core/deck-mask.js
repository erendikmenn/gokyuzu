// WebGL draw order of the player's own aircraft, for cards that test depth before they shade: the aircraft before the world, and
// in the cockpit the interior before the airframe (three orders opaque objects by material, so the skin of the nose, a third of
// the picture, was shaded first and then covered by the panels: 1 % of it can be seen). The actual opaque interior is the
// occluder. A fixed screen rectangle would be wrong when looking down, leaning, zooming or rotating the phone. No extra
// geometry or depth pass. At equal depth the last part drawn used to win, so the parts that three drew before the whole interior
// and that now come after it are drawn in the opposite order and only where they are nearer: the same picture. Not covered: two
// such parts with one material, and airframe materials made between the interior's (a cockpit that arrives before the body).
// They would differ only where the two lie in one plane; none was seen in nine aircraft.
import { AlwaysStencilFunc, EqualStencilFunc, KeepStencilOp, LessDepth, LessEqualDepth, ReplaceStencilOp } from 'three';

const opaque = m => m && m.visible && !m.transparent && !m.transmission &&
  m.depthWrite && m.depthTest && m.colorWrite && !m.stencilWrite;

function scenery(object, scene) {
  // Only distant, static layers. Never cut another aircraft, a ground vehicle,
  // cockpit glass, an overlay or the player's exterior model out of a frame.
  let root = object;
  while (root.parent && root.parent !== scene) root = root.parent;
  return root.name === 'sf-sky-dome' || root.name === 'sf-terrain' || root.name === 'city';
}

/** ?deckmask=order forces this order everywhere.
 * ?deckmask=0 bypasses the automatic Windows path. ?deckmask=1 additionally
 * tests the stencil of the normal MSAA canvas for controlled comparisons.
 * The reversed-depth target has no stencil attachment. It can still sort.
 * old: the rule of before 23 December 2026 (?order=0): only from the cockpit, in the air, the aircraft in its own order. */
export function installDeckMask(renderer, state, stencil, old = false) {
  const stats = { enabled: true, stencil, active: false, written: 0, tested: 0 };
  const render = renderer.render;
  const aircraft = [], moved = [], stricter = [];
  let root, deck, members, direct, wasInside = false, age = 0;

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
    stats.active = false;
    stats.written = stats.tested = 0;
    const { view, rig, cameraRig } = state;
    if (!stats.enabled || !rig?.object || view?.crashed) return render.call(this, scene, camera);
    const inCockpit = cameraRig?.view === 'cockpit' && !!rig.cockpitReady;
    if ((stencil || old) && !(inCockpit && !view?.onGround && view?.agl > 30)) { root = null; return render.call(this, scene, camera); }

    // the parts are listed again now and then: some join later (the cockpit, a display, a pod)
    if (root !== rig.object || inCockpit !== wasInside || ++age > 90) {
      root = rig.object; wasInside = inCockpit; age = 0; aircraft.length = 0;
      deck = root.getObjectByName('interior');
      members = new Set();
      root.traverse(o => { if (o.isMesh && !Array.isArray(o.material)) aircraft.push(o); });
      deck?.traverse(o => { if (o.isMesh && !Array.isArray(o.material)) members.add(o); });
    }
    const inside = inCockpit && members.size > 0 && deck.visible;
    if ((stencil && !inside) || (old && deck?.visible === false)) return render.call(this, scene, camera);

    stats.active = true;
    // The interior in its own order, then the rest. A part of the airframe that three draws before the whole interior (lower
    // material number) gives way to it at equal depth: the window edges of the 737 have such pixels. Transparent order stays.
    let first = Infinity;
    if (inside) for (const o of members) if (o.visible && opaque(o.material)) first = Math.min(first, o.material.id);
    for (const o of aircraft) if (o.visible && opaque(o.material)) {
      const m = o.material;
      moved.push(o, o.renderOrder);
      if (!inside || stencil || old) { o.renderOrder -= 2048; continue; }
      if (members.has(o)) { o.renderOrder -= 4096; continue; }
      o.renderOrder -= 2048;
      if (m.id < first && (m.depthFunc === LessEqualDepth || stricter.includes(m))) {
        o.renderOrder -= m.id / 65536;
        if (m.depthFunc === LessEqualDepth) { m.depthFunc = LessDepth; stricter.push(m); }
      }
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
      for (const m of stricter) m.depthFunc = LessEqualDepth;
      moved.length = stricter.length = 0;
    }
  };
  return stats;
}
