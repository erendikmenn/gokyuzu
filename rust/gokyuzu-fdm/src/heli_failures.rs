//! The failures.js model hooks of helicopter.js (`_failNormalize`, `_failApply`, `_failInfo`, `_failPhase`,
//! `_failRandomOpts`, `_failFrame`, `_failCommand`, `failEngine`): engine (one T700 out), engineAll (autorotation),
//! fire (the engine fails after the delay unless shut down; handle + extinguisher), tailRotor ('drive' / 'fixed').
use crate::events::{b, Ev, Warn};
use crate::failures::{self as fl, FailCause, FailInfo, FailInput, FailModel, FailOpts, FailureManager, Kind, Phase, Rng};
use crate::helicopter::{HFire, HelicopterModel, TrFail};
use crate::jsmath as m;

impl HelicopterModel {
    pub fn failures_inject(&mut self, kind: Kind, o: &FailInput) -> bool { fl::inject(self, kind, o) }
    pub fn failures_clear(&mut self, kind: Option<Kind>) { fl::clear(self, kind); }
    pub fn failures_supports(&self, kind: Kind) -> bool { fl::supports(self, kind) }
    pub(crate) fn failures_frame(&mut self, dt: f64) { fl::frame(self, dt); }
    pub(crate) fn failures_reset(&mut self) { fl::reset(self); }

    /// Engine failure (i = 0 or 1, None = both); failed = false restores it. Emits 'warning' {type: 'engine', on}.
    pub fn fail_engine(&mut self, i: Option<usize>, failed: bool) {
        if failed {
            let kind = if i.is_none() { Kind::EngineAll } else { Kind::Engine };
            let index = i.unwrap_or(0) as f64;
            fl::inject(self, kind, &FailInput { index: Some(index), ..Default::default() });
        } else {
            let k = if i.is_none() { None } else if self.failures.has(Kind::EngineAll) { Some(Kind::EngineAll) } else { Some(Kind::Engine) };
            fl::clear(self, k);
        }
        let on = self.engines.iter().any(|e| !e.running);
        self.emit(Ev::Warning, Warn::Engine as u16, &[b(on)]);
    }

    pub(crate) fn fail_info_update(&mut self) {
        let i = if self.fire[0].on && !self.fire[0].handle { 0 } else if self.fire[1].on && !self.fire[1].handle { 1 } else { -1 };
        self.fail_info.fire_index = i;
        self.fail_info.fire_unhandled = i >= 0;
    }

    /// Fire timers (per frame): the engine fails after the delay unless shut down; handle → agent → out after 4 s.
    pub(crate) fn fail_frame(&mut self, dt: f64) {
        for i in 0..2 {
            if !self.fire[i].on { continue; }
            self.fire[i].t += dt;
            let f = self.fire[i];
            if !f.handle && self.engines[i].running && f.t >= f.delay {
                self.engines[i].running = false; self.engines[i].cause = FailCause::Fire;
                fl::set(self, Kind::Engine, FailOpts { index: i as i32, restartable: false, cause: FailCause::Fire, ..Default::default() });
            }
            if self.fire[i].handle {
                self.fire[i].ext += dt;
                if self.fire[i].ext >= 4.0 {
                    self.fire[i].on = false; self.fire[i].handle = false;
                    fl::drop(self, Kind::Fire, FailInfo::Extinguished);
                    self.fail_info_update();
                }
            }
        }
    }

    /// 'fireHandle' / 'emergency': the first unhandled fire gets the handle (engine shut down, agent discharged).
    pub(crate) fn fail_command(&mut self) -> bool {
        let Some(i) = (0..2).find(|&i| self.fire[i].on && !self.fire[i].handle) else {
            self.emit(Ev::Warning, Warn::NoEmergency as u16, &[1.0]);
            return false;
        };
        self.fire[i].handle = true; self.fire[i].ext = 0.0;
        if self.engines[i].running {
            self.engines[i].running = false; self.engines[i].cause = FailCause::Shutdown;
            fl::set(self, Kind::Engine, FailOpts { index: i as i32, restartable: false, cause: FailCause::Shutdown, ..Default::default() });
        }
        self.emit(Ev::Warning, Warn::FireHandle as u16, &[1.0, i as f64]);
        self.fail_info_update();
        true
    }
}

