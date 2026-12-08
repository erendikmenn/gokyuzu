//! src/flight/failures.js: failure bookkeeping, events and the random scheduler, shared by the fixed-wing and helicopter
//! models. The model side (normalize / apply / phase / random options) is the [`FailModel`] trait.
use crate::events::{b, Ev};
use crate::jsmath as m;

/// FAILURE_KINDS, same order (the code in events and the index of `FailureManager::active`).
#[repr(u16)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind { Engine = 0, EngineAll, Fire, Hydraulic, Gear, TailRotor }
pub const KINDS: [Kind; 6] = [Kind::Engine, Kind::EngineAll, Kind::Fire, Kind::Hydraulic, Kind::Gear, Kind::TailRotor];

/// Engine failure causes ('failure' | 'flameout' | 'fire' | 'shutdown'); any other string the caller passes is `Other`.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum FailCause { #[default] None = 0, Failure, Flameout, Fire, Shutdown, Other }

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Which { #[default] All = 0, Nose, Left, Right }

/// Normalised failure options (the JS `o` object). Fields a kind does not use stay at their defaults.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct FailOpts {
    pub index: i32,
    pub restartable: bool,
    pub cause: FailCause,
    pub delay: f64,
    /// hydraulic systems as a bit mask over the type's hydSystems order (bit i = hydSystems[i])
    pub systems: u8,
    pub which: Which,
    pub alternate: bool,
    /// tailRotor: 0 'drive', 1 'fixed'
    pub mode: u8,
    pub random: bool,
}

/// Raw `inject(kind, opts)` input (the adapter converts the JS object; `None` = absent / undefined).
#[derive(Clone, Copy, Debug, Default)]
pub struct FailInput<'a> {
    /// `o.index` when Number.isInteger
    pub index: Option<f64>,
    pub restartable: Option<bool>,
    /// `o.cause` when truthy
    pub cause: Option<FailCause>,
    /// `o.delay` (any number; NaN / ±Infinity → default)
    pub delay: Option<f64>,
    /// `String(o.systems)` when truthy
    pub systems: Option<&'a str>,
    /// `o.which` when truthy
    pub which: Option<&'a str>,
    /// `o.alternate` (`!== false`)
    pub alternate: Option<bool>,
    pub mode: Option<&'a str>,
    pub random: bool,
}

