//! src/flight/fixedwing-fcs.js: the flight control laws (NDI inner loops; fighter / airbus / conventional outer loops).
//! `impl FixedWing` so the laws read the model directly like the JS closure over `m`.
use crate::autopilot::ApOut;
use crate::fixedwing::{FixedWing, Input, Law, WheelKind};
use crate::fw_failures::FxLaw;
use crate::json::Json;
use crate::jsmath as m;
use crate::util::{clamp, lerp, move_toward, smoothstep, wrap_pi, DEG, G0};

/// spec.fcs numbers (`??` defaults applied; `None` where the JS tests for null/undefined).
#[derive(Clone, Debug, Default)]
pub struct FcsSpec {
    pub bank_comp: f64, pub cp_ref: f64, pub tvc: Option<(f64, f64)>, pub ka: f64, pub ka_boost: f64, pub q_max: f64,
    pub n_max: f64, pub n_min: f64, pub n_max_flaps: f64, pub n_min_flaps: f64, pub alpha_limit: f64, pub alpha_hold_margin: f64, pub alpha_cap_margin: Option<f64>,
    pub kg: f64, pub pitch_max: Option<f64>, pub pitch_max_low: Option<f64>, pub pitch_min: f64, pub alpha_min: f64,
    pub cl_alpha_max: f64, pub cl_alpha_prot: f64, pub cl_alpha_floor: f64, pub kq4: f64, pub kq3: f64, pub pull_g: f64,
    pub push_g: f64, pub assist_pitch: f64, pub flare_min_flap: f64, pub flare_authority: f64, pub rot_damping: f64,
    pub rot_rate: f64, pub blend_time: f64, pub level_tau: f64, pub roll_rate_max_airbus: f64, pub roll_rate_max_fighter: f64,
    pub bank_max: f64, pub bank_hold: f64, pub roll_rate_gear: f64, pub kp: f64, pub assist_roll: f64, pub kr: f64,
    pub beta_max: f64, pub kb: f64, pub rudder_limiter: Option<(f64, f64, f64)>, pub trim_range: Option<(f64, f64)>,
    pub assist_trim_rate: f64, pub rate_trim: f64, pub rate_elevator: f64, pub rate_aileron: f64, pub rate_rudder: f64,
    pub rate_tvc: f64, pub expo_p: f64, pub expo_r: f64, pub vmo: f64, pub mmo: f64,
}

