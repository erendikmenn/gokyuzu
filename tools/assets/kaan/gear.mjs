// The named contacts are at static wheel height, in the same frame as the model.
// Each tyre, recessed rim, spokes and studs form one rigid draw.
const tau = 2 * Math.PI;
const metallic = '#c1c7c8', rubber = '#23252b', graphite = '#40454c', white = '#e0e2dd';
const X = [1, 0, 0];

function tyre(a, node, center, r, w) {
  const [x, y, z] = center;
  const side = s => [x + s, y, z];
  const around = (s, f, k) => [x + s, y + Math.cos(k) * r * f, z + Math.sin(k) * r * f];
  const rod = (p, q, d, color, sides = 28) => a.rod(node, 'solid', color, p, q, d, { sides });
  const ring = (s, f, d, color) => a.ring(node, 'solid', color, side(s), X, r * f, d, { sides: 28, rings: 6 });
  for (const s of [-1, 1]) {
    const profile = [[0, 1], [.58, .997], [.85, .947], [.98, .844], [1, .665], [.93, .602], [.8, .57]];
    a.grid(node, 'solid', rubber, 36, profile.length - 1,
      (u, v, i, j) => around(s * w * profile[j][0], profile[j][1], u * tau),
      { wrapU: true, reverse: s < 0 });
    ring(s * .935 * w, .652, .008, '#31343c');
    ring(s * .95 * w, .58, .016, white);
    ring(s * .953 * w, .505, .009, '#7c8489');
    ring(s * .165 * w, .994, .0036, '#6b6a68');
    ring(s * .489 * w, .99, .005, '#13141b');
    rod(side(s * .7 * w), side(s * .91 * w), r * .569, '#7f8789');
    rod(side(s * .917 * w), side(s * .963 * w), r * .435, graphite);
    rod(side(s * .947 * w), side(s * 1.023 * w), r * .29, '#c2c8c1');
    rod(side(s * 1.026 * w), side(s * 1.132 * w), r * .181, white);
    rod(side(s * 1.137 * w), side(s * 1.195 * w), r * .117, graphite, 10);
    for (let j = 0; j < 10; j++) {
      const angle = tau * j / 10;
      rod(around(s * .962 * w, .429, angle), around(s * .964 * w, .197, angle), r * .043, white, 6);
      rod(around(s * 1.01 * w, .224, angle + .32), around(s * 1.07 * w, .224, angle + .32), r * .029, graphite, 6);
    }
  }
}

function door(a, side, main) {
  const tail = side > 0 ? 'R' : 'L';
  const hinge = main ? [side * 1.945, -.74, 1.19] : [side * .389, -1.00, -5.12];
  const size = main ? [1.086, .047, 1.51] : [.377, .043, 1.28];
  const [x, y, z] = hinge;
  const d = a.node('gear_door_' + (main ? 'main_' : 'nose_') + tail, hinge);
  const angle = side * (main ? .319 : .15);
  const rotation = [0, 0, angle];
  const center = [x - side * .47 * size[0], y - .5 * size[0] * Math.sin(Math.abs(angle)), z];
  a.box(d, 'solid', main ? '#737f92' : '#586478', center, size, { radius: .021, rotation });
  a.box(d, 'solid', '#b4b9b1', [center[0], center[1] + .033, z], [size[0] * .87, .028, size[2] * .937], { radius: .012, rotation });
  for (let j = -1; j <= 1; ++j) {
    a.box(d, 'solid', '#737e82', [center[0], center[1] + .054, z + j * .32 * size[2]],
      [size[0] * .795, .029, .035], { rotation });
  }
}

export function landingGear(a) {
  const stand = -2.35;
  for (const side of [0, -1, 1]) {
    const nose = !side;
    const suffix = nose ? 'nose' : 'main_' + (side < 0 ? 'L' : 'R');
    const x = side * 1.753, z = nose ? -5.474 : 1.089;
    const r = nose ? .314 : .455, halfWidth = nose ? .099 : .153;
    const p = nose ? [0, -.81, -5.207] : [side * 1.213, -.625, 1.003];
    const hub = [x, stand + r, z];
    const carrier = a.node('gear_' + suffix, p);
    const pivot = nose ? a.node('gear_nose_steer', p, carrier) : carrier;
    const wheel = a.node('wheel_' + suffix, hub, pivot);
    a.node('contact_' + suffix, [x, stand, z]);
    tyre(a, wheel, hub, r, halfWidth);
    const rod = (start, end, radius, color = metallic, sides = 12) =>
      a.rod(pivot, 'solid', color, start, end, radius, { sides });
    const legX = nose ? 0 : side * 1.501;
    const ankle = [legX, nose ? -1.644 : -1.86, z + .043];
    rod([x - halfWidth - .057, hub[1], z], [x + halfWidth + .057, hub[1], z], r * .12, graphite);
    rod([legX, -.809, z], ankle, .077, metallic, 18);
    rod(p, [legX, -1.188, z], .107, white, 18);
    rod([legX, -1.18, z], [legX, -1.309, z], .088, '#444e53');
    for (let i = 0; i < 5; ++i) {
      const y = -1.238 - i * .091;
      rod([legX, y, z + .018], [legX, y - .023, z + .018], .095, i === 1 ? graphite : white, 14);
    }
    const brace = [legX, -1.344, z + .445];
    const link = [legX, -1.603, z + .043];
    rod([legX, -1.064, z + .78], brace, .035, metallic);
    rod(brace, link, .051, white);
    rod(link, [legX, -1.475, z - .195], .032, graphite);
    rod([legX, -1.475, z - .195], [legX, -1.29, z], .039, metallic);
    a.cable(pivot, 'solid', '#35363d', [
      [legX - .077, -.924, z + .09], [legX - .118, -1.178, z + .12],
      [legX - .095, -1.481, z + .208], [legX - .073, -1.629, z],
    ], .016);
    if (nose) {
      for (const l of [-1, 1]) {
        rod(ankle, [l * .144, -1.787, z], .044, white);
        rod([l * .144, -1.787, z], [l * .144, hub[1], z], .044, white);
      }
      rod([0, -1.248, z + .03], [0, -1.248, z - .146], .119, graphite, 20);
      rod([0, -1.248, z - .15], [0, -1.248, z - .18], .094, '#f2f4df', 20);
      a.node('light_landing', [0, -1.248, z - .199], carrier);
    } else {
      rod(ankle, hub, .09, white);
      rod([legX, -1.55, z - .09], [legX, -1.055, z - .52], .051, '#728380');
      rod([legX, -1.055, z - .52], [.85 * side, -.79, z - .34], .048, white);
      rod([legX, -1.375, z], [legX, -1.526, z], .089, '#a19a68');
    }
  }
  for (const s of [-1, 1]) {
    door(a, s, false);
    door(a, s, true);
  }
}
