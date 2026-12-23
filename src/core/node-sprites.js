// Sized points on the node path (docs/perf/webgpu-port.md "Object ports"): THREE.Points with gl_PointSize draws 1-px
// points on WebGPURenderer, so an object port turns it into one instanced Sprite with a PointsNodeMaterial (one quad
// per point). Node-only.
import { PointsNodeMaterial, Sprite } from 'three/webgpu';
import { instancedBufferAttribute, screenDPR } from 'three/tsl';
import { withSource } from './node-ports.js';

/**
 * pointsSprite(points) → { nm, attr(name), finish() }: nm = a PointsNodeMaterial with the source's pipeline flags
 * (size in device pixels through nm.sizeNode = px(...)); attr(name) = the Points geometry's attribute as a
 * per-instance node (the attribute itself is marked per-instance: three's vertex layout reads the attribute's flag;
 * the Points no longer draws, and the module's needsUpdate on it keeps working); finish() → the Sprite, whose instance
 * count follows the geometry's draw range.
 */
export function pointsSprite(points) {
  const src = points.material, geo = points.geometry;
  const nm = withSource(new PointsNodeMaterial(), src);
  nm.sizeAttenuation = false;
  const attr = (name) => {
    const a = geo.attributes[name];
    Object.assign(a, { isInstancedBufferAttribute: true, meshPerAttribute: 1 });
    return instancedBufferAttribute(a);
  };
  const finish = () => {
    const sprite = new Sprite(nm);
    const n = geo.attributes.position.count;
    Object.defineProperty(sprite, 'count', {
      configurable: true,
      get: () => Math.max(0, Math.min(n - geo.drawRange.start, geo.drawRange.count)),   // (drawRange.start: 0 in the game's use)
      set: () => {},
    });
    sprite.frustumCulled = false;
    sprite.renderOrder = points.renderOrder;
    sprite.name = `${points.name || 'points'}:node`;
    return sprite;
  };
  return { nm, attr, finish };
}

/** gl_PointSize (device pixels) → the sprite's size node (three multiplies it by the pixel ratio). */
export const px = (node) => node.div(screenDPR);
