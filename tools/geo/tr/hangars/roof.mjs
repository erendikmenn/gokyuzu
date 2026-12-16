// Low glazed ridges sit inside the original metal parapets. The roof
// planner has already clipped each strip against the true inset polygon.
function ridge(part, face, h, bay, illuminated) {
  const { x, half, start, end } = bay;
  const point = (u, height, depth) => face.point(u, h + height, -depth);
  const left = x - half, right = x + half;
  const crown = Math.min(.71, .48 * half);
  const v = Math.max(1, Math.round((end - start) / 15));
  function slope(material, a, y, b, top) {
    part.quad(material, point(a, y, start), point(b, top, start),
      point(b, top, end), point(a, y, end),
      [[0, .12], [0, .57], [v, .57], [v, .12]]);
  }
  slope('glass', left, -.05, x, crown);
  slope(illuminated ? 'fac_terminal' : 'metal', x, crown, right, -.05);
  part.tri('white', point(left, -.05, start), point(right, -.05, start), point(x, crown, start));
  part.tri('white', point(right, -.05, end), point(left, -.05, end), point(x, crown, end));
}

function cowl(part, face, h, { x, half }, depth) {
  const yaw = Math.atan2(-face.tangent[1], face.tangent[0]), width = half * 1.73;
  part.box('white', face.point(x, h + .31, -depth), [width, .68, 2.44], yaw, 'xXYzZ');
  const corner = (u, v) => face.point(x + u * width, h + .69, -depth - v);
  for (const v of [-.84, .09]) {
    part.quad('dark', corner(-.37, v), corner(.37, v), corner(.37, v + .75), corner(-.37, v + .75));
  }
}

export function roof(part, b) {
  if (b.cargo) return;
  // The long Sabiha Gökçen clerestories run in parallel, whereas the larger
  // İstanbul and Ankara sheds have multiple banks with a service gap.
  const long = b.icao === 'ltfj';
  for (const [index, bay] of b.slots.entries()) {
    const seed = (index * 17 + b.sequence) >>> 0, span = bay.end - bay.start;
    const vent = seed % 5 === 0 && span > 15;
    const lit = seed % 7 < 2;
    const half = b.icao === 'ltba' ? .76 * bay.half : bay.half;
    const start = bay.start + (long ? .08 * span : 0);
    const end = bay.end - (long ? .08 * span : 0);
    if (span > 45 && (!long || lit)) {
      const gap = Math.min(6, span * .10);
      const split = start + (end - start) * (b.icao === 'ltfm' ? .60 : .48);
      const first = lit && seed % 2 === 0;
      ridge(part, b.roof, b.height, { x: bay.x, half, start, end: split - gap/2 }, first);
      ridge(part, b.roof, b.height, { x: bay.x, half, start: split + gap/2, end }, lit && !first);
      if (vent) cowl(part, b.roof, b.height, bay, split);
    } else {
      if (vent) cowl(part, b.roof, b.height, bay, end - 1.3);
      ridge(part, b.roof, b.height, { x: bay.x, half, start, end: vent ? end - 4.1 : end }, lit);
    }
  }
}
