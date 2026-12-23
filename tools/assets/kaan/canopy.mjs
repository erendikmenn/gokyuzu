// Cockpit-only pressed metal trim on the same curve and opening pivot as
// the exterior canopy. The stepped lip preserves the view through the glass.
import { archStation, cabinBubble as bubble, cabinPivot, sides } from './form.mjs';
import { fastener, Z } from './cockpit-kit.mjs';

function arch(t, inset, lift) {
  const [x, y, z] = bubble(archStation, t);
  const phi = t * Math.PI / 2;
  return [x - inset * Math.sin(phi), y - inset * Math.cos(phi), z + lift];
}

export function canopyLiner(a, tag) {
  const part = a.node('cockpit_arch', cabinPivot);
  const seal = '#0d1319', graphite = '#202a34';
  const folded = [
    [-.013, .013, '#12191e'], [-.011, .026, '#192332'], [-.01, .033, '#303944'],
    [-.007, .036, '#53616a'], [.014, .038, '#313944'], [.02, .037, '#151e26'],
    [.022, .035, '#65737a'], [.026, .026, '#2e3743'], [.031, .017, '#141c25'],
    [.032, .013, '#1b242a'], [.031, .002, seal],
  ];
  for (let i = 1; i < folded.length; ++i) {
    const from = folded[i - 1], to = folded[i];
    a.grid(part, 'coat', to[2], 88, 1, (u, v) => {
      const [r, z] = v ? to : from;
      return arch(u * 2 - 1, r, z);
    }, { reverse: true });
  }
  // Two elastic packing strips and an unevenly clamped braided cable.
  for (const [start, end, inset, lift, radius, color] of [
    [-1, 1, .03, .009, .0046, seal], [-1, 1, -.011, .034, .002, graphite],
    [-.96, -.205, .027, .033, .0046, '#1d2329'], [.207, .97, .027, .033, .004, '#252e37'],
  ]) {
    const n = Math.ceil((end - start) * 28);
    const cable = Array.from({ length: n + 1 }, (_, j) => arch(start + (end - start) * j / n, inset, lift));
    a.cable(part, 'solid', color, cable, radius, { sides: 7, steps: n * 2 });
  }
  const strip = (p, q, r, h, z, color) => {
    a.grid(part, 'coat', color, 3, 1, (u, v) => arch(p + (q - p) * u, r + v * h, z), { reverse: true });
  };
  // Visible screws, rub marks and small chips along the tighter lower bend.
  for (let j = -16; j <= 16; ++j) {
    const t = j / 17;
    if (Math.abs(j) === 5 || Math.abs(j) === 12) continue;
    fastener(a, part, arch(t, .004, .0377), Z, j % 2 ? .62 : .69, j % 5 === 0);
    if (Math.abs(t) < .25 || j % 2) continue;
    strip(t - .004, t + .004, .02, .012, .0383, '#555f69');
  }
  for (let i = 0; i < 37; ++i) {
    const x = ((i * 103) % 71) / 37 - .96;
    const n = i % 3 + 1;
    strip(x, x + n * .0023, i % 2 ? .011 : -.006,
      .00045 * n, i % 2 ? .038 : .0368, i % 4 ? '#646e72' : '#939d9e');
  }
  for (const s of sides) {
    for (const t of [.283 * s, .693 * s]) {
      // Flanged sheet join. Hex sockets sit in washers recessed below the lip.
      const phi = Math.PI * .5 * t;
      const rotation = [0, 0, -Math.atan2(.79 * Math.sin(phi), .61 * Math.cos(phi))];
      const block = (color, center, size, radius) => a.box(part, 'coat', color, center, size, { radius, rotation });
      block('#232930', arch(t, .01, .027), [.046, .046, .027], .004);
      block('#49515a', arch(t, .01, .041), [.043, .039, .008], .003);
      block(graphite, arch(t, .01, .046), [.039, .034, .005], .002);
      for (const x of [-.009, .009]) {
        fastener(a, part, arch(t + x, .0085, .0486), Z, .61, true);
      }
      for (const d of [-.021, .021]) strip(t + d - .001, t + d + .001, -.008, .037, .0416, seal);
    }
    // An individual stamped inspection label on each side of the arch.
    const t = s * .559, dt = .021;
    const plate = (r, t) => arch(t, r, .0386);
    const corners = [plate(.014, t - dt), plate(.014, t + dt), plate(-.005, t + dt), plate(-.005, t - dt)];
    tag(part, s < 0 ? 'stripes' : 'stencil', corners);
    for (const u of [.48, .646, .762]) {
      const p = s * u;
      strip(p - .0017, p + .0017, -.008, .03, .0384, seal);
      strip(p - .0005, p + .0005, -.007, .029, .0386, '#889096');
    }
    // A small latch at the foot of the canopy, tucked outside the view ahead.
    const t0 = s * .824;
    const q = (d, z) => arch(t0, d, z);
    const rotation = [0, 0, -s * 1.343];
    a.box(part, 'coat', '#35404b', q(.011, .041), [.084, .052, .034], { radius: .005, rotation });
    a.box(part, 'coat', '#131b22', q(.013, .058), [.074, .034, .006], { radius: .002, rotation });
    a.box(part, 'solid', '#687176', q(.013, .059), [.047, .011, .016], { radius: .003, rotation });
    for (const d of [-.025, .025]) fastener(a, part, arch(t0 + d, .012, .0615), Z, .6);
  }
}
