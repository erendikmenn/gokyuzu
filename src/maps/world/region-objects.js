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
  let opacity;

  function apply(material) {
    if (!material || material.transparent || material.blending !== NormalBlending) return;
    materials.set(material, [material.blendSrc, material.blendDst, material.blendAlpha]);
    material.blending = CustomBlending;
    material.blendSrc = ConstantAlphaFactor;
    material.blendDst = OneMinusConstantAlphaFactor;
    material.blendAlpha = opacity;
  }

  function visit(object) {
    if (object.isGroup) {
      // Nested groups reset the sort key. Draw after the local terrain
      // even when the renderer draws the nearest opaque objects first.
      groups.set(object, object.renderOrder);
      object.renderOrder = 2301;
    }
    if (Array.isArray(object.material)) object.material.forEach(apply);
    else apply(object.material);
  }

  return function update(weight) {
    const fading = weight > .54 && weight < 1;
    if (!fading && !materials.size && !groups.size) return;
    // Release detached tiles and restore defaults on reversal or disposal.
    for (const [group, order] of groups) group.renderOrder = order;
    for (const [material, saved] of materials) {
      material.blending = NormalBlending;
      [material.blendSrc, material.blendDst, material.blendAlpha] = saved;
    }
    groups.clear();
    materials.clear();
    if (fading) {
      // With the regional ground moving to its true depth from .7 onward,
      // a retaining wall can sink into a hillside. Soften the wall first.
      opacity = (1 - MathUtils.smoothstep(weight, .54, 1)) ** 2;
      root.traverseVisible(visit);
    }
  };
}
