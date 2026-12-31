//! Model events (`model._emit(type, info)`) as fixed records in a preallocated buffer. The host drains it after each
//! step and builds the JS info objects (src/sim/wasm adapter); codes below are the contract.

/// Event type (`_emit`'s first argument).
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ev {
    Warning = 1,      // code = Warn, a0 = on, a1 = index (fireHandle) or NaN
    Gear = 2,         // a0 = down, a1 = alternate (1/0, NaN = absent)
    Flaps = 3,        // a0 = index, a1 = label index, a2 = auto (1/0, NaN = absent)
    Reverser = 4,     // a0 = on
    Autopilot = 5,    // a0 = on, a1 = mode code (NaN: mode absent; -1: mode null), code = reason, a2 = refused
    Afterburner = 6,  // a0 = on
    Stall = 7,        // a0 = on
    Touchdown = 8,    // a0 vs, a1 onRunway, a2 pitch, a3 roll, code bits: 1 belly, 2 water, 4 ditched; a4 autopilot.on,
                      // a5 crashed at the emit (fixed wing: the adapter shows them to the handlers, delivered after the call)
    Takeoff = 9,      // a0 x, a1 z, a2 airspeed, a3 ias
    Ditch = 10,       // a0 vs, a1 pitch, a2 roll, a3 ias
    Crash = 11,       // code = reason, a0 cause, a1..a3 position, a4 hit handle (NaN), a5 kind
    Failure = 12,     // code = kind, a0 on, payload per kind (see failures.rs)
    Nav = 13,         // code = NavEv, a0 = on (athr: 0; NaN for the others)
    Afcs = 14,        // helicopter AFCS (SAS/FPS) switched: a0 = on
    Assist = 15,      // assisted flight UI message: code = AssistEv, payload per type (see AssistEv)
}

/// `'assist'` event types (`e.type`). Payload (a0..a2, NaN = field absent):
///   NoRunway: a0 why (0 'ground', 1 'none'); Approach: a0 runway end id (NaN: '' / off), a1 via (0 'button', 1 'gear',
///   2 'lever'), a2 off (1 = `{ off: true }`); Gear: a0 down; Flaps: a0 detent index of the label; Speedbrake: a0 on;
///   Landed: a0 runway end id (NaN: ''); the others carry nothing.
#[repr(u16)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AssistEv {
    Power = 0, Overspeed, PullUp, Gear, Flaps, Speedbrake, AtOff, Approach, NoRunway, GoAround, Landed, Hover, Rotate,
    TakeoffPower, Water, Obstacle, Forward,
}

pub const ASSIST_EV_NAMES: &[&str] = &[
    "power", "overspeed", "pullUp", "gear", "flaps", "speedbrake", "atOff", "approach", "noRunway", "goAround", "landed",
    "hover", "rotate", "takeoffPower", "water", "obstacle", "forward",
];

/// `'nav'` event types (`e.type`, fixedwing-autopilot.js): athr (`{ type: 'athr', on: false }`), end, hdg, unstable, hold (`on`: a hill in the approach), down.
#[repr(u16)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NavEv { Athr = 0, End, Hdg, Unstable, Hold, Down }

pub const NAV_EV_NAMES: &[&str] = &["athr", "end", "hdg", "unstable", "hold", "down"];

/// Warning keys (`warnings.*` and the warning-event `type`s).
#[repr(u16)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Warn {
    Stall = 0, Overspeed, Gear, Bank, SinkRate, PullUp, EngineFail, EngineFire, Hydraulic, GearUnsafe,
    LowEnergy, AlphaFloor, TogaLock, LowSpeed,
    // event-only types
    GearLocked, GearAltDown, ReverserInhibit, ApUnavailable, TailStrike, Apu, Rat, Epu, FireHandle,
    RestartUnavailable, RestartEnvelope, Relight, ApuEnvelope, NoEmergency, TailRotor,
    // helicopter
    LowRotor, HighRotor, Overtorque, Vrs, LowFuel, Engine,
}

pub const WARN_NAMES: &[&str] = &[
    "stall", "overspeed", "gear", "bank", "sinkRate", "pullUp", "engineFail", "engineFire", "hydraulic", "gearUnsafe",
    "lowEnergy", "alphaFloor", "togaLock", "lowSpeed",
    "gearLocked", "gearAltDown", "reverserInhibit", "apUnavailable", "tailStrike", "apu", "rat", "epu", "fireHandle",
    "restartUnavailable", "restartEnvelope", "relight", "apuEnvelope", "noEmergency", "tailRotor",
    "lowRotor", "highRotor", "overtorque", "vrs", "lowFuel", "engine",
];

#[derive(Clone, Copy, Debug)]
pub struct Event {
    pub ev: Ev,
    pub code: u16,
    pub a: [f64; 6],
}

pub const EVENT_CAP: usize = 256;
const NAN6: [f64; 6] = [f64::NAN; 6];

/// Fixed-capacity buffer (no allocation after creation). Overflow keeps the count of dropped events.
pub struct Events {
    pub buf: [Event; EVENT_CAP],
    pub len: usize,
    pub dropped: usize,
}

impl Default for Events {
    fn default() -> Self { Events { buf: [Event { ev: Ev::Warning, code: 0, a: NAN6 }; EVENT_CAP], len: 0, dropped: 0 } }
}

impl Events {
    #[inline]
    pub fn push(&mut self, ev: Ev, code: u16, a: &[f64]) {
        if self.len >= EVENT_CAP { self.dropped += 1; return; }
        let mut v = NAN6;
        v[..a.len()].copy_from_slice(a);
        self.buf[self.len] = Event { ev, code, a: v };
        self.len += 1;
    }
    pub fn clear(&mut self) { self.len = 0; self.dropped = 0; }
    pub fn as_slice(&self) -> &[Event] { &self.buf[..self.len] }
}

#[inline]
pub fn b(x: bool) -> f64 { if x { 1.0 } else { 0.0 } }