impl FailModel for HelicopterModel {
    fn fm(&mut self) -> &mut FailureManager { &mut self.failures }
    fn fm_ref(&self) -> &FailureManager { &self.failures }

    fn fail_normalize(&self, kind: Kind, o: &FailInput) -> Option<FailOpts> {
        let index = o.index.unwrap_or(0.0);
        let cause = o.cause.unwrap_or(FailCause::Failure);
        match kind {
            Kind::Engine => if index == 0.0 || index == 1.0 {
                Some(FailOpts { index: index as i32, restartable: false, cause, ..Default::default() })
            } else { None },
            Kind::EngineAll => Some(FailOpts { restartable: false, cause, ..Default::default() }),
            Kind::Fire => if index == 0.0 || index == 1.0 {
                let delay = match o.delay { Some(d) if crate::js::is_finite(d) => m::max2(0.0, d), _ => 30.0 };
                Some(FailOpts { index: index as i32, delay, ..Default::default() })
            } else { None },
            Kind::TailRotor => Some(FailOpts { mode: if o.mode == Some("fixed") { 1 } else { 0 }, ..Default::default() }),
            // hydraulic / gear: not modelled on the UH-60 (fixed gear, transmission-driven hydraulics)
            _ => None,
        }
    }

    fn fail_apply(&mut self, kind: Kind, o: &FailOpts, on: bool) {
        match kind {
            Kind::Engine => {
                let e = &mut self.engines[o.index as usize];
                e.running = !on;
                e.cause = if on { o.cause } else { FailCause::None };
            }
            Kind::EngineAll => for e in self.engines.iter_mut() { e.running = !on; e.cause = if on { o.cause } else { FailCause::None }; },
            Kind::Fire => {
                if on { self.fire[o.index as usize] = HFire { on: true, t: 0.0, delay: o.delay, handle: false, ext: 0.0 }; }
                else { for f in self.fire.iter_mut() { f.on = false; f.handle = false; } }
            }
            Kind::TailRotor => {
                self.tr_fail = if on { if o.mode == 1 { TrFail::Fixed } else { TrFail::Drive } } else { TrFail::None };
                self.tr_ped = self.s.c_ped;
            }
            _ => {}
        }
        if !on && self.failures.size() == 0 {
            for e in self.engines.iter_mut() { e.running = true; e.cause = FailCause::None; }
            for f in self.fire.iter_mut() { f.on = false; f.handle = false; }
            self.tr_fail = TrFail::None;
        }
        self.fail_info_update();
    }

    fn fail_phase(&self) -> Phase {
        if self.crashed || self.contact { return Phase::Parked; }
        let v = m::hypot2(self.velocity.x, self.velocity.z);
        let vs = self.velocity.y;
        if self.air_time < 60.0 && self.agl < 150.0 { return Phase::Takeoff; }
        if vs < -2.0 && (self.agl < 300.0 || v < 25.0) { return Phase::Approach; }
        if vs > 2.5 { return Phase::Climb; }
        if vs < -2.5 { return Phase::Descent; }
        Phase::Cruise
    }

    fn fail_random_opts(&mut self, kind: Kind, rng: Option<&mut Rng>, _phase: Phase) -> Option<FailOpts> {
        let out = self.engines.iter().any(|e| !e.running);
        match kind {
            Kind::Engine | Kind::Fire => {
                if out { return None; }
                Some(match rng { Some(r) => FailOpts { index: if r.next() < 0.5 { 0 } else { 1 }, ..Default::default() }, None => FailOpts::default() })
            }
            Kind::EngineAll => if out { None } else { Some(FailOpts::default()) },
            Kind::TailRotor => {
                if self.tr_fail != TrFail::None { return None; }
                Some(match rng { Some(r) => FailOpts { mode: if r.next() < 0.6 { 0 } else { 1 }, ..Default::default() }, None => FailOpts::default() })
            }
            _ => None,
        }
    }

    fn emit_failure(&mut self, kind: Kind, on: bool, o: &FailOpts, info: FailInfo) {
        let a = fl::failure_payload(kind, on, o, info);
        self.emit(Ev::Failure, kind as u16, &a);
    }

    fn crashed_or_ditched(&self) -> bool { self.crashed }
}
