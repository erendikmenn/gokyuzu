import * as THREE from 'three';

// One camera-facing lens per fixture. Use the local +Z axis in view space
// so the two faces still switch correctly when the whole strip is reanchored.
const vertexShader = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec2 fixture;
  varying vec2 lens;
  varying vec4 lightColor;
  varying float nearView;
  void main() {
    vec4 centre = modelViewMatrix * instanceMatrix[3];
    float distanceM = length(centre.xyz);
    float along = dot(-centre.xyz, modelViewMatrix[2].xyz);
    float front = step(0., along * fixture.y);
    float kind = fixture.x;
    vec3 tint = vec3(1., .91, .70);
    float strength = 1.;
    if (kind == 1.) tint = mix(vec3(1., .025, .008), vec3(.045, 1., .41), front);
    if (kind == 2.) strength = front;
    if (kind == 3.) { tint = vec3(.025, .28, 1.); strength = .79; }
    if (kind == 5.) { tint = vec3(.02, 1., .48); strength = .68; }
    if (kind == 4.) tint = mix(vec3(1., .5, .04), tint, front);
    float beam = abs(along) / max(distanceM, 1.);
    float scale = kind == 3. ? .73 : 1.;
    // Keep the core legible at a distance, then attenuate as a group.
    float radius = min(5., .74 + distanceM * .0035) * scale;
    nearView = 1. - smoothstep(18., 135., distanceM);
    lightColor = vec4(tint, strength * (.62 + .38 * beam) * (1. - smoothstep(750., 4200., distanceM)));
    lens = position.xy * 2.;
    centre.xy += lens * radius;
    gl_Position = projectionMatrix * centre;
    #include <logdepthbuf_vertex>
  }
`;

const fragmentShader = `
  #include <logdepthbuf_pars_fragment>
  varying vec2 lens;
  varying vec4 lightColor;
  varying float nearView;
  void main() {
    #include <logdepthbuf_fragment>
    float r = length(lens);
    float core = 1. - smoothstep(.105, .32, r);
    float glow = .36 * (1. - smoothstep(.16, 1., r));
    float rim = nearView * (1. - smoothstep(.3, .34, r));
    vec3 rgb = mix(lightColor.rgb, vec3(.055, .052, .046), rim * (1. - core));
    float alpha = max(rim, min(1., core + glow)) * lightColor.a;
    gl_FragColor = vec4(rgb, alpha);
    #include <colorspace_fragment>
  }
`;

export function airfieldLights(strip, plan) {
  const { width, length, extension } = strip;
  const { side, taxi, span, start, end, links } = plan;
  const positions = [], fixtures = [];
  function add(x, station, kind, facing = 0) {
    positions.push(x, kind === 1 ? .075 : .28, -station);
    fixtures.push(kind, facing);
  }

  // 60 m edge pairs plus amber caution faces in the final 600 m.
  const sections = Math.min(92, Math.ceil(length / 60));
  for (let i = 1; i < sections; i++) {
    const at = length * i / sections;
    const facing = at < 600 ? 1 : at > length - 600 ? -1 : 0;
    for (const sign of [-1, 1]) add(sign * (width / 2 + 1), at, facing ? 4 : 0, facing);
  }
  for (const dir of [1, -1]) {
    const origin = dir === 1 ? 0 : length;
    for (let i = -6; i <= 6; i++) add(i * width / 12, origin, 1, dir);
    // Nine short barrettes and a transverse bar at 150 m, visible on approach.
    for (let d = 30; d <= Math.min(extension, 270); d += 30) {
      const count = d === 150 ? 5 : 1;
      for (let j = -count; j <= count; j++) add(j * 2.1, origin - dir * d, 2, dir);
    }
  }
  // Reserve the remaining instance budget for blue lights along the parallel
  // taxiway. Leave the apron front and runway exits clear of raised fixtures.
  const intervals = plan.mapped ? 0 : Math.min(55, Math.ceil(length / 55), Math.floor((328 - positions.length / 3) / 2));
  for (let i = 1; i < intervals; i++) {
    const at = length * i / intervals;
    if (at < 65 || at > length - 65) continue;
    for (const sign of [-1, 1]) {
      if (sign === 1 && at > start && at < end) continue;
      if (sign === -1 && links.some(l => Math.abs(at - l.at) < (l.rapid ? 90 : 27))) continue;
      add(side * (taxi + sign * (span / 2 + 1)), at, 3);
    }
  }

  return fixtureMesh(positions, fixtures);
}

export function fixtureMesh(positions, fixtures) {
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.setAttribute('fixture', new THREE.InstancedBufferAttribute(new Float32Array(fixtures), 2));
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false, toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, positions.length / 3);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < positions.length; i += 3) {
    mesh.setMatrixAt(i / 3, matrix.makeTranslation(positions[i], positions[i + 1], positions[i + 2]));
  }
  return mesh;
}
