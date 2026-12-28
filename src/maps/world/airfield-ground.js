import { localFrame } from './geo.js';
import { paintMap, randomFor } from './airfield-material.js';

// Decorative only. Positive X is the apron side, positive Y is station in
// metres. The same paths cross both canvases without coplanar decal meshes.
export function layoutFor(strip) {
  const { length, width, margin, field } = strip;
  // In the game, mapped aeroways belong to the whole airport. Do not
  // invent a parallel taxiway and a row of stands on every runway.
  if (strip.mapped) return { mapped: true, side: 1, edge: width / 2, start: 0, end: 0, length };
  const random = randomFor(strip, 'layout');
  const small = field?.type === 'small_airport' || width < 32 || length < 1800;
  const large = !small && (field?.type === 'large_airport' || length > 3200);
  // At a perimeter runway, favour the airport interior over e.g. a coast.
  // Centreline or missing reference points give no preference.
  let side = random() > .5 ? 1 : -1;
  if (strip.origin && Number.isFinite(field?.lat) && Number.isFinite(field?.lon)) {
    const { x, z } = localFrame(strip.origin).toLocal(field);
    const offset = x * Math.cos(strip.heading) + z * Math.sin(strip.heading);
    if (Math.abs(offset) > margin) side = Math.sign(offset);
  }
  const edge = width / 2, taxi = edge + margin * (small ? .42 : .51);
  const span = small ? 15 : width >= 55 ? 23 : 20;
  const stands = small ? 3 : large ? 8 : 5, spacing = small ? 29 : 44;
  const centre = length * (.44 + random() * .12);
  const start = centre - stands * spacing / 2, end = centre + stands * spacing / 2;
  const links = [{ at: 38, dir: 1 }, { at: length - 38, dir: -1 }];
  if (length >= 900) links.push({ at: centre, dir: 1, both: true });
  if (!small) {
    const station = length * (.22 + random() * .08);
    links.push({ at: station, dir: -1, rapid: true }, { at: length - station, dir: 1, rapid: true });
    if (large && length > 3000) {
      links.push({ at: length * .39, dir: 1, rapid: true }, { at: length * .61, dir: -1, rapid: true });
    }
  }
  return { length, side, edge, taxi, span, links, stands, spacing, start, end, outer: edge + margin * .92 };
}

function taxiPaths(c, plan, width, color) {
  const { links, taxi } = plan;
  c.beginPath();
  c.moveTo(taxi, links[0].at + 23);
  c.lineTo(taxi, links[1].at - 23);
  for (const { at, dir, rapid, both } of links) {
    if (rapid) {
      c.moveTo(0, at - dir * 92);
      c.bezierCurveTo(0, at - dir * 29, taxi, at + dir * 29, taxi, at + dir * 92);
    } else {
      for (const sign of both ? [-1, 1] : [dir]) {
        c.moveTo(0, at + sign * 23);
        c.quadraticCurveTo(0, at, 23, at);
        c.lineTo(taxi - 23, at);
        c.quadraticCurveTo(taxi, at, taxi, at + sign * 23);
      }
    }
  }
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

const yellow = '#f4bd3c';
export function leadLines(c, plan) {
  if (plan.mapped) return;
  c.save();
  c.scale(plan.side, -1);
  taxiPaths(c, plan, 1.06, '#29292a9e');
  taxiPaths(c, plan, .42, yellow);
  c.restore();
}

function apron(c, plan, random) {
  const { taxi, span, stands, spacing, start, end, outer } = plan;
  const inner = taxi + span * .43;
  c.fillStyle = '#706e66';
  c.fillRect(inner, start, outer - inner, end - start);
  for (let y = start; y < end; y += spacing / 6) {
    for (let x = inner; x < outer; x += 6) {
      c.fillStyle = ['#98978f', '#a49f92', '#9b9a91', '#a59f94'][Math.floor(random() * 4)];
      c.fillRect(x, y, Math.min(5.88, outer - x), spacing / 6 - .24);
    }
  }
  // Stand envelopes, lead-in arcs, stop bars, oil and the service lane.
  c.fillStyle = '#595857';
  c.fillRect(outer - 6, start, 6, end - start);
  for (let y = start; y < end; y += 7) {
    c.fillStyle = '#dfdbca';
    c.fillRect(outer - 3, y, .36, 3);
  }
  for (let i = 0; i < stands; i++) {
    const y = start + spacing * (i + .5);
    c.fillStyle = '#c44b3d';
    c.fillRect(inner, y - spacing / 2, outer - inner - 7, .85);
    c.fillRect(outer - 7, y - spacing / 2, .52, spacing);
    for (let j = 0; j < 40; j++) {
      c.fillStyle = '#28272820';
      c.fillRect(outer - 21 + random() * 8, y - 4 + random() * 7, random() * 3, random() * 3);
    }
    c.beginPath();
    c.moveTo(taxi, y - 18);
    c.quadraticCurveTo(taxi, y, taxi + 16, y);
    c.lineTo(outer - 9, y);
    c.strokeStyle = '#373534';
    c.lineWidth = 1.45;
    c.stroke();
    c.strokeStyle = yellow;
    c.lineWidth = .68;
    c.stroke();
    c.fillStyle = yellow;
    for (const offset of [10, 12, 14]) c.fillRect(outer - offset, y - 1.7, .45, 3.4);
  }
}

function blastPads(c, strip) {
  const half = strip.width / 2;
  for (const end of [0, strip.length]) {
    c.save();
    c.translate(0, end);
    c.scale(1, end ? 1 : -1);
    c.fillStyle = '#686963';
    c.fillRect(-half, 0, strip.width, 63);
    c.fillStyle = '#48494a';
    c.fillRect(-half + 1, 0, strip.width - 2, 61);
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      c.moveTo(2 - half, i * 15 + 14);
      c.lineTo(0, i * 15 + 2);
      c.lineTo(half - 2, i * 15 + 14);
    }
    c.strokeStyle = '#dfaa3f';
    c.lineWidth = 1.18;
    c.stroke();
    c.restore();
  }
}

