"""Weather (assets/audio/weather/): thunder, rain and snow. The player is src/world-sf/weather-sound.js; it adds the distance
(volume, low-pass), the direction, the cockpit and the game's volumes, so none of that is in the files.

Thunder is computed from the shape of the lightning (H. S. Ribner, D. Roy, "Acoustics of thunder: a quasilinear model for
tortuous lightning", J. Acoust. Soc. Am. 72, 1982): the whole channel sounds at once, each piece of it is heard after its own
distance / c. A stretch that lies square to the listener arrives in one moment, a clap; the rest is the roll. The channel is a
random walk in 8 m steps after Hill (1968, as used by Lacroix et al., Geophys. Res. Lett. 46, 2019); it turns by 16.3 degrees
on average in each of two planes, so it is rougher than his (24 degrees in space, 22 in a photograph, where he found 16.3).
Measured thunder is loudest at 50 Hz on average for strokes to the ground (Holmes et al., J. Geophys. Res. 76, 1971), and so
are these files; close by they fall sooner above it than the measurements of Lacroix et al., which are flat to about 200 Hz.
Estimates: what air, cloud and ground scatter back, and the loss of the higher tones on the way. Far away that is nearly all:
only a few hundredths of the energy of `thunder_far` come straight from the channel, the rest is that tail under a swell set
by hand. The takes were chosen from many channels for a clear order of crack, booms and roll.

Rain on the canopy starts from the measured spectrum of heavy rain on a pane (ISO 10140-5 reference; Schmid et al., Appl.
Acoust. 171, 2021): about level in third octaves up to 1 kHz, highest where the bending waves of the pane run as fast as sound,
falling above. For 15 mm of stretched acrylic that is about 2.4 kHz. The colour of the cockpit under it (fuller at 260 Hz,
hollow at 640) and the single drops are estimates. Rain in the open and snow have no such source: estimates throughout.

Usage: python3 tools/audio/gen_weather.py [name ...]     (then encode.py weather)
"""
import sys

import numpy as np
from scipy import signal

from dsp import N, SR, bump, circ_filter, hp, lp, place_events, slow_noise, tvec, undb, write_wav
from synth import loop_len, textured_noise

C = 340.0
R = lambda s: np.random.default_rng(s)  # noqa: E731


# --------------------------------------------------------------------------------------------------------- lightning
def walk(r, start, aim, length, step=8.0, pull=0.10):
    """A channel from `start`: steps that turn by 16.3 degrees on average in each of two planes, drawn towards `aim`."""
    p, u = [np.asarray(start, float)], np.asarray(aim, float) / np.linalg.norm(aim)
    aim = u.copy()
    sd = np.radians(16.3) * np.sqrt(np.pi / 2)
    for _ in range(int(length / step)):
        a = np.cross(u, [0.31, 0.77, 0.55]); a /= np.linalg.norm(a)
        b = np.cross(u, a)
        u = u + np.tan(np.clip(r.normal(0, sd), -1.2, 1.2)) * a + np.tan(np.clip(r.normal(0, sd), -1.2, 1.2)) * b
        u = u / np.linalg.norm(u) + pull * aim
        u /= np.linalg.norm(u)
        p.append(p[-1] + step * u)
    return np.array(p)


def crinkle(r, p, levels=3, rough=0.11):
    """Bends below the step length: each piece halved, the middle moved aside."""
    for _ in range(levels):
        a, b = p[:-1], p[1:]
        m = (a + b) / 2 + r.normal(0, 1, a.shape) * rough * np.linalg.norm(b - a, axis=1)[:, None] / np.sqrt(3)
        q = np.empty((len(p) + len(m), 3)); q[0::2] = p; q[1::2] = m
        p = q
    return p


