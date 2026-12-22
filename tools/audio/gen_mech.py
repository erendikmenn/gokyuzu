"""Mechanical sounds that follow a movement in the simulation step by step (src/audio/mechanics.js): gear lever, doors, leg
locks, wheels stopped in the bay, strut, burner gate, hand-worked and pneumatic canopies, the UH-60's cabin doors and
stabilator, engine flame-out and light-up, the A320's PTU, carbon brakes, the boom in the receptacle.

All synthesised; no source gives their spectra, so modes, pitches and levels are estimates from how the parts are built
(steel hooks and locks: short, bright; thin doors: low, damped; hydraulic and electric motors: tones of the shaft).
Usage: python3 tools/audio/gen_mech.py [name ...]     (writes assets/audio/common/<name>.wav; then encode.py)
"""
import sys

import numpy as np

from dsp import N, SR, bump, circ_filter, fade, hp, lp, place_events, spectral_noise, tvec, write_wav
from synth import Family, band_am, broadband, comp_tone, metal_clunk, noise_burst, thump

TAU = 2 * np.pi
R = np.random.default_rng


def put(y, x, t, a=1.0):
    i = N(t)
    x = x[:max(0, len(y) - i)]
    y[i:i + len(x)] += a * x / (np.max(np.abs(x)) + 1e-9)


def hiss(dur, rng, f0, width=1.0, attack=0.02, decay=0.3, hold=0.0):
    return noise_burst(dur, rng, lambda f: bump(f, f0, width) * hp(f, 150, 2), attack=attack, decay=decay, hold=hold)


# ------------------------------------------------------------------------------------------------ one-shots
def gear_lever(s=101):
    """Lever pulled out of its gate, then against the stop."""
    r, y = R(s), np.zeros(N(0.45))
    put(y, metal_clunk(r, 0.15, [(1500, 0.01, 1), (2900, 0.007, 0.6)], strike_ms=0.5), 0, 0.4)
    put(y, metal_clunk(r, 0.3, [(330, 0.03, 1), (760, 0.02, 0.8), (1700, 0.012, 0.5)], strike_ms=1.2), 0.14, 1)
    return fade(y, 0.0005, 0.1)


def gear_door(s=102):
    """Doors reach their open stop: thin panels, low and damped, a short rattle of the rods."""
    r, y = R(s), np.zeros(N(0.7))
    put(y, metal_clunk(r, 0.5, [(105, 0.07, 1), (190, 0.05, 0.8), (420, 0.03, 0.4)], strike_ms=5), 0, 1)
    put(y, metal_clunk(r, 0.3, [(520, 0.03, 1), (1250, 0.015, 0.5)], strike_ms=1.5), 0.05, 0.3)
    put(y, metal_clunk(r, 0.3, [(480, 0.03, 1), (1100, 0.015, 0.5)], strike_ms=1.5), 0.11, 0.16)
    return fade(y, 0.001, 0.15)


def gear_door_shut(s=103):
    """Doors close: two dull blows and their hooks."""
    r, y = R(s), np.zeros(N(0.9))
    for t, a, k in ((0, 1, 1.0), (0.13, 0.7, 1.12)):
        put(y, metal_clunk(r, 0.55, [(82 * k, 0.09, 1), (155 * k, 0.07, 0.8), (300 * k, 0.04, 0.5)], strike_ms=6), t, a)
        put(y, metal_clunk(r, 0.2, [(900 * k, 0.015, 1), (1900, 0.01, 0.6)], strike_ms=1), t + 0.05, 0.22 * a)
    return fade(y, 0.001, 0.2)


def gear_locks(s=104):
    """Three down-locks, the nose leg first."""
    r, y = R(s), np.zeros(N(1.5))
    for t, a, k in ((0, 0.7, 1.35), (0.27, 1, 1.0), (0.42, 0.9, 1.06)):
        put(y, metal_clunk(r, 0.8, [(74 * k, 0.14, 1), (132 * k, 0.1, 0.9), (250 * k, 0.07, 0.7), (470 * k, 0.045, 0.5), (900 * k, 0.025, 0.35)], strike_ms=4), t, a)
        put(y, thump(0.35, 36 * k, 0.07), t, 0.6 * a)
        put(y, metal_clunk(r, 0.3, [(640, 0.03, 1), (1500, 0.015, 0.6)], strike_ms=1.2), t + 0.06, 0.3 * a)
    return fade(y, 0.001, 0.25)


