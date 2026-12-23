"""Numbers and pictures of what tools/audio/offline.mjs rendered.

    python3 tools/audio/measure.py DIR [--before DIR0] [--png] [--json out.json]

Per segment (its last 1.6 s in `states`, all of it elsewhere): LUFS (BS.1770, stereo), sample peak, centroid, loudest
third octave, octave-band balance, crackle (skewness of the pressure's time derivative; > 0.4 is audible crackle in jet
noise, Gee et al. 2007) and clicks (isolated sample steps far above their surroundings).
"""
import glob
import json
import os
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(__file__))
from dsp import _K1, _K2  # noqa: E402

OCT = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000]


def kweight(x):
    return signal.lfilter(*_K2, signal.lfilter(*_K1, x, axis=0), axis=0)


def lufs(k):
    return -0.691 + 10 * np.log10(np.sum(np.mean(k * k, axis=0)) + 1e-12)


def bands(x, sr, n=1):
    """dB per 1/n-octave band of a mono signal."""
    f, p = signal.welch(x, sr, nperseg=16384)
    c = 1000 * 2.0 ** (np.arange(-5 * n, 4 * n + 1) / n)
    r = 2 ** (0.5 / n)
    return c, np.array([10 * np.log10(np.sum(p[(f >= a / r) & (f < a * r)]) * (f[1] - f[0]) + 1e-14) for a in c])


def clicks(x, sr):
    """Steps in the 2nd difference that stand out > 14x over their 20 ms neighbourhood's own maximum-free level."""
    d = np.abs(np.diff(x, 2))
    w = int(0.02 * sr)
    m = len(d) // w
    if m < 3:
        return []
    fr = d[:m * w].reshape(m, w)
    top = fr.max(axis=1)
    med = np.sqrt(np.mean(fr * fr, axis=1)) + 2e-6
    ref = np.minimum(np.roll(med, 1), np.roll(med, -1))
    idx = np.where((top > 14 * med.clip(1e-5)) & (top > 0.01) & (med < 4 * ref))[0]
    return [round(float((i * w + fr[i].argmax()) / sr), 3) for i in idx if 0 < i < m - 1]


def measure(path):
    sr, x = wavfile.read(path)
    x = x.astype(float)
    meta = json.load(open(path[:-4] + '.json'))
    k = kweight(x)
    out = {}
    for g in meta['segs']:
        a = g['t1'] - 1.6 if meta['scenario'] == 'states' else g['t0']
        i, j = max(0, int(a * sr)), min(len(x), int((g['t1'] - 0.03) * sr))
        y = x[i:j]
        if len(y) < 4800:
            continue
        m = y.mean(axis=1)
        c, b = bands(m, sr, 3)
        f, p = signal.welch(m, sr, nperseg=8192)
        dm = np.diff(m)
        o = bands(m, sr)[1]
        out[g['id']] = {'lufs': round(float(lufs(k[i:j])), 1), 'peak': round(float(20 * np.log10(np.max(np.abs(y)) + 1e-9)), 1),
                        'centroid': int(np.sum(f * p) / (np.sum(p) + 1e-20)), 'top': int(c[np.argmax(b)]),
                        'oct': [round(float(v), 1) for v in o], 'third': [round(float(v), 1) for v in b],
                        'skew': round(float(np.mean(dm ** 3) / (np.mean(dm ** 2) ** 1.5 + 1e-20)), 2), 'clicks': clicks(m, sr)}
    return meta, out


def picture(path, meta, png):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    sr, x = wavfile.read(path)
    m = x.astype(float).mean(axis=1)
    f, t, s = signal.spectrogram(m, sr, nperseg=4096, noverlap=2048)
    s = 10 * np.log10(s + 1e-13)
    fig, ax = plt.subplots(2, 1, figsize=(18, 8), height_ratios=[4, 1], sharex=True)
    ax[0].pcolormesh(t, f[1:], s[1:], vmin=-110, vmax=-35, cmap='magma', shading='auto', rasterized=True)
    ax[0].set_yscale('log'); ax[0].set_ylim(20, 20000); ax[0].set_title(f"{meta['id']} {meta['scenario']}")
    b = sr // 20
    n = len(m) // b
    ax[1].plot(np.arange(n) * 0.05, 10 * np.log10(np.mean(m[:n * b].reshape(n, b) ** 2, axis=1) + 1e-9), lw=1); ax[1].set_ylim(-75, 0)
    for g in meta['segs']:
        ax[0].axvline(g['t0'], color='w', lw=0.5, alpha=0.6); ax[0].text(g['t0'] + 0.03, 15000, g['id'], color='w', fontsize=7, rotation=90, va='top')
    fig.tight_layout(); fig.savefig(png, dpi=70); plt.close(fig)


def job(p):
    meta, out = measure(p)
    if '--png' in sys.argv:
        picture(p, meta, p[:-4] + '.png')
    return os.path.basename(p)[:-4], {'segs': out, 'shots': meta['shots'], 'pcmMB': meta['decode']['pcmMB'], 'decodeMs': meta['decode']['ms']}


def run(d):
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(6) as ex:
        return dict(ex.map(job, sorted(glob.glob(os.path.join(d, '*.wav')))))


def main():
    a = sys.argv
    now = run(a[1])
    old = {}
    if '--before' in a:                                 # a folder, or the --json of an earlier run (saves measuring it again)
        b = a[a.index('--before') + 1]
        old = json.load(open(b))['now'] if b.endswith('.json') else run(b)
    for name, r in now.items():
        print(f"\n== {name}   PCM {r['pcmMB']} MB")
        for g, v in r['segs'].items():
            b = old.get(name, {}).get('segs', {}).get(g)
            was = f"  (was {b['lufs']:6.1f} LUFS, {b['centroid']:5d} Hz, top {b['top']:5d}, skew {b['skew']:5.2f})" if b else ''
            print(f"  {g:18s} {v['lufs']:6.1f} LUFS  pk {v['peak']:6.1f}  c {v['centroid']:5d} Hz  top {v['top']:5d}  skew {v['skew']:5.2f}"
                  + (f"  CLICKS {v['clicks'][:6]}" if v['clicks'] else '') + was)
    if '--json' in a:
        json.dump({'now': now, 'before': old}, open(a[a.index('--json') + 1], 'w'))


if __name__ == '__main__':
    main()
