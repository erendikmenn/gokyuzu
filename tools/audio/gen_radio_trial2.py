"""Radio trial 2 (user feedback: real ATC is fast, run-together, with "uh" fillers and corrections; real airline call
signs; fighters with a mask). Four whole-transmission exchanges with Eleven v4 audio tags, a cockpit / mask bed under
the pilots and the new radio chain (src/audio/radio.js mirrors it live). Writes WAVs to the folder given (default
data/sf/raw/trial2/). Flight numbers are invented; voices are ElevenLabs premade voices (no clone).

  python3 tools/audio/gen_radio_trial2.py [out_dir]
"""
import os
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(__file__))
import elevenlabs as el  # noqa: E402

SR = 48000
V4 = 'eleven_v4'
GEORGE, CHRIS, BRIAN, ROGER, WILL, ADAM, DANIEL = ('JBFqnCBsd6RMkjVDRZzb', 'iP95p4xoKVk53GoZ742B', 'nPczCjzI2devNBz1zQrb',
                                                   'CwhRBWXzGAHq8TQ4Fs17', 'bIHbv24MWmeRgasZH58o', 'pNInz6obpgDQGcFmaJgB',
                                                   'onwK4e9ZLuTAKqWW03F9')

# name: [(voice, bed, text)]  bed: None (tower room) | 'deck' (airliner cockpit) | 'mask' (fighter oxygen mask)
SAMPLES = {
    'ornek1_ist_kalkis_turkish': [
        (DANIEL, None, '[Turkish accent] [rushed] Turkish eight seven kilo, Istanbul Tower, wind three four zero degrees, '
                       'eight knots, runway three five right, cleared for takeoff.'),
        (BRIAN, 'deck', '[rushed] Cleared for takeoff three five right, Turkish eight seven kilo.'),
    ],
    'ornek2_ist_sunturk_duzeltme': [
        (GEORGE, None, '[Turkish accent] [rushed] Sunturk two one seven, uh... correction, Sunturk two one niner, descend '
                       'flight level one two zero, expect ILS three four left.'),
        (WILL, 'deck', '[rushed] Down to one two zero, uh, expect three four left, Sunturk two one niner.'),
    ],
    'ornek3_ist_kartal_savas': [
        (DANIEL, None, '[Turkish accent] [rushed] Kartal two one, Istanbul Tower, runway three five left, cleared for '
                       'takeoff, contact Departure when airborne.'),
        (ADAM, 'mask', '[rushed] Cleared for takeoff, Kartal two one.'),
    ],
    'ornek4_sfo_united_inis': [
        (CHRIS, None, '[rushed] United twenty-eight nineteen, San Francisco Tower, wind two niner zero at one six, runway '
                      'two eight right, cleared to land.'),
        (ROGER, 'deck', '[rushed] Cleared to land two eight right, uh, United twenty-eight nineteen.'),
    ],
}


def bp(x, lo, hi, order=4):
    return signal.sosfilt(signal.butter(order, [lo, hi], btype='bandpass', fs=SR, output='sos'), x)


def lowpass(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, btype='lowpass', fs=SR, output='sos'), x)


def bed(kind, n, rng):
    """Background picked up by the pilot's microphone: airliner flight deck air noise, or the mask's breathing."""
    w = rng.standard_normal(n)
    if kind == 'deck':
        return 0.06 * lowpass(w, 500) + 0.012 * bp(w, 800, 3000)
    if kind == 'mask':
        t = np.arange(n) / SR
        br = np.clip(np.sin(2 * np.pi * 0.28 * t + 1.0), 0, 1) ** 3       # one breath every ~3.5 s
        return 0.05 * bp(w, 400, 2500) * br + 0.02 * lowpass(w, 300)
    return np.zeros(n)


def mask(x):
    """Oxygen mask: a small closed cavity in front of the mouth: boomy low mids, dull top."""
    y = lowpass(x, 2600, 2)
    b, a = signal.iirpeak(850, 2.0, fs=SR)
    return y + 0.8 * signal.lfilter(b, a, y)


