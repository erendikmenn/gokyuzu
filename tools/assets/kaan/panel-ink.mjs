// Printed panels occupy the lower half of the cabin atlas. These are original
// decorative game markings, laid out for readable strokes on a 2K texture.
const path = (d, c = '#c5cccb', w = 3) => `<path fill="none" stroke="${c}" stroke-width="${w}" d="${d}"/>`;
const label = (s, x, y, h = 23, c = '#d8dacd') =>
  `<text x="${x}" y="${y}" fill="${c}" font-family="sans-serif" font-size="${h}">${s}</text>`;
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const screw = (x, y) => `<g transform="translate(${x} ${y})">
  <circle r="9" fill="#0d1215" stroke="#626865" stroke-width="2"/>
  <circle r="6" fill="#6f7276"/><path d="M-3 3L3-3" stroke="#222b31" stroke-width="3"/></g>`;
const box = (x, y, w, h, c, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="${r}"/>`;
const body = '#21282e', edge = '#7c8585', cream = '#cabad0', gold = '#e3b562';
const outline = (w, h) => box(0, 0, w, h, body)
  + path(`M12 12H${w - 12}V${h - 12}H12Z`, edge, 2);
function strip(names, lit, green = false) {
  return box(0, 0, 592, 64, '#101418') + names.map((name, i) => {
    const x = 10 + 145 * i;
    return box(x, 6, 136, 52, '#596169', 4)
      + box(x + 2, 9, 132, 47, i === lit ? green ? '#a8e6a3' : '#eca334' : green ? '#233538' : '#483832', 3)
      + path(`M${x + 8} 11h118`, '#b9aca0', 2)
      + label(name, x + 68, 42, 26, i === lit ? '#19252c' : green ? '#517a63' : '#947859');
  }).join('');
}
function column(a, b, c, d, left) {
  return outline(266, 586)
    + path('M26 63H240M26 217H240M26 434H240', '#97a4a2', 3)
    + path('M21 21h28M21 24v28M245 21h-28M245 24v28', cream, 3)
    + label(a, 133, 50, 30, left ? gold : '#bbd7cb')
    + label(b, 133, 253, 26)
    + label(c, 66, 475, 25)
    + label(d, 196, 475, 23)
    + path('M133 470V562M16 189H37M231 189H250M36 196L21 195V117', '#9ca4a2')
    + label('−', 41, 401, 35) + label('+', 223, 401, 34)
    + times(19, i => `<g transform="rotate(${(i - 9) * 13} 133 349)">${path('M133 268v' + (i % 3 ? 9 : 17), '#cbd1c4', i % 3 ? 2 : 4)}</g>`)
    + [26, 240].map(x => screw(x, 559)).join('');
}
function instruction(labelA, labelB, left) {
  return outline(470, 196)
    + screw(27, 29) + screw(443, 168)
    + path('M28 69H440M286 82V170M28 145H269M306 145H415', '#616c72', 3)
    + box(64, 21, 342, 36, left ? '#b38231' : '#728987', 4)
    + label(labelA, 235, 49, 26, '#0f171e')
    + label(labelB, 151, 117, 31)
    + label(left ? 'SOL  /  01' : 'SAĞ  /  02', 357, 117, 23, '#bbc3bf')
    + times(17, i => box(44 + i * 13, 155, i % 2 ? 7 : 4, 14, '#d0d1c6'))
    + box(304, 155, 90, 10, '#65736d');
}
function vents() {
  return box(0, 0, 582, 151, '#161d25')
    + times(4, j => times(55, i => `<circle r="3.4" fill="#050910" cx="${12 + i * 10.2}" cy="${14 + j * 12}"/>`))
    + path('M16 61H566M16 131H566', '#535f68', 3)
    + label('G Ö K Y Ü Z Ü', 299, 111, 28, '#9ea7aa')
    + path('M34 89h89M34 101h89M457 89h89M457 101h89', '#9ba7a6', 3);
}
function shutter() {
  return box(0, 0, 476, 252, '#151c24')
    + times(12, i => box(20, 15 + 18.6 * i, 433, 7, '#070a0d'))
    + times(12, i => box(20, 21 + 18.6 * i, 433, 2, '#3a4651'))
    + path('M14 9H462V243H14Z', '#0b1015', 6);
}
function identification() {
  return outline(572, 177)
    + path('M24 50H548M202 48V162M427 48V162', '#727d81', 3)
    + label('GÖKYÜZÜ    /    ANKARA', 286, 40, 24, '#b4c3c4')
    + label('KAAN', 110, 130, 52, '#d9dfd7') + label('TR • 01', 311, 96, 29)
    + times(14, i => box(222 + i * 13, 112, i % 2 ? 7 : 3, 31, '#aebcc2'))
    + label('2024', 492, 122, 32, gold);
}
function leather() {
  return box(0, 0, 933, 165, '#1c2533')
    + path('M6 8H927M6 157H927', '#0b1218', 8)
    + times(67, i => path(`M${13 + i * 13.6} 16h8M${13 + i * 13.6} 147h8`, '#4a5662', 3))
    + times(6, i => path(`M${88 + i * 147} 18l-18 47 5 34 8 10-10 33`, '#28313d', 4));
}
function breakers() {
  return outline(934, 252)
    + path('M33 72H901M33 179H901M259 79V176M594 79V176', '#7d848b', 3)
    + ['KABİN', 'KAYIT', 'UÇUŞ', 'IŞIK', 'PANEL', 'HARİTA', 'YEDEK', 'GÜÇ'].map((s, i) => {
      const x = 85 + i * 109;
      return label(s, x, 51, 22) + label(String(i + 1).padStart(2, '0'), x, 221, 26, '#a9b3b4')
        + path(`M${x} 77v14M${x} 159v14`, '#a7b7b8', 4);
    }).join('');
}
function caution() {
  return box(0, 0, 470, 110, '#181d20') + box(15, 12, 438, 86, '#ab3334', 6)
    + path('M25 20H443V90H25Z', '#d4beae', 2)
    + label('K O L T U K', 235, 73, 41, '#e5e0bb');
}

const chart = {
  leftFace: [0, 1030, 266, 586, column('KABİN', 'SES', 'AÇ', 'KAPA', true)],
  rightFace: [271, 1030, 266, 586, column('EKRAN', 'IŞIK', 'GÜN', 'GECE', false)],
  leftLamp: [0, 1626, 592, 64, strip(['TAXI', 'AYAR', 'NAV', 'KAYIT'], 2)],
  rightLamp: [0, 1696, 592, 64, strip(['FLAP', 'IŞIK', 'GÜÇ', 'YEDEK'], 2, true)],
  leftLabel: [548, 1030, 470, 196, instruction('KABİN  •  SOL', 'AYDINLATMA', true)],
  rightLabel: [548, 1234, 470, 196, instruction('KABİN  •  SAĞ', 'HAVALANDIRMA', false)],
  stencil: [0, 1774, 572, 177, identification()],
  frontGrille: [605, 1630, 582, 151, vents()],
  shutter: [1010, 1787, 476, 252, shutter()],
  weave: [1060, 1030, 933, 165, leather()],
  breakers: [1060, 1215, 934, 252, breakers()],
  caution: [548, 1450, 470, 110, caution()],
};
export function panelGraphics() {
  return Object.values(chart).map(([x, y, , , svg]) => `<g transform="translate(${x} ${y})">${svg}</g>`).join('');
}
export const panelUV = Object.fromEntries(Object.entries(chart).map(([key, box]) => [key, box.slice(0, 4)]));