def leg_locks(s=129):
    """737: both main legs at 92 % of the travel, the nose leg below the pilots at 95 % (0.27 s later)."""
    r, y = R(s), np.zeros(N(1.5))
    for t, a, k in ((0, 0.85, 0.92), (0.09, 0.8, 0.97), (0.27, 1, 1.3)):
        put(y, metal_clunk(r, 0.8, [(74 * k, 0.14, 1), (132 * k, 0.1, 0.9), (250 * k, 0.07, 0.7), (470 * k, 0.045, 0.5), (900 * k, 0.025, 0.35)], strike_ms=4), t, a)
        put(y, thump(0.35, 36 * k, 0.07), t, 0.6 * a)
        put(y, metal_clunk(r, 0.3, [(640, 0.03, 1), (1500, 0.015, 0.6)], strike_ms=1.2), t + 0.06, 0.3 * a)
    return fade(y, 0.001, 0.25)


def brake_lever(s=130):
    """737 auto speedbrake: an electric motor drives the lever back through its slot until it strikes the UP stop."""
    r, y = R(s), np.zeros(N(1.2))
    n = N(0.62)
    t = tvec(n)
    f = 330 * (1 - np.exp(-t / 0.05)) * (1 - 0.12 * t / 0.62)
    ph = TAU * np.cumsum(f) / SR
    whirr = sum(np.sin(k * ph + 0.7 * k) / k ** 0.7 for k in range(1, 10)) * (1 + 0.4 * np.sin(TAU * 27 * t))
    env = np.minimum(1, t / 0.02) * np.minimum(1, (0.62 - t) / 0.02)
    put(y, (whirr + 1.4 * spectral_noise(n, lambda fr: bump(fr, 1500, 1.1), r)) * env, 0, 0.42)
    put(y, metal_clunk(r, 0.35, [(290, 0.035, 1), (680, 0.022, 0.8), (1500, 0.012, 0.6)], strike_ms=1.2), 0.6, 1)
    put(y, metal_clunk(r, 0.2, [(820, 0.015, 1), (2100, 0.008, 0.6)], strike_ms=0.6), 0.655, 0.35)
    return fade(y, 0.002, 0.2)


def wheel_stow(s=105):
    """Airliner: the wheels, braked on the way up, rub to a stand in the bay, then the legs meet their stops under the floor."""
    r, y = R(s), np.zeros(N(1.7))
    n = N(1.0)
    t = tvec(n)
    spin = np.cumsum(38 * (1 - t / 1.0) ** 1.2) / SR
    rub = spectral_noise(n, lambda f: bump(f, 260, 0.9), r) * (1 + 0.7 * np.sin(TAU * spin)) * np.minimum(1, t / 0.06) * (1 - t) ** 0.8
    put(y, rub, 0, 0.35)
    put(y, thump(0.5, 40, 0.1, r, 0.05), 0.85, 1)
    put(y, metal_clunk(r, 0.6, [(88, 0.1, 1), (160, 0.07, 0.8), (350, 0.04, 0.5)], strike_ms=5), 0.86, 0.8)
    return fade(y, 0.002, 0.25)


def strut(s=106):
    """Oleo strut takes the weight: oil and nitrogen through the orifice, the airframe rattles after it."""
    r, y = R(s), np.zeros(N(1.0))
    put(y, hiss(0.8, r, 1500, 1.2, 0.03, 0.14), 0, 0.55)
    put(y, thump(0.4, 28, 0.09), 0.01, 0.6)
    for k in range(7):
        put(y, metal_clunk(r, 0.12, [(r.uniform(300, 700), 0.015, 1), (r.uniform(1100, 2400), 0.008, 0.7)], strike_ms=0.8), 0.05 + 0.045 * k + r.uniform(0, 0.02), 0.4 * 0.72 ** k)
    return fade(y, 0.001, 0.2)


