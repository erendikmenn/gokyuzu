// Heading-up orthographic chart. All marks have fixed ECEF coordinates; projecting through the same
// frame as the aircraft keeps even a runway or a trail sample continuous when the origin changes.
import { Vector3 } from 'three';
import { cellPoint } from './cells.js';
import { toEcef } from './geo.js';
import { overview } from './overview.js';

const N = 8, TAU = Math.PI * 2, RAD = Math.PI / 180;
const BEARINGS = ['K', '030', '060', 'D', '120', '150', 'G', '210', '240', 'B', '300', '330'];
const JET = 'M0 -24 Q3 -23 3 -13 L3 -6 L22 5 L22 9 L3 5 L2 14 L8 18 L8 21 L0 19 L-8 21 L-8 18 L-2 14 L-3 5 L-22 9 L-22 5 L-3 -6 L-3 -13 Q-3 -23 0 -24Z';

export function chartCell(id, airports) {
  const grid = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) grid.push(toEcef(cellPoint(id, i / N, j / N)));
  const fields = airports.map(a => ({
    id: a.id, center: toEcef(a),
    strips: a.runways.map(r => ({ a: toEcef(r.a), b: toEcef(r.b), width: r.widthM })),
  }));
  return { grid, fields };
}

export function createChart(canvas) {
  const ctx = canvas.getContext('2d'), jet = new Path2D(JET);
  const right = new Vector3(), tmp = new Vector3(), marker = new Vector3(), point = {};
  const trail = Array.from({ length: 256 }, () => new Vector3());
  let count = 0, head = 0, flight, x, y, radius, scale, closeRange, width, height, dpr, windowCells, plan;
  const nearby = [];
  const dashed = [5, 6], solid = [];

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    radius = Math.max(70, Math.min(width / 2 - 32, height / 2 - (width < 610 ? 87 : 99)));
  }
  function project(v) {
    tmp.copy(v).sub(flight.frame.origin).applyMatrix3(flight.frame.inverse).sub(flight.pose.position);
    x = tmp.dot(right) * scale;
    y = -tmp.dot(flight.pose.forward) * scale;
  }
  function line(v, first) {
    project(v);
    if (first) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  function grid(cell) {
    for (let i = 0; i <= N; i++) {
      ctx.beginPath();
      for (let j = 0; j <= N; j++) line(cell.grid[i * (N + 1) + j], j === 0);
      for (let j = 0; j <= N; j++) line(cell.grid[j * (N + 1) + i], j === 0);
      ctx.strokeStyle = i === 0 || i === N ? '#5ab9d77a' : '#72b6cc30';
      ctx.stroke();
    }
  }
  function field(a) {
    project(a.center);
    const cx = x, cy = y, detail = a.strips.length && closeRange;
    if (Math.abs(cx) > width / 2 + 80 || Math.abs(cy) > height / 2 + 80) return;
    ctx.strokeStyle = '#9bdfff';
    ctx.lineWidth = 1.5;
    if (detail) {
      for (const r of a.strips) {
        ctx.lineWidth = Math.max(width < 610 ? 3 : 2, r.width * scale);
        ctx.beginPath();
        line(r.a, true);
        line(r.b, false);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, TAU);
      ctx.stroke();
    }
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = '#bce9ff';
    ctx.fillText(a.id, cx + 29, cy + (detail ? 22 : 0));
  }
  function record() {
    toEcef(flight.point, marker);
    if (!count || marker.distanceToSquared(trail[(head + trail.length - 1) % trail.length]) > 150 ** 2) {
      trail[head].copy(marker);
      head = (head + 1) % trail.length;
      count = Math.min(count + 1, trail.length);
    }
  }
  function track() {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 1; i <= count; i++) line(trail[(head + trail.length - i) % trail.length], false);
    ctx.strokeStyle = '#ff9b51';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (flight.arrived) return;
    const route = flight.route;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    if (flight.guided) {
      const length = Math.min(flight.remainingM, radius / scale);
      for (let i = 1; i <= 12; i++) {
        route.at(route.distanceM - flight.remainingM + length * i / 12, point);
        line(toEcef(point, marker), false);
      }
    } else {
      // Bearing pointer to the destination while the pilot steers.
      project(toEcef(route.at(route.distanceM, point), marker));
      const a = Math.atan2(y, x), r = Math.min(radius, flight.remainingM * scale);
      x = Math.cos(a) * r;
      y = Math.sin(a) * r;
      ctx.lineTo(x, y);
      ctx.setLineDash(dashed);
    }
    ctx.strokeStyle = '#5cf2c8';
    ctx.stroke();
    ctx.setLineDash(solid);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, TAU);
    ctx.fillStyle = '#5cf2c8';
    ctx.fill();
  }
  function compass() {
    ctx.font = 'bold 12px monospace';
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#acc8e267';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.setLineDash(dashed);
    ctx.arc(0, 0, radius / 2, 0, TAU);
    ctx.stroke();
    ctx.setLineDash(solid);
    const pole = Math.abs(flight.point.lat) > 89.999999;
    for (let i = 0; !pole && i < 72; i++) {
      const a = (i * 5 - flight.point.headingDeg) * RAD, dx = Math.sin(a), dy = -Math.cos(a);
      const tick = radius - (i % 6 === 0 ? 10 : 4);
      ctx.beginPath();
      ctx.moveTo(dx * tick, dy * tick);
      ctx.lineTo(dx * radius, dy * radius);
      ctx.stroke();
      if (!(i % 6)) {
        ctx.fillStyle = i === 0 ? '#ffad62' : '#cee2f4';
        ctx.fillText(BEARINGS[i / 6], dx * (radius + 16), dy * (radius + 16));
      }
    }
    ctx.strokeStyle = '#031421';
    ctx.lineWidth = 3;
    ctx.stroke(jet);
    ctx.fillStyle = '#f4fbff';
    ctx.fill(jet);
  }
  function draw(f, cells, rangeM, from, to) {
    flight = f;
    scale = radius / rangeM;
    // Keep the 10 km catalogue view legible on short screens, even at the minimum chart radius.
    closeRange = rangeM <= 10000 || scale > .009;
    right.crossVectors(f.pose.forward, f.pose.up).normalize();
    ctx.setTransform(dpr, 0, 0, dpr, dpr * width / 2, dpr * height / 2);
    ctx.clearRect(-width / 2, -height / 2, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    record();
    if (windowCells !== cells) { windowCells = cells; nearby.length = 0; for (const cell of cells.values()) nearby.push(cell); }
    if (from) {
      if (plan?.route !== flight.route) plan = overview(flight.route);
      plan.draw(ctx, flight, radius, jet, from, to);
      return;
    }
    // After a long seek, never project a previous window through the far side of the Earth.
    for (const cell of nearby) {
      if (cell.grid[0].distanceToSquared(f.frame.origin) < 500000 ** 2) grid(cell);
    }
    for (const cell of nearby) for (const a of cell.fields) {
      if (a.center.distanceToSquared(f.frame.origin) < 500000 ** 2) field(a);
    }
    track();
    compass();
  }
  return { resize, draw, clearTrail() { count = head = 0; } };
}
