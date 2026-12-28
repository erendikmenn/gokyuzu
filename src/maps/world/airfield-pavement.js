import { leadLines } from './airfield-ground.js';
import { paintMap, randomFor } from './airfield-material.js';

function courses(c, strip) {
  const { width, length, field, origin } = strip;
  const record = field?.runways?.find(r => r.a === origin) ??
    field?.runways?.find(r => r.aIdent === strip.ends[0].ident && r.bIdent === strip.ends[1].ident);
  const concrete = /^CON/i.test(record?.surface);
  const random = randomFor(strip, 'paving');
  const half = width / 2;
  c.fillStyle = concrete ? '#918d85' : '#535659';
  c.fillRect(-half, -length, width, length);

  // Different pours, sealed joints and occasional darker replacement slabs.
  const lanes = Math.ceil(half / (concrete ? 6 : 4)), pitch = half / lanes;
  for (let k = -lanes; k < lanes; k++) {
    const x = k * pitch;
    for (let d = 0; d < length;) {
      const span = concrete ? (field?.streamed ? 45 : 7.5) : 65 + random() * 255;
      c.fillStyle = random() < .48 ? '#242327' : '#fff2d9';
      c.globalAlpha = random() * (concrete ? .14 : .075);
      if (random() < .018) { c.fillStyle = '#242326'; c.globalAlpha = .22; }
      c.fillRect(x, -d - span, pitch, span);
      c.globalAlpha = 1;
      c.fillStyle = concrete ? '#1e1c1a88' : '#22212665';
      c.fillRect(x, -d, pitch, -.19);
      d += span;
    }
    c.fillStyle = '#19192048';
    c.fillRect(x, -length, .095, length);
    c.fillStyle = '#f4ead91c';
    c.fillRect(x + .1, -length, .07, length);
  }
  // Laid in the direction of travel. Break up the paving without a repeating tile.
  for (let i = 0; i < (field?.streamed ? 240 : 1700); i++) {
    c.fillStyle = i % 3 ? '#191b200b' : '#efe9d20a';
    c.fillRect(width * (random() - .5), -random() * length, .04 + random() * .53, random() * 210);
  }
}

function rubber(c, strip, random) {
  const traffic = strip.field?.type === 'small_airport' ? .54 : 1;
  const scale = Math.min(1, strip.length / 1800, strip.width / 35);
  c.save();
  c.scale(scale, scale);
  // Twin main bogies with the same drift and track on each side. Layer the
  // faint, long roll-out over a much shorter pair of dark spin-up prints.
  for (let i = 0; i < (strip.field?.streamed ? 52 : 235); i++) {
    const d = 90 + (random() + random() + random()) * 160;
    const drift = (random() + random() - 1) * 4, track = 2.6 + random() * 2.8;
    const run = 48 + random() * 330;
    c.save();
    c.translate(drift, -d);
    c.rotate((random() - .5) * .016);
    c.fillStyle = '#17181b';
    for (const side of [-1, 1]) {
      for (const off of [-.42, .42]) {
        const x = side * track + off;
        c.globalAlpha = .047 * traffic;
        c.fillRect(x, -run, .32, run);
        c.globalAlpha = (.09 + random() * .18) * traffic;
        const bite = 3 + random() * 26;
        c.fillRect(x, -bite, .29, bite);
        c.globalAlpha *= .45;
        c.fillRect(x + .04, -bite * 2, .21, bite);
      }
    }
    c.restore();
  }
  c.restore();
}

export function pavement(strip, plan) {
  const { width, length, ends } = strip;
  const random = randomFor(strip, 'touchdown');
  // Keep centre lines, numbers, thresholds and lead-ins. Only streamed
  // cross-traffic fields use a smaller paint target and fewer tyre marks.
  const w = strip.field?.streamed ? 128 : plan.mapped ? 256 : 512;
  const h = strip.field?.streamed ? (length < 1800 ? 1024 : 2048) : plan.mapped && length < 2450 ? 2048 : 4096;
  return paintMap(w, h, c => {
    c.translate(w / 2, h);
    c.scale(w / width, h / length);
    courses(c, strip);
    leadLines(c, plan);
    const white = '#e8e6da';
    c.fillStyle = white;
    for (const sign of [-1, 1]) c.fillRect(sign * (width / 2 - 1) - .45, -length, .9, length);
    for (let d = 110; d <= length - 140; d += 60) c.fillRect(-.45, -d - 30, .9, 30);

    for (const [i, end] of ends.entries()) {
      c.save();
      if (i) { c.translate(0, -length); c.rotate(Math.PI); }
      c.fillStyle = white;
      c.fillRect(-width / 2, -2, width, 2);
      const n = width >= 55 ? 8 : width >= 40 ? 6 : width >= 27 ? 4 : 3;
      const step = Math.min(3.6, (width / 2 - 2) / (n + .5));
      const scale = Math.min(1, (width - 4) / 32);
      for (const side of [-1, 1]) {
        for (let k = 0; k < n; k++) c.fillRect((side * (1 + k) - .25) * step, -36, step / 2, 30);
        c.fillRect((side * 12 - 3) * scale, -323, 6 * scale, 46);
        for (const d of [150, 450, 600, 750, 900]) {
          if (d + 75 >= length / 2) break;
          const count = d === 150 ? 3 : d < 750 ? 2 : 1;
          for (let j = 0; j < count; j++) {
            c.fillRect((side * (10 + j * 2.4) - .8) * scale, -d - 12, 1.6 * scale, 24);
          }
        }
      }
      c.save();
      c.scale(1, 3.1);
      c.textAlign = 'center';
      c.font = 'bold 10px Arial, sans-serif';
      c.fillText(end.ident, 0, -22, Math.min(24, width * .68));
      c.restore();
      rubber(c, strip, random);
      c.restore();
    }
  });
}
