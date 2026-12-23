// The bounding box and sphere of a big mesh, a slice of its vertices at a time: what BufferGeometry.computeBoundingBox and computeBoundingSphere give
// (the sphere about the middle of the box), without holding a frame for a city tile's hundred thousand corners.
import { Box3, Sphere, Vector3 } from 'three';

/** P: x, y, z per vertex. next(count): works on so many vertices, true when box and sphere are ready. */
export function boundsInSlices(P, n = P.length / 3) {
  const box = new Box3(), sphere = new Sphere(new Vector3(), 0);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, far = 0, v = 0, second = false;
  return {
    box, sphere,
    next(count) {
      const end = Math.min(n, v + count);
      if (!second) {
        for (let i = v * 3; i < end * 3; i += 3) {
          const x = P[i], y = P[i + 1], z = P[i + 2];
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
        if ((v = end) < n) return false;
        box.min.set(x0, y0, z0); box.max.set(x1, y1, z1); box.getCenter(sphere.center);
        second = true; v = 0;
        return false;
      }
      const { x: cx, y: cy, z: cz } = sphere.center;
      for (let i = v * 3; i < end * 3; i += 3) { const x = cx - P[i], y = cy - P[i + 1], z = cz - P[i + 2], d = x * x + y * y + z * z; if (d > far) far = d; }
      if ((v = end) < n) return false;
      sphere.radius = Math.sqrt(far);
      return true;
    },
  };
}