def throttle_gate(s=107):
    r, y = R(s), np.zeros(N(0.2))
    put(y, metal_clunk(r, 0.15, [(620, 0.012, 1), (1350, 0.009, 0.9), (2900, 0.005, 0.5)], strike_ms=0.7), 0, 1)
    put(y, metal_clunk(r, 0.1, [(1900, 0.005, 1), (3600, 0.003, 0.6)], strike_ms=0.3), 0.022, 0.35)
    return fade(y, 0.0004, 0.05)


def thrust_notch(s=132):
    """A320 thrust levers: a sprung roller drops into the notch of its sector under the pedestal cover. Dull and soft."""
    r, y = R(s), np.zeros(N(0.2))
    put(y, metal_clunk(r, 0.1, [(1450, 0.006, 1), (2600, 0.004, 0.5)], strike_ms=0.8), 0, 0.35)
    put(y, metal_clunk(r, 0.15, [(290, 0.016, 1), (610, 0.012, 0.8), (1250, 0.007, 0.4)], strike_ms=1.6), 0.014, 1)
    return fade(y, 0.0004, 0.05)


def canopy_handle(s=108):
    """NF-5: the locking handle swings over centre and drives the hooks along both rails by hand."""
    r, y = R(s), np.zeros(N(1.0))
    put(y, metal_clunk(r, 0.2, [(1250, 0.012, 1), (2700, 0.008, 0.6)], strike_ms=0.6), 0, 0.35)
    scrape = spectral_noise(N(0.28), lambda f: bump(f, 1800, 0.8), r) * band_am(N(0.28), r, 0.5, 20, 90) * np.hanning(N(0.28))
    put(y, scrape, 0.06, 0.22)
    for k in range(4):
        put(y, metal_clunk(r, 0.3, [(210 + 25 * k, 0.05, 1), (480, 0.03, 0.8), (1150, 0.015, 0.5)], strike_ms=1.5), 0.3 + 0.028 * k, 1 - 0.15 * k)
    return fade(y, 0.0005, 0.2)


def engine_out(s=109):
    """The flame goes out: a soft pop, then the breath of the jet collapses."""
    r = R(s)
    y = np.zeros(N(1.4))
    put(y, thump(0.4, 46, 0.07), 0, 1)
    put(y, noise_burst(1.3, r, lambda f: bump(f, 170, 1.3), attack=0.004, decay=0.28), 0, 0.7)
    return fade(y, 0.001, 0.3)


def engine_light(s=110):
    """Igniters snap a few times, then the fuel catches with a soft whoomp."""
    r = R(s)
    y = np.zeros(N(2.2))
    for k in range(5):
        put(y, metal_clunk(r, 0.05, [(3100, 0.002, 1), (5200, 0.0015, 0.8)], strike_ms=0.15), 0.02 + 0.13 * k, 0.16)
    put(y, thump(0.7, 34, 0.16), 0.62, 1)
    put(y, noise_burst(1.5, r, lambda f: bump(f, 130, 1.4), attack=0.16, decay=0.38), 0.6, 0.8)
    return fade(y, 0.001, 0.4)


def door_handle(s=111):
    """UH-60 cabin door: the latch handle turns, two pins leave the frame."""
    r, y = R(s), np.zeros(N(0.6))
    put(y, metal_clunk(r, 0.2, [(700, 0.02, 1), (1600, 0.012, 0.8), (3100, 0.006, 0.4)], strike_ms=0.8), 0, 0.7)
    put(y, metal_clunk(r, 0.3, [(260, 0.03, 1), (610, 0.02, 0.8), (1400, 0.012, 0.5)], strike_ms=1.5), 0.13, 1)
    return fade(y, 0.0005, 0.15)


def door_stop(s=112):
    """The door runs against the stop of its rail."""
    r, y = R(s), np.zeros(N(0.7))
    put(y, metal_clunk(r, 0.6, [(120, 0.09, 1), (225, 0.07, 0.8), (510, 0.04, 0.5), (980, 0.02, 0.3)], strike_ms=5), 0, 1)
    put(y, metal_clunk(r, 0.3, [(190, 0.05, 1), (430, 0.03, 0.6)], strike_ms=4), 0.09, 0.3)
    return fade(y, 0.001, 0.2)


