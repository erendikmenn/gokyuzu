//! src/flight/fixedwing-engine.js: turbofans with spool dynamics, thrust lapse tables, afterburner stages, reversers,
//! fuel flow, and per-engine operation while some engine is out (failures).
use crate::json::Json;
use crate::jsmath as m;
use crate::util::{clamp, move_toward, Table2};
use alloc::vec::Vec;

#[derive(Clone, Debug, Default)]
pub struct Engine {
    pub n1: f64,
    pub thrust: f64,
    pub afterburner: f64,
    pub fuel_flow: f64,
    pub nozzle: f64,
    pub reverser: f64,
    pub out: bool,
    pub start_n1: f64,
    pub xs: f64,
    pub arm: f64,
    pub failed: bool,
    pub fire: bool,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct PpState {
    pub x: f64,
    pub ab: f64,
    pub ab_timer: f64,
    pub rev: f64,
    pub rev_cmd: bool,
    pub flameout: bool,
    pub thrust: f64,
    pub fuel_flow: f64,
    pub tmil: f64,
    pub tidle: f64,
    pub twet: f64,
    pub yaw: f64,
}

#[derive(Clone, Debug)]
pub struct Windmill { pub area: f64, pub cd: f64, pub n1k: f64, pub n1max: f64 }

/// The spec numbers the engine reads, with the JS `??` defaults applied at init.
#[derive(Clone, Debug)]
pub struct EngineSpec {
    pub thrust: f64,
    pub thrust_ab: f64,
    pub dry: Table2,
    pub wet: Option<Table2>,
    pub idle: f64,
    pub idle_mach: f64,
    pub idle_floor: f64,
    pub n1_idle: f64,
    pub n1_max: f64,
    pub ab_delay: f64,
    pub ab_rate: f64,
    pub tsfc: f64,
    pub tsfc_mach: f64,
    pub tsfc_ab: f64,
    pub ff_idle: f64,
    pub mct: f64,
    pub reverse_eff: f64,
    pub reverse_max: f64,
    pub reverse_time: f64,
    pub thrust_line_y: f64,
}

pub struct Powerplant {
    pub e: EngineSpec,
    pub engines: Vec<Engine>,
    pub st: PpState,
    pub count: usize,
    pub has_ab: bool,
    pub has_rev: bool,
    pub windmill: Windmill,
    pub degraded: bool,
    pub exp: f64,
    pub accel: [f64; 2],
    pub decel: [f64; 2],
    /// Lapse tables' top altitudes and the ISA density ratio there (thrust ∝ σ above the top; JS dryTop / sigDry…).
    pub dry_top: f64,
    pub sig_dry: f64,
    pub wet_top: f64,
    pub sig_wet: f64,
    /// max-thrust factor for the ISA temperature deviation (weather::oat_thrust_factor; 1 = standard day)
    pub oat_k: f64,
}

/// Air data the engines need.
#[derive(Clone, Copy, Debug, Default)]
pub struct EngineAir { pub h: f64, pub mach: f64, pub sigma: f64, pub theta: f64, pub delta: f64 }

#[derive(Clone, Copy, Debug, Default)]
pub struct EngineCmd { pub power: f64, pub ab: f64, pub reverse: bool, pub fuel: f64 }

fn pair(j: &Json, d: [f64; 2]) -> [f64; 2] {
    if j.is_null() { d } else { [j.at(0).num().unwrap_or(f64::NAN), j.at(1).num().unwrap_or(f64::NAN)] }
}

impl Powerplant {
    pub fn new(spec: &Json) -> Powerplant {
        let e = spec.get("engine");
        let count = match spec.f("engines") { Some(n) if crate::js::truthy(n) => n as usize, _ => 1 };
        let thrust_ab = e.f("thrustAB");
        let wet = Table2::from_json(e.get("wet"));
        let has_ab = thrust_ab.map_or(false, crate::js::truthy) && wet.is_some();
        let reverse_eff = e.f("reverseEff");
        let has_rev = reverse_eff.map_or(false, crate::js::truthy);
        let es = EngineSpec {
            thrust: e.f_or("thrust", f64::NAN),
            thrust_ab: thrust_ab.unwrap_or(f64::NAN),
            dry: Table2::from_json(e.get("dry")).unwrap_or_default(),
            wet,
            idle: e.f_or("idle", 0.05),
            idle_mach: e.f_or("idleMach", 0.6),
            idle_floor: e.f_or("idleFloor", 0.02),
            n1_idle: e.f_or("n1Idle", 0.2),
            n1_max: e.f_or("n1Max", 1.0),
            ab_delay: e.f_or("abDelay", 0.35),
            ab_rate: e.f_or("abRate", 0.9),
            tsfc: e.f_or("tsfc", 1e-5),
            tsfc_mach: e.f_or("tsfcMach", 1.0),
            tsfc_ab: e.f_or("tsfcAB", 5.5e-5),
            ff_idle: e.f_or("ffIdle", 0.1),
            mct: e.f_or("mct", 0.0),
            reverse_eff: reverse_eff.unwrap_or(0.35),
            reverse_max: e.f_or("reverseMax", 0.8),
            reverse_time: e.f_or("reverseTime", 1.8),
            thrust_line_y: e.f_or("thrustLineY", 0.0),
        };
        let top = |t: &Table2| -> (f64, f64) {
            if t.alt.is_empty() { return (f64::INFINITY, 1.0); }
            let h = t.alt[t.alt.len() - 1];
            let mut a = crate::atmosphere::Isa::default();
            crate::atmosphere::isa(h, &mut a);
            (h, a.sigma)
        };
        let (dry_top, sig_dry) = top(&es.dry);
        let (wet_top, sig_wet) = if has_ab { top(es.wet.as_ref().unwrap()) } else { (0.0, 1.0) };
        let engines = (0..count).map(|_| Engine { n1: es.n1_idle, start_n1: -1.0, xs: -1.0, ..Default::default() }).collect();
        Powerplant {
            exp: e.f_or("thrustExp", 1.5),
            accel: pair(e.get("accel"), [0.08, 0.3]),
            decel: pair(e.get("decel"), [0.12, 0.35]),
            e: es,
            engines,
            st: PpState::default(),
            count,
            has_ab,
            has_rev,
            windmill: Windmill { area: 0.0, cd: 0.0, n1k: 0.35, n1max: 0.3 },
            degraded: false,
            oat_k: 1.0,
            dry_top,
            sig_dry,
            wet_top,
            sig_wet,
        }
    }

