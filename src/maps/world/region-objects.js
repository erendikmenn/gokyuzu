// During the last part of a region handoff, the survey can still have
// buildings and trees in front of the local scenery. Fade this bounded
// group on top of the opaque regional ground. The survey owns its opaque
// materials. Leave glass, lamps, the aircraft and airport layers alone.
import {
  MathUtils, NormalBlending, CustomBlending, ConstantAlphaFactor,
  OneMinusConstantAlphaFactor,
} from 'three';

export function surveyDetailsFade(root) {
  const groups = new Map(), materials = new Map();
  // A captured local boxes the changing opacity on each frame in V8.
  const frame = { id: 0, opacity: 1 };

  function markMaterial(material) {
    if (!material || material.transparent || material.visible === false) return;
    const saved = materials.get(material);
    if (saved) {
      saved.seen = frame.id;
      return;
    }
    if (material.blending !== NormalBlending) return;
    materials.set(material, {
      seen: frame.id, src: material.blendSrc, dst: material.blendDst, alpha: material.blendAlpha,
    });
    material.blending = CustomBlending;
    material.blendSrc = ConstantAlphaFactor;
    material.blendDst = OneMinusConstantAlphaFactor;
  }

  function visit(object) {
    if (object.isGroup) {
      // Nested groups reset the sort key. Draw after the local terrain
      // even when the renderer draws the nearest opaque objects first.
      const saved = groups.get(object);
      if (saved) saved.seen = frame.id;
      else groups.set(object, { seen: frame.id, order: object.renderOrder });
      if (object.renderOrder !== 2301) object.renderOrder = 2301;
    }
    if (Array.isArray(object.material)) object.material.forEach(markMaterial);
    else markMaterial(object.material);
  }

  function releaseGroup(saved, group) {
    if (saved.seen === frame.id) return;
    group.renderOrder = saved.order;
    groups.delete(group);
  }

  function updateMaterial(saved, material) {
    if (saved.seen === frame.id) {
      material.blendAlpha = frame.opacity;
      return;
    }
    material.blending = NormalBlending;
    material.blendSrc = saved.src;
    material.blendDst = saved.dst;
    material.blendAlpha = saved.alpha;
    materials.delete(material);
  }

  return function update(weight) {
    const fading = weight > .54 && weight < 1;
    if (!fading && !materials.size && !groups.size) return;
    frame.id++;
    if (fading) {
      // With the regional ground moving to its true depth from .7 onward,
      // a retaining wall can sink into a hillside. Soften the wall first.
      frame.opacity = (1 - MathUtils.smoothstep(weight, .54, 1)) ** 2;
      root.traverseVisible(visit);
    }
    // A shared material stays active if any visible tile still uses it.
    // Reuse the callbacks and snapshots without allocating entry pairs.
    groups.forEach(releaseGroup);
    materials.forEach(updateMaterial);
  };
}