impl FcsSpec {
    pub fn from(spec: &Json) -> FcsSpec {
        let f = spec.get("fcs");
        let rates = f.get("rates");
        let nan = f64::NAN;
        let n_max = f.f_or("nMax", nan);
        let n_min = f.f_or("nMin", nan);
        let tr = f.get("trimRange");
        let tvc = f.get("tvc");
        let rl = f.get("rudderLimiter");
        FcsSpec {
            bank_comp: f.f_or("bankComp", 33.0),
            cp_ref: f.f_or("cpRef", 0.0),
            tvc: if tvc.truthy() { Some((tvc.f_or("max", nan), tvc.f_or("arm", nan))) } else { None },
            ka: f.f_or("Ka", 2.0), ka_boost: f.f_or("KaBoost", 1.0), q_max: f.f_or("qMax", 0.5),
            n_max, n_min, n_max_flaps: f.f("nMaxFlaps").unwrap_or(n_max), n_min_flaps: f.f("nMinFlaps").unwrap_or(n_min),
            alpha_limit: f.f_or("alphaLimit", 25.0), alpha_hold_margin: f.f_or("alphaHoldMargin", 5.0), alpha_cap_margin: f.f("alphaCapMargin"), kg: f.f_or("Kg", 0.6),
            pitch_max: f.f("pitchMax"), pitch_max_low: f.f("pitchMaxLow"), pitch_min: f.f_or("pitchMin", -15.0),
            alpha_min: f.f_or("alphaMin", -10.0),
            cl_alpha_max: f.f_or("clAlphaMax", 0.92), cl_alpha_prot: f.f_or("clAlphaProt", 0.80), cl_alpha_floor: f.f_or("clAlphaFloor", 0.87),
            kq4: f.f_or("Kq", 4.0), kq3: f.f_or("Kq", 3.0), pull_g: f.f_or("pullG", 1.6), push_g: f.f_or("pushG", 1.2),
            assist_pitch: f.f_or("assistPitch", 0.35), flare_min_flap: f.f_or("flareMinFlap", 2.0),
            flare_authority: f.f_or("flareAuthority", 10.0), rot_damping: f.f_or("rotDamping", 12.0), rot_rate: f.f_or("rotRate", 4.0),
            blend_time: f.f_or("blendTime", 3.0), level_tau: f.f_or("levelTau", 12.0),
            roll_rate_max_airbus: f.f_or("rollRateMax", 15.0), roll_rate_max_fighter: f.f_or("rollRateMax", 300.0),
            bank_max: f.f_or("bankMax", 67.0), bank_hold: f.f_or("bankHold", 33.0), roll_rate_gear: f.f_or("rollRateGear", 120.0),
            kp: f.f_or("Kp", 4.0), assist_roll: f.f_or("assistRoll", 0.25), kr: f.f_or("Kr", 2.5), beta_max: f.f_or("betaMax", 8.0),
            kb: f.f_or("Kb", 1.5),
            rudder_limiter: if rl.truthy() { Some((rl.at(0).num().unwrap_or(nan), rl.at(1).num().unwrap_or(nan), rl.at(2).num().unwrap_or(nan))) } else { None },
            trim_range: if tr.truthy() { Some((tr.at(0).num().unwrap_or(nan), tr.at(1).num().unwrap_or(nan))) } else { None },
            assist_trim_rate: f.f_or("assistTrimRate", 0.25), rate_trim: rates.f_or("trim", 0.1), rate_elevator: rates.f_or("elevator", 2.0),
            rate_aileron: rates.f_or("aileron", 2.5), rate_rudder: rates.f_or("rudder", 2.0), rate_tvc: rates.f_or("tvc", 3.0),
            expo_p: f.f_or("pitchExpo", 0.0), expo_r: f.f_or("rollExpo", 0.0),
            vmo: spec.get("limits").f_or("vmo", nan), mmo: spec.get("limits").f_or("mmo", nan),
        }
    }
}

/// `fcs.st` (fields the JS creates lazily start at their first-written value; `trim_target` None = null/undefined).
#[derive(Clone, Copy, Debug, Default)]
pub struct FcsState {
    pub gamma_ref: f64, pub holding: bool, pub hold_t: f64, pub phi_ref: f64, pub roll_hold: bool, pub blend: f64,
    pub flare: bool, pub flare_theta: f64, pub flare_t: f64, pub alpha_prot: bool, pub high_speed: bool, pub alpha_floor: bool,
    pub n_cmd: f64, pub q_cmd: f64, pub p_cmd: f64, pub u_req: f64, pub alpha_max: f64, pub alpha_prot_a: f64,
    pub alpha_floor_a: f64, pub assist_t: f64, pub assist: f64, pub trim_target: Option<f64>, pub a_cmd: f64,
    pub conv: bool, pub k_l: f64,
}

#[inline]
fn shape(s: f64, e: f64) -> f64 { s * ((1.0 - e) + e * s * s) }

impl FixedWing {
    pub fn fcs_init(&mut self) {
        self.fcs = FcsState { n_cmd: 1.0, a_cmd: f64::NAN, ..Default::default() };
        self.fs = FcsSpec::from(&self.spec_json);
    }

    pub fn fcs_reset(&mut self, airborne: bool, gamma: f64, phi: f64) {
        let st = &mut self.fcs;
        st.gamma_ref = gamma; st.holding = airborne; st.hold_t = 0.0;
        st.phi_ref = phi; st.roll_hold = airborne;
        st.blend = if airborne { 1.0 } else { 0.0 };
        st.flare = false; st.flare_t = 0.0;
        st.alpha_prot = false; st.high_speed = false; st.alpha_floor = false;
        st.assist_t = if airborne { 2.0 } else { 0.0 }; st.assist = 0.0; st.trim_target = None;
        st.a_cmd = f64::NAN;
    }