def door_latch(s=113):
    r, y = R(s), np.zeros(N(0.7))
    put(y, metal_clunk(r, 0.6, [(135, 0.07, 1), (260, 0.05, 0.9), (590, 0.03, 0.6)], strike_ms=4), 0, 1)
    put(y, metal_clunk(r, 0.2, [(820, 0.015, 1), (1900, 0.01, 0.8), (3500, 0.005, 0.4)], strike_ms=0.7), 0.04, 0.5)
    return fade(y, 0.001, 0.2)


def refuel_latch(s=114):
    """Boom nozzle slides down the slipway into the receptacle behind the pilot; the toggles take it."""
    r, y = R(s), np.zeros(N(1.1))
    n = N(0.35)
    put(y, spectral_noise(n, lambda f: bump(f, 900, 1.0), r) * band_am(n, r, 0.6, 15, 80) * np.linspace(0.2, 1, n), 0, 0.3)
    put(y, metal_clunk(r, 0.6, [(98, 0.1, 1), (185, 0.08, 0.9), (390, 0.05, 0.6), (850, 0.025, 0.4)], strike_ms=4), 0.35, 1)
    put(y, metal_clunk(r, 0.25, [(560, 0.025, 1), (1350, 0.012, 0.7)], strike_ms=1), 0.49, 0.45)
    return fade(y, 0.002, 0.25)


def refuel_release(s=115):
    r, y = R(s), np.zeros(N(0.9))
    put(y, metal_clunk(r, 0.4, [(240, 0.04, 1), (560, 0.03, 0.8), (1300, 0.012, 0.5)], strike_ms=1.5), 0, 0.9)
    put(y, hiss(0.7, r, 1900, 1.1, 0.005, 0.13), 0.02, 0.4)
    put(y, thump(0.3, 52, 0.05), 0.03, 0.6)
    return fade(y, 0.0005, 0.2)


def slats(s=116):
    """F-4: the outer-wing slats are thrown out (or pulled in) by their hydraulic cylinders at once."""
    r, y = R(s), np.zeros(N(0.9))
    put(y, hiss(0.6, r, 2400, 1.0, 0.03, 0.16), 0, 0.3)
    put(y, metal_clunk(r, 0.5, [(115, 0.07, 1), (215, 0.05, 0.8), (470, 0.03, 0.5)], strike_ms=4), 0.24, 1)
    put(y, metal_clunk(r, 0.5, [(121, 0.07, 1), (228, 0.05, 0.8), (495, 0.03, 0.5)], strike_ms=4), 0.29, 0.7)
    return fade(y, 0.002, 0.2)


def chute(s=117):
    """F-4: brake parachute. The spring door of the tail cone, the bag and lines run out, the canopy fills with a blow."""
    r, y = R(s), np.zeros(N(2.8))
    put(y, metal_clunk(r, 0.4, [(310, 0.03, 1), (720, 0.02, 0.8), (1600, 0.01, 0.4)], strike_ms=1), 0, 0.35)
    put(y, noise_burst(0.8, r, lambda f: bump(f, 1500, 1.3) * hp(f, 250, 2), attack=0.25, decay=0.2), 0.12, 0.35)
    for k in range(9):                                       # line stows let go one after another
        put(y, noise_burst(0.06, r, lambda f: bump(f, 1100, 0.9) * hp(f, 200, 2), attack=0.001, decay=0.015), 0.2 + 0.055 * k + r.uniform(0, 0.02), 0.3)
    put(y, noise_burst(0.9, r, lambda f: bump(f, 170, 1.2) * hp(f, 40, 2), attack=0.03, decay=0.18), 0.85, 0.9)      # the canopy fills
    put(y, thump(0.6, 34, 0.12), 0.88, 1.0)
    for k, a in enumerate((0.55, 0.4, 0.25, 0.15)):          # and breathes before it settles
        put(y, noise_burst(0.3, r, lambda f: bump(f, 420, 1.2) * hp(f, 60, 2), attack=0.02, decay=0.07), 1.12 + 0.21 * k, a)
    return fade(y, 0.001, 0.4)


