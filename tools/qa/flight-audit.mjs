// Flight-physics audit (docs/flight/fizik-denetimi.md): headless scenarios that measure what tests/fixedwing.test.mjs
// and tests/helicopter.test.mjs do not: service ceiling (specific excess power), level turns (rate / radius vs
// g·tanφ/V), fighter sustained turn, energy bookkeeping in a power-off glide, braking, ground effect, sideslip,
// inverted flight, weight effects, fighter fuel flow. Prints a table and writes JSON (argv[2], optional).
//   node tools/qa/flight-audit.mjs [out.json]
// Respects GK_FDM=wasm through tests/fdm.mjs (same scenarios over the Rust core).
import { writeFileSync } from 'node:fs';
import { createFixedWingModel } from '../../tests/fdm.mjs';
import { isa, tasFromCas, casFromTas } from '../../src/flight/fixedwing-atmosphere.js';

const KT = 0.514444, FT = 0.3048, FPM = FT / 60, DEG = 180 / Math.PI, RAD = Math.PI / 180, G = 9.80665;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const IDS = ['a320neo', 'b737', 'f16', 'f22', 'nf5', 'f4', 'kaan', 'f35'];
const SPECS = {};
for (const id of IDS) SPECS[id] = (await import(`../../src/aircraft/${id}/spec.js`)).default;
const ELEV = 4;
const world = {
  runways: { airports: [] }, getGroundHeight: () => ELEV, isWater: () => false,
  isOnRunway: (x, z) => Math.abs(x) < 60 && z < 50 && z > -8000, getObstacleHeight: () => -Infinity, hitTest: () => null,
};
const input = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...o });
function fly(f, inp, secs, pilot = null, dt = 1 / 60) {
  const n = Math.round(secs / dt); let t = 0;
  f.step(0, inp, world);
  for (let i = 0; i < n; i++) { if (pilot && pilot(t, f, inp) === false) break; f.step(dt, inp, world); t += dt; if (f.crashed) break; }
  return t;
}
const rows = [];
function row(id, name, sim, ref, src, devPct = null) { rows.push({ id, name, sim, ref, src, dev: devPct }); }
const pct = (a, b) => ((a - b) / b) * 100;
const fighter = (id) => SPECS[id].category === 'fighter';

/** Instantaneous specific excess power (m/s) at the current state: (T·cosα − D)·V / W. */
function ps(f) {
  const S = f.spec.wingArea, D = f.ad.qbar * S * f.cd.CD, T = f.pp.st.thrust;
  return ((T * Math.cos(f.ad.alpha) - D) * f.ad.V) / (f.mass * G);
}
/** Ps with max thrust (max climb / max AB) at altitude h and Mach M, after the engines have spooled up. */
function psAt(id, h, M, mass) {
  const f = createFixedWingModel(SPECS[id]);
  f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: M * isa(h).a }, world, { throttle: 1, ...(mass ? { mass } : {}) });
  const inp = input({ throttle: 1 });
  // hold the speed and altitude roughly while the engines spool (a few seconds), then read the state
  fly(f, inp, 6, (t, f, inp) => { inp.pitch = clamp(-0.02 * f.verticalSpeed, -0.3, 0.3); });
  if (f.crashed) return NaN;
  // 1 g needs CL ≤ CLmax (aerodynamic ceiling); airliners also keep a 1.3 g buffet margin (CL·1.3 ≤ CLmax)
  const CLreq = (f.mass * G) / (f.ad.qbar * f.spec.wingArea);
  const margin = fighter(id) ? 1 : 1.3;
  if (CLreq * margin > f.lp.CLmax) return NaN;
  return ps(f);
}