/// Info added to a model-made failure event (`extinguished` / `restarted`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FailInfo { None = 0, Extinguished = 2, Restarted = 4 }

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Mode { #[default] Off = 0, Rare, Realistic }

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase { Parked = 0, Takeoff, Climb, Cruise, Descent, Approach }

pub const RANDOM_MIN_ELAPSED: f64 = 60.0;

/// MIX rows: engine, engineAll, fire, hydraulic, gear, tailRotor (FAILURE_KINDS order).
const MIX_RARE: [f64; 6] = [0.4, 0.05, 0.15, 0.2, 0.2, 0.15];
const MIX_TAKEOFF: [f64; 6] = [0.55, 0.1, 0.15, 0.1, 0.0, 0.1];
const MIX_CLIMB: [f64; 6] = [0.5, 0.05, 0.1, 0.25, 0.1, 0.1];
const MIX_CRUISE: [f64; 6] = [0.45, 0.02, 0.1, 0.3, 0.15, 0.1];
const MIX_DESCENT: [f64; 6] = [0.4, 0.02, 0.1, 0.3, 0.2, 0.1];
const MIX_APPROACH: [f64; 6] = [0.3, 0.1, 0.05, 0.15, 0.45, 0.1];

/// Failure hazard per hour.
pub fn failure_rate(mode: Mode, phase: Phase) -> f64 {
    if phase == Phase::Parked { return 0.0; }
    match mode {
        Mode::Rare => 2.0,
        Mode::Realistic => match phase { Phase::Takeoff => 3.0, Phase::Climb => 0.8, Phase::Cruise => 0.2, Phase::Descent => 0.3, Phase::Approach => 1.2, Phase::Parked => 0.0 },
        Mode::Off => 0.0,
    }
}

/// mulberry32 (failures.js makeRng).
#[derive(Clone, Copy, Debug, Default)]
pub struct Rng { pub a: u32 }
impl Rng {
    pub fn new(seed: u32) -> Rng { Rng { a: seed } }
    pub fn seed(&mut self, s: u32) { self.a = s; }
    pub fn next(&mut self) -> f64 {
        self.a = self.a.wrapping_add(0x6d2b79f5);
        let mut t = self.a;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        ((t ^ (t >> 14)) as f64) / 4294967296.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Source { #[default] Auto, Manual }

#[derive(Clone, Copy, Debug)]
pub struct LastFailure { pub kind: Kind, pub t: f64, pub phase: Phase }

#[derive(Clone, Copy, Debug, Default)]
pub struct RandomFailures {
    pub mode: Mode,
    pub suspended: bool,
    pub source: Source,
    pub elapsed: f64,
    pub last: Option<LastFailure>,
    pub count: u32,
    pub acc: f64,
    pub host_hold: bool,
    pub rng: Rng,
    /// What `globalThis.__game` says when it drives this model (`None`: no game host, as in Node): (settings.failures
    /// mode, onboarding.tutorialActive). Written by the adapter.
    pub host: Option<(Mode, bool)>,
}

impl RandomFailures {
    pub fn seed(&mut self, n: u32) { self.rng.seed(n); if self.source == Source::Auto { self.source = Source::Manual; } }
    pub fn reset(&mut self) { self.elapsed = 0.0; self.acc = 0.0; }
    fn read_host(&mut self) {
        match self.host { None => { self.host_hold = false; } Some((mode, hold)) => { self.mode = mode; self.host_hold = hold; } }
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct FailureManager {
    pub active: [Option<FailOpts>; 6],
    pub random: RandomFailures,
}

impl FailureManager {
    /// `seed`: the initial mulberry32 state (`(Date.now() ^ 0x9e3779b9) >>> 0` in the JS; the host passes it).
    /// Unlike `RandomFailures::seed` it leaves `source` alone (JS constructor semantics).
    pub fn new(seed: u32) -> FailureManager {
        let mut m = FailureManager::default();
        m.random.rng = Rng::new(seed);
        m
    }
    pub fn has(&self, k: Kind) -> bool { self.active[k as usize].is_some() }
    pub fn size(&self) -> usize { self.active.iter().filter(|a| a.is_some()).count() }
}

/// The model hooks of failures.js.
pub trait FailModel {
    fn fm(&mut self) -> &mut FailureManager;
    fn fm_ref(&self) -> &FailureManager;
    fn fail_normalize(&self, kind: Kind, o: &FailInput) -> Option<FailOpts>;
    fn fail_apply(&mut self, kind: Kind, o: &FailOpts, on: bool);
    fn fail_phase(&self) -> Phase;
    /// rng None: feasibility only (Some(default) = FEASIBLE).
    fn fail_random_opts(&mut self, kind: Kind, rng: Option<&mut Rng>, phase: Phase) -> Option<FailOpts>;
    fn emit_failure(&mut self, kind: Kind, on: bool, o: &FailOpts, info: FailInfo);
    fn crashed_or_ditched(&self) -> bool;
}

/// Event payload of 'failure' { kind, on, ...o, ...info }: code = kind, a0 on, a1 index, a2 restartable / alternate,
/// a3 cause / which / systems mask / tail rotor mode, a4 delay, a5 flags (1 random, 2 extinguished, 4 restarted).
pub fn failure_payload(kind: Kind, on: bool, o: &FailOpts, info: FailInfo) -> [f64; 6] {
    let n = f64::NAN;
    let flags = (if o.random { 1.0 } else { 0.0 }) + info as u8 as f64;
    match kind {
        Kind::Engine => [b(on), o.index as f64, b(o.restartable), o.cause as u8 as f64, n, flags],
        Kind::EngineAll => [b(on), n, b(o.restartable), o.cause as u8 as f64, n, flags],
        Kind::Fire => [b(on), o.index as f64, n, n, o.delay, flags],
        Kind::Hydraulic => [b(on), n, n, o.systems as f64, n, flags],
        Kind::Gear => [b(on), n, b(o.alternate), o.which as u8 as f64, n, flags],
        Kind::TailRotor => [b(on), n, n, o.mode as f64, n, flags],
    }
}
pub const EV_FAILURE: Ev = Ev::Failure;

pub fn supports<M: FailModel>(md: &M, kind: Kind) -> bool { md.fail_normalize(kind, &FailInput::default()).is_some() }

pub fn inject<M: FailModel>(md: &mut M, kind: Kind, input: &FailInput) -> bool {
    let Some(mut o) = md.fail_normalize(kind, input) else { return false };
    if input.random { o.random = true; }
    if md.fm_ref().has(kind) { off(md, kind, false); }
    md.fm().active[kind as usize] = Some(o);
    md.fail_apply(kind, &o, true);
    md.emit_failure(kind, true, &o, FailInfo::None);
    true
}

pub fn clear<M: FailModel>(md: &mut M, kind: Option<Kind>) {
    match kind {
        None => { for k in KINDS { if md.fm_ref().has(k) { off(md, k, true); } } }
        Some(k) => { if md.fm_ref().has(k) { off(md, k, true); } }
    }
}

fn off<M: FailModel>(md: &mut M, kind: Kind, emit: bool) {
    let o = md.fm().active[kind as usize].take().unwrap();
    md.fail_apply(kind, &o, false);
    if emit { md.emit_failure(kind, false, &o, FailInfo::None); }
}

/// `_set`: the model changed a failure by itself.
pub fn set<M: FailModel>(md: &mut M, kind: Kind, o: FailOpts) {
    md.fm().active[kind as usize] = Some(o);
    md.emit_failure(kind, true, &o, FailInfo::None);
}
pub fn drop<M: FailModel>(md: &mut M, kind: Kind, info: FailInfo) {
    let Some(o) = md.fm().active[kind as usize].take() else { return };
    md.emit_failure(kind, false, &o, info);
}

pub fn frame<M: FailModel>(md: &mut M, dt: f64) { tick(md, dt); }
pub fn reset<M: FailModel>(md: &mut M) { clear(md, None); md.fm().random.reset(); }

fn mix_of(mode: Mode, phase: Phase) -> &'static [f64; 6] {
    if mode == Mode::Rare { return &MIX_RARE; }
    match phase { Phase::Takeoff => &MIX_TAKEOFF, Phase::Climb => &MIX_CLIMB, Phase::Cruise => &MIX_CRUISE, Phase::Descent => &MIX_DESCENT,
        Phase::Approach => &MIX_APPROACH, Phase::Parked => &MIX_CRUISE }
}

fn tick<M: FailModel>(md: &mut M, dt: f64) {
    if !(dt > 0.0) { return; }
    let r = &mut md.fm().random;
    r.elapsed += dt;
    r.acc += dt;
    if r.acc < 1.0 { return; }
    let step = r.acc;
    r.acc = 0.0;
    if r.source == Source::Auto { r.read_host(); }
    let mode = r.mode;
    let (susp, hold, elapsed) = (r.suspended, r.host_hold, r.elapsed);
    if mode == Mode::Off || susp || hold || md.crashed_or_ditched() { return; }
    if elapsed < RANDOM_MIN_ELAPSED || md.fm_ref().size() > 0 { return; }
    let phase = md.fail_phase();
    let lam = failure_rate(mode, phase) / 3600.0;
    if lam <= 0.0 { return; }
    let x = md.fm().random.rng.next();
    if x >= 1.0 - m::exp(-lam * step) { return; }
    fire(md, mode, phase);
}

/// Pick a kind for the phase and inject it.
pub fn fire<M: FailModel>(md: &mut M, mode: Mode, phase: Phase) -> Option<Kind> {
    let mix = mix_of(mode, phase);
    let mut total = 0.0;
    for k in KINDS { if mix[k as usize] > 0.0 && md.fail_random_opts(k, None, phase).is_some() { total += mix[k as usize]; } }
    if total <= 0.0 { return None; }
    let mut r = md.fm().random.rng.next() * total;
    for k in KINDS {
        if !(mix[k as usize] > 0.0) { continue; }
        if md.fail_random_opts(k, None, phase).is_none() { continue; }
        r -= mix[k as usize];
        if r > 0.0 { continue; }
        let mut rng = md.fm().random.rng;
        let o = md.fail_random_opts(k, Some(&mut rng), phase);
        md.fm().random.rng = rng;
        if let Some(o) = o {
            if inject_opts(md, k, &o) {
                let rf = &mut md.fm().random;
                rf.last = Some(LastFailure { kind: k, t: rf.elapsed, phase });
                rf.count += 1;
                return Some(k);
            }
        }
        return None;
    }
    None
}

/// The random path injects `{ ...o, random: true }`: normalize sees the drawn fields (hydraulic systems / gear side are
/// already normal form) and fills the defaults the draw left out.
fn inject_opts<M: FailModel>(md: &mut M, kind: Kind, drawn: &FailOpts) -> bool {
    let input = FailInput { index: Some(drawn.index as f64), restartable: Some(drawn.restartable), alternate: Some(drawn.alternate),
        random: true, ..Default::default() };
    let Some(mut o) = md.fail_normalize(kind, &input) else { return false };
    if kind == Kind::Hydraulic { o.systems = drawn.systems; }
    if kind == Kind::Gear { o.which = drawn.which; }
    if kind == Kind::TailRotor { o.mode = drawn.mode; }
    o.random = true;
    if md.fm_ref().has(kind) { off(md, kind, false); }
    md.fm().active[kind as usize] = Some(o);
    md.fail_apply(kind, &o, true);
    md.emit_failure(kind, true, &o, FailInfo::None);
    true
}