def chute_drop(s=118):
    """The handle lets the riser go."""
    r, y = R(s), np.zeros(N(0.7))
    put(y, metal_clunk(r, 0.5, [(260, 0.04, 1), (610, 0.025, 0.8), (1450, 0.012, 0.5)], strike_ms=1), 0, 1)
    put(y, noise_burst(0.5, r, lambda f: bump(f, 700, 1.2) * hp(f, 100, 2), attack=0.02, decay=0.12), 0.05, 0.35)
    return fade(y, 0.0008, 0.2)


# ------------------------------------------------------------------------------------------------ loops
def chute_flutter(s=127, L=3.0):
    """Ribbon canopy in the wake: cloth that beats, uneven."""
    n, r = N(L), R(s)
    y = broadband(n, r, lambda f: bump(f, 260, 1.1) * hp(f, 50, 2), 0, 0.9, 11)
    return y + broadband(n, r, lambda f: bump(f, 1300, 1.0), -9, 0.9, 17)


def canopy_air(s=120, L=2.0):
    """F-4: compressed air flows into the canopy cylinder."""
    n, r = N(L), R(s)
    y = broadband(n, r, lambda f: bump(f, 3300, 1.0) * hp(f, 300, 2), 0, 0.2, 4)
    return y + broadband(n, r, lambda f: bump(f, 620, 0.35), -11, 0.4, 5)


def canopy_damper(s=121, L=2.0):
    """NF-5: lifted by hand against springs and a hydraulic damper: oil through a small hole, dry hinges."""
    n, r = N(L), R(s)
    y = broadband(n, r, lambda f: bump(f, 1100, 1.1), 0, 0.5, 2.5)
    for f0, d in ((410, -9), (655, -13)):
        a = Family(n, r, f0, wander=0.03, fc=3)
        y += comp_tone(n, r, a.base, d, hay=0.4, hay_f=a.f, hay_bw=0.02, am_depth=0.8, am_fc=3)
    return y


def door_slide(s=122, L=1.5):
    """UH-60 cabin door on its rollers: dry rolling, the joints of the rail, a loose panel."""
    n, r = N(L), R(s)
    y = broadband(n, r, lambda f: bump(f, 340, 1.2) + 0.4 * bump(f, 1700, 0.8), 0, 0.35, 9)
    k = metal_clunk(r, 0.12, [(300, 0.02, 1), (720, 0.012, 0.8), (1600, 0.006, 0.4)], strike_ms=1.2)
    k = k / np.max(np.abs(k))
    return y + 5 * place_events(n, [N(t) for t in (0.05, 0.21, 0.42, 0.58, 0.79, 0.95, 1.16, 1.33)], k, [1, .5, .9, .6, 1, .5, .8, .6])


def ptu(s=123, L=2.2):
    """A320 power transfer unit: a hydraulic motor-pump that catches, pushes the pressure up, stalls and starts again."""
    n, r = N(L), R(s)
    y = np.zeros(n)
    for t0, amp in ((0.0, 1.0), (L / 2, 0.94)):
        m = N(0.62)
        t = tvec(m)
        f = 150 + 190 * (1 - np.exp(-t / 0.07)) - 120 * np.clip((t - 0.38) / 0.24, 0, 1) ** 1.5
        ph = TAU * np.cumsum(f) / SR
        saw = sum(np.sin(k * ph + 0.4 * k) / k ** 0.8 for k in range(1, 12))
        env = np.minimum(1, t / 0.03) * np.clip((0.62 - t) / 0.2, 0, 1) ** 1.3
        b = saw * env * (1 + 0.35 * np.sin(TAU * 38 * t)) + 0.8 * spectral_noise(m, lambda fr: bump(fr, 1300, 1.0), r) * env
        y += place_events(n, [N(t0)], b, [amp])
    return circ_filter(y, lambda f: hp(f, 90, 2) * lp(f, 3200, 2) * (1 + 1.2 * bump(f, 620, 0.4)))


