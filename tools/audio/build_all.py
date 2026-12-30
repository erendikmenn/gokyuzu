"""Regenerate every sound and the loudness manifest.

Usage: .venv/bin/python tools/audio/build_all.py [--only common,mech,fighters,airliners,a350,uh60,weather,alerts,voices,fgsounds]
                                                [--manifest-only]
                                                [--no-encode] [--check]
Outputs: assets/audio/{common,f16,f22,kaan,f35,nf5,f4,a320neo,a350,b737,uh60,weather}/*.wav (48 kHz mono 16-bit masters), *.m4a (AAC delivery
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
    wavs = [f for f in sorted(glob.glob(os.path.join(OUT, '*', '*.wav'))) if '/radio_' not in f]   # (the removed ATC radio's masters)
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
        import gen_a350, gen_airliners, gen_alerts, gen_common, gen_fgsounds, gen_fighters, gen_mech, gen_uh60, gen_voices, gen_weather  # noqa: E401
        steps = {'common': gen_common.main, 'mech': gen_mech.main, 'fighters': lambda: [gen_fighters.gen(a) for a in gen_fighters.ENGINES],
                 'a350': gen_a350.gen, 'airliners': lambda: [gen_airliners.gen(a) for a in gen_airliners.ENGINES], 'uh60': gen_uh60.main, 'weather': gen_weather.main,
                 'alerts': gen_alerts.main, 'voices': gen_voices.main, 'fgsounds': gen_fgsounds.main}
        for k, fn in steps.items():
            if only is None or k in only:
                fn()
        if only is None or 'a350' in only:
            # The A350 announcement mix needs the licensed masters from the voices step.
            import gen_a350_alerts
            gen_a350_alerts.gen()
        print(f'generated in {time.time() - t0:.1f} s')
    manifest(only)
    if '--no-encode' not in sys.argv:
        import encode
        encode.main()


if __name__ == '__main__':
    main()
