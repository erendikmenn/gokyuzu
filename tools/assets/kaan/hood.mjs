// Both view distances share the same hood silhouette so a camera switch
// never changes the outline above the nose. The lip and grille are visible
// from behind the pilot even with the full interior unloaded.
// Right half of the hood, mirrored at the seam. Each cross section carries
// the centre, chamfer, shoulder, knuckle and bottom of the cheek.
const slices = [
  [-7.324, 1.269, .378, .402, 1.258, .533, 1.035, .55, .987, .534, .765],
  [-7.329, 1.275, .378, .407, 1.262, .539, 1.034, .556, .986, .54, .765],
  [-7.358, 1.275, .377, .406, 1.262, .538, 1.033, .555, .985, .54, .765],
  [-7.365, 1.27, .377, .403, 1.259, .534, 1.033, .553, .985, .538, .765],
  [-7.497, 1.267, .363, .389, 1.258, .511, 1.012, .524, .975, .506, .745],
  [-7.63, 1.247, .333, .356, 1.234, .477, .999, .491, .966, .483, .761],
  [-7.864, 1.176, .241, .272, 1.162, .413, .961, .43, .945, .407, .791],
  [-7.949, 1.131, .214, .247, 1.119, .392, .923, .407, .91, .39, .796],
];
const edgeColor = ['#1d242c', '#49515b', '#1e2939', '#0b1117', '#344253', '#374455', '#313c4d', '#212d3c'];

export function hood(a, root, s, material) {
  const sections = slices.map(([z, h, x1, x2, h2, x3, h3, x4, h4, x5, h5]) =>
    [[0, h, z], [s * x1, h, z], [s * x2, h2, z], [s * x3, h3, z],
      [s * x4, h4, z], [s * x5, h5, z]]);
  for (let j = 1; j < sections.length; j++) {
    const curr = sections[j], prev = sections[j - 1];
    for (let i = 0; i < curr.length - 1; ++i) {
      const paint = i === 1 && j > 3 ? '#465260' : i === 3 ? '#364354' : edgeColor[j];
      a.quad(root, material, paint, [prev[i], prev[i + 1], curr[i + 1], curr[i]], { reverse: s < 0 });
    }
  }
  // Turn the outside skin around a real flange and down to the display.
  const outer = sections[0];
  const rim = [[0, 1.244, -7.323], [s * .375, 1.244, -7.323], [s * .391, 1.235, -7.323],
    [s * .502, 1.025, -7.323], [s * .514, .987, -7.323], [s * .504, .769, -7.323]];
  const inner = [[0, 1.217, -7.485], [s * .368, 1.217, -7.485], [s * .401, 1.212, -7.485],
    [s * .442, 1.049, -7.467], [s * .445, 1.005, -7.46], [s * .441, .804, -7.418]];
  for (let j = 0; j < outer.length - 1; j++) {
    const k = j + 1;
    a.quad(root, material, j < 2 ? '#2a3138' : '#343e47', [rim[j], rim[k], outer[k], outer[j]], { reverse: s < 0 });
    a.quad(root, material, '#18212a', [inner[j], inner[k], rim[k], rim[j]], { reverse: s < 0 });
    if (material === 'coat') a.rod(root, 'solid', '#0d151a', rim[j], rim[k], .0021, { sides: 6 });
  }
  return { sections, rim };
}