def brake_moan(s=124, L=3.0):
    """Carbon discs at walking pace: stick-slip of the stack against the axle, a few low notes that come and go."""
    n, r = N(L), R(s)
    y = broadband(n, r, lambda f: bump(f, 420, 1.2), -12, 0.3, 6)
    for f0, d, fc in ((142, 0, 1.2), (213, -4, 0.9), (355, -8, 1.6)):
        a = Family(n, r, f0, wander=0.02, fc=1.5)
        for k, dk in ((1, 0), (2, -6), (3, -12)):
            y += comp_tone(n, r, a.order_phase(k), d + dk, hay=0.25, hay_f=a.f * k, hay_bw=0.02, am_depth=0.75, am_fc=fc)
    return y


def refuel_flow(s=125, L=3.0):
    """Three tonnes a minute through the pipe behind the cockpit."""
    n, r = N(L), R(s)
    y = broadband(n, r, lambda f: bump(f, 240, 1.1) + 0.45 * bump(f, 1500, 1.0), 0, 0.25, 3)
    a = Family(n, r, 176, wander=0.01, fc=1)
    return y + comp_tone(n, r, a.base, -10, hay=0.5, hay_f=a.f, hay_bw=0.02)


def stab_motor(s=126, L=2.0):
    """UH-60 stabilator: two electric screw actuators, slightly apart."""
    n, r = N(L), R(s)
    y = broadband(n, r, lambda f: bump(f, 2600, 1.0), -14, 0.2, 8)
    for f0 in (612, 619):
        a = Family(n, r, f0, wander=0.004, fc=1.5)
        for k, d in ((1, -3), (2, -7), (3, -12), (5, -18)):
            y += comp_tone(n, r, a.order_phase(k), d, hay=0.15, hay_f=a.f * k, hay_bw=0.01)
    return y


def trim_wheel(s=131, L=3.125):
    """737 stabilizer trim wheels at 0.96 turns a second (as in the model): the chain ticks over its sprocket, the folded crank
    knocks once a turn, the far wheel runs along a little later."""
    n, r = N(L), R(s)
    tick = metal_clunk(r, 0.09, [(430, 0.012, 1), (980, 0.009, 0.9), (2150, 0.005, 0.6)], strike_ms=0.7)
    knock = metal_clunk(r, 0.16, [(210, 0.025, 1), (520, 0.016, 0.8), (1300, 0.008, 0.5)], strike_ms=1.2)
    y = 0.05 * broadband(n, r, lambda f: bump(f, 700, 1.3), 0, 0.3, 12)
    turns, teeth = 3, 14
    for wheel, late, a in ((0, 0, 1), (1, 0.021, 0.55)):
        at = [(k + r.uniform(-0.09, 0.09)) * L / (turns * teeth) + late + 0.01 for k in range(turns * teeth)]
        y = y + place_events(n, [N(t % L) for t in at], tick / np.max(np.abs(tick)), [a * r.uniform(0.6, 1) for _ in at])
        y = y + place_events(n, [N((k * L / turns + 0.13 + late) % L) for k in range(turns)], knock / np.max(np.abs(knock)), [1.3 * a] * turns)
    return y


SHOTS = dict(leg_locks=-20, brake_lever=-23, gear_lever=-24, gear_door=-22, gear_door_shut=-22, gear_locks=-20, wheel_stow=-21, strut=-21, throttle_gate=-26, thrust_notch=-27, canopy_handle=-23,
             chute=-19, chute_drop=-23, engine_out=-20, engine_light=-19, door_handle=-24, door_stop=-22, door_latch=-22, refuel_latch=-20, refuel_release=-22, slats=-22)
LOOPS = ('canopy_air', 'canopy_damper', 'door_slide', 'ptu', 'brake_moan', 'refuel_flow', 'stab_motor', 'chute_flutter', 'trim_wheel')
OWN = {'chute': 'f4', 'chute_drop': 'f4', 'chute_flutter': 'f4', 'leg_locks': 'b737', 'brake_lever': 'b737', 'trim_wheel': 'b737', 'thrust_notch': 'a320neo'}      # (all others belong to every aircraft: common/)


def main(names=()):
    for name in names or [*SHOTS, *LOOPS]:
        write_wav(f"{OWN.get(name, 'common')}/{name}.wav", globals()[name](), target_lufs=SHOTS.get(name, -20), loop=name in LOOPS)


if __name__ == '__main__':
    main(sys.argv[1:])
