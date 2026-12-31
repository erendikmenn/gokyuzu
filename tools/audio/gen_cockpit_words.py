"""The fighters' spoken warnings → src/audio/voices/<aircraft>/*.mp3 and src/audio/voices/index.js (they are in git, not in assets/).

F-16 (and what borrows its words): a voice made from a description with ElevenLabs Voice Design; nobody's voice was copied. F-22 / KAAN: the stock
voice they had. What was decided, and why: tools/audio/research/combat_tones.md. Raw downloads are cached (elevenlabs.py), a rebuild costs nothing.

  python tools/audio/gen_cockpit_words.py
"""
import hashlib
import os
import subprocess

import numpy as np

import elevenlabs as el
from dsp import SR, butter, lufs, undb
from dsp import trim_silence
from gen_alerts import f22_warning
from gen_voices import level_compress, limit_peaks, pitch_nudge, silence

OUT = os.path.join(el.ROOT, 'src', 'audio', 'voices')
VMS, ICAWS = 'nVMRNkHvOWzjmEtRHwoy', 'XrExE9yKIg1WjnnlVkGX'      # Voice Design 'Cockpit warning a1', stock voice 'Matilda'
PITCH = 200                                                    # Hz, median of a word (assumed: no recording to measure)
GAP = 0.18                                                     # s between a word and its repeat


def f0(x):
    """(median Hz, semitones from the first to the last quarter, semitones between low and high) of the voiced part."""
    n, f = int(.04 * SR), []
    for i in range(0, len(x) - n, n // 4):
        s = x[i:i + n] * np.hanning(n)
        if np.sqrt(np.mean(s * s)) < .05 * np.max(np.abs(x)):
            continue
        ac = np.fft.irfft(np.abs(np.fft.rfft(s, 2 * n)) ** 2)[:n]
        lo, hi = SR // 400, SR // 110
        k = lo + int(np.argmax(ac[lo:hi]))
        if ac[k] > .5 * ac[0]:
            f.append(SR / k * (2 if ac[k // 2 - 2:k // 2 + 3].max() > ac[k] else 1))      # (above 400 Hz it would be read an octave too low)
    if len(f) < 4:
        return None
    q = max(1, len(f) // 4)
    return float(np.median(f)), float(12 * np.log2(np.median(f[-q:]) / np.median(f[:q]))), float(12 * np.log2(np.percentile(f, 95) / np.percentile(f, 5)))


def word(text, voice, speed=0.9, pitch=PITCH, takes=6, calm=(.85,)):
    """The take nearest to the pitch that ends falling and does not sing (7 semitones at most), brought to that pitch (6 % at most, or the voice turns into another)."""
    best, least = None, 1e9
    for stability, seed in ((c, s) for c in calm for s in range(1, takes + 1)):
        x = trim_silence(el.tts(text, voice, stability=stability, similarity=.8, speed=speed, seed=seed), thresh_db=-42, pad=.015)
        f = f0(x)
        if not f:
            continue
        off = abs(12 * np.log2(f[0] / pitch)) + 2 * max(0, f[1] + 2) + .5 * max(0, -f[1] - 6) + .5 * max(0, f[2] - 7)
        if off < least:
            best, least = pitch_nudge(x, float(np.clip(pitch / f[0], .94, 1.06))), off
    return best


def headset(x, top=5000):
    """An intercom's earphones: 300 Hz up to `top`, brighter above 1.5 kHz, a little driven, no hiss (the cockpit has its own)."""
    y = butter(x - np.mean(x), 'highpass', 300, 4)
    y = level_compress(y / np.max(np.abs(y)), ratio=3.0, range_db=12)
    y = y + (undb(8) - 1) * butter(y, 'highpass', 1500, 1)
    y = butter(y, 'lowpass', top, 4)
    y = np.tanh(1.5 * y / np.max(np.abs(y)))
    y = butter(y, 'lowpass', 6000, 2)
    return np.concatenate([silence(.012), y, silence(.06)])


def loud(y, to=-19.0):
    """To `to` LUFS while it sounds, the peaks held at −1 dB."""
    for _ in range(3):
        y = limit_peaks(y * undb(to - lufs(np.tile(y, 3))), -1.0, knee=.6)
    return y


def twice(x, gap=GAP):
    return np.concatenate([x, silence(gap), x])                # the unit replays one stored word: both times the same


def build():
    w = {k: word(t, VMS) for k, t in {'warning': 'Warning.', 'caution': 'Caution.', 'altitude': 'Altitude.', 'bingo': 'Bingo.', 'chaffflare': 'Chaff! Flare!',
                                      'low': 'Low.', 'out': 'Out.', 'lock': 'Lock.'}.items()}
    pull = word('Pull up!', VMS, speed=1.0, pitch=PITCH * 2 ** (2 / 12))
    out = {f'f16/v_{k}': headset(twice(w[k])) for k in ('caution', 'altitude', 'bingo', 'lock')}
    out |= {f'f16/v_{k}': headset(w[k]) for k in ('chaffflare', 'low', 'out')}
    out['f16/v_warning'] = headset(np.concatenate([twice(w['warning']), silence(.7), twice(w['warning'])]))
    out['f16/v_pullup'] = headset(np.concatenate([twice(pull, .1), silence(.1), twice(pull, .1)]))
    out['f35/v_pullup'] = headset(twice(pull, .12))
    tone = butter(f22_warning(), 'lowpass', 6000, 2)
    out['f35/warning'] = np.concatenate([tone, silence(.2), tone])
    m = {k: word(t, ICAWS, speed=1.0, calm=(.85, .95)) for k, t in {'gear': 'Landing gear.', 'engfail_l': 'Left engine fail.', 'engfail_r': 'Right engine fail.', 'bingo': 'Bingo.'}.items()}
    ring = loud(tone, -21.0)
    out['f22/v_pullup'] = headset(twice(word('Pull up.', ICAWS, speed=1.1, pitch=PITCH * 2 ** (2 / 12), takes=20, calm=(.85, .95)), .12))
    out['f22/v_bingo'] = headset(twice(m['bingo']))
    out |= {f'f22/v_{k}': np.concatenate([ring, silence(.15), loud(headset(m[k]))]) for k in ('gear', 'engfail_l', 'engfail_r')}
    return out


def main():
    lines, total = [], 0
    for rel, y in sorted(build().items()):
        path = os.path.join(OUT, rel + '.mp3')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact',
                        '-c:a', 'libmp3lame', '-b:a', '80k', path], input=loud(y, -20.5 if rel.endswith('v_lock') else -19.0).astype('<f4').tobytes(), check=True)
        with open(path, 'rb') as fh:
            data = fh.read()
        total += len(data)
        lines.append(f"  '{rel}': {{ h: '{hashlib.sha256(data).hexdigest()[:10]}', dur: {len(y) / SR:.2f} }},")
        print(f'{rel:18} {len(y) / SR:5.2f} s  {len(data) / 1024:5.1f} KB')
    with open(os.path.join(OUT, 'index.js'), 'w') as fh:
        fh.write('// The spoken warnings that come with the code: file → { h: hash of its content, dur: seconds }. Written by tools/audio/gen_cockpit_words.py.\n'
                 'export const VOICES = {\n' + '\n'.join(lines) + '\n};\n')
    print(f'{total / 1024:.0f} KB, {el._chars_used} characters used')


if __name__ == '__main__':
    main()