    /// Load factor that holds a flight path gamma at bank phi.
    pub fn n_level(&self, gamma: f64, phi: f64, full: bool) -> f64 {
        let cg = m::cos(gamma);
        if !full && self.law != Law::Fighter {
            let lim = self.fs.bank_comp * DEG;
            let cb = m::cos(clamp(phi, -lim, lim));
            return cg / cb;
        }
        let cb = m::cos(phi);
        clamp((cg * cb) / m::max2(cb * cb, 0.25), -1.5, 3.0)
    }

    pub fn alpha_for_cl(&self, cl: f64) -> f64 {
        let lp = &self.lp;
        let (mut lo, mut hi) = (lp.alpha_knee_neg, lp.alpha_stall);
        for _ in 0..14 {
            let mid = 0.5 * (lo + hi);
            if self.aero.cl(mid, lp) < cl { lo = mid; } else { hi = mid; }
        }
        0.5 * (lo + hi)
    }

    pub(crate) fn pitch_loop_scale(&self) -> f64 {
        let f = &self.fs;
        if !crate::js::truthy(f.cp_ref) { return 1.0; }
        let mut mm = m::abs(self.mom.mde);
        if let Some((max, arm)) = f.tvc { if self.fx.tvc { mm += self.pp.st.thrust * arm * m::sin(max * DEG); } }
        m::sqrt(clamp(((mm / self.inertia.pitch) * self.fx.rate_scale) / f.cp_ref, 0.2, 1.0))
    }

    pub fn ndi_pitch(&self, qdot_des: f64) -> f64 {
        let i = self.inertia; let w = self.omega;
        let mreq = i.pitch * qdot_des + w.y * w.z * (i.roll - i.yaw);
        let mde = m::max2(self.mom.mde, 1.0);
        (mreq - self.mom.mbase) / mde
    }

    pub(crate) fn q_from_n(&mut self, n_cmd: f64, a_max: f64, a_min: f64, a_override: Option<f64>, k_l: f64) -> f64 {
        let ad = self.ad;
        let a_cmd = match a_override { Some(a) => a, None => clamp(self.alpha_for_n(n_cmd), a_min, a_max) };
        let n_now = self.n_for_alpha(ad.alpha);
        let v = m::max2(ad.v, 30.0);
        let ka = self.fs.ka * lerp(self.fs.ka_boost, 1.0, smoothstep(8.0 * DEG, 20.0 * DEG, a_cmd)) * k_l;
        let q = (G0 / v) * (n_now - m::cos(ad.gamma) * m::cos(ad.phi)) + ka * (a_cmd - ad.alpha);
        self.fcs.a_cmd = a_cmd;
        let q_max = self.fs.q_max * k_l;
        clamp(q, -q_max, q_max)
    }

    pub(crate) fn stick_to_n(&mut self, h: f64, s: f64, k_l: f64) -> f64 {
        let ad = self.ad;
        let flapsy = self.sys.flap_pos > 0.5 || self.sys.gear > 0.5;
        let n_max = if flapsy { self.fs.n_max_flaps } else { self.fs.n_max };
        let n_min = if flapsy { self.fs.n_min_flaps } else { self.fs.n_min };
        let mut n;
        let neutral = m::abs(s) < 0.03;
        let vertical = m::abs(ad.gamma) > 70.0 * DEG;
        if neutral {
            let a_hold = if self.law == Law::Fighter { m::min2(self.fs.alpha_limit * DEG, self.lp.alpha_stall) - self.fs.alpha_hold_margin * DEG } else { f64::INFINITY };
            if ad.alpha > a_hold {
                self.fcs.holding = false; self.fcs.hold_t = 0.0;
                return clamp(m::min2(self.n_level(ad.gamma, ad.phi, false), self.n_for_alpha(a_hold)), n_min, n_max);
            }
            if !self.fcs.holding {
                self.fcs.hold_t += h;
                let qss = (G0 / m::max2(ad.v, 30.0)) * (ad.nz - m::cos(ad.gamma) * m::cos(ad.phi));
                if self.fcs.hold_t > 0.8 || (self.fcs.hold_t > 0.15 && m::abs(ad.q - qss) < 1.5 * DEG) { self.fcs.holding = true; self.fcs.gamma_ref = ad.gamma; }
            }
            n = self.n_level(ad.gamma, ad.phi, false);
            if self.fcs.holding && !vertical && m::abs(ad.phi) < 75.0 * DEG {
                let dg = wrap_pi(self.fcs.gamma_ref - ad.gamma);
                n += ((m::max2(ad.v, 30.0) * self.fs.kg * k_l * dg) / G0) * m::cos(ad.phi) / m::max2(m::pow(m::cos(ad.phi), 2.0), 0.25);
            } else if vertical { self.fcs.gamma_ref = ad.gamma; }
        } else {
            self.fcs.holding = false; self.fcs.hold_t = 0.0;
            let n0 = self.n_level(ad.gamma, ad.phi, false);
            let k = shape(s, self.fs.expo_p);
            n = if k > 0.0 { n0 + k * (n_max - n0) } else { n0 + k * (n0 - n_min) };
        }
        clamp(n, n_min, n_max)
    }

