// Shared by native local ground and the global flight survey. The signed
// distance is in metres from the carriageway edge, negative inside. Keep
// the unfiltered class separate from the distance interpolated by the GPU.
export const streetSurface = /* glsl */`      float onRoad = 1.0 - smoothstep(-0.5 * sfExpPx - 0.1, 0.5 * sfExpPx + 0.1, rd);
      float kerb = (1.0 - smoothstep(1.2, 2.6 + sfExpPx, rd)) * (1.0 - onRoad) * gNear * step(sfExpWay, 4.5);   // no kerb along footways
      vec3 asph = rcl < 1.5 ? vec3(0.050) : rcl < 2.5 ? vec3(0.058) : rcl < 4.5 ? vec3(0.072, 0.070, 0.068) : vec3(0.20, 0.18, 0.15);
      asph *= 1.0 + n1 * 0.18 * gNear;
      land = mix(land, vec3(0.17, 0.165, 0.155), kerb * sfExpIn * 0.7);
      land = mix(land, asph, onRoad * sfExpIn * mix(0.92, 0.75, far));`;