    pub fn refresh(&mut self) {
        self.degraded = self.engines.iter().any(|e| e.out || e.xs >= 0.0);
        if !self.degraded { self.st.yaw = 0.0; }
    }

    pub fn spool_for(&self, power: f64) -> f64 { m::pow(clamp(power, 0.0, 1.0), 1.0 / self.exp) }

    pub fn limits(&mut self, h: f64, mach: f64, sigma: f64) {
        let e = &self.e;
        let st = &mut self.st;
        st.tmil = e.thrust * e.dry.interp(h, mach);
        if h > self.dry_top { st.tmil *= sigma / self.sig_dry; }
        if e.mct != 0.0 && self.degraded { st.tmil *= 1.0 + (e.mct - 1.0) * clamp((mach - 0.2) / 0.2, 0.0, 1.0); }
        st.twet = if self.has_ab { e.thrust_ab * e.wet.as_ref().unwrap().interp(h, mach) } else { st.tmil };
        if self.has_ab && h > self.wet_top { st.twet *= sigma / self.sig_wet; }
        if self.oat_k != 1.0 { st.tmil *= self.oat_k; st.twet *= self.oat_k; }
        let idle = e.idle * m::pow(sigma, 0.7) * (1.0 - mach / e.idle_mach);
        st.tidle = e.thrust * m::max2(idle, -e.idle_floor * sigma);
    }

