// How a simple pilot flies each commemorative and holiday flight (src/missions/tr/remember.js): used in Node by
// tests/missions-tr-anma.test.mjs and in the browser for pictures. No imports of its own, so that both can load it.
//
//   createPilots({ pathPilot, landPilot, liftOff, from, end, onFinal, heading, clamp, KT, heartLine })[id](mission, hands)
//     → (flight, input, runtime, t) => {}      hands: {} good, { lag, weave, drift, land: {…} } a beginner
const up = (p, y) => ({ x: p.x, z: p.z, y });

export function createPilots({ pathPilot, landPilot, liftOff, from, end, onFinal, heading, clamp, KT, heartLine }) {
  /** Along points, then rocking the wings while the greeting asks for it. */
  const greeter = (steer) => { let side = 1; return (f, inp, rt, t) => {
    steer(f, inp);
    const o = rt.objective;
    if (!(o && o.def.type === 'rock' && o.was)) return;
    if (f.roll * side > 18) side = -side;      // (to the other side once this wing is down: a heavy aircraft takes its time)
    inp.roll = 0.8 * side;
  }; };
  /** A helicopter's hands: heading, height and speed (kt over the ground, as the route asks for it; a beginner is 8 kt too fast). */
  const heliAlong = (P, { kt, lag = 0, weave = 0 }) => {
    let pitch = 0, roll = 0, time = 0, k = 1, trim = -3;
    return (f, inp, rt) => {
      time += 1 / 60;
      const { x, z } = f.position;
      while (k < P.length - 1 && Math.hypot(P[k].x - x, P[k].z - z) < 500) k++;
      const b = P[k], want = heading({ x, z }, b) + (weave ? 6 * Math.sin(time / 5) : 0), turn = ((want - f.heading) % 360 + 540) % 360 - 180, g = lag ? 1 - Math.exp(-1 / 60 / lag) : 1;
      const slow = kt + (lag ? 8 : 0) - Math.hypot(f.velocity.x, f.velocity.z) / KT; trim = clamp(trim - slow * 0.03 / 60, -8, 4);
      const wantPitch = clamp(trim - slow * 0.35, -14, 8), bank = clamp(turn * 1.2, -18, 18);
      pitch += (clamp((wantPitch - f.pitch) * 0.06 - f.angularVelocity.x * 0.5, -0.6, 0.6) - pitch) * g; roll += (clamp((bank - f.roll) * 0.03, -0.5, 0.5) - roll) * g;
      inp.pitch = pitch; inp.roll = roll; inp.yaw = 0;
      // (past the place he pulls up and climbs away with 6 m/s, as people do)
      const lift = rt?.objective?.def.type === 'depart' ? (6 - f.verticalSpeed) * 0.05 : (b.y - f.altitude) * 0.02 - f.verticalSpeed * 0.08;
      inp.throttle = clamp(inp.throttle + lift / 60, 0.2, 1);
    };
  };
  /** Straight onto a runway end from a start on final. */
  const lander = (e) => (m, hands) => landPilot(end(e), hands.land || {});
  /** A greeting on the way, then a landing. */
  const visitor = (e, dist) => (m, hands) => {
    const o = m.objectives[0], F = onFinal(e, dist), E = end(e), land = landPilot(E, hands.land || {});
    const steer = greeter(pathPilot([up(m.start, m.start.alt), up(from(o, m.start.hdg, 900), m.start.alt), ...m.route.slice(1).map((q) => up(q, q.alt)), up(E, E.elevation + 60)], { kt: 260, ...hands, maxBank: 45 }));
    let final = false;
    return (f, inp, rt, t) => {
      final ||= rt.objective?.def.type === 'land' && Math.hypot(f.position.x - F.x, f.position.z - F.z) < 1500;
      (final ? land : steer)(f, inp, rt, t);
    };
  };
  return {
    'tr-sehitler-abidesi': (m, hands) => { const o = m.objectives[0]; return pathPilot([up(m.start, 200), up(o, 200), up(from(o, o.hdg, 1500), 260), up(from(o, o.hdg, 9000), 1900)], { kt: 280, ...hands, weave: (hands.weave || 0) / 2, up: 45 }); },   // (he sways 60 m, not 150: the line is 170 m wide to each side)
    'tr-bogaza-kalp': (m, hands) => {
      const H = heartLine(), d = m.objectives[0], at = (p) => up(from(from(d, d.hdg, p.y), d.hdg + 90, p.x), d.y);
      return pathPilot([up(m.start, d.y), ...H.pts.filter((p, i) => i % 8 === 0).map(at), up(from(from(d, d.hdg + 180, H.h / 2), d.hdg + 225, 6000), d.y)], { kt: m.params.kt, look: 420, maxBank: hands.lag ? 58 : 72, ...hands, drift: (hands.drift || 0) * 0.6 });
    },
    'tr-conkbayiri': (m, hands) => { const o = m.objectives[0], alt = m.params.alt; return heliAlong([up(m.start, alt), up(o, alt), up(from(o, o.hdg, 8000), alt)], { kt: m.routeKt, ...hands }); },
    'tr-anitkabir': (m, hands) => { const o = m.objectives[0]; return pathPilot([up(m.start, 1240), ...o.guide.map((g) => up(g, 1240)), up(o, 1240), up(from(o, o.hdg, 1500), 1300), up(from(o, o.hdg, 9000), 2600)], { kt: 280, ...hands, weave: (hands.weave || 0) / 2, up: 45 }); },   // (he sways 60 m, not 150: the line is 170 m wide to each side)
    'tr-10-kasim': (m, hands) => {
      const o = m.objectives[0], steer = pathPilot([up(m.start, 1300), up(o, 1270), up(from(o, o.hdg, 20000), 1400)], { kt: 270, ...hands });
      return (f, inp, rt, t) => {
        steer(f, inp);
        if (hands.lag || t > o.due - 3) return;   // (a beginner leaves the lever alone)
        const want = Math.hypot(f.position.x - o.x, f.position.z - o.z) / Math.max(3, o.due - t); inp.throttle = clamp(0.5 + (want - f.groundSpeed) * 0.05, 0, 0.89);
      };
    },
    'tr-eksik-adam': (m, hands) => (f, inp, rt, t) => {
      if (rt.objective?.def.type === 'place') { inp.pitch = hands.lag ? 0.5 * Math.sin(t * 0.7) : 0; inp.roll = hands.lag ? 0.6 * Math.sin(t * 0.5) : 0; inp.throttle = f.throttle; return; }
      inp.pitch = f.pitch < (hands.lag ? 62 : 78) ? 0.7 : clamp((70 - f.pitch) * 0.05, -0.3, 0.3); inp.roll = 0; inp.throttle = 1;
    },
    'tr-1914-yesilkoy': (m, hands) => {
      const st = {}, G = m.objectives[1].gates; let steer = null;
      return (f, inp) => {
        if (!liftOff(f, inp, st)) return;
        steer ||= pathPilot([{ x: f.position.x, z: f.position.z, y: f.altitude + 40 }, up(m.route[0], 500), ...G, up(from(G[2], 125, 6000), G[2].y)], { kt: 300, ...hands });
        steer(f, inp);
      };
    },
    'tr-1914-eskisehir': lander('LTBI 08'),
    'tr-1914-afyon': (m, hands) => { const G = [...m.objectives[0].gates, ...m.objectives[1].gates]; return pathPilot([up(m.start, 1480), ...G, up(from(G[3], 105, 6000), 1850)], { kt: 340, ...hands }); },
    'tr-1914-toros': (m, hands) => { const G = m.objectives[1].gates; return pathPilot([up(m.start, 2500), up(m.route[0], 3560), ...G, up(from(G[1], m.start.hdg, 9000), 3300)], { kt: 320, ...hands, up: 40 }); },
    'tr-1914-adana': lander('LTAF 05'),
    'tr-zafer-yolu': (m, hands) => { const G = m.objectives[0].gates, Z = m.objectives[1]; return greeter(pathPilot([up(m.start, 2070), ...G, up(Z, 1430), up(from(Z, 324, 9000), 1500)], { kt: 350, ...hands, look: 1400, up: 40, down: 40 })); },
    'tr-9-eylul': visitor('LTBL 35', 6500),
    'tr-19-mayis': visitor('LTFH 13', 8000),
    'tr-sarikamis': (m, hands) => { const o = m.objectives[0]; return heliAlong([up(m.start, 3260), up(o, 3260), up(from(o, o.hdg, 8000), 3260)], { kt: m.routeKt, ...hands }); },
  };
}