export function groundMap(strip, plan) {
  const { width, length, extension, margin } = strip;
  const { side, edge, span, links } = plan;
  const across = width + 2 * margin, along = length + 2 * extension;
  const random = randomFor(strip, 'verge');
  const w = strip.field?.streamed ? 128 : plan.mapped ? 192 : 768;
  const h = strip.field?.streamed ? 1024 : plan.mapped ? 2048 : 4096;
  return paintMap(w, h, c => {
    c.translate(w / 2, h * (length + extension) / along);
    c.scale(w / across, h / along);
    c.save();
    c.scale(side, -1);
    c.fillStyle = ['#787950', '#88805b', '#71794e', '#928764'][Math.floor(random() * 4)];
    c.fillRect(-across / 2, -extension, across, along);
    for (let x = -across / 2; x < across / 2; x += 4.3) {
      c.fillStyle = random() < .5 ? '#30392116' : '#ffeeb60c';
      c.fillRect(x, -extension, 4.3, along);
    }
    for (let i = 0; i < (strip.field?.streamed ? 180 : 1200); i++) {
      c.fillStyle = i % 2 ? '#d8b67515' : '#423e2811';
      c.fillRect(across * (random() - .5), random() * along - extension, random() * 3, random() * 60);
    }
    for (const sign of [-1, 1]) {
      c.fillStyle = '#a2936b';
      c.fillRect(sign * edge, -8, sign * 9, length + 16);
      c.fillStyle = '#484948';
      c.fillRect(sign * edge, 0, sign * 6, length);
      c.fillStyle = '#2425258a';
      c.fillRect(sign * (edge + .5), 0, sign * .28, length);
      for (let y = 0; y < length; y += 12) c.fillRect(sign * edge, y, sign * 6, .28);
    }
    // Graded approach-light pads and the narrow maintenance tracks beside them.
    for (const dir of [1, -1]) {
      c.save();
      c.translate(0, dir === 1 ? 0 : length);
      c.scale(1, -dir);
      for (const x of [-5.5, -3.9]) {
        c.fillStyle = '#604f384e';
        c.fillRect(x, 63, .73, extension - 63);
      }
      for (let y = 90; y <= Math.min(extension, 270); y += 30) {
        const half = y === 150 ? 11.5 : 3.2;
        c.fillStyle = '#4c473da3';
        c.fillRect(-half, y - 1.6, 2 * half, 3.2);
        c.fillStyle = '#a8a194';
        c.fillRect(-half + .2, y - 1.3, 2 * half - .4, 2.45);
        c.fillStyle = '#403f39';
        for (let x = y === 150 ? -5 : -1; x <= (y === 150 ? 5 : 1); x++) {
          c.fillRect(2.1 * x - .36, y - .55, .72, 1.1);
        }
      }
      c.restore();
    }
    blastPads(c, strip);
    if (plan.mapped) { c.restore(); return; }
    taxiPaths(c, plan, span + 6, '#8b8267');
    taxiPaths(c, plan, span + 3, '#474749');
    taxiPaths(c, plan, span, '#c9a34b');
    taxiPaths(c, plan, span - .9, '#636463');
    taxiPaths(c, plan, span * .54, '#595a59');
    apron(c, plan, random);
    for (const { at, rapid } of links) {
      if (rapid) continue;
      const x = edge + 17;
      c.fillStyle = '#30302e';
      c.fillRect(x - 2, at - span / 2, 4, span);
      c.fillStyle = yellow;
      for (const offset of [0, 1]) {
        c.fillRect(x + offset, at - span / 2, .45, span);
        for (let y = at - span / 2; y < at + span / 2; y += 3) c.fillRect(x - 2 + offset, y, .45, 1.6);
      }
    }
    c.restore();
    leadLines(c, plan);
  });
}