    pub fn thrust_at(&self, x: f64, ab: f64, r: f64) -> f64 {
        let st = &self.st;
        let dry = st.tidle + (st.tmil - st.tidle) * m::pow(clamp(x, 0.0, 1.0), self.exp);
        let mut t = dry + ab * (st.twet - st.tmil);
        if r > 0.0 { t = t * (1.0 - r) - r * self.e.reverse_eff * m::max2(dry, 0.0); }
        t
    }

    pub fn power_for(&self, t: f64) -> f64 {
        let span = self.st.tmil - self.st.tidle;
        if span <= 1.0 { return 0.0; }
        clamp((t - self.st.tidle) / span, 0.0, 1.0)
    }

    pub fn set_spool(&mut self, x: f64, ab: f64) {
        let st = &mut self.st;
        st.x = clamp(x, 0.0, 1.0); st.ab = ab; st.ab_timer = if ab > 0.0 { 1.0 } else { 0.0 };
        st.rev = 0.0; st.rev_cmd = false; st.flameout = false;
        for e in self.engines.iter_mut() { e.xs = -1.0; }   // (see fixedwing-engine.js)
        self.refresh();
    }

    #[inline]
    fn spool_rate(&self, dx: f64, x: f64) -> f64 {
        if dx > 0.0 { m::min2(dx * 3.0, self.accel[0] + self.accel[1] * x) } else { m::max2(dx * 3.0, -(self.decel[0] + self.decel[1] * x)) }
    }

    pub fn update(&mut self, h: f64, cmd: EngineCmd, air: EngineAir) -> f64 {
        self.limits(air.h, air.mach, air.sigma);
        let fuel_ok = cmd.fuel > 0.0;
        self.st.flameout = !fuel_ok;
        if self.has_rev {
            self.st.rev_cmd = cmd.reverse;
            self.st.rev = move_toward(self.st.rev, if self.st.rev_cmd { 1.0 } else { 0.0 }, h / self.e.reverse_time);
        }
        let mut x_cmd = self.spool_for(cmd.power);
        if self.st.rev > 0.0 && self.st.rev < 0.98 { x_cmd = 0.0; }
        else if self.st.rev >= 0.98 { x_cmd = self.spool_for(cmd.power) * self.e.reverse_max; }
        if !fuel_ok { x_cmd = 0.0; }
        let dx = x_cmd - self.st.x;
        let rate = self.spool_rate(dx, self.st.x);
        self.st.x = clamp(self.st.x + rate * h, 0.0, 1.0);
        let mut ab_cmd = if self.has_ab && fuel_ok && self.st.rev == 0.0 { clamp(cmd.ab, 0.0, 1.0) } else { 0.0 };
        if ab_cmd > 0.0 && self.st.x > 0.93 {
            self.st.ab_timer += h;
            if self.st.ab_timer < self.e.ab_delay { ab_cmd = 0.0; }
        } else if ab_cmd <= 0.0 { self.st.ab_timer = 0.0; }
        else { ab_cmd = 0.0; }
        self.st.ab = if ab_cmd > self.st.ab { m::min2(ab_cmd, self.st.ab + h * self.e.ab_rate) } else { m::max2(ab_cmd, self.st.ab - h * 2.5) };

        let t_each = if fuel_ok { self.thrust_at(self.st.x, self.st.ab, self.st.rev) } else { m::min2(self.st.tidle, 0.0) * 0.5 };
        self.st.thrust = t_each * self.count as f64;
        let st = self.st;
        let e = &self.e;
        let dry = m::max2(0.0, st.tidle + (st.tmil - st.tidle) * m::pow(st.x, self.exp));
        let mut ff = e.ff_idle * m::sqrt(m::max2(air.delta, 0.05)) + e.tsfc * dry * (1.0 + e.tsfc_mach * air.mach) * m::sqrt(air.theta);
        if st.ab > 0.0 { ff += e.tsfc_ab * st.ab * m::max2(0.0, st.twet - st.tmil); }
        if !fuel_ok { ff = 0.0; }
        self.st.fuel_flow = ff * self.count as f64;
        let (n1_idle, n1_max) = (e.n1_idle, e.n1_max);
        let n1 = if fuel_ok { n1_idle + (n1_max - n1_idle) * st.x } else { 0.0 };
        let nozzle = if self.has_ab { if st.ab > 0.0 { 0.3 + 0.7 * st.ab } else { clamp(0.85 - st.x, 0.0, 1.0) * 0.85 } } else { 0.0 };
        if self.degraded { return self.update_degraded(h, air, fuel_ok, x_cmd, t_each, ff, n1, nozzle, n1_idle, n1_max); }
        let (ab, rev) = (self.st.ab, self.st.rev);
        let k = m::min2(1.0, h * 30.0);
        for en in self.engines.iter_mut() {
            en.n1 = en.n1 + (n1 - en.n1) * k;
            en.thrust = t_each; en.afterburner = ab; en.fuel_flow = ff; en.nozzle = nozzle; en.reverser = rev;
        }
        self.st.thrust
    }

