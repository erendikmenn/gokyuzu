"""Regenerate every sound and the loudness manifest.

Usage: .venv/bin/python tools/audio/build_all.py [--only common,fighters,airliners,uh60,alerts,voices,fgsounds,radio]
                                                [--manifest-only]
                                                [--no-encode] [--check]
Outputs: assets/audio/{common,f16,f22,a320neo,b737,uh60,radio_ist,radio_sf}/*.wav (48 kHz mono 16-bit masters), *.m4a (AAC delivery
copies, loops with wrap-around guards, see encode.py) + assets/audio/manifest.json (loudness, loop windows)
"""
import glob
import json
import os
import sys
import time
import warnings

sys.path.insert(0, os.path.dirname(__file__))
warnings.filterwarnings('ignore')
from dsp import OUT, SR, lufs, peak_dbfs, read_wav  # noqa: E402


def manifest(only=None):
    """Loudness entries of every local WAV master. A scoped build (--only) merges into the existing manifest: a checkout
    that serves the other sounds from the asset pack or the dev server's cache keeps their entries (AAC, loop windows)."""
    mpath = os.path.join(OUT, 'manifest.json')
    m = json.load(open(mpath)) if only is not None and os.path.exists(mpath) else {}
    total = 0
    wavs = sorted(glob.glob(os.path.join(OUT, '*', '*.wav')))
    if only is not None and 'radio' in only and '--manifest-only' not in sys.argv:   # a re-rendered radio set: old clips go
        local = {os.path.relpath(f, OUT)[:-4] for f in wavs}
        for k in [k for k in m if k.startswith('radio_') and k not in local]:
            del m[k]
    for f in wavs:
        rel = os.path.relpath(f, OUT)[:-4]
        x = read_wav(f)
        e = {'dur': round(len(x) / SR, 3), 'lufs': round(float(lufs(x)), 2), 'peak': round(peak_dbfs(x), 2)}
        if only is not None and rel in m:
            m[rel].update(e)                          # (a scoped build keeps the AAC, loop-window and hash fields)
        else:
            m[rel] = e
        total += os.path.getsize(f)
    with open(mpath, 'w') as fh:
        json.dump(m, fh, indent=0, sort_keys=True)
    print(f'manifest: {len(m)} files, {total / 1e6:.1f} MB')


def main():
    only = None
    if '--only' in sys.argv:
        only = set(sys.argv[sys.argv.index('--only') + 1].split(','))
    if '--manifest-only' not in sys.argv:
        t0 = time.time()
        import gen_airliners, gen_alerts, gen_common, gen_fgsounds, gen_fighters, gen_radio, gen_uh60, gen_voices  # noqa: E401
        steps = {'common': gen_common.main, 'fighters': lambda: [gen_fighters.gen(a) for a in gen_fighters.ENGINES],
                 'airliners': lambda: [gen_airliners.gen(a) for a in gen_airliners.ENGINES], 'uh60': gen_uh60.main,
                 'alerts': gen_alerts.main, 'voices': gen_voices.main, 'fgsounds': gen_fgsounds.main,
                 'radio': gen_radio.gen}
        for k, fn in steps.items():
            if only is None or k in only:
                fn()
        print(f'generated in {time.time() - t0:.1f} s')
    manifest(only)
    if '--no-encode' not in sys.argv:
        import encode
        encode.main()


if __name__ == '__main__':
    main()
