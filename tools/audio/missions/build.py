"""The mission sounds (assets/audio/missions/): synthesised here, or cut from the raw takes of prompts.json.

    python3 -W ignore tools/audio/missions/build.py [name …]     then tools/audio/encode.py --check missions

Sources of the figures
  siren        E 57 motor siren: 9 ports, 2800 rpm, 420 Hz, 101 dB(A) at 30 m, up in 3.5 to 4 s, down in about 30 s (data sheets
               of Hörmann and Hebert). The speed-up and run-down are played by the game (rate and level), the loop is full speed.
  bell         an alarm bell's partials as in b737/fire_bell; 12 blows a second and the hall are estimates
  uav          a 2-blade propeller on a small flat twin, 6000 rpm (estimate): 200 Hz blade tone, 100 Hz firing
  breath       NASA NESC-RP-18-01320 (Pilot Breathing Assessment): 12 breaths a minute on the ground, 18 at take-off, 24 at high g;
               in : out 1 : 2 at rest to 1 : 1 at work; straining: breath held about 3 s, out and in within 0.5 to 1 s
  snorkel      a 7.5 hp submersible pump (S-70 / UH-60 water system manual), 400 Hz motor and six blades (estimates)
  the rest     cut from generated takes: levels and lengths after the event (tank empty in 3 to 4.5 s, snorkel pump, hoist)
"""
import os
import sys

import numpy as np
from scipy import signal

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
from dsp import (N, SR, bq, bump, butter, circ_filter, exp_decay, fade, fm_phase, haystack, hp, limit_peaks, lp,  # noqa: E402
                 make_loop_seamless, modal, peak_db, place_events, poisson_times, rms, shaped_burst, slow_noise,
                 spectral_noise, tone, tvec, undb, write_wav)
from eleven import takes  # noqa: E402

RNG = lambda s: np.random.default_rng(20261224 + s)   # noqa: E731


def cut(name, i, a, b, fin=0.01, fout=0.05):
    return fade(takes(name)[i][N(a):N(b)], fin, fout)


# ------------------------------------------------------------------------------------------------- the alert base
def siren():
    """Full speed, 3 s = 140 turns of the rotor. The chopped air is a rounded pulse train; no two ports are alike, so the
    turn itself (46.7 Hz) stands beside every harmonic; the air roars with the ports."""
    n, r = N(3), RNG(1)
    t = tvec(n)
    turn = 2800 / 60
    ports = 1 + 0.05 * r.standard_normal(9)
    ph = (turn * t) % 1
    which = (ph * 9).astype(int) % 9
    saw = (ph * 9) % 1
    pulse = np.where(saw < 0.5, np.sin(np.pi * saw / 0.5) ** 0.8, 0) * ports[which]
    pulse -= pulse.mean()
    body = circ_filter(pulse, lambda f: hp(f, 260, 1) * lp(f, 2600, 1) * peak_db(f, 1260, 5, 0.5) * peak_db(f, 2500, 3, 0.35))
    air = spectral_noise(n, lambda f: hp(f, 500) * lp(f, 5000), r) * (0.35 + np.maximum(pulse, 0))
    flutter = 1 + 0.05 * slow_noise(n, 5, r)
    return (body / rms(body) + 0.09 * air / rms(air)) * flutter


def bell():
    """An electric alarm bell in a concrete hall: 36 blows in 3 s, the ring of each runs into the next ones."""
    n, r = N(3), RNG(2)
    k = N(1.6)
    blow = np.zeros(k); blow[:N(0.0006)] = 1
    ring = modal(blow, [(642, 0.5, 1.0), (1498, 0.42, 1.3), (1511, 0.38, 0.9), (2610, 0.3, 1.1), (3925, 0.2, 0.8), (5410, 0.12, 0.5), (7100, 0.06, 0.3)])
    tap = shaped_burst(N(0.012), r, lambda f: hp(f, 1500) * lp(f, 9000)) * exp_decay(N(0.012), 0.002)
    ring /= np.max(np.abs(ring)); ring[:len(tap)] += 0.25 * tap / np.max(np.abs(tap))
    times = (np.arange(36) / 12 + r.normal(0, 0.0025, 36)) * SR
    x = place_events(n, times, ring, 1 + 0.12 * r.standard_normal(36))
    room = spectral_noise(n, lambda f: hp(f, 250) * lp(f, 3500, 1), r) * exp_decay(n, 0.42)
    room[:N(0.012)] = 0
    wet = np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(room / np.sqrt(np.sum(room ** 2))), n)
    return x / rms(x) + 0.55 * wet / rms(wet)


