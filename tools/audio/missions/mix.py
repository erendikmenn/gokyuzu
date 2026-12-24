"""What the missions' sounds are in the mix: loudness beside the game's own, how far they stand out, peaks, pictures.

    node tools/audio/offline.mjs --scenarios missions/scenarios.mjs --out DIR --ac f16 --sc evasion [--only game | --only missions]
    python3 -W ignore tools/audio/missions/mix.py DIR f16_evasion [--png]

    … mix.py DIR f16_pullup --voice        (a spoken warning over everything else; needs NAME, NAME_rest and NAME_alone)

Every segment: game and missions in LUFS (each rendered alone), their distance, the best third-octave band of the missions over the game
(above about 0 dB it can be heard, above 6 it is plain) and where, the same for its best fifth of a second (a bang, a pass), the peak of both together.
"""
import json
import os
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
from dsp import lufs  # noqa: E402

BANDS = 1000 * 2.0 ** (np.arange(-11, 10) / 3)          # 80 Hz to 8 kHz


def load(p):
    return wavfile.read(p)[1].astype(np.float64)


def loud(x):
    return -99 if len(x) < 4800 or np.max(np.abs(x)) < 1e-6 else 10 * np.log10(sum(10 ** (lufs(x[:, c]) / 10) for c in (0, 1)) + 1e-12)


def thirds(x, ears=True):
    f, p = signal.welch(x.mean(axis=1), 48000, nperseg=8192 if len(x) > 16384 else 2048)
    return np.array([10 * np.log10(np.sum(p[(f >= b / 2 ** (1 / 6)) & (f < b * 2 ** (1 / 6))]) * f[1] + 1e-14) for b in BANDS])      # (f[1]: the width of a bin, or windows of different length cannot be compared)


def table(d, name):
    m = json.load(open(f'{d}/{name}.json'))
    g, o, b = (load(f'{d}/{name}{s}.wav') for s in ('_game', '_missions', ''))
    rows = []
    for s in m['segs']:
        a, e = int(s['t0'] * 48000), int(s['t1'] * 48000)
        G, O, B = g[a:e], o[a:e], b[a:e]
        over = thirds(O) - thirds(G)
        i = int(np.argmax(over))
        k, bed = 9600, thirds(G)
        flash = max([np.max(thirds(O[j:j + k]) - bed) for j in range(0, len(O) - k + 1, k // 2)] or [over[i]])
        rows.append((s['id'], loud(G), loud(O), loud(O) - loud(G), over[i], BANDS[i], flash, 20 * np.log10(np.max(np.abs(B)) + 1e-9)))
    return m, rows, (g, o, b)


def voice(d, name):
    """A spoken warning (rendered alone: NAME_alone) over everything else (NAME_rest): its best fifth of a second in its best band."""
    m, v, r = json.load(open(f'{d}/{name}_alone.json')), load(f'{d}/{name}_alone.wav'), load(f'{d}/{name}_rest.wav')
    for s in m['segs']:
        a, e, k = int(s['t0'] * 48000), int(s['t1'] * 48000), 9600
        bed = thirds(r[a:e]); x = [thirds(v[j:j + k]) - bed for j in range(a, e - k + 1, k // 2)]
        top = sorted((float(np.max(y)) for y in x), reverse=True); i = int(np.argmax([np.max(y) for y in x]))
        print(f"{name} {s['id']:18} best {top[0]:5.1f} dB at {BANDS[int(np.argmax(x[i]))]:.0f} Hz, half of the call above {np.median([t for t in top if t > -60]):5.1f} dB, peak of all {20 * np.log10(np.max(np.abs(load(f'{d}/{name}.wav')[a:e])) + 1e-9):.1f}")


if __name__ == '__main__':
    d = sys.argv[1]
    if '--voice' in sys.argv:
        for name in [a for a in sys.argv[2:] if not a.startswith('--')]:
            voice(d, name)
        sys.exit()
    for name in [a for a in sys.argv[2:] if not a.startswith('--')]:
        m, rows, x = table(d, name)
        base = json.load(open(f'{d}/{name}_game.json'))
        print(f"\n{name}   audio thread {base['renderMs']} -> {m['renderMs']} ms for {m['dur']:.0f} s, update {base['updateUs']} -> {m['updateUs']} us, sounds in memory {base['decode']['pcmMB']} -> {m['decode']['pcmMB']} MB{'  ERRORS ' + str(m['errors'][:2]) if m['errors'] else ''}")
        print(f"{'':24}{'game':>7}{'mission':>9}{'diff':>7}{'over':>7}{'at Hz':>8}{'flash':>7}{'peak':>7}")
        for r in rows:
            print(f'{r[0]:24}{r[1]:7.1f}{r[2]:9.1f}{r[3]:7.1f}{r[4]:7.1f}{r[5]:8.0f}{r[6]:7.1f}{r[7]:7.1f}')
        if '--png' in sys.argv:
            import matplotlib
            matplotlib.use('Agg')
            import matplotlib.pyplot as plt
            fig, ax = plt.subplots(3, 1, figsize=(18, 9), sharex=True)
            for a, y, t in zip(ax, x, ('game alone', 'missions alone', 'together')):
                f, tt, s = signal.spectrogram(y.mean(axis=1), 48000, nperseg=4096, noverlap=2048)
                a.pcolormesh(tt, f[1:], 10 * np.log10(s[1:] + 1e-13), vmin=-115, vmax=-45, cmap='magma', shading='auto', rasterized=True)
                a.set_yscale('log'); a.set_ylim(50, 12000); a.set_title(f'{name}: {t}', loc='left', fontsize=10)
                for s in m['segs']:
                    a.axvline(s['t0'], color='w', lw=.5); a.text(s['t0'] + .05, 8000, s['id'], color='w', fontsize=7)
            fig.tight_layout(); fig.savefig(f'{d}/{name}.png', dpi=60)