    pub(crate) fn pitch_attitude_limit(&self, mut n: f64) -> f64 {
        let Some(pmax) = self.fs.pitch_max else { return n };
        let ad = self.ad;
        let v = m::max2(ad.v, 30.0);
        let base = m::cos(ad.gamma) * m::cos(ad.phi);
        let low_speed = ad.v < crate::js::or(self.v_speeds.vls, 0.0) * 1.1;
        let tmax = (if low_speed { self.fs.pitch_max_low.unwrap_or(pmax) } else { pmax }) * DEG;
        let tmin = self.fs.pitch_min * DEG;
        let kt = 0.6;
        if ad.theta > tmax - 6.0 * DEG { n = m::min2(n, base + (v * kt * (tmax - ad.theta)) / G0); }
        if ad.theta < tmin + 5.0 * DEG { n = m::max2(n, base + (v * kt * (tmin - ad.theta)) / G0); }
        n
    }

    pub(crate) fn pitch_law(&mut self, h: f64, s: f64, ap: &ApOut) -> f64 {
        let ad = self.ad;
        let lp = self.lp;
        let law = self.law;
        let fx_law = self.fx.law;
        let alt_law = law == Law::Airbus && fx_law != FxLaw::Normal;
        let conv = law == Law::Conventional || (alt_law && (fx_law == FxLaw::Direct || self.sys.gear_handle_down));
        self.fcs.conv = conv;
        let k_l = self.pitch_loop_scale();
        self.fcs.k_l = k_l;
        let a_max;
        let a_min = m::max2(lp.alpha_stall_neg + 2.0 * DEG, self.fs.alpha_min * DEG);
        if law == Law::Airbus || law == Law::Conventional {
            self.fcs.alpha_max = self.alpha_for_cl(self.fs.cl_alpha_max * lp.clmax);
            self.fcs.alpha_prot_a = self.alpha_for_cl(self.fs.cl_alpha_prot * lp.clmax);
            self.fcs.alpha_floor_a = if ad.mach < 0.6 { self.alpha_for_cl(self.fs.cl_alpha_floor * lp.clmax) } else { 10.0 };
            if alt_law { self.fcs.alpha_prot = false; a_max = lp.alpha_stall + 10.0 * DEG; }
            else if law == Law::Airbus {
                let st = &mut self.fcs;
                if ad.alpha > st.alpha_prot_a { st.alpha_prot = true; }
                else if ad.alpha < st.alpha_prot_a - 2.0 * DEG || s < -0.3 { st.alpha_prot = false; }
                a_max = if st.alpha_prot { st.alpha_prot_a + m::max2(0.0, s) * (st.alpha_max - st.alpha_prot_a) } else { st.alpha_max };
                if self.wow || self.agl < 30.0 { self.fcs.alpha_prot = false; }
            } else { a_max = lp.alpha_stall + 10.0 * DEG; }
        } else {
            a_max = m::min2(self.fs.alpha_limit * DEG, lp.alpha_stall + 25.0 * DEG);
            self.fcs.alpha_max = a_max;
        }
        // g command / autopilot AoA cap: fcs.alphaCapMargin below the stall for the fighter law (fixedwing-fcs.js aG)
        let a_g = match self.fs.alpha_cap_margin { Some(mg) if law == Law::Fighter => m::min2(a_max, lp.alpha_stall - mg * DEG), _ => a_max };

        let u_air; let mut q_cmd = 0.0;
        let ap_n = if ap.active { ap.n_cmd } else { None };
        if let Some(n0) = ap_n {
            let n = self.pitch_attitude_limit(n0);
            let pa = self.fcs.alpha_prot_a;
            q_cmd = self.q_from_n(n, m::min2(a_g, if crate::js::truthy(pa) { pa } else { a_g }), a_min, None, k_l);
            self.fcs.n_cmd = n;
            u_air = self.ndi_pitch(self.fs.kq4 * k_l * (q_cmd - ad.q));
            self.fcs.holding = false;
        } else if conv {
            let d_alpha = m::abs(self.mom.mde) / m::max2(-self.mom.malpha_dim, 1.0);
            let n_per_unit = (ad.qbar * self.s.wing_area * lp.cla * d_alpha) / (self.mass * G0);
            let auth = m::min2(1.0, (if s >= 0.0 { self.fs.pull_g } else { self.fs.push_g }) / m::max2(n_per_unit, 1e-3)) * self.fx.pitch_auth;
            let mut u = self.act.trim + shape(s, self.fs.expo_p) * auth;
            if law == Law::Conventional && !self.wow && m::abs(s) < 0.03 && ad.v > 30.0 {
                self.fcs.assist_t += h;
                let n = self.stick_to_n(h, 0.0, 1.0);
                let nl = self.pitch_attitude_limit(n);
                let q = self.q_from_n(nl, lp.alpha_stall - 3.0 * DEG, a_min, None, 1.0);
                let u_hold = self.ndi_pitch(self.fs.kq3 * (q - ad.q));
                let k = smoothstep(0.1, 1.0, self.fcs.assist_t);
                let a = self.fs.assist_pitch * self.fx.assist_scale;
                u = self.act.trim + k * clamp(u_hold - self.act.trim, -a, a);
                self.fcs.trim_target = Some(u_hold);
                self.fcs.assist = k;
            } else {
                self.fcs.assist_t = 0.0; self.fcs.assist = 0.0;
                if m::abs(s) >= 0.03 { self.fcs.holding = false; self.fcs.hold_t = 0.0; }
            }
            u_air = u;
        } else {
            let n;
            let flare_ok = law == Law::Airbus && !alt_law && self.sys.gear > 0.9 && self.flap_index_actual >= self.fs.flare_min_flap;
            if flare_ok && !self.wow && self.agl < 15.2 && ad.vs < 1.0 && !ap.active {
                if !self.fcs.flare { self.fcs.flare = true; self.fcs.flare_theta = ad.theta; self.fcs.flare_t = 0.0; }
            } else if self.fcs.flare && (self.agl > 20.0 || self.wow || !flare_ok) { self.fcs.flare = false; }
            if self.fcs.flare {
                if self.agl < 9.1 { self.fcs.flare_t += h; }
                let th_cmd = self.fcs.flare_theta - 2.0 * DEG * clamp(self.fcs.flare_t / 8.0, 0.0, 1.0) + s * self.fs.flare_authority * DEG;
                q_cmd = clamp(1.2 * (th_cmd - ad.theta), -5.0 * DEG, 5.0 * DEG);
                self.fcs.holding = false;
            } else {
                let mut s_eff = s;
                let mut nn;
                if law == Law::Airbus && !alt_law {
                    let (vmo, mmo) = (self.fs.vmo, self.fs.mmo);
                    let over = m::max2(ad.ias - (vmo + 6.0 * 0.5144), (ad.mach - (mmo + 0.01)) * 650.0);
                    self.fcs.high_speed = over > 0.0;
                    if s < 0.0 { s_eff = s * (1.0 - smoothstep(-6.0 * 0.5144, 2.0 * 0.5144, over)); }
                    nn = self.stick_to_n(h, s_eff, k_l);
                    if over > -2.0 * 0.5144 {
                        let v = m::max2(ad.v, 30.0);
                        let n_up = m::cos(ad.gamma) * m::cos(ad.phi) + (v * 0.012 * (over + 2.0 * 0.5144)) / G0;
                        nn = m::max2(nn, m::min2(n_up, 1.8));
                        self.fcs.holding = false;
                    }
                    nn = self.pitch_attitude_limit(nn);
                } else { nn = self.stick_to_n(h, s, k_l); }
                n = nn;
                let mut a_over = None;
                if law == Law::Fighter && a_max > lp.alpha_stall + 2.0 * DEG && s > 0.5 && self.n_for_alpha(a_g) < n && !self.sys.gear_handle_down {
                    let k = (s - 0.5) / 0.5;
                    a_over = Some(a_g + (a_max - a_g) * k * k);
                }
                q_cmd = self.q_from_n(n, a_g, a_min, a_over, k_l);
                self.fcs.n_cmd = n;
            }
            u_air = self.ndi_pitch(self.fs.kq4 * k_l * (q_cmd - ad.q));
        }

        let nose_up = self.wow && self.wheels.iter().any(|w| w.kind != WheelKind::Main && !w.contact) && ad.theta > 0.3 * DEG;
        let rot_d = self.fs.rot_damping;
        let derot = if nose_up && s < 0.05 { rot_d * 0.6 * (-(2.0 + m::max2(0.0, -s) * 4.0) * DEG - ad.q) } else { 0.0 };
        let mut u_ground;
        if conv {
            u_ground = u_air - rot_d * m::max2(0.0, ad.q - m::max2(0.0, s) * self.fs.rot_rate * DEG) + derot;
        } else {
            let q_rot = m::max2(0.0, s) * self.fs.rot_rate * DEG;
            let kq = rot_d;
            u_ground = self.act.trim + s - kq * m::max2(0.0, ad.q - q_rot);
            let t_lim = (self.tail_strike_deg - 1.5) * DEG;
            if self.wow && ad.theta > t_lim - 2.0 * DEG { u_ground -= 3.0 * (ad.theta - (t_lim - 2.0 * DEG)) + kq * m::max2(0.0, ad.q) * 0.5; }
            u_ground += derot;
            if ap.active { if let Some(gp) = ap.ground_pitch { u_ground = self.act.trim + gp; } }
        }
        let target = if self.wow { 0.0 } else { 1.0 };
        let st = &mut self.fcs;
        st.blend = move_toward(st.blend, target, h * (if target > st.blend { 1.0 / self.fs.blend_time } else { 2.5 }));
        if conv && ap_n.is_none() { st.blend = if target > 0.0 { move_toward(st.blend, 1.0, h * 0.5) } else { 0.0 }; }
        st.q_cmd = q_cmd;
        lerp(u_ground, u_air, st.blend)
    }

