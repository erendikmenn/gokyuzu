// The runway stencil and spacing follow airports_lib.py / airports_build.py.
// Stroke coordinates are metres from the near left corner, read on final.
// Use a few straight chords on the bowls; no system font or per-strip atlas.
const six = [[5.35,14, 5.35,16, 4,17.55, 2,17.55, .75,16, .75,2.3, 2,.75, 4,.75,
  5.35,2.3, 5.35,7.6, 4,9.15, 2,9.15, .75,7.6]];
const glyphs = {
  0: [[.75,2.3, .75,16, 2,17.55, 4,17.55, 5.35,16, 5.35,2.3, 4,.75, 2,.75, .75,2.3]],
  1: [[3.45,0, 3.45,18.3], [3.8,17.75, 1,14.95]],
  2: [[.75,15, 1,16.5, 2.4,17.55, 4,17.55, 5.35,16, 5.35,14, .75,2.3, .75,.75, 6.1,.75]],
  3: [[0,17.55, 5.35,17.55, 2.45,10.35, 4,10.35, 5.35,8.9, 5.35,2.3, 4,.75, 0,.75]],
  4: [[4.15,0, 4.15,18.3], [4.15,17.55, .75,6.05, 6.1,6.05]],
  5: [[6.1,17.55, .75,17.55, .75,10.35, 4,10.35, 5.35,8.9, 5.35,2.3, 4,.75, 0,.75]],
  6: six,
  7: [[0,17.55, 5.35,17.55, 2.45,0]],
  8: [[.75,2.3, .75,7.6, 2,9.15, .75,10.7, .75,16, 2,17.55, 4,17.55, 5.35,16, 5.35,10.7,
    4,9.15, 5.35,7.6, 5.35,2.3, 4,.75, 2,.75, .75,2.3], [2,9.15, 4,9.15]],
  9: [six[0].map((n,i) => (i % 2 ? 18.3 : 6.1) - n)],
  L: [[.75,18.3, .75,.75, 6.1,.75]],
  C: [[5.35,14, 5.35,16, 4,17.55, 2,17.55, .75,16, .75,2.3, 2,.75, 4,.75, 5.35,2.3, 5.35,4.3]],
  R: [[.75,0, .75,17.55, 4,17.55, 5.35,16, 5.35,10.1, 4,8.65, .75,8.65], [2.8,8.65, 5.35,0]],
};

function legend(line, text, start, scale) {
  const width = ch => ch === '1' ? 3.4 : 6.1;
  let offset = -(Array.from(text).reduce((n,ch) => n + width(ch) + 3, 0) - 3) / 2;
  for (const ch of text) {
    const left = offset + (width(ch) - 6.1) / 2;
    for (const path of glyphs[ch]) {
      // Intersect successive stroke edges. A shared mitre makes the
      // corners continuous without crossing or double-painted quads.
      const last = path.length-2;
      const loop = path[0] === path[last] && path[1] === path[last+1];
      let prev;
      for (let i = 0; i <= last; i += 2) {
        const x = path[i], y = path[i+1];
        const a = i ? i-2 : loop ? last-2 : i;
        const b = i < last ? i+2 : loop ? 2 : i;
        const u = x-path[a], v = y-path[a+1], r = Math.hypot(u,v) || 1;
        const p = path[b]-x, q = path[b+1]-y, d = Math.hypot(p,q) || 1;
        const k = .75 / Math.max(.1, 1+(u*p+v*q)/(r*d));
        const dx = -(v/r+q/d)*k, dy = (u/r+p/d)*k;
        const edge = side => [(left+x+side*dx)*scale, start+(y+side*dy)*scale];
        const pair = [edge(-1),edge(1)];
        if (prev) line([prev[0],pair[0],pair[1],prev[1]]);
        prev = pair;
      }
    }
    offset += width(ch) + 3;
  }
}

// Local axes [right, station]. Pass every quad through the same crossing
// clip as the wearing course, including both edge lines and the designators.
export function runwayPaint({ width, length, ends, start=0, finish=length }, quad) {
  if (width < 8 || length < 160) return;
  const half = width / 2, scale = Math.min(width >= 29 ? 1 : .6, (width-2)/16, length/260);
  function rectangle(draw, x, s, w, h) {
    draw([[x,s],[x+w,s],[x+w,s+h],[x,s+h]]);
  }
  if (width >= 30) for (const side of [-1,1]) {
    rectangle(quad, side * (half - .6) - .45, start+.2, .9, finish-start-.4);
  }
  const from = [];
  for (const [index, end] of ends.entries()) {
    const draw = index ? points => quad(points.map(([x,s]) => [-x, length-s])) : quad;
    const offset=index?finish-length:-start;
    if (offset>=25 && width>=29) {
      // SF's threshold bar and white chevrons on the displaced portion.
      rectangle(draw,1.2-half,-3.05,width-2.4,3.05);
      const count=width<50?4:6, spacing=(width-12)/count;
      for (let i=0;i<count;i++) {
        const x=(i+.5-count/2)*spacing;
        for (const side of [-1,1]) {
          const u=x+side*3.4, base=[[u-.46,-18.2],[u+.46,-18.2]];
          const joint=[[x,-6.25],[x,-3.1]];
          draw(base.concat(side<0?joint:joint.reverse()));
        }
      }
      for (let s=-42.2;s>20-offset;s-=61) {
        rectangle(draw,-.45,s,.9,29.1);
        draw([[-2.1,s+29.1],[2.1,s+29.1],[0,s+36.6]]);
      }
    }
    const n = width >= 58 ? 8 : width >= 44 ? 6 : width >= 29 ? 4 : width >= 22 ? 3 : 2;
    const pitch = Math.min(3.5, (half - 1.4)/n), h = Math.min(45.7, length*.12);
    for (const side of [-1,1]) for (let k = 0; k < n; k++) {
      rectangle(draw, (side*(k+.75)-.25)*pitch, 6.1, pitch*.5, h);
    }
    let s = 12.2 + h;
    const match = /^(\d{1,2})([LCR]?)$/.exec(end.ident);
    if (match) {
      if (match[2]) { legend(draw, match[2], s, scale); s += 22.9 * scale; }
      legend(draw, match[1], s, scale);
      s += 18.3 * scale;
    }
    from.push(s + 12.2);
    if (width < 29 || length <= 1200) continue;
    const inner = width >= 44 ? 10.97 : 6, bar = width >= 44 ? 9.1 : 6.1;
    for (const side of [-1,1]) {
      rectangle(draw, side*(inner+bar*.5)-bar*.5, 310.9, bar, 45.7);
      for (const [at,count] of [[152.4,3],[457.2,2],[609.6,2],[762,1],[914.4,1]]) {
        if (at + 52.9 > length/2) break;
        for (let j = 0; j < count && inner + 3.35*j + 1.83 < half - 1; j++) {
          rectangle(draw, side*(inner+3.35*j+.915)-.915, at, 1.83, 22.9);
        }
      }
    }
  }
  const available = length - from[0] - from[1], count = Math.floor((available+24.4)/61);
  const offset = from[0] + (available - count*61 + 24.4)/2, w = width >= 29 ? .9 : .45;
  for (let k = 0; k < count; k++) rectangle(quad, -w/2, offset + k*61, w, 36.6);
}