# ---------------------------------------------------------------------------------------------------- the mask
def level(x, target_db):
    """A breath's loudest tenth of a second at target_db (rms): one level for every take."""
    k = N(0.1)
    top = max(rms(x[i:i + k]) for i in range(0, max(1, len(x) - k), k // 4))
    return x * undb(target_db) / top


def masked(x, bright=0.0):
    """The rubber cup over nose and mouth and the intercom behind it: no rumble, a soft hollow at 450 Hz, little above 6 kHz."""
    y = butter(x, 'highpass', 220, 2)
    y = bq(y, 'peak', 460, 1.1, 2.5)
    y = bq(y, 'highshelf', 3800, 0.7, bright)
    return butter(y, 'lowpass', 7200, 2)


def flow(x, dur, rise, fall):
    """The course of a breath over a take's steady hiss: noise grows with the flow, the flow rises quickly and runs out."""
    n = N(dur)
    t = np.linspace(0, 1, n)
    y = x[:n] if len(x) >= n else np.pad(x, (0, n - len(x)))
    return y * np.clip(t / rise, 0, 1) ** 1.2 * np.clip((1 - t) / fall, 0, 1) ** 1.6


def valve(seed, soft=1.0):
    """The rubber flap of the inhalation valve against its seat."""
    n, r = N(0.05), RNG(seed)
    hit = np.zeros(n); hit[:N(0.0009)] = 1
    y = modal(hit, [(740 * (1 + 0.06 * r.standard_normal()), 0.006, 1), (1880, 0.004, 0.9), (3350, 0.0025, 0.6)])
    y = y / np.max(np.abs(y)) + 0.12 * shaped_burst(n, r, lambda f: hp(f, 900) * lp(f, 6000)) * exp_decay(n, 0.005)
    return fade(y, 0.0004, 0.02) * soft


def breath(kind, i):
    """in / out at rest, at work and between two strains (in the game: src/missions/systems/sound/breath.js)."""
    P = {
        'calm_in': [('regulator', 0, 2.62, 1.45), ('gas_mask', 1, 2.95, 1.45), ('gas_mask', 0, 0.05, 1.4)],
        'calm_out': [('regulator', 0, 10.1, 1.7), ('gas_mask', 0, 8.33, 1.9), ('gas_mask', 1, 8.72, 1.8)],
        'work_in': [('regulator', 0, 4.30, 0.85), ('regulator', 0, 7.64, 0.9), ('gas_mask', 0, 0.05, 0.85)],
        'work_out': [('regulator', 0, 5.42, 1.0), ('regulator', 0, 6.60, 0.95), ('gas_mask', 0, 2.64, 1.05)],
        'hard_in': [('regulator', 0, 7.68, 0.42), ('gas_mask', 0, 0.12, 0.45), ('regulator', 0, 4.36, 0.44)],
        'hard_out': [('gas_mask_heavy', 0, 5.0, 0.32), ('gas_mask_heavy', 0, 6.48, 0.30), ('gas_mask_heavy', 0, 8.68, 0.31)],
    }[kind]
    src, k, a, dur = P[i]
    x = takes(src)[k][N(a):N(a + dur)]
    inward = kind.endswith('in')
    y = masked(x, 3.0 if inward else -5.0)
    y = flow(y, dur, 0.18 if inward else 0.07, 0.35 if inward else 0.75)
    y = level(y, {'calm': -26, 'work': -20, 'hard': -15}[kind[:4]])
    if inward:                                           # the valve opens with the flow and falls shut after it
        v = valve(10 + i, undb(-19 if kind[:4] == 'calm' else -14))
        y = np.concatenate([np.zeros(N(0.03)), y, np.zeros(N(0.05))])
        y[N(0.012):N(0.012) + len(v)] += v
        y[-len(v):] += 0.7 * valve(20 + i, undb(-21 if kind[:4] == 'calm' else -16))
    return fade(y, 0.001, 0.01)


# ------------------------------------------------------------------------------------------------------- combat
def chaff():
    """Two cartridges of the dispenser in the tail, through the airframe: a dull knock each, the bundle's rattle."""
    n, r = N(0.42), RNG(30)
    y = np.zeros(n)
    for t0, a in ((0.0, 1.0), (0.13, 0.85)):
        i = N(t0); m = n - i
        t = tvec(m)
        thump = np.sin(2 * np.pi * (62 * t + 95 * 0.03 * (1 - np.exp(-t / 0.03)))) * np.exp(-t / 0.045)
        knock = modal(np.concatenate([np.ones(N(0.0008)), np.zeros(m - N(0.0008))]), [(310, 0.02, 1), (840, 0.012, 0.7), (1650, 0.007, 0.4)])
        puff = shaped_burst(m, r, lambda f: hp(f, 400) * lp(f, 2600)) * np.exp(-t / 0.05)
        y[i:] += a * (thump + 0.6 * knock / np.max(np.abs(knock)) + 0.16 * puff)
    return fade(y, 0.0006, 0.05)


def missile_away():
    """Off the rail: the latch and the igniter crack, then the motor tears away; gone after two seconds and a half."""
    roar = takes('missile_away')[1][N(0.13):N(2.75)]
    t = tvec(len(roar))
    roar = butter(roar, 'highpass', 45, 2) * np.exp(-np.maximum(t - 0.35, 0) / 0.55)
    r = RNG(31)
    m = N(0.09)
    crack = shaped_burst(m, r, lambda f: hp(f, 300) * lp(f, 9000)) * exp_decay(m, 0.009)
    latch = modal(np.concatenate([np.ones(N(0.0007)), np.zeros(N(0.12))]), [(420, 0.03, 1), (1130, 0.022, 0.8), (2740, 0.012, 0.6)])
    y = limit_peaks(roar / np.max(np.abs(roar)) * 0.9, -2, 0.6)
    y[:N(0.03)] *= np.linspace(0, 1, N(0.03)) ** 2
    y = np.concatenate([np.zeros(N(0.035)), y])
    y[:len(latch)] += 0.45 * latch / np.max(np.abs(latch))
    y[N(0.03):N(0.03) + m] += 0.8 * crack / np.max(np.abs(crack))
    return fade(y, 0.0005, 0.3)


def missile_pass():
    """Faster than sound: nothing, then its bow and tail shock a few milliseconds apart, then the hiss going away."""
    x = takes('missile_pass')[1]
    tail = butter(x[N(0.72):N(2.5)], 'highpass', 90, 2)
    t = tvec(len(tail))
    tail = tail / np.max(np.abs(tail)) * np.exp(-t / 0.42)
    n = N(0.02)
    s = np.linspace(1, -1, N(0.006))                     # the N wave of a slim body some 100 m away: about 6 ms
    shock = np.zeros(n); shock[N(0.001):N(0.001) + len(s)] = s
    shock = butter(shock, 'lowpass', 9000, 1)
    y = 0.5 * np.concatenate([np.zeros(N(0.004)), tail])
    y[:N(0.03)] *= np.linspace(0, 1, N(0.03))
    y[:n] += shock
    return fade(y, 0.0003, 0.25)


def air_blast():
    x = takes('air_blast')[1][N(0.175):N(5.2)]
    y = butter(x, 'highpass', 28, 2)
    return fade(limit_peaks(y / np.max(np.abs(y)), -1.5, 0.7), 0.0005, 0.8)


def uav():
    """A drone's piston engine and its propeller, 2 s: 200 blade passes a second, the firing of two cylinders between them."""
    n, r = N(2), RNG(40)
    wob = 0.004 * slow_noise(n, 3, r)
    p = np.zeros(n)
    for k in range(1, 14):
        p += tone(n, 200 * k, 1 / k ** 0.75, wob, r.uniform(0, 6.28))
    e = np.zeros(n)
    for k in range(1, 26):
        e += tone(n, 100 * k, undb(-1.1 * k) * (1.5 if k % 2 else 0.8), wob, r.uniform(0, 6.28))
    e = circ_filter(e, lambda f: peak_db(f, 520, 8, 0.4) * peak_db(f, 1300, 5, 0.3) * lp(f, 3800))
    chop = 1 + 0.5 * tone(n, 200, 1, wob)
    h = spectral_noise(n, lambda f: hp(f, 500) * lp(f, 4200), r) * chop
    return p / rms(p) + 0.8 * e / rms(e) + 0.3 * h / rms(h)


# ------------------------------------------------------------------------------------------------------- rescue
def loop_of(x, a, b, shape, xf=0.6):
    """A steady stretch of a take as a seamless loop; its slow swell levelled so the seam cannot be told."""
    y = x[N(a):N(b)]
    y = make_loop_seamless(y, xf)
    return circ_filter(y, shape) if shape else y


def level_out(x, amount=0.7, win=0.35):
    """Slow level changes of a take taken back by `amount` (its crackles and gusts stay)."""
    p = np.sqrt(np.maximum(circ_filter(x * x, lambda f: lp(f, 1 / win, 2)), 1e-9))
    return x * (rms(x) / np.maximum(p, 0.15 * rms(x))) ** amount


def forest_fire():
    x = loop_of(takes('forest_fire')[0], 3.05, 11.65, lambda f: hp(f, 60) * peak_db(f, 75, -13, 1.0) * peak_db(f, 1400, 5, 1.2), 0.6)
    return level_out(x, 0.4)


def water_fill():
    return level_out(loop_of(takes('water_fill')[1], 0.3, 6.8, lambda f: hp(f, 70) * peak_db(f, 1100, 4, 1.0), 0.5), 0.6)


def water_drop():
    """The doors, the tank's four tons in three to four seconds, the last of it."""
    x = takes('water_drop')[1][:N(5.6)]
    t = tvec(len(x))
    env = np.clip(t / 0.12, 0, 1) * np.where(t < 3.1, 1 - 0.12 * t, (1 - 0.12 * 3.1) * np.exp(-(t - 3.1) / 0.5))
    y = butter(x, 'highpass', 70, 2)
    y = bq(y, 'highshelf', 2500, 0.7, 4)
    y = y / rms(y) * env
    r = RNG(50)
    m = N(0.25)
    door = modal(np.concatenate([np.ones(N(0.001)), np.zeros(m)]), [(95, 0.06, 1), (230, 0.04, 0.8), (610, 0.02, 0.5)])
    y[:len(door)] += 2.6 * door / np.max(np.abs(door)) * (1 + 0.02 * r.standard_normal(len(door)))
    return fade(limit_peaks(y / np.max(np.abs(y)), -2, 0.6), 0.001, 0.4)


def steam():
    x = takes('steam')[0]
    hit, hiss = x[:N(0.72)].copy(), x[N(1.42):N(4.6)].copy()
    hit *= np.linspace(1, 0.15, len(hit)); hiss[:N(0.25)] *= np.linspace(0, 1, N(0.25))
    y = np.zeros(N(3.7))
    y[:len(hit)] += 0.7 * hit
    a = N(0.3)
    y[a:a + len(hiss)] += hiss[:len(y) - a]
    return fade(butter(y, 'highpass', 80, 2), 0.004, 0.5)


def hoist():
    return level_out(loop_of(takes('hoist')[1], 0.9, 6.9, lambda f: hp(f, 110), 0.6), 0.6)


def sea():
    return loop_of(takes('sea')[0], 0.0, 11.6, lambda f: hp(f, 120, 2) * peak_db(f, 1800, 2, 1.2), 1.4)


def peak_wind():
    return level_out(loop_of(takes('peak_wind')[0], 0.0, 11.6, lambda f: hp(f, 70) * peak_db(f, 700, 3, 1.2), 1.4), 0.35)


def snorkel_pump():
    """The submersible pump on the hose's end (7.5 hp, 400 Hz motor: 11,500 rpm), heard through hose and floor: hum, the
    impeller's whine, water torn by it. The water in the tank is water_fill's. Pitch and level follow the filling in the game."""
    n, r = N(2), RNG(51)
    wob = 0.0025 * slow_noise(n, 2.5, r)
    y = np.zeros(n)
    for f, a in ((190, 0.5), (400, 0.8), (800, 0.45), (1150, 1.0), (1200, 0.25), (2300, 0.4), (3450, 0.16)):
        y += tone(n, f, a, wob, r.uniform(0, 6.28))
    y = circ_filter(y, lambda f: lp(f, 2600, 1))
    w = spectral_noise(n, lambda f: hp(f, 180) * lp(f, 1500, 1), r) * (1 + 0.35 * slow_noise(n, 9, r))
    return y / rms(y) + 0.55 * w / rms(w)


def reel():
    """The hose's electric reel for two seconds, its stop against the fuselage."""
    x = takes('hoist')[1][N(1.2):N(3.1)]
    m = len(x)
    t = tvec(m)
    rate = np.interp(t, [0, 0.3, 1.6, 1.9], [0.55, 1.18, 1.18, 0.7])     # up to speed, slower with the hose's end
    y = butter(np.interp(np.clip(np.cumsum(rate), 0, m - 1), np.arange(m), x), 'highpass', 140, 2)
    y = y / rms(y) * undb(-20) * np.clip(t / 0.12, 0, 1) * np.clip((1.9 - t) / 0.12, 0, 1)
    y = np.concatenate([y, np.zeros(N(0.45))])
    k = knock(52, [(118, 0.05, 1), (265, 0.045, 0.9), (690, 0.03, 0.6), (1540, 0.018, 0.4)], 0.4)
    i = N(1.86)
    y[i:i + len(k)] += 0.5 * k
    return fade(y, 0.02, 0.08)


def knock(seed, modes, dur, hit=0.0008, dust=0.12):
    """Metal on metal: a short blow into a few ringing modes and the grit between the faces."""
    n, r = N(dur), RNG(seed)
    blow = np.zeros(n); blow[:max(1, N(hit))] = 1
    y = modal(blow, [(f * (1 + 0.015 * r.standard_normal()), d, a) for f, d, a in modes])
    return fade(y / np.max(np.abs(y)) + dust * shaped_burst(n, r, lambda f: hp(f, 800) * lp(f, 7000)) * exp_decay(n, 0.006), 0.0003, 0.05)


def brake():
    return knock(53, [(240, 0.03, 1), (720, 0.022, 0.8), (1900, 0.012, 0.6)], 0.3)


def hook():
    """A carabiner: the gate swings in, its sleeve turns shut."""
    a = knock(54, [(2300, 0.03, 1), (3900, 0.022, 0.8), (6100, 0.012, 0.5)], 0.2, 0.0004)
    b = knock(55, [(1700, 0.02, 1), (3100, 0.018, 0.8), (5200, 0.01, 0.5)], 0.2, 0.0004)
    y = np.zeros(N(0.42)); y[:len(a)] += 0.7 * a; y[N(0.13):N(0.13) + len(b)] += b
    return y


def cabin_in():
    """Somebody lands on the cabin floor, boots after him; a belt buckle closes."""
    y = np.zeros(N(1.3))
    for t0, a, sd in ((0.0, 1.0, 56), (0.16, 0.6, 57), (0.34, 0.45, 58)):
        k = butter(knock(sd, [(74, 0.05, 1), (142, 0.04, 0.8), (330, 0.022, 0.35)], 0.4, 0.004, 0.05), 'lowpass', 900, 1)
        y[N(t0):N(t0) + len(k)] += a * k / np.max(np.abs(k))
    b = knock(59, [(1450, 0.014, 1), (2900, 0.01, 0.9), (4700, 0.006, 0.5)], 0.15, 0.0004)
    y[N(0.98):N(0.98) + len(b)] += 0.5 * b
    return fade(y, 0.001, 0.05)


def stretcher():
    x = butter(takes('stretcher')[0], 'highpass', 420, 4)
    y = np.zeros(N(1.9))
    slide = x[N(0.0):N(0.3)]; slide = np.concatenate([slide, slide[::-1] * 0.7])
    y[:len(slide)] += fade(slide, 0.02, 0.2) / np.max(np.abs(slide)) * 0.35
    floor = butter(knock(60, [(88, 0.06, 1), (190, 0.05, 0.8), (460, 0.03, 0.5)], 0.4, 0.003), 'lowpass', 1500, 1)
    for t0, a, b in ((0.72, 1.82, 2.02), (1.22, 2.12, 2.4)):
        k = fade(x[N(a):N(b)], 0.002, 0.06); k = k / np.max(np.abs(k))
        y[N(t0):N(t0) + len(k)] += 0.8 * k
        y[N(t0):N(t0) + len(floor)] += 0.35 * floor / np.max(np.abs(floor))
    return fade(y, 0.002, 0.08)


def tree_ignite():
    x = takes('tree_ignite')[0][N(0.28):N(3.3)]
    t = tvec(len(x))
    y = bq(butter(x, 'highpass', 65, 2), 'highshelf', 2200, 0.7, 5) * np.clip(t / 0.25, 0, 1) ** 0.7 * np.exp(-np.maximum(t - 1.1, 0) / 0.7)
    return fade(y, 0.01, 0.5)


def ship_horn():
    """The whistle of a small steamer across the bay: a fifth lower than the take."""
    x = takes('ship_horn')[0][N(0.0):N(5.6)]
    k = 0.72
    y = np.interp(np.arange(int(len(x) / k)) * k, np.arange(len(x)), butter(x, 'lowpass', 7000, 2))
    y = np.concatenate([y[:N(3.9)], y[N(4.5):]]) if len(y) > N(7) else y
    return fade(butter(y, 'highpass', 90, 2), 0.05, 1.0)


def steps_snow():
    return level_out(loop_of(takes('steps_snow')[0], 0.35, 7.9, lambda f: hp(f, 130) * peak_db(f, 2600, 4, 1.4), 0.35), 0.3, 0.8)


def steps_dirt():
    return loop_of(takes('steps_dirt')[0], 0.66, 6.74, lambda f: hp(f, 110) * peak_db(f, 2200, 4, 1.4), 0.12)


def chute_flap():
    return level_out(loop_of(takes('canopy_flap')[0], 0.4, 7.4, lambda f: hp(f, 160, 2) * peak_db(f, 2400, 6, 1.4), 0.5), 0.4)


def smoke_hiss():
    """A smoke signal burning: the powder's thin uneven hiss, 3 s."""
    n, r = N(3), RNG(61)
    y = spectral_noise(n, lambda f: hp(f, 900) * lp(f, 7000, 1) * peak_db(f, 3200, 5, 0.8), r)
    y *= np.clip(1 + 0.22 * slow_noise(n, 14, r) + 0.16 * slow_noise(n, 3, r), 0.2, 2)
    spit = place_events(n, poisson_times(n, 16, r, 0.01), shaped_burst(N(0.006), r, lambda f: hp(f, 1500)) * exp_decay(N(0.006), 0.0015), r.uniform(0.3, 1, 200))
    return y / rms(y) + 0.5 * spit / max(rms(spit), 1e-9) * 0.35


def whistle():
    """A life jacket's whistle: two pipes a little apart beat against each other; blown twice, short and long (one breath)."""
    n, r = N(1.25), RNG(62)
    t = tvec(n)
    env = np.interp(t, [0, 0.03, 0.26, 0.31, 0.40, 0.43, 1.02, 1.12], [0, 1, 0.9, 0, 0, 1, 0.8, 0])
    f = 1 + 0.012 * (env - 1) + 0.003 * slow_noise(n, 8, r)
    y = np.zeros(n)
    for f0, a in ((2980, 1), (3140, 0.9), (5960, 0.12), (6280, 0.1)):
        y += a * np.sin(2 * np.pi * np.cumsum(f0 * f) / SR)
    return fade((y + 0.22 * shaped_burst(n, r, lambda q: hp(q, 1800) * lp(q, 7000))) * env, 0.002, 0.05)


def prop():
    """A twin turboprop: two four-blade propellers at 1700 rpm (113 blade passes a second) not quite together, turbine whine."""
    n, r = N(4), RNG(41)
    y = np.zeros(n)
    for f0, a in ((113.25, 1), (113.75, 0.6)):
        ph = r.uniform(0, 6.28)
        for k in range(1, 16):
            y += tone(n, f0 * k, a / k ** 0.9, 0.002 * slow_noise(n, 1.5, r), ph * k)
    w = haystack(n, 2900, 0.01, r) + 0.6 * haystack(n, 4350, 0.012, r)
    h = spectral_noise(n, lambda f: hp(f, 200) * lp(f, 3000, 1), r)
    return y / rms(y) + 0.22 * w / rms(w) + 0.5 * h / rms(h)


def horns():
    """The city's cars holding their horns, 8 s: each a pair of discs a major third apart with its own voice, on and off."""
    n, r = N(8), RNG(63)
    y = np.zeros(n)
    for i in range(16):
        lo = r.uniform(330, 445) if i % 5 else r.uniform(165, 215)
        x = np.zeros(n)
        for f0 in (lo, lo * r.uniform(1.19, 1.27)):
            a = circ_filter(sum(tone(n, f0 * k, 1 / k ** 0.35, 0.0015 * slow_noise(n, 2, r), r.uniform(0, 6.28)) for k in range(1, 12)),
                            lambda f, q=r.uniform(900, 2200): hp(f, 250, 1) * lp(f, 3600, 1) * peak_db(f, q, 7, 0.6))
            x += a
        on, dur = r.uniform(0, 8), r.uniform(1.6, 5.5)
        t = (tvec(n) - on) % 8
        y += x / rms(x) * np.clip(t / 0.04, 0, 1) * np.clip((dur - t) / 0.06, 0, 1) * undb(r.uniform(-9, 0))
    room = spectral_noise(n, lambda f: lp(f, 2500, 1), r) * exp_decay(n, 0.5)
    wet = np.fft.irfft(np.fft.rfft(y) * np.fft.rfft(room), n)
    return y / rms(y) + 1.1 * wet / rms(wet)


# name: (maker, loudness of a loop in LUFS or None, peak in dB)
FILES = {
    'siren': (siren, -20, -3), 'bell': (bell, -20, -3), 'uav': (uav, -20, -3),
    'forest_fire': (forest_fire, -20, -3), 'water_fill': (water_fill, -20, -3), 'hoist': (hoist, -20, -3), 'sea': (sea, -20, -3), 'peak_wind': (peak_wind, -20, -3),
    'chaff': (chaff, None, -4), 'missile_away': (missile_away, None, -2), 'missile_pass': (missile_pass, None, -2), 'air_blast': (air_blast, None, -2),
    'water_drop': (water_drop, None, -3), 'steam': (steam, None, -4),
    'snorkel_pump': (snorkel_pump, -20, -3), 'steps_snow': (steps_snow, -20, -3), 'steps_dirt': (steps_dirt, -20, -3), 'chute_flap': (chute_flap, -20, -3),
    'smoke_hiss': (smoke_hiss, -20, -3), 'prop': (prop, -20, -3), 'horns': (horns, -20, -3),
    'reel': (reel, None, -6), 'brake': (brake, None, -6), 'hook': (hook, None, -6), 'cabin_in': (cabin_in, None, -6), 'stretcher': (stretcher, None, -6),
    'tree_ignite': (tree_ignite, None, -4), 'ship_horn': (ship_horn, None, -6), 'whistle': (whistle, None, -6),
}
BREATHS = [f'{k}_{d}' for k in ('calm', 'work', 'hard') for d in ('in', 'out')]
LOOPS = ('siren', 'bell', 'uav', 'prop', 'horns', 'forest_fire', 'water_fill', 'snorkel_pump', 'hoist', 'sea', 'peak_wind', 'steps_snow', 'steps_dirt', 'chute_flap', 'smoke_hiss')


def make(name):
    if name in FILES:
        f, loud, top = FILES[name]
        return write_wav(f'missions/{name}.wav', f(), loud, top, loop=name in LOOPS)
    kind, i = name.rsplit('_', 1)
    y = breath(kind, int(i) - 1)
    # (every breath at its own level: write_wav only scales down what would clip)
    return write_wav(f'missions/{name}.wav', y, None, -1)


if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    names = sys.argv[1:] or [*FILES, *[f'{b}_{i}' for b in BREATHS for i in (1, 2, 3)]]
    with ProcessPoolExecutor(6) as ex:
        list(ex.map(make, names))