def compress(x, thr=0.18, ratio=4.0, att=0.003, rel=0.08):
    env = np.zeros_like(x)
    e = 0.0
    ka, kr = np.exp(-1 / (att * SR)), np.exp(-1 / (rel * SR))
    ax = np.abs(x)
    for i in range(len(x)):
        k = ka if ax[i] > e else kr
        e = k * e + (1 - k) * ax[i]
        env[i] = e
    g = np.where(env > thr, (thr + (env - thr) / ratio) / np.maximum(env, 1e-9), 1.0)
    return x * g


def crackle(n, rng, amp):
    """Static: sparse pops (≈ 25 a second, 1-3 ms decaying) and a few short dense bursts, high-passed (as radio.js)."""
    q = np.zeros(n)
    def pop(at, a):
        ln = int(SR * (0.001 + 0.002 * rng.random()))
        j = np.arange(min(ln, n - at))
        q[at:at + len(j)] += rng.choice([-1, 1]) * a * (0.4 + 0.6 * rng.random(len(j))) * np.exp(-4 * j / ln)
    for _ in range(int(25 * n / SR)):
        pop(int(rng.random() * n), 0.25 + 0.75 * rng.random() * rng.random())
    for _ in range(max(1, int(1.5 * n / SR))):
        ln = int(SR * rng.uniform(0.06, 0.2)); at = int(rng.random() * max(1, n - ln))
        for _ in range(int(ln * 0.03)):
            pop(at + int(rng.random() * ln), rng.uniform(0.2, 0.7))
    from scipy import signal as _s
    b, a = _s.butter(2, 600 / (SR / 2), 'high')
    return _s.lfilter(b, a, q) * amp


def radio(x, rng, far=False):
    """VHF AM voice: key-up click, first ~50 ms swallowed, 300-3000 Hz, compression, hard-ish clip, carrier hiss,
    slow fading (far stations: deeper, with short drop-outs), squelch tail."""
    x = x / (np.max(np.abs(x)) + 1e-9)
    y = bp(x, 300, 3000)
    y = compress(y) * 3.0
    n = len(y)
    y = y + crackle(n, rng, 0.5 if far else 0.34)                         # static crackle (radio.js: crk)
    y = np.clip(np.tanh(1.8 * y), -0.8, 0.8)
    y = bp(y, 300, 3000, 2)
    t = np.arange(n) / SR
    fad = 1 - (0.35 if far else 0.12) * (0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(0.3, 0.8) * t + rng.uniform(0, 6)))
    if far:
        for _ in range(int(rng.integers(1, 3))):
            c = rng.uniform(0.2, 0.9) * n
            fad *= 1 - 0.85 * np.exp(-((np.arange(n) - c) / (0.04 * SR)) ** 2)
    hiss = bp(rng.standard_normal(n), 400, 2800) * (0.12 if far else 0.065)
    y = y * fad + hiss
    on = int(0.05 * SR)
    y[:on] *= np.linspace(0, 1, on) ** 2                                   # the key comes up a moment late
    click = np.zeros(int(0.012 * SR)); click[:30] = 0.5 * np.hanning(60)[:30]
    tl = int(0.2 * SR)
    tail = bp(rng.standard_normal(tl), 300, 3000) * 0.35 * np.linspace(1, 0, tl) ** 2
    return np.concatenate([click, y, tail])


def write(path, x):
    x = 0.89 * x / (np.max(np.abs(x)) + 1e-9)
    wavfile.write(path, SR, (np.clip(x, -1, 1) * 32767).astype('<i2'))


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(el.ROOT, 'data', 'sf', 'raw', 'trial2')
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(11)
    for name, lines in SAMPLES.items():
        parts = []
        for i, (vid, bd, text) in enumerate(lines):
            x = el.tts(text, vid, model=V4, stability=0.35, similarity=0.75, speed=1.0, seed=7 + i)
            x = x / (np.max(np.abs(x)) + 1e-9)
            if bd == 'mask':
                x = mask(x)
            x = x + bed(bd, len(x), rng) if bd else x
            parts.append(radio(x, rng, far=False))
            parts.append(np.zeros(int(rng.uniform(0.5, 0.9) * SR)))
        write(os.path.join(out, f'{name}.wav'), np.concatenate(parts[:-1]))
        print(name)
    print(f'new TTS characters: {el.chars_used()}')


if __name__ == '__main__':
    main()
