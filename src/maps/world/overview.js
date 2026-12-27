// A fixed north-up orthographic chart for one route. Project real WGS84 parallels and meridians
// about the midpoint, including a short crossing of ±180°. No base image or implied land / water.
import { Vector3 } from 'three';
import { localFrame, longitude, ROUTE_RADIUS_M } from './geo.js';

const RAD = Math.PI / 180;
const spacing = d => [.25, .5, 1, 2, 5, 10, 15, 30].find(v => v >= d) || 30;

export function overview(route) {
  const middle = route.at(route.distanceM / 2), polar = Math.abs(middle.lat) > 89.999999;
  if (polar) middle.lon = 0;   // at a pole choose the Greenwich reference meridian
  const frame = localFrame(middle);
  const half = route.distanceM / (2 * ROUTE_RADIUS_M * RAD), span = Math.min(90, Math.max(1, half * 1.7));
  const south = Math.max(-90, middle.lat - span), north = Math.min(90, middle.lat + span);
  const width = Math.abs(middle.lat) + span >= 90 ? 180 : Math.asin(Math.sin(span * RAD) / Math.cos(middle.lat * RAD)) / RAD;
  const west = middle.lon - width, east = middle.lon + width;
  const latStep = spacing(span / 6), lonStep = spacing(width / 6);
  const arc = [], lines = [], marker = new Vector3(), dir = new Vector3();
  for (let i = 0; i <= 128; i++) arc.push(frame.toLocal(route.at(route.distanceM * i / 128)));
  const extent = Math.max(50000, Math.hypot(arc[0].x, arc[0].z), Math.hypot(arc[128].x, arc[128].z));
  // A small, route-specific graticule, built only when opening the overview. The date line is
  // highlighted wherever it actually passes through this projection.
  for (let lat = Math.ceil(south / latStep) * latStep; lat < north; lat += latStep) {
    const points = [];
    for (let i = 0; i <= 120; i++) points.push(frame.toLocal({ lat, lon: west + 2 * width * i / 120 }));
    lines.push({ points, label: String(Math.abs(lat)).replace('.', ',') + '°' + (lat < 0 ? 'G' : 'K') });
  }
  for (let lon = Math.ceil(west / lonStep) * lonStep; lon < east; lon += lonStep) {
    const points = [];
    for (let i = 0; i <= 48; i++) points.push(frame.toLocal({ lat: south + (north - south) * i / 48, lon }));
    lines.push({ points, date: longitude(lon) === -180 });
  }

  function draw(ctx, flight, radius, jet, from, to) {
    const scale = radius * .76 / extent;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.clip();
    ctx.font = '11px monospace';
    ctx.lineWidth = 1;
    for (const line of lines) {
      ctx.strokeStyle = line.date ? '#ffb663' : '#75c5e541';
      stroke(ctx, line.points, scale);
      const p = line.points[(line.points.length - 1) / 2];
      if (line.label && Math.abs(p.z * scale) < radius - 10) {
        ctx.fillStyle = '#a2bed3';
        ctx.fillText(line.label, 18, p.z * scale - 8);
      }
    }
    ctx.strokeStyle = '#5cf2c8';
    ctx.lineWidth = 2;
    stroke(ctx, arc, scale);
    ctx.restore();
    ctx.strokeStyle = '#91b6d06b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#ffc391';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(polar ? (middle.lat > 0 ? '180°' : '0°') : 'K', 0, -radius - 15);
    endpoint(ctx, arc[0], scale, from);
    endpoint(ctx, arc[128], scale, to);
    frame.toLocal(flight.point, marker);
    const r = Math.hypot(marker.x, marker.z) * scale;
    if (r > radius || marker.y < -ROUTE_RADIUS_M) {
      ctx.fillText('Uçak görünüm dışında', 0, radius + 15);
      return;
    }
    dir.copy(flight.pose.forward).applyMatrix3(flight.frame.axes).applyMatrix3(frame.inverse);
    ctx.save();
    ctx.translate(marker.x * scale, marker.z * scale);
    ctx.rotate(Math.atan2(dir.x, -dir.z));
    ctx.scale(.72, .72);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#041326';
    ctx.stroke(jet);
    ctx.fillStyle = '#fff';
    ctx.fill(jet);
    ctx.restore();
  }
  return { route, frame, arc, lines, draw };
}

function stroke(ctx, points, scale) {
  ctx.beginPath();
  let pen = false;
  for (const p of points) {
    if (p.y < -ROUTE_RADIUS_M) { pen = false; continue; }
    if (pen) ctx.lineTo(p.x * scale, p.z * scale);
    else ctx.moveTo(p.x * scale, p.z * scale);
    pen = true;
  }
  ctx.stroke();
}

function endpoint(ctx, v, scale, label) {
  const x = v.x * scale, y = v.z * scale;
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, 2 * Math.PI);
  ctx.fillStyle = '#ff9c56';
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(label, x, y + (y > 0 ? 20 : -20));
}
