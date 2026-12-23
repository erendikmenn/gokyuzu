"""What a military radio makes of a voice: the oxygen mask, the noise of the cockpit behind it, the transmitter's limiter and narrow
band, the way through the air, the key's click and the squelch tail. gen_radio.py runs every spoken line of the missions through it.

Where the numbers come from:
  the mask closes the mouth in a small cavity: booming lows, second and third formants up to 20 % lower, one more resonance near 3 kHz
    (Elie et al., Interspeech 2021; Huttunen et al. and Vojnovic et al. cited there; Miller & Mitchell, JASA 1946)
  the transmitter clips the peaks hard before it modulates (Miller & Mitchell 1946) and passes 300 to 3,000 Hz (military AM, UHF)
  a talker in noise: louder and up to 20 % higher (Keränen et al., ibid.): asked of the voice itself, not made here
Levels, times and the noise behind the voice are set by measure: tools/audio/missions/mix.py, and speech recognition of the result.
"""
import numpy as np
from scipy import signal

from dsp import SR, N, biquad, undb


def _sos(kind, f, order=2):
    return signal.butter(order, np.array(f) / (SR / 2), kind, output='sos')


def _peak(x, f, q, db):
    b, a = biquad('peak', f, q, db)
    return signal.lfilter(b, a, x)