    #[allow(clippy::too_many_arguments)]
    fn update_degraded(&mut self, h: f64, air: EngineAir, fuel_ok: bool, x_cmd: f64, t_each: f64, ff: f64, n1: f64, nozzle: f64,
                       n1_idle: f64, n1_max: f64) -> f64 {
        let qbar = 0.7 * 101325.0 * air.delta * air.mach * air.mach;
        let wm = &self.windmill;
        let d_wm = wm.cd * wm.area * qbar;
        let n1_wm = clamp(wm.n1k * air.mach, 0.0, wm.n1max);
        let (mut total, mut yaw, mut ff_tot, mut busy) = (0.0, 0.0, 0.0, false);
        let (st_x, st_ab, st_rev, st_tidle, st_tmil) = (self.st.x, self.st.ab, self.st.rev, self.st.tidle, self.st.tmil);
        for i in 0..self.engines.len() {
            let (t, n1t, f, ab, k_n1);
            let e = self.engines[i].clone();
            let mut en = e;
            if en.out {
                busy = true;
                t = en.thrust + (-d_wm - en.thrust) * m::min2(1.0, h / 0.8); f = 0.0; ab = 0.0;
                n1t = if en.start_n1 >= 0.0 { m::max2(en.start_n1, n1_wm) } else { n1_wm };
                k_n1 = m::min2(1.0, h / (if en.start_n1 >= 0.0 { 0.5 } else { 2.5 }));
            } else if en.xs >= 0.0 {
                busy = true;
                let dx = x_cmd - en.xs;
                let rate = self.spool_rate(dx, en.xs);
                en.xs = clamp(en.xs + rate * h, 0.0, 1.0);
                let xi = en.xs;
                if m::abs(en.xs - st_x) < 0.005 { en.xs = -1.0; }
                t = if fuel_ok { self.thrust_at(xi, 0.0, st_rev) } else { m::min2(st_tidle, 0.0) * 0.5 };
                let dryi = m::max2(0.0, st_tidle + (st_tmil - st_tidle) * m::pow(xi, self.exp));
                let es = &self.e;
                f = if fuel_ok { es.ff_idle * m::sqrt(m::max2(air.delta, 0.05)) + es.tsfc * dryi * (1.0 + es.tsfc_mach * air.mach) * m::sqrt(air.theta) } else { 0.0 };
                ab = 0.0;
                n1t = if fuel_ok { n1_idle + (n1_max - n1_idle) * xi } else { 0.0 };
                k_n1 = m::min2(1.0, h * 30.0);
            } else { t = t_each; f = ff; ab = st_ab; n1t = n1; k_n1 = m::min2(1.0, h * 30.0); }
            en.n1 += (n1t - en.n1) * k_n1;
            en.thrust = t; en.afterburner = ab; en.fuel_flow = f; en.nozzle = if en.out { 0.72 } else { nozzle }; en.reverser = st_rev;
            total += t; yaw += en.arm * t; ff_tot += f;
            self.engines[i] = en;
        }
        self.st.thrust = total; self.st.yaw = yaw; self.st.fuel_flow = ff_tot;
        if !busy { self.degraded = false; self.st.yaw = 0.0; }
        total
    }
}
