//! src/flight/fixedwing-aero.js: lift curve with flap / slat increments, rounded stall, post-stall toward the flat
//! plate, drag polar, ground effect, stability and control derivatives.
use crate::json::Json;
use crate::jsmath as m;
use crate::util::{clamp, lerp, smoothstep, Table, DEG, PI};
use alloc::vec::Vec;

/// One flap detent (the keys flapConfig interpolates; a missing key is 0 there, `a[k] ?? d`).
#[derive(Clone, Debug, Default)]
pub struct Detent {
    pub d_cl: Option<f64>,
    pub d_clmax: Option<f64>,
    pub d_cd: Option<f64>,
    pub d_cm: Option<f64>,
    pub value: Option<f64>,
    pub slats: Option<f64>,
    pub d_alpha_stall: Option<f64>,
    pub vfe: Option<f64>,
    pub time: Option<f64>,
    pub label: usize,
}

pub fn detents_from(spec: &Json) -> Vec<Detent> {
    spec.get("flapDetents").as_arr().iter().enumerate().map(|(i, d)| Detent {
        d_cl: d.f("dCL"), d_clmax: d.f("dCLmax"), d_cd: d.f("dCD"), d_cm: d.f("dCm"), value: d.f("value"), slats: d.f("slats"),
        d_alpha_stall: d.f("dAlphaStall"), vfe: d.f("vfe"), time: d.f("time"), label: i,
    }).collect()
}

#[derive(Clone, Copy, Debug, Default)]
pub struct FlapCfg { pub d_cl: f64, pub d_clmax: f64, pub d_cd: f64, pub d_cm: f64, pub flap: f64, pub slats: f64, pub d_alpha_stall: f64 }

pub fn flap_config(det: &[Detent], c: f64, out: &mut FlapCfg) {
    let n = det.len();
    let c = clamp(c, 0.0, (n - 1) as f64);
    let i = m::min2(m::floor(c), if (n as i64) - 2 < 0 { 0.0 } else { (n - 2) as f64 }) as usize;
    let t = if n > 1 { c - i as f64 } else { 0.0 };
    let (a, b) = (&det[i], &det[core::cmp::min(i + 1, n - 1)]);
    let g = |x: Option<f64>, y: Option<f64>| lerp(x.unwrap_or(0.0), y.unwrap_or(0.0), t);
    out.d_cl = g(a.d_cl, b.d_cl);
    out.d_clmax = g(a.d_clmax, b.d_clmax);
    out.d_cd = g(a.d_cd, b.d_cd);
    out.d_cm = g(a.d_cm, b.d_cm);
    out.flap = g(a.value, b.value);
    out.slats = g(a.slats, b.slats);
    out.d_alpha_stall = g(a.d_alpha_stall, b.d_alpha_stall);
}

#[derive(Clone, Copy, Debug, Default)]
pub struct LiftParams {
    pub cla: f64, pub d_cl: f64, pub clmax: f64, pub clmin: f64,
    pub alpha_stall: f64, pub alpha_knee: f64, pub alpha_stall_neg: f64, pub alpha_knee_neg: f64,
}