def level(x):
    """Active speech level (dBFS): the mean power of the 20 ms pieces within 25 dB of the loudest."""
    n = N(0.02)
    e = np.mean(x[:len(x) // n * n].reshape(-1, n) ** 2, axis=1) + 1e-12
    return 10 * np.log10(np.mean(e[e > e.max() * undb(-50)]))


def follow(x, att, rel):
    """Envelope with its own rise and fall times (s)."""
    a, r, s, out = np.exp(-1 / (att * SR)), np.exp(-1 / (rel * SR)), 0.0, np.empty(len(x))
    for i, v in enumerate(np.abs(x)):
        k = a if v > s else r
        s = k * s + (1 - k) * v
        out[i] = s
    return out


def squeeze(x, thresh, ratio, att=0.002, rel=0.12):
    """Compressor: what is over `thresh` dBFS grows only by 1/ratio."""
    e = 20 * np.log10(follow(x, att, rel) + 1e-9)
    return x * undb(-np.maximum(e - thresh, 0) * (1 - 1 / ratio))


def lower_formants(x, k=0.94, above=900.0):
    """The spectrum's envelope above `above` Hz moved down by k, the pitch kept (cepstral envelope, short pieces)."""
    n, h = 2048, 512
    w = np.hanning(n + 1)[:-1]
    f = np.fft.rfftfreq(n, 1 / SR)
    src = np.where(f < above, f, above + (f - above) / k)
    y, g = np.zeros(len(x) + 2 * n), np.zeros(len(x) + 2 * n)
    p = np.concatenate([np.zeros(n), x, np.zeros(n)])
    for i in range(0, len(p) - n, h):
        X = np.fft.rfft(p[i:i + n] * w)
        m = np.log(np.abs(X) + 1e-6)
        c = np.fft.irfft(m)
        c[70:-69] = 0                                                     # (shorter than any pitch period: the envelope alone)
        env = np.fft.rfft(c).real
        X *= np.exp(np.clip(np.interp(src, f, env) - env, -2.5, 2.5))
        y[i:i + n] += np.fft.irfft(X) * w
        g[i:i + n] += w * w
    return (y / np.maximum(g, 1e-3))[n:n + len(x)]


def mask(x):
    """Spoken into an oxygen mask: a small closed cavity in front of the mouth, its microphone a finger from the lips."""
    y = lower_formants(x)
    y = _peak(y, 330, 1.1, 2)
    y = _peak(y, 1150, 1.4, -5)
    y = _peak(y, 2750, 2.6, 9)
    for sec, k in ((0.00031, 0.35), (0.00058, -0.22)):                     # its walls, a few centimetres off
        d = N(sec)
        y[d:] = y[d:] + k * y[:-d]
    return y


def transmit(x, noise=None, noise_db=-24.0, clip_db=4.5, rng=None):
    """Microphone, automatic gain, clipper and band of the transmitter. noise: the cockpit behind the voice (as long as x), its level under
    the speech; the gain pulls it up between the words, as it does on the air."""
    y = x * undb(-20 - level(x))
    if noise is not None:
        n = signal.sosfilt(_sos('bandpass', [250, 3600]), noise[:len(y)])
        y = y + n * undb(-20 + noise_db) / (np.sqrt(np.mean(n * n)) + 1e-9)
    y = signal.sosfilt(_sos('highpass', 320, 3), y)
    y = _peak(y, 2100, 0.7, 6)                                             # (what a transmitter's speech amplifier favours)
    y = squeeze(y, -34, 5)
    y = y * undb(-20 - level(y)) * undb(clip_db)
    y = np.clip(y, -0.32, 0.32) * 0.75 + np.tanh(y / 0.32) * 0.08          # (peak clipping, its corners slightly rounded)
    return signal.sosfiltfilt(_sos('bandpass', [310, 2950], 4), y)


def through_the_air(x, km=20.0, rng=None):
    """The receiver's own noise grows with the distance, a far aircraft's carrier flutters and crackles."""
    rng = rng or np.random.default_rng(1)
    k = np.clip(km / 80, 0, 1)
    y = x * undb(-20 - level(x))
    if k > 0.15:
        t = np.arange(len(y)) / SR
        w = 1 + 0.16 * k * np.sin(2 * np.pi * (5.3 + rng.random()) * t + 6 * rng.random()) + 0.1 * k * np.sin(2 * np.pi * 1.7 * t)
        y = y * w
    n = signal.sosfilt(_sos('bandpass', [300, 3300]), rng.standard_normal(len(y)))
    n *= undb(-20 - (31 - 15 * k)) / np.sqrt(np.mean(n * n))
    for at in rng.integers(0, len(y), int(len(y) / SR * (0.6 + 7 * k))):     # crackle
        m = min(N(0.0025), len(y) - at)
        n[at:at + m] += rng.standard_normal(m) * np.exp(-np.arange(m) / (0.0006 * SR)) * undb(-22 + 8 * k)
    return y + n


def keyed(x, rng=None, tail=0.17, tail_db=-7.0, edge=''):
    """The key pressed, the carrier, the words, the key let go, the squelch that needs a moment to close. edge: a piece of a joined
    sentence ('first', 'mid', 'last') has only the end that is its own."""
    rng = rng or np.random.default_rng(2)
    hiss = lambda n: signal.sosfilt(_sos('bandpass', [350, 3400]), rng.standard_normal(n + 2000))[2000:]
    def click(n, f, g):
        t = np.arange(n) / SR
        return g * np.exp(-t / 0.0022) * np.sin(2 * np.pi * f * t) + 0.5 * g * np.exp(-t / 0.0007) * rng.standard_normal(n)
    t = hiss(N(tail))
    t *= undb(-20 + tail_db) / np.sqrt(np.mean(t * t))
    t *= np.minimum(1, np.arange(len(t)) / (0.002 * SR)) * np.clip((len(t) - np.arange(len(t))) / (0.006 * SR), 0, 1)
    y = np.concatenate([x, t]) if edge in ('', 'last') else x.copy()
    if edge in ('', 'first'):
        y[:N(0.02)] += click(N(0.02), 900, undb(-17))
    if edge in ('', 'last'):
        k = len(x)
        y[k:k + N(0.02)] += click(N(0.02), 620, undb(-14))
    return y


def headset(x, to_db=-19.0):
    """The earphones: a little box round 1.8 kHz; every line at the same active level, no peak over −3 dBFS."""
    y = _peak(signal.sosfilt(_sos('highpass', 260), x), 1800, 1.0, 2)
    y *= undb(to_db - level(y))
    return np.tanh(y / 0.7) * 0.7 if np.max(np.abs(y)) > 0.5 else y


def trim(x, db=-42):
    """Without the silence round it."""
    e = np.sqrt(signal.sosfilt(_sos('lowpass', 30), x * x).clip(0) + 1e-12)
    on = np.flatnonzero(e > undb(db) * np.max(np.abs(x)))
    return x[max(0, on[0] - N(0.02)):on[-1] + N(0.04)]


def cut_pauses(x, longest):
    """Pauses inside a line no longer than `longest` s (nobody holds the key and says nothing)."""
    n = N(0.01)
    e = np.sqrt(np.mean(x[:len(x) // n * n].reshape(-1, n) ** 2, axis=1))
    quiet, out, run = e < undb(-34) * e.max(), [], 0
    keep = int(longest / 0.01)
    runs, i = [], 0
    while i < len(quiet):
        j = i
        while j < len(quiet) and quiet[j] == quiet[i]:
            j += 1
        runs.append((i, j, quiet[i]))
        i = j
    f = N(0.004)
    for a, b, q in runs:
        p = x[a * n:b * n]
        if q and b - a > keep:
            h = keep * n // 2
            l, r = p[:h].copy(), p[-h:].copy()
            l[-f:] *= np.linspace(1, 0, f)
            r[:f] *= np.linspace(0, 1, f)
            l[-f:] += r[:f]
            p = np.concatenate([l, r[f:]])
        out.append(p)
    return np.concatenate(out)


def line(x, who='pilot', km=12.0, noise=None, noise_db=-24.0, breath=None, pause=0.28, seed=1, edge=''):
    """A spoken line as it arrives in the player's headset. who: 'pilot' (mask) or 'desk' (a room, no mask).
    breath: (before, after) recorded breaths that go through the same mask and transmitter; edge: see keyed()."""
    rng = np.random.default_rng(seed)
    y = cut_pauses(trim(x), pause)
    y = y * undb(-20 - level(y))
    if who == 'pilot':
        y = mask(y)
        y *= undb(-20 - level(y))
    b, a = breath or (None, None)
    lead = b if b is not None else np.zeros(N(0.09 if edge in ('', 'first') else 0.05))
    rest = a if a is not None else np.zeros(N(0.1 if edge in ('', 'last') else 0.07))
    y = np.concatenate([lead, y, rest])
    if noise is not None:
        k = int(rng.integers(0, max(1, len(noise) - len(y))))
        noise = noise[k:k + len(y)]
    y = transmit(y, noise, noise_db, 4.5 if who == 'pilot' else 3.5)     # (11 dB: speech recognition lost every third line)
    return headset(keyed(through_the_air(y, km, rng), rng, edge=edge))