    pub(crate) fn roll_law(&mut self, _h: f64, s: f64, ap: &ApOut) -> f64 {
        let ad = self.ad;
        let i = self.inertia; let w = self.omega;
        let law = self.law;
        let alt_law = law == Law::Airbus && self.fx.law != FxLaw::Normal;
        let p_cmd: Option<f64>;
        let mut direct: Option<f64> = None;
        let ap_p = if ap.active { ap.p_cmd } else { None };
        if let Some(p) = ap_p { p_cmd = Some(p); }
        else if law == Law::Conventional || alt_law {
            direct = Some(s * self.fx.roll_auth);
            if law == Law::Conventional && !self.wow && m::abs(s) < 0.03 && ad.v > 30.0 {
                let phi = ad.phi;
                let aphi = m::abs(phi);
                let mut p_des = -phi / self.fs.level_tau;
                if aphi > 35.0 * DEG { p_des = -m::sign(phi) * m::min2((aphi - 30.0 * DEG) * 0.3, 4.0 * DEG); }
                if aphi > 100.0 * DEG { p_des = 0.0; }
                p_cmd = Some(p_des);
            } else { p_cmd = None; }
        } else if law == Law::Airbus {
            let p_max = self.fs.roll_rate_max_airbus * DEG;
            let st = &mut self.fcs;
            let lim = (if st.high_speed || st.alpha_prot { 45.0 } else { self.fs.bank_max }) * DEG;
            let hold = self.fs.bank_hold * DEG;
            let mut pc;
            if m::abs(s) >= 0.03 { pc = s * p_max; st.roll_hold = false; }
            else {
                if !st.roll_hold && m::abs(ad.p) < 3.0 * DEG { st.roll_hold = true; st.phi_ref = clamp(ad.phi, -hold, hold); }
                let mut target = if st.roll_hold { st.phi_ref } else { ad.phi };
                if m::abs(ad.phi) > hold { target = m::sign(ad.phi) * hold; }
                pc = if st.roll_hold || m::abs(ad.phi) > hold { clamp(0.6 * (target - ad.phi), -p_max, p_max) } else { 0.0 };
            }
            if pc > 0.0 && ad.phi > lim - 12.0 * DEG { pc = m::min2(pc, 0.8 * (lim - ad.phi)); }
            if pc < 0.0 && ad.phi < -lim + 12.0 * DEG { pc = m::max2(pc, 0.8 * (-lim - ad.phi)); }
            p_cmd = Some(pc);
        } else {
            let mut p_max = self.fs.roll_rate_max_fighter * DEG;
            p_max *= 1.0 - 0.75 * smoothstep(15.0 * DEG, 35.0 * DEG, ad.alpha);
            if self.sys.gear_handle_down { p_max = m::min2(p_max, self.fs.roll_rate_gear * DEG); }
            let st = &mut self.fcs;
            let pc;
            if m::abs(s) >= 0.03 { pc = shape(s, self.fs.expo_r) * p_max; st.roll_hold = false; }
            else {
                if !st.roll_hold && m::abs(ad.p) < 15.0 * DEG { st.roll_hold = true; st.phi_ref = ad.phi; }
                pc = if st.roll_hold && m::abs(ad.theta) < 60.0 * DEG { clamp(1.5 * wrap_pi(st.phi_ref - ad.phi), -p_max, p_max) } else { 0.0 };
                if m::abs(ad.theta) >= 60.0 * DEG { st.phi_ref = ad.phi; }
            }
            p_cmd = Some(pc);
        }
        // direct with no p command: ail = direct (may be undefined only if both are null, which the JS never reaches)
        let mut ail: f64;
        if let Some(pc) = p_cmd {
            let pdot_des = self.fs.kp * (pc - ad.p);
            let lreq = i.roll * pdot_des - w.x * w.y * (i.yaw - i.pitch);
            let lda = self.mom.lda;
            ail = if m::abs(lda) > 1.0 { (lreq - self.mom.lbase) / lda } else { m::sign(pdot_des) };
            if let Some(d) = direct { let a = self.fs.assist_roll * self.fx.assist_scale; ail = d + clamp(ail, -a, a); }
        } else { ail = direct.unwrap_or(f64::NAN); }
        self.fcs.p_cmd = p_cmd.unwrap_or(0.0);
        if law != Law::Conventional && ap_p.is_none() { ail = lerp(s, ail, self.fcs.blend); }
        clamp(ail, -1.0, 1.0)
    }