def arrivals(p, n, t0, strength=None, spacing=0.012):
    """What the channel's shape alone sounds like: strength / distance of every 12 mm of it, at its own
    arrival time (s - t0). (Coarser pieces of a stretch that points at the listener would whistle at c / spacing.)"""
    a, b = p[:-1], p[1:]
    k = np.maximum(1, np.ceil(np.linalg.norm(b - a, axis=1) / spacing).astype(int))
    i = np.repeat(np.arange(len(a)), k)
    f = (np.arange(len(i)) - np.repeat(np.cumsum(k) - k, k) + 0.5) / k[i]
    d = np.linalg.norm(a[i] + (b - a)[i] * f[:, None], axis=1)
    w = (np.linalg.norm(b - a, axis=1) / k)[i] / d
    if strength is not None:
        w = w * strength(f + i, len(a))
    x = (d / C - t0) * SR
    j = np.floor(x).astype(int); g = x - j
    ok = (j >= 0) & (j < n - 1)
    return np.bincount(j[ok], w[ok] * (1 - g[ok]), n) + np.bincount(j[ok] + 1, w[ok] * g[ok], n)


def shock(T, rise):
    """Pressure of one piece of the channel: a front, T seconds of pressure, a longer and weaker suction (no net push)."""
    t = np.arange(N(12 * T)) / SR
    y = (1 - t / T) * np.exp(-t / T)
    k = max(1, N(rise))
    w = np.hanning(k + 2)[1:-1]
    return np.convolve(y, w / w.sum())


def heard(h, T, rise, air_db_km2=0.0, t0=0.0):
    """Arrivals → sound. air_db_km2: loss of the longer way, in dB per km at 1 kHz (grows with the square of the frequency at
    first, then in proportion); applied in 0.5 s pieces relative to the first arrival, so that the roll grows duller."""
    y = signal.fftconvolve(h, shock(T, rise))[:len(h)]
    if not air_db_km2:
        return y
    n, hop = len(y), N(0.25)
    out = np.zeros(n + 2 * hop)
    w = np.hanning(2 * hop + 1)[:-1]
    y = np.concatenate([np.zeros(hop), y, np.zeros(2 * hop)])
    for s in range(0, n + hop, hop):
        km = max(0.0, (s - hop) / SR * C / 1000)
        f = np.fft.rfftfreq(4 * hop, 1 / SR) / 1000
        g = undb(-air_db_km2 * km * f ** 2 / (0.4 * f + 0.6))
        z = np.fft.irfft(np.fft.rfft(y[s:s + 2 * hop] * w, 4 * hop) * g, 4 * hop)[:2 * hop]
        e = min(len(out), s + 2 * hop)
        out[s:e] += z[:e - s]
    return out[hop:hop + n]


def scattered(x, r, tau, level_db, lp_hz, delay=0.02):
    """The same sound once more from turbulent air, cloud and ground: a dense tail without a pattern of its own."""
    m = N(min(6 * tau, len(x) / SR))
    ir = r.standard_normal(m) * np.exp(-tvec(m) / tau) * np.minimum(1, tvec(m) / 0.08)
    ir = signal.sosfilt(signal.butter(2, lp_hz, 'low', fs=SR, output='sos'), ir)
    y = signal.fftconvolve(x, ir)[:len(x)]
    y = np.concatenate([np.zeros(N(delay)), y])[:len(x)]
    return y * undb(level_db) * np.sqrt(np.mean(x * x) / (np.mean(y * y) + 1e-30))