/// Input of drag() / moments() (the JS `_aeroSt` object).
#[derive(Clone, Copy, Debug, Default)]
pub struct AeroSt {
    pub alpha: f64, pub beta: f64, pub mach: f64, pub qbar: f64,
    pub phat: f64, pub qhat: f64, pub rhat: f64,
    pub cl: f64, pub phi_ge: f64, pub gear: f64, pub spoilers: f64, pub speedbrake: f64,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Coeffs {
    pub cm: f64, pub cmde: f64, pub cl: f64, pub cn: f64, pub cy: f64, pub cydr: f64,
    pub clda: f64, pub cndr: f64, pub cnda: f64, pub cldr: f64,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct DragOut { pub cd: f64, pub k: f64 }

pub struct Aero {
    pub ar: f64, pub s: f64, pub b: f64, pub c: f64,
    k0: f64, round: f64, round_neg: f64, drop: f64, cd90: f64, alpha0: f64,
    clalpha: f64, clalpha_mach: Table, clmax: f64, clmax_mach: Table, clmin: f64,
    kmach: Table, cd0: Option<Table>, cd0_scalar: f64, gear_cd: f64, spoiler_cd: f64, speedbrake_cd: f64,
    mdd: Option<f64>, suction: Option<(f64, f64)>, cyb_drag: f64,
    cma: Table, cm0: f64, pub(crate) cmq: f64, cm_stall: f64, cm_high_alpha: Option<(f64, f64)>, cm_spoiler: f64,
    cmde: Table, pub(crate) clp: f64, clp_stall_loss: f64, cnb: f64, cnb_high_alpha_loss: f64, cnb_alpha: f64,
    clb: f64, clr: f64, wing_drop: f64, cnr: f64, cnp: f64, cyb: f64, cydr: f64, roll_qref: Option<f64>,
    clda: f64, clda_mach: Table, cndr: f64, cnda: f64, cldr: f64,
    pub spoiler_cl: f64, pub ground_effect_lift: f64, pub cmalpha_num: Option<f64>,
}

fn truthy_opt(o: Option<f64>) -> Option<f64> { o.filter(|v| crate::js::truthy(*v)) }

impl Aero {
    pub(crate) fn set_drag_curve(&mut self, curve: &[f64]) -> bool {
        let Some(Table::Tab { y, .. }) = &mut self.cd0 else { return false; };
        if y.len() != curve.len() || curve.iter().any(|v| !v.is_finite() || *v <= 0.0) { return false; }
        y.copy_from_slice(curve);
        true
    }

    pub fn new(spec: &Json) -> Aero {
        let a = spec.get("aero");
        let s = spec.f_or("wingArea", f64::NAN);
        let b = spec.f_or("span", f64::NAN);
        let c = spec.f_or("chord", f64::NAN);
        let ar = (b * b) / s;
        let k0 = match a.f("K") { Some(k) => k, None => 1.0 / (PI * ar * a.f_or("oswald", 0.8)) };
        let round = a.f_or("stallRound", 2.0) * DEG;
        let round_neg = a.f("stallRoundNeg").or(a.f("stallRound")).unwrap_or(2.0) * DEG;
        let cd0_mach = a.get("CD0Mach");
        let suction = if a.get("suction").truthy() { Some((a.get("suction").at(0).num().unwrap_or(f64::NAN), a.get("suction").at(1).num().unwrap_or(f64::NAN))) } else { None };
        let cmha = a.get("CmHighAlpha");
        Aero {
            ar, s, b, c, k0, round, round_neg,
            drop: a.f_or("postStallDrop", 2.0),
            cd90: a.f_or("CD90", 1.6),
            alpha0: a.f_or("alpha0", 0.0) * DEG,
            clalpha: a.f_or("CLalpha", f64::NAN),
            clalpha_mach: Table::or(a.get("CLalphaMach"), &Json::Null, 1.0),
            clmax: a.f_or("CLmax", f64::NAN),
            clmax_mach: Table::or(a.get("CLmaxMach"), &Json::Null, 1.0),
            clmin: a.f_or("CLmin", -0.8),
            kmach: Table::or(a.get("KMach"), &Json::Null, 1.0),
            cd0: if cd0_mach.truthy() { Table::from_json(cd0_mach) } else { None },
            cd0_scalar: a.f_or("CD0", f64::NAN),
            gear_cd: a.f_or("gearCD", 0.015),
            spoiler_cd: a.f_or("spoilerCD", 0.05),
            speedbrake_cd: a.f_or("speedbrakeCD", 0.05),
            mdd: truthy_opt(a.f("mdd")),
            suction,
            cyb_drag: m::abs(a.f_or("CYb", 0.8)),
            cma: Table::or(a.get("CmalphaMach"), a.get("Cmalpha"), f64::NAN),
            cm0: a.f_or("Cm0", 0.0),
            cmq: a.f_or("Cmq", -10.0),
            cm_stall: a.f_or("CmStall", -0.5),
            cm_high_alpha: if cmha.truthy() { Some((cmha.f_or("k", f64::NAN), cmha.f_or("alpha", f64::NAN))) } else { None },
            cm_spoiler: a.f_or("CmSpoiler", 0.0),
            cmde: Table::or(a.get("CmdeMach"), a.get("Cmde"), f64::NAN),
            clp: a.f_or("Clp", -0.4),
            clp_stall_loss: a.f_or("ClpStallLoss", 0.7),
            cnb: a.f_or("Cnb", 0.1),
            cnb_high_alpha_loss: a.f_or("CnbHighAlphaLoss", 0.6),
            cnb_alpha: a.f_or("CnbAlpha", 25.0),
            clb: a.f_or("Clb", -0.08),
            clr: a.f_or("Clr", 0.1),
            wing_drop: a.f_or("wingDrop", 0.02),
            cnr: a.f_or("Cnr", -0.15),
            cnp: a.f_or("Cnp", -0.03),
            cyb: a.f_or("CYb", -0.8),
            cydr: a.f_or("CYdr", 0.1),
            roll_qref: truthy_opt(a.f("rollQref")),
            clda: a.f_or("Clda", 0.06),
            clda_mach: Table::or(a.get("CldaMach"), &Json::Null, 1.0),
            cndr: a.f_or("Cndr", 0.05),
            cnda: a.f_or("Cnda", 0.0),
            cldr: a.f_or("Cldr", 0.0),
            spoiler_cl: a.f_or("spoilerCL", 0.6),
            ground_effect_lift: a.f_or("groundEffectLift", 0.1),
            cmalpha_num: a.f("Cmalpha"),
        }
    }

    pub fn lift_params(&self, mach: f64, cfg: &FlapCfg, out: &mut LiftParams) {
        out.cla = self.clalpha * self.clalpha_mach.interp(mach);
        out.d_cl = cfg.d_cl;
        out.clmax = (self.clmax + cfg.d_clmax) * self.clmax_mach.interp(mach);
        out.clmin = self.clmin;
        let a_lin = self.alpha0 + (out.clmax - out.d_cl) / out.cla;
        out.alpha_stall = a_lin + self.round;
        out.alpha_knee = a_lin - self.round;
        let a_neg = self.alpha0 + (out.clmin - out.d_cl) / out.cla;
        out.alpha_stall_neg = a_neg - self.round_neg;
        out.alpha_knee_neg = a_neg + self.round_neg;
    }

    pub fn cl(&self, alpha: f64, lp: &LiftParams) -> f64 {
        let plate = self.cd90 * m::sin(alpha) * m::cos(alpha);
        if alpha > lp.alpha_knee {
            if alpha < lp.alpha_stall {
                let d = lp.alpha_stall - alpha;
                return lp.clmax - (lp.cla * d * d) / (4.0 * self.round);
            }
            let post = lp.clmax - self.drop * (alpha - lp.alpha_stall);
            let w = smoothstep(lp.alpha_stall, lp.alpha_stall + 50.0 * DEG, alpha);
            return m::max2(post, plate) * (1.0 - w) + plate * w;
        }
        if alpha < lp.alpha_knee_neg {
            if alpha > lp.alpha_stall_neg {
                let d = alpha - lp.alpha_stall_neg;
                return lp.clmin + (lp.cla * d * d) / (4.0 * self.round_neg);
            }
            let post = lp.clmin + self.drop * (lp.alpha_stall_neg - alpha);
            let w = smoothstep(-lp.alpha_stall_neg, -lp.alpha_stall_neg + 50.0 * DEG, -alpha);
            return m::min2(post, plate) * (1.0 - w) + plate * w;
        }
        lp.cla * (alpha - self.alpha0) + lp.d_cl
    }

    pub fn ground_effect(&self, h: f64) -> f64 {
        let hb = m::max2(h, 0.1) / self.b;
        if hb > 1.5 { return 1.0; }
        // Hoerner-Borst / Lan-Roskam: k = 33 (h/b)^1.5, as hb·√hb (fixedwing-aero.js groundEffect)
        let k = 33.0 * hb * m::sqrt(hb);
        k / (1.0 + k)
    }

    pub fn drag(&self, st: &AeroSt, cfg: &FlapCfg, lp: &LiftParams, out: &mut DragOut) -> f64 {
        let (alpha, mach) = (st.alpha, st.mach);
        let cl = st.cl;
        let k = self.k0 * self.kmach.interp(mach);
        let base = match &self.cd0 { Some(t) => t.interp(mach), None => self.cd0_scalar };
        let mut cd0 = base + cfg.d_cd + st.gear * self.gear_cd + st.spoilers * self.spoiler_cd + st.speedbrake * self.speedbrake_cd;
        if let Some(mdd) = self.mdd {
            let mcrit = mdd - 0.108 - 0.1 * (cl - 0.5);
            if mach > mcrit { cd0 += m::min2(0.1, 20.0 * m::pow(mach - mcrit, 4.0)); }
        }
        let mut cdi = k * cl * cl * st.phi_ge;
        if let Some((s0, s1)) = self.suction {
            if alpha > 0.0 {
                let loss = smoothstep(s0 * DEG, s1 * DEG, alpha);
                let full = cl * m::tan(m::min2(alpha, 80.0 * DEG));
                if full > cdi { cdi += (full - cdi) * loss; }
            }
        }
        let mut cd = cd0 + cdi;
        let a_abs = m::abs(alpha);
        let a_s = if alpha >= 0.0 { lp.alpha_stall } else { -lp.alpha_stall_neg };
        let sep = smoothstep(a_s - self.round, a_s + 12.0 * DEG, a_abs);
        if sep > 0.0 {
            let sa = m::sin(a_abs);
            let plate = cd0 + self.cd90 * sa * sa;
            if plate > cd { cd += (plate - cd) * sep; }
        }
        // sideslip drag, smooth in β (fixedwing-aero.js)
        let sb = m::sin(st.beta);
        cd += 0.9 * self.cyb_drag * sb * sb;
        out.cd = cd;
        out.k = k;
        cd
    }

    pub fn moments(&self, st: &AeroSt, cfg: &FlapCfg, lp: &LiftParams, out: &mut Coeffs) {
        let (alpha, beta, mach) = (st.alpha, st.beta, st.mach);
        let a_abs = m::abs(alpha);
        let sa = m::sin(alpha);
        let cma = self.cma.interp(mach);
        let mut cm = self.cm0 + cfg.d_cm + cma * sa + self.cmq * st.qhat;
        let over = m::max2(0.0, alpha - lp.alpha_stall);
        cm += self.cm_stall * m::min2(over, 30.0 * DEG);
        if let Some((k, a)) = self.cm_high_alpha { cm += k * m::max2(0.0, alpha - a * DEG); }
        let under = m::max2(0.0, lp.alpha_stall_neg - alpha);
        cm += -self.cm_stall * m::min2(under, 30.0 * DEG);
        cm += self.cm_spoiler * st.spoilers;
        out.cm = cm;
        out.cmde = self.cmde.interp(mach) * (1.0 - 0.45 * smoothstep(25.0 * DEG, 70.0 * DEG, a_abs));
        let post = smoothstep(lp.alpha_stall - 1.0 * DEG, lp.alpha_stall + 8.0 * DEG, alpha);
        let clp = self.clp * (1.0 - self.clp_stall_loss * post);
        let cnb = self.cnb * (1.0 - self.cnb_high_alpha_loss * smoothstep(self.cnb_alpha * DEG, (self.cnb_alpha + 25.0) * DEG, a_abs));
        out.cl = self.clb * m::sin(beta) + clp * st.phat + self.clr * st.rhat;
        if post > 0.0 { out.cl += self.wing_drop * post * clamp(m::sin(beta) * 8.0 + st.phat * 25.0, -1.0, 1.0); }
        out.cn = cnb * m::sin(beta) + self.cnr * st.rhat + self.cnp * st.phat;
        out.cy = self.cyb * m::sin(beta);
        out.cydr = self.cydr;
        let ae = match self.roll_qref { Some(q) => 1.0 / (1.0 + st.qbar / q), None => 1.0 };
        out.clda = self.clda * ae * (1.0 - 0.6 * post) * self.clda_mach.interp(mach);
        out.cndr = self.cndr * (1.0 - 0.5 * smoothstep(30.0 * DEG, 70.0 * DEG, a_abs));
        out.cnda = self.cnda;
        out.cldr = self.cldr;
    }
}