    pub(crate) fn yaw_law(&mut self, _h: f64, mut pedal: f64, ap: &ApOut) -> f64 {
        let ad = self.ad;
        let i = self.inertia; let w = self.omega;
        if ap.active { if let Some(p) = ap.pedal { pedal = p; } }
        if self.wheel_was { pedal *= self.pedal_share(pedal, m::hypot2(self.velocity.x, self.velocity.z)); }
        if self.wow || ad.v < 25.0 { return clamp(pedal, -1.0, 1.0); }
        let v = m::max2(ad.v, 30.0);
        let r_coord = (G0 / v) * m::sin(ad.phi) * m::cos(ad.theta) + ad.p * m::tan(clamp(ad.alpha, -0.5, 0.8));
        if self.fx.pedal_direct && !ap.active {
            let a = self.fx.yaw_auth; let ndr = self.mom.ndr;
            let damp = if m::abs(ndr) > 1.0 { (i.yaw * self.fs.kr * (r_coord - ad.r)) / ndr } else { 0.0 };
            return clamp(pedal + clamp(damp, -a, a), -1.0, 1.0);
        }
        // right pedal, nose right: the relative wind then comes from the left of the nose, which is a negative beta
        let beta_cmd = -pedal * self.fs.beta_max * DEG;
        let r_cmd = r_coord + self.fs.kb * (ad.beta - beta_cmd);
        let rdot_des = self.fs.kr * (r_cmd - ad.r);
        let nreq = i.yaw * rdot_des - w.x * w.z * (i.pitch - i.roll);
        let ndr = self.mom.ndr;
        let mut rud = if m::abs(ndr) > 1.0 { (nreq - self.mom.nbase) / ndr } else { 0.0 };
        if self.law == Law::Conventional && !ap.active { rud = if m::abs(pedal) >= 0.03 { pedal } else { clamp(rud, -0.35, 0.35) }; }
        clamp(lerp(pedal, rud, if self.law == Law::Conventional { 1.0 } else { self.fcs.blend }), -1.0, 1.0)
    }

