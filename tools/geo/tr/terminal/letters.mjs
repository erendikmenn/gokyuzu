// Original single-stroke architectural lettering on the terminal fascia.
// Coordinates use a six by eight grid. Separate dots, cedillas and breves
// stay legible without a billboard font, a new texture or a shader.
const strokes = {
  A: '00 38 60/13 53', B: '00 08 48 67 65 44 04/44 63 61 40 00',
  C: '67 58 18 07 01 10 50 61', D: '00 08 48 66 62 40 00',
  E: '68 08 00 60/04 54', F: '68 08 00/04 54',
  G: '67 58 18 07 01 10 50 61 64 34', H: '00 08/60 68/04 64',
  I: '10 18', J: '68 61 50 10 01', K: '00 08/68 03/24 60',
  L: '08 00 60', M: '00 08 33 68 60', N: '00 08 60 68',
  O: '07 18 58 67 61 50 10 01 07', P: '00 08 58 67 65 54 04',
  R: '00 08 58 67 65 54 04/34 60', S: '67 58 18 07 05 14 54 63 61 50 10 01',
  T: '08 68/38 30', U: '08 01 10 50 61 68', V: '08 30 68',
  Y: '08 34 68/34 30', Z: '08 68 00 60', '-': '14 54',
};
const accents = {
  İ: ['I', [[.85, 10, 1.15, 10]]],
  Ö: ['O', [[1, 10, 1.3, 10], [4.7, 10, 5, 10]]],
  Ü: ['U', [[1, 10, 1.3, 10], [4.7, 10, 5, 10]]],
  Ç: ['C', [[3, 0, 3, -1.5], [3, -1.5, 1.5, -1.5]]],
  Ş: ['S', [[3, 0, 3, -1.5], [3, -1.5, 1.5, -1.5]]],
  Ğ: ['G', [[1.3, 10.6, 2.4, 9.8], [2.4, 9.8, 3.6, 9.8], [3.6, 9.8, 4.7, 10.6]]],
};
const width = ch => ch === ' ' ? 4 : ch === 'İ' || ch === 'I' ? 4 : 9;
// Sample the pale upper pane of fac_terminal. The existing material lights
// the centre of each letter at night while its metal border stays unlit.
const light = Array(4).fill([.75, .14]);

export function letters(w, text, y, maxHeight, { x = w.length/2, out = 1.4, span = w.length*.95, face = 'fac_terminal', plate = true } = {}) {
  const total = [...text].reduce((n, ch) => n+width(ch), 0);
  const scale = Math.min(maxHeight/8, span/(total+6));
  const half = (total/2+2.8)*scale;
  const { part, plane, point, side } = w;
  if (plate) {
    plane('navy', x-half, x+half, y-3*scale, y+12*scale, out);
    plane('lamp', x-half, x+half, y-3*scale, y-2.58*scale, out+.06);
    plane('red', x-half, x+half, y+11.6*scale, y+12*scale, out+.06);
  }
  let cursor = -total/2+1.5;
  function segment(ax, ay, bx, by) {
    const norm = Math.hypot(ax-bx, ay-by), dx = (bx-ax)/norm, dy = (by-ay)/norm;
    // a lit letter is a dark box with a glowing face, both seen from the front only: no name in mirror writing
    for (const [tint, rise, r] of face.startsWith('lamp_') ? [['lamp_box', .02, .92], [face, .12, .8]] : [['ivory', .09, .85], [face, .18, .42]]) {
      const pos = (u, v, end, sign) => point(x + side*scale*(cursor+u+dx*end*r*.74-dy*sign*r),
        y + scale*(v+dy*end*r*.74+dx*sign*r), out+rise);
      part.quad(tint, pos(ax, ay, -1, -1), pos(bx, by, 1, -1), pos(bx, by, 1, 1), pos(ax, ay, -1, 1),
        tint === 'fac_terminal' ? light : undefined);
    }
  }
  for (const ch of text) {
    if (ch !== ' ') {
      const [letter, marks] = accents[ch] || [ch, []];
      for (const path of strokes[letter].split('/')) {
        const coordinates = path.split(' ');
        for (let i = 1; i < coordinates.length; ++i) {
          const a = coordinates[i-1], b = coordinates[i];
          segment(+a[0], +a[1], +b[0], +b[1]);
        }
      }
      for (const mark of marks) segment(...mark);
    }
    cursor += width(ch);
  }
}