def ready(y, hp_hz, tail):
    """No infrasound (it moves no loudspeaker, but it would use up the level), and an end that runs out."""
    y = signal.sosfilt(signal.butter(2, hp_hz, 'high', fs=SR, output='sos'), y)
    n = N(tail)
    y = y.copy()
    y[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    y[:48] *= np.linspace(0, 1, 48)
    return y


def flash(r, dist, L, dur, lead=0.03, branches=6, cloud=0.0, side=1.0, strokes=((0, 1.0),), T=0.0035, T_branch=0.0011, near=0,
          rise=0.0001, air=3.0, in_cloud=0.8):
    """One stroke to the ground `dist` metres away, L metres of channel; `cloud`: share of it that runs on inside the cloud,
    away (side > 0) or overhead (side < 0). near: leaders that reach towards the listener ahead of the stroke itself."""
    n = N(dur)
    foot = np.array([dist, 0.0, 0.0])
    up = walk(r, foot, [r.uniform(-0.1, 0.25), r.uniform(-0.25, 0.25), 1.0], L * (1 - cloud))
    even, fading = None, lambda x, m: 1 - (x / m) ** 2            # (branches and the arm in the cloud run out towards their tips)
    parts = [(up, 1.0, T, even)]
    if cloud:
        parts.append((walk(r, up[-1], [0.75 * side, r.uniform(-0.6, 0.6), 0.10], L * cloud), in_cloud, T * 0.9, fading))
    for _ in range(branches):
        k = int(r.uniform(0.06, 0.75) * len(up))
        az = r.uniform(0, 2 * np.pi)
        parts.append((walk(r, up[k], [np.cos(az), np.sin(az), r.uniform(-0.9, 0.1)], r.uniform(120, 900), pull=0.05), r.uniform(0.25, 0.5), T_branch * r.uniform(0.7, 1.6), fading))
    for _ in range(near):                               # (faint, thin and close: they tear the air before the boom)
        z = r.uniform(20, 160)
        parts.append((walk(r, foot + [-r.uniform(0.0, 0.10) * dist, r.uniform(-50, 50), z], [-1, r.uniform(-0.9, 0.9), r.uniform(-0.6, 0.6)], r.uniform(40, 120), step=4, pull=0.03),
                      r.uniform(0.5, 1.0), r.uniform(0.00018, 0.0005), fading))
    parts = [(crinkle(r, p), a, t, g) for p, a, t, g in parts]
    first = min(np.linalg.norm(p, axis=1).min() for p, *_ in parts) / C
    y = np.zeros(n)
    for p, a, t, g in parts:
        h = arrivals(p, n, first - lead, g) * a
        y += heard(h, t, rise, air) * (T / t) ** 0.35
    out = np.zeros(n)
    for dt, a in strokes:                                    # (later strokes run down the same channel)
        k = N(dt)
        out[k:] += a * y[:n - k]
    return out


def echoes(x, r, count=9, last=3.6):
    """Single walls and slopes that throw the clap back: each at its own time, in its own colour, smeared over a few hundredths."""
    y = np.zeros(len(x))
    for d in np.sort(r.uniform(0.25, last, count)):
        m = N(r.uniform(0.02, 0.09))
        z = signal.fftconvolve(x, r.standard_normal(m) * np.hanning(m) / np.sqrt(m))[:len(x)]
        lo = r.uniform(60, 350)
        z = signal.sosfilt(signal.butter(1, [lo, lo * r.uniform(6, 16)], 'band', fs=SR, output='sos'), z)
        y[N(d):] += z[:len(x) - N(d)] * r.uniform(0.5, 1.2) * np.exp(-d / 2.2)
    return y


def thunder_near(s=264):
    """230 to 320 m away: the air tears for a moment, the crack, a heavy boom; then the channel that runs on overhead rolls away, and
    what stands around answers one after the other. (Next to field recordings its first take, 330 m and no echoes, was dull and even.)"""
    r = R(s)
    y = flash(r, r.uniform(230, 320), 5600, 7.8, near=26, branches=9, cloud=0.6, side=-1, strokes=((0, 1), (0.041, 0.55), (0.093, 0.42), (0.171, 0.25)),
              T=0.0022, T_branch=0.0007, rise=0.00004, air=1.2, in_cloud=1.3)
    y = y / np.max(np.abs(y))
    y = y + 1.2 * signal.sosfilt(signal.butter(1, 900, 'high', fs=SR, output='sos'), y)
    y = np.tanh(1.6 * y / np.max(np.abs(y)))                # (so close it overloads the ear as well as a microphone)
    y = y + 0.8 * echoes(y, r) + scattered(y, r, 0.9, -9, 900)
    return ready(y, 32, 1.8)


def thunder_mid(s=276):
    """About 4 km: the front is rounded, three or four booms, then a long roll."""
    r = R(s)
    y = flash(r, r.uniform(3300, 4300), 8000, 11.4, branches=5, cloud=0.6, side=1, strokes=((0, 1), (0.055, 0.6), (0.13, 0.4)), T=0.0050, T_branch=0.0032, rise=0.0004, air=1.2)
    y = y / np.max(np.abs(y))
    y = y + scattered(y, r, 1.4, -5, 500)
    return ready(y, 26, 2.6)


def thunder_far(s=221):
    """Some 15 km: every edge gone on the way, a swell without a start."""
    r = R(s)
    n = N(13.0)
    y = flash(r, 14500, 8200, 13.0, lead=0.25, branches=4, cloud=0.62, side=1, strokes=((0, 1), (0.09, 0.7), (0.31, 0.5)), T=0.0055, T_branch=0.004, rise=0.0018, air=0.3)
    y = y / np.max(np.abs(y))
    y = 0.35 * y + scattered(y, r, 2.0, 5, 300, 0.05)
    t = tvec(n)
    swell = np.clip(t / 4.2, 0, 1) ** 1.6 * (0.8 + 0.2 * np.tanh(slow_noise(n, 0.5, r)))
    return ready(y * swell, 32, 5.5)


# -------------------------------------------------------------------------------------------------------------- rain
def drops(n, r, rate, kernels, spread_db=4.0, top_db=7.0):
    """Impacts all over a loop: `rate` per second, their size log-normal but never more than top_db above the middle one."""
    k = int(rate * n / SR)
    at = r.integers(0, n, k)
    a = undb(np.minimum(r.normal(0, spread_db, k), top_db)) * r.choice([-1, 1], k)
    which = r.integers(0, len(kernels), k)
    y = np.zeros(n)
    for i, ker in enumerate(kernels):
        m = which == i
        y += place_events(n, at[m], ker, a[m])
    return y


def ring(r, modes, dur, contact_ms, noise=0.0):
    """One drop: a push of `contact_ms`, answered by damped waves [(Hz, decay s, level)]."""
    t = tvec(N(dur))
    y = np.zeros(len(t))
    for f, tau, a in modes:
        y += a * np.sin(2 * np.pi * f * t + r.uniform(0, 2 * np.pi)) * np.exp(-t / tau)
    if noise:
        y += noise * r.standard_normal(len(t)) * np.exp(-t / 0.0012)
    w = np.hanning(max(3, N(contact_ms / 1000)))
    return np.convolve(y, w / w.sum())[:len(t)]


def pane(f, fc=2400.0):
    """Amplitude density of rain through a canopy: level per third octave to 1 kHz, +6 dB at the coincidence of the pane,
    -4.3 dB per third octave above it; and the air of the cockpit under it, a little hollow."""
    f = np.maximum(f, 1.0)
    third = 5.5 * bump(f, fc, 0.42) - 13.0 * np.maximum(0, np.log2(f / (fc * 1.15))) + 3.0 * bump(f, 260, 0.35) - 2.0 * bump(f, 640, 0.35)
    return undb(third) / np.sqrt(f) * hp(f, 90, 2) * lp(f, 13000, 3)


def rain_glass(L=9.6, s=231):
    n, r = loop_len(L), R(s)
    bed = textured_noise(n, pane, r, fields=((0.06, 0.6, 1.2), (0.9, 1.2, 0.8)))
    kernels = []
    for _ in range(24):                                      # (the place on the pane decides which of its waves answer)
        f0 = 2400 * 2 ** r.uniform(-0.45, 0.35)
        kernels.append(ring(r, [(f0, r.uniform(0.0014, 0.0026), 1), (f0 * r.uniform(0.38, 0.55), r.uniform(0.002, 0.004), 0.55),
                                (r.uniform(230, 420), r.uniform(0.004, 0.008), 0.30)], 0.03, 0.20, 0.15))
    fine = drops(n, r, 420, kernels, 3.5, 5.0)
    y = bed + 1.0 * fine / np.std(fine)
    return y * (1 + 0.05 * slow_noise(n, 0.6, r))


def rain_outside(L=9.6, s=241):
    """The wide hiss of the field, single drops on wet concrete near by, now and then the splash of a fuller one."""
    n, r = loop_len(L), R(s)
    bed = textured_noise(n, lambda f: (bump(f, 4200, 1.3) + 0.75 * bump(f, 900, 1.3) + 0.3 * bump(f, 240, 1.0)) * hp(f, 90, 2) * lp(f, 15000, 3), r,
                         fields=((0.12, 0.8, 1.0), (1.4, 1.5, 0.9)))
    slap = [ring(r, [(r.uniform(1500, 6500), r.uniform(0.0008, 0.002), 1), (r.uniform(500, 1200), 0.003, 0.35)], 0.02, 0.1, 1.0) for _ in range(20)]
    plop = [ring(r, [(r.uniform(1100, 3200), r.uniform(0.005, 0.011), 1)], 0.05, 0.3) for _ in range(12)]      # (air bubbles in the puddles ring)
    near = drops(n, r, 200, slap, 5.5, 10.0)
    water = drops(n, r, 22, plop, 4.0, 6.0)
    splash = np.zeros(n)
    for _ in range(int(3.2 * n / SR)):
        m = N(r.uniform(0.05, 0.13))
        b = circ_filter(r.standard_normal(m), lambda f: bump(f, 3800, 1.0)) * np.exp(-tvec(m) / r.uniform(0.012, 0.03)) * np.minimum(1, tvec(m) / 0.003)
        splash += place_events(n, [int(r.integers(0, n))], b / np.std(b), [r.uniform(0.4, 1)])
    return bed + 0.62 * near / np.std(near) + 0.17 * water / np.std(water) + 0.9 * splash


def snow_glass(L=7.4, s=251):
    """Dry flakes on the canopy: soft little touches, most of them too light to ring the pane, in passing veils, and hardly any air."""
    n, r = loop_len(L), R(s)
    flake = [ring(r, [(r.uniform(900, 3600), r.uniform(0.0006, 0.0018), 1), (r.uniform(260, 520), r.uniform(0.002, 0.004), 0.5)], 0.012, 0.5, 0.15) for _ in range(24)]
    veil = 1 + 0.085 * slow_noise(n, 0.7, r) + 0.07 * slow_noise(n, 4, r)
    y = drops(n, r, 1500, flake, 4.0, 9.0)
    air = textured_noise(n, lambda f: bump(f, 1500, 1.3) * hp(f, 250, 2), r, fields=((0.05, 0.5, 2.0), (0.6, 1.0, 1.5)))
    y = (y / np.std(y) + 0.15 * air) * np.clip(veil, 0.3, 2)
    return circ_filter(y, lambda f: hp(f, 230, 2) * lp(f, 6000, 2))


# (the takes of one kind differ in the shape of the lightning, nothing else)
THUNDER = {'thunder_near': (thunder_near, 264), 'thunder_near_2': (thunder_near, 255), 'thunder_near_3': (thunder_near, 208),
           'thunder_mid': (thunder_mid, 276), 'thunder_mid_2': (thunder_mid, 289), 'thunder_mid_3': (thunder_mid, 295),
           'thunder_far': (thunder_far, 221)}
LOOPS = {'rain_glass': rain_glass, 'rain_outside': rain_outside, 'snow_glass': snow_glass}


def main(names=()):
    for k, (make, seed) in THUNDER.items():
        if not names or k in names:
            y = make(seed)
            write_wav(f'weather/{k}.wav', y * undb(-3) / np.max(np.abs(y)), peak_db=-3)
    for k, make in LOOPS.items():
        if not names or k in names:
            write_wav(f'weather/{k}.wav', make(), target_lufs=-20, peak_db=-4, loop=True)


if __name__ == '__main__':
    main(sys.argv[1:])