for (const id of IDS) {
  const spec = SPECS[id];
  const isF = fighter(id);
  // ------------------------------------------------------------------ service ceiling (max Ps over a Mach sweep)
  {
    const machs = isF ? [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.4, 1.6, 1.8] : [0.6, 0.65, 0.7, 0.74, 0.76, 0.78, 0.8];
    const mass = isF ? undefined : 65000;
    const pts = [];
    let ceil100 = null, ceil300 = null, prev = null;
    for (let hft = isF ? 30000 : 25000; hft <= (isF ? 72000 : 46000); hft += 1000) {
      const h = hft * FT;
      let best = -Infinity, bestM = 0;
      for (const M of machs) { const p = psAt(id, h, M, mass); if (Number.isFinite(p) && p > best) { best = p; bestM = M; } }
      if (best === -Infinity) best = -1e9;
      const fpm = best / FPM;
      pts.push({ hft, fpm: best < -1e8 ? 'yok' : Math.round(fpm), M: bestM });
      if (prev) {
        if (ceil300 == null && prev.fpm >= 300 && fpm < 300) ceil300 = prev.hft + (1000 * (prev.fpm - 300)) / (prev.fpm - fpm);
        if (ceil100 == null && prev.fpm >= 100 && fpm < 100) ceil100 = prev.hft + (1000 * (prev.fpm - 100)) / (prev.fpm - fpm);
      }
      prev = { hft, fpm };
      if (fpm < 0) break;
    }
    const refs = {
      a320neo: { v: 39800, s: 'EASA TCDS A.064: max operating altitude 39,800 ft (65 t: yaklaşık 39–41 bin ft 300 fpm tavanı)' },
      b737: { v: 41000, s: 'FAA TCDS A16WE: 41,000 ft max operating altitude' },
      f16: { v: 50000, s: 'USAF fact sheet: ceiling above 50,000 ft' },
      f22: { v: 65000, s: 'USAF fact sheet / Lockheed: ceiling above 50,000 ft, ~65,000 ft' },
    }[id];   // (the others: no figure)
    const c = isF ? ceil100 : ceil300;
    row(id, isF ? 'Servis tavanı (100 fpm, maks. AB)' : 'Tırmanma tavanı (300 fpm, maks. itki, 1.3 g buffet payı, 65 t)', c ? `${Math.round(c)} ft` : '—', refs ? `${refs.v} ft` : '—', refs?.s ?? '—', c && refs ? pct(c, refs.v) : null);
    row(id, 'Ps profili (ft → fpm @ en iyi Mach)', pts.filter((p) => p.hft % 5000 === 0).map((p) => `${p.hft / 1000}k:${p.fpm}@M${p.M}`).join(' '), '', 'ölçüm');
  }
  // ------------------------------------------------------------------ level turn 30° bank, 250 KIAS, 3,000 m
  {
    const f = createFixedWingModel(spec);
    const h = 3000, ias = (isF ? 350 : 250) * KT, bank = 30;
    f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: tasFromCas(ias, h) }, world, { bank });
    const inp = input({ throttle: f.throttle });
    const h0 = f.altitude;
    let hdg0 = null, t0 = 0, turned = 0, prevH = null, bankAcc = 0, n = 0, tasAcc = 0, betaAcc = 0;
    fly(f, inp, 60, (t, f, inp) => {
      inp.roll = clamp(0.05 * (bank - f.roll) - 0.02 * f.ad.p * DEG, -1, 1);
      if (spec.fcs.law !== 'airbus') inp.pitch = clamp(-0.004 * f.verticalSpeed - 0.0008 * (f.altitude - h0) - 0.05 * f.ad.q * DEG + (inp.pitch || 0) * 0.995, -1, 1);
      // autothrottle-like speed hold
      inp.throttle = clamp(inp.throttle + 0.002 * (ias - f.ias), 0, isF ? spec.abDetent ?? 1 : 1);
      if (t > 20) {
        if (prevH != null) { let d = f.heading - prevH; if (d < -180) d += 360; if (d > 180) d -= 360; turned += d; }
        prevH = f.heading; bankAcc += f.roll; tasAcc += f.airspeed; betaAcc += f.ad.beta; n++;
      }
    });
    const T = 40;
    const rate = turned / T, phi = bankAcc / n, V = tasAcc / n;
    const theory = (G * Math.tan(phi * RAD) / V) * DEG;
    const radius = V / (rate * RAD);
    row(id, `Seviye dönüş ${bank}° yatış, ${Math.round(ias / KT)} KIAS, 3 km: dönüş oranı`, `${rate.toFixed(2)}°/s (yatış ${phi.toFixed(1)}°, irtifa değişimi ${(f.altitude - h0).toFixed(0)} m, β ${(betaAcc / n * DEG).toFixed(2)}°)`, `${theory.toFixed(2)}°/s (g·tanφ/V)`, 'koordineli dönüş fiziği', pct(rate, theory));
    row(id, 'Seviye dönüş yarıçapı', `${radius.toFixed(0)} m`, `${(V * V / (G * Math.tan(phi * RAD))).toFixed(0)} m (V²/(g·tanφ))`, 'koordineli dönüş fiziği', pct(radius, V * V / (G * Math.tan(phi * RAD))));
  }
  // ------------------------------------------------------------------ power-off glide energy bookkeeping
  {
    const f = createFixedWingModel(spec);
    const h = 4000;
    f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: tasFromCas((isF ? 220 : 210) * KT, h) }, world, { throttle: 0 });
    const inp = input({ throttle: 0 });
    fly(f, inp, 25, (t, f, inp) => { if (spec.fcs.law !== 'airbus') inp.pitch = clamp(0.002 * ((isF ? 220 : 210) * KT - f.ias) * -1 - 0.05 * f.ad.q * DEG, -0.5, 0.5); });
    // energy over 20 s vs ∫(T·v_x_body − D·V)dt
    const E = () => f.mass * G * f.position.y + 0.5 * f.mass * f.velocity.lengthSq();
    let e0 = E(), work = 0;
    const dt = 1 / 240;
    fly(f, inp, 20, (t, f) => {
      const S = f.spec.wingArea; const D = f.ad.qbar * S * f.cd.CD; const T = f.pp.st.thrust;
      work += (T * Math.cos(f.ad.alpha) * Math.cos(f.ad.beta) - D) * f.ad.V / 60;
    });
    const dE = E() - e0;
    row(id, 'Güç kesik süzülme: enerji defteri (ΔE / ∫(T−D)V dt), 20 s', `${(dE / 1e6).toFixed(2)} / ${(work / 1e6).toFixed(2)} MJ`, 'eşit olmalı', 'enerji korunumu', pct(dE, work));
  }
  // ------------------------------------------------------------------ braking: 100 kt, idle, max pedal brakes, no spoilers / reversers / autobrake
  {
    const f = createFixedWingModel(spec);
    f.reset({ x: 0, z: 0, heading: 0 }, world, { parkingBrake: false });
    const inp = input({ throttle: 1 });
    f.sys.parkingBrake = false;
    let decels = [];
    let phase = 0, v0 = 0, d0 = 0, z0 = 0;
    fly(f, inp, 120, (t, f, inp) => {
      if (phase === 0 && f.groundSpeed > 100 * KT) { phase = 1; inp.throttle = 0; inp.brake = 1; f.sys.autobrake = ''; f.sys.gsArmed = false; v0 = f.groundSpeed; z0 = f.position.z; }
      if (phase === 1) { f.sys.autobrake = ''; f.sys.gsArmed = false; inp.pitch = 0; }
      if (phase === 1 && f.groundSpeed < 2) { d0 = Math.abs(f.position.z - z0); return false; }
      if (phase === 0) inp.pitch = 0;
    });
    const a = (v0 * v0) / (2 * d0);
    row(id, 'Maks. pedal freni 100 kt → dur (rölanti, spoiler/rev/autobrake yok)', `${d0.toFixed(0)} m, ort. ${(a / G).toFixed(2)} g`, isF ? '≈0.3–0.4 g' : '≈0.35–0.45 g', 'kuru pist, antiskidli fren (AC 25-7, ESDU 71026)');
  }
  // ------------------------------------------------------------------ ground effect: induced-drag factor φ at h/b = 0.1, 0.25, 1
  {
    const f = createFixedWingModel(spec);
    const b = spec.span;
    const code = [0.1, 0.25, 0.5, 1].map((hb) => f.aero.groundEffect(hb * b));
    // FAA PHAK (induced drag −47.6 % at b/10, −23.5 % at b/4, −1.4 % at b) ≈ Wieselsberger; 0.5: Wieselsberger fit
    const ref = [0.524, 0.765, 0.93, 0.986];
    row(id, 'Yer etkisi: indüklenmiş sürükleme çarpanı φ @ h/b = 0.1 / 0.25 / 0.5 / 1', code.map((v) => v.toFixed(2)).join(' / '), ref.map((v) => v.toFixed(2)).join(' / ') + ' (PHAK / Wieselsberger)', 'FAA PHAK (FAA-H-8083-25) yer etkisi; Wieselsberger (1922)', pct(code[1], ref[1]));
  }
  // ------------------------------------------------------------------ sideslip: full rudder, wings held level with the wheel
  // (a steady-heading sideslip needs a small bank; wings level gives the same β where Cn = 0 and shows the wheel it takes)
  {
    const f = createFixedWingModel(spec);
    const h = 1000, ias = (isF ? 250 : 160) * KT;
    f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: tasFromCas(ias, h) }, world, isF ? {} : { flapIndex: spec.landingFlapIndex, gearDown: true });
    const inp = input({ throttle: f.throttle, yaw: 1 });
    let t = 0, bSum = 0, n = 0, wMax = 0, wSum = 0;
    fly(f, inp, 20, (_, f, inp) => {
      inp.roll = clamp(-0.15 * f.roll - 0.05 * f.ad.p * DEG, -1, 1);
      if (spec.fcs.law !== 'airbus') inp.pitch = clamp(-0.004 * f.verticalSpeed - 0.05 * f.ad.q * DEG, -1, 1);
      inp.throttle = clamp(inp.throttle + 0.002 * (ias - f.ias), 0, 1);
      t += 1 / 60;
      if (t > 10) { bSum += f.ad.beta * DEG; wSum += Math.abs(inp.roll); wMax = Math.max(wMax, Math.abs(inp.roll)); n++; }
    });
    row(id, `Tam dümen, kanatlar düz yan kayma @ ${Math.round(ias / KT)} KIAS${isF ? '' : ' (iniş konfig.)'} (10–20 s ort.)`, `β ${Math.abs(bSum / n).toFixed(1)}°, aileron ort. %${(100 * wSum / n).toFixed(0)} (maks. %${(100 * wMax).toFixed(0)})`, isF ? 'F-16: FBW β sınırlı (≈ birkaç °)' : '≈ 15–20° (tahmin); aileron < %100', isF ? 'FBW yan kayma sınırı' : 'yan rüzgâr sertifikası; 737 dümen/aileron dengesi');
  }
  // ------------------------------------------------------------------ weight: 1 g stall speed vs √m, climb rate at two weights
  {
    const m1 = spec.mass.typical, m2 = isF ? spec.mass.mtow ?? spec.mass.typical * 1.3 : spec.mass.mtow;
    const f1 = createFixedWingModel(spec), f2 = createFixedWingModel(spec);
    f1.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 150 }, world, { mass: m1 });
    f2.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 150 }, world, { mass: m2 });
    const r = f2._vs1g(0) / f1._vs1g(0);
    row(id, `VS1g oranı ${Math.round(m2 / 1000)} t / ${Math.round(m1 / 1000)} t`, r.toFixed(3), `${Math.sqrt(m2 / m1).toFixed(3)} (√(m₂/m₁))`, 'L = W', pct(r, Math.sqrt(m2 / m1)));
    if (!isF) {
      const h = 3000;
      const p1 = psAt(id, h, tasFromCas(250 * KT, h) / isa(h).a, m1) / FPM, p2 = psAt(id, h, tasFromCas(250 * KT, h) / isa(h).a, m2) / FPM;
      row(id, `Tırmanma 250 KIAS 3 km: ${Math.round(m1 / 1000)} t / ${Math.round(m2 / 1000)} t`, `${p1.toFixed(0)} / ${p2.toFixed(0)} fpm`, 'ağır uçak daha yavaş tırmanır (≈ m⁻¹ ölçeği)', 'Ps = (T−D)V/W');
    }
  }
  // ------------------------------------------------------------------ fighters: fuel flow, sustained / instantaneous turn, inverted flight
  if (isF) {
    {
      const f = createFixedWingModel(spec);
      f.reset({ x: 0, z: 0, heading: 0 }, world, {});
      const inp = input({ throttle: spec.abDetent, brake: 1 });
      fly(f, inp, 10);
      const mil = f.pp.st.fuelFlow * 3600;
      inp.throttle = 1; fly(f, inp, 6);
      const ab = f.pp.st.fuelFlow * 3600;
      row(id, 'Statik yakıt akışı SL: MIL / maks. AB', `${mil.toFixed(0)} / ${ab.toFixed(0)} kg/h`, ...({ f16: ['≈5,600–5,900 / ≈25,000–26,500 kg/h', 'F110-GE-129: 76.3 kN × SFC ≈0.74 (MIL), 129 kN × SFC ≈1.9–2.0 (maks. AB) lb/lbf/h'],
        f22: ['≈16,000–17,000 / ≈60,000 kg/h (2 × F119, SFC ≈0.7 / ≈1.9)', 'F119 kamuya açık tahminler (belirsiz)'] }[id] ?? ['—', '—']));
    }
    {
      // sustained turn: max AB, 5,000 ft, Mach sweep; turn with full aft stick needed? use n where (T − D(n))=0 via bisection
      const h = 5000 * FT;
      let best = { rate: 0 }; const all = [];
      for (const M of [0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
        const f = createFixedWingModel(spec);
        f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: M * isa(h).a }, world, { throttle: 1 });
        // max AB thrust at the reset state (no flying: the speed must stay at M)
        f.pp.limits(f.ad.h, f.ad.M, f.ad.sigma);
        const T = f.pp.st.twet * (spec.engines || 1), V = f.ad.V, qS = f.ad.qbar * spec.wingArea, W = f.mass * G;
        const st = { ...f._aeroSt };
        const out = {};
        let lo = 1, hi = 9.5;
        for (let i = 0; i < 40; i++) {
          const n = (lo + hi) / 2;
          const a = f.alphaForN(n);
          st.alpha = a; st.CL = f._CLtotal(a);
          const D = qS * f.aero.drag(st, out);
          if (T * Math.cos(a) - D > 0) lo = n; else hi = n;
        }
        const n = Math.min(lo, spec.fcs.nMax ?? 9);
        const rate = (G * Math.sqrt(n * n - 1) / V) * DEG;
        if (rate > best.rate) best = { rate, n, M, kcas: casFromTas(V, h) / KT };
        all.push(`M${M}:${n.toFixed(1)}g/${rate.toFixed(1)}`);
      }
      row(id, 'Sürekli dönüş oranı, 5,000 ft, maks. AB, tam iç yakıt (en iyi Mach)', `${best.rate.toFixed(1)}°/s (${best.n.toFixed(1)} g, M${best.M}, ${best.kcas.toFixed(0)} KCAS) [${all.join(' ')}]`, id === 'f16' ? '≈ 18°/s (12 t, 5,000 ft; ≈21°/s SL 10 t)' : 'kamuya açık veri yok', id === 'f16' ? 'danışman tahmini (ölçeklenmiş EM verisi)' : '—', id === 'f16' ? pct(best.rate, 18) : null);
    }
    {
      // instantaneous turn: full aft stick at corner speed ~ 330 KIAS, 5,000 ft
      const h = 5000 * FT, f = createFixedWingModel(spec);
      f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: tasFromCas(330 * KT, h) }, world, { throttle: 1, bank: 80 });
      const inp = input({ throttle: 1, pitch: 1 });
      let maxRate = 0, maxG = 0, pv = f.velocity.clone(), atMax = '';
      fly(f, inp, 4, (t, f, inp) => {
        inp.roll = clamp(0.05 * (80 - f.roll), -1, 1);
        // flight-path turn rate: angle between successive velocity vectors
        const v = f.velocity; const c = clamp(v.dot(pv) / (v.length() * pv.length()), -1, 1);
        const w = Math.acos(c) * 60 * DEG; pv.copy(v);
        maxG = Math.max(maxG, f.gForce);
        if (t > 0.2 && w > maxRate) { maxRate = w; atMax = `${f.gForce.toFixed(1)} g, ${(f.ias / KT).toFixed(0)} KIAS, AoA ${f.aoa.toFixed(1)}°`; }
      });
      row(id, 'Anlık dönüş (uçuş yolu) tam çekiş, 330 KIAS, 5,000 ft', `${maxRate.toFixed(1)}°/s (${atMax}; maks. ${maxG.toFixed(1)} g)`, id === 'f16' ? '≈ 19°/s (12 t: CLmax/AoA 25° sınırı ≈ 6 g; köşe hızı ≈ 400–440 KIAS)' : 'kamuya açık veri yok', id === 'f16' ? 'danışman tahmini (CL ≈ 1.6 @ AoA 25°)' : '—', null);
    }
    {
      // inverted level flight: 350 KIAS, 3 km, roll 180°, push to hold altitude
      const f = createFixedWingModel(spec);
      const h = 3000; f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: tasFromCas(350 * KT, h) }, world, { bank: 180 });
      const inp = input({ throttle: f.throttle });
      const h0 = f.altitude; let aoaAcc = 0, n = 0, gAcc = 0;
      fly(f, inp, 30, (t, f, inp) => {
        // inverted: forward stick (negative) holds altitude
        const r = f.roll > 0 ? 180 - f.roll : -180 - f.roll;
        inp.roll = clamp(-0.05 * r, -1, 1);
        inp.pitch = clamp((inp.pitch || 0) + (0.0005 * (f.altitude - h0) + 0.002 * f.verticalSpeed), -1, 1);
        inp.throttle = clamp(inp.throttle + 0.002 * (350 * KT - f.ias), 0, spec.abDetent);
        if (t > 10) { aoaAcc += f.aoa; gAcc += f.gForce; n++; }
      });
      row(id, 'Ters uçuş (180° yatış) 350 KIAS 3 km, 30 s', `irtifa ${(f.altitude - h0).toFixed(0)} m, ort. AoA ${(aoaAcc / n).toFixed(1)}°, ort. g ${(gAcc / n).toFixed(2)}, ${f.crashed ? 'ÇARPTI' : 'tamam'}`, '−1 g, negatif AoA (≈ −2…−4°)', 'fizik');
    }
  }
}

// -------------------------------------------------------------------- output
const w = [10, 62, 46, 40];
for (const r of rows) {
  console.log(`${r.id.padEnd(9)} ${r.name.padEnd(w[1])} ${String(r.sim).padEnd(w[2])} ${String(r.ref).padEnd(w[3])} ${r.dev == null ? '' : (r.dev >= 0 ? '+' : '') + r.dev.toFixed(1) + ' %'}  [${r.src}]`);
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(rows, null, 1));