    pub fn fcs_update(&mut self, h: f64, inp: &Input) {
        let ap = self.ap_out;
        let ad = self.ad;
        let sp = clamp(inp.pitch, -1.0, 1.0); let sr = clamp(inp.roll, -1.0, 1.0); let sy = clamp(inp.yaw, -1.0, 1.0);
        let ap_stick = ap.active;
        let u_req = self.pitch_law(h, if ap_stick { 0.0 } else { sp }, &ap);
        self.fcs.u_req = u_req;
        let ail_cmd = self.roll_law(h, if ap_stick { 0.0 } else { sr }, &ap);
        let rud_cmd0 = self.yaw_law(h, if ap_stick && ap.pedal.is_some() { 0.0 } else { sy }, &ap);
        let mut rud_lim = 1.0;
        if let Some((v1, v2, min_frac)) = self.fs.rudder_limiter { rud_lim = lerp(1.0, min_frac, smoothstep(v1, v2, ad.ias)); }
        let rud_cmd = clamp(rud_cmd0, -rud_lim, rud_lim);

        let act = self.act;
        let elev_cmd; let mut trim_next = act.trim;
        let fx = self.fx;
        let has_trim = self.fs.trim_range.is_some();
        let ap_n = ap.active && ap.n_cmd.is_some();
        if self.fcs.conv && !ap_n {
            elev_cmd = clamp(u_req - act.trim, -1.0, 1.0);
            if self.law == Law::Conventional {
                if !self.wow && self.fcs.assist > 0.0 { if let Some(tt) = self.fcs.trim_target {
                    let rate = self.fs.assist_trim_rate * self.fcs.assist * fx.trim_rate;
                    let (lo, hi) = self.fs.trim_range.unwrap_or((f64::NAN, f64::NAN));
                    trim_next = move_toward(act.trim, clamp(tt, lo, hi), rate * h);
                } }
            } else if !self.wow && !fx.trim_frozen && has_trim {
                let (lo, hi) = self.fs.trim_range.unwrap();
                trim_next = move_toward(act.trim, clamp(u_req, lo, hi), 0.03 * h);
            }
        } else if has_trim {
            if !self.wow && !self.fcs.flare && !fx.trim_frozen {
                let (lo, hi) = self.fs.trim_range.unwrap();
                trim_next = move_toward(act.trim, clamp(u_req, lo, hi), self.fs.rate_trim * h);
            }
            elev_cmd = clamp(u_req - trim_next, -1.0, 1.0);
        } else { elev_cmd = clamp(u_req, -1.0, 1.0); }

        let mut tvc_cmd = 0.0;
        if let Some((max, arm)) = self.fs.tvc { if fx.tvc && self.pp.st.thrust > 1000.0 {
            let deficit = (u_req - (trim_next + elev_cmd)) * self.mom.mde;
            let per_unit = self.pp.st.thrust * arm * m::sin(max * DEG);
            tvc_cmd = clamp(deficit / per_unit, -1.0, 1.0);
            if self.wow { tvc_cmd *= 0.0; }
        } }
        let rs = fx.rate_scale;
        let f = &self.fs;
        let a = &mut self.act;
        a.elevator = move_toward(a.elevator, elev_cmd, f.rate_elevator * h * rs);
        a.aileron = move_toward(a.aileron, ail_cmd, f.rate_aileron * h * rs);
        a.rudder = move_toward(a.rudder, rud_cmd, f.rate_rudder * h * rs);
        a.trim = trim_next;
        a.tvc = move_toward(a.tvc, tvc_cmd, f.rate_tvc * h * rs);
    }
}
