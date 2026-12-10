"""ATC radio clips: every phrase of src/audio/radio-data.js rendered with ElevenLabs TTS (Eleven v4 with its audio tags:
[Turkish accent], [rushed]; cached), dry.

The radio colour (band-pass, drive, hiss, squelch) is applied live by src/audio/radio.js, so the files stay clean speech:
trimmed, 48 kHz mono, -20 LUFS. Output: assets/audio/radio_<map>/<id>.wav (+ .m4a, AAC 24 kHz / 24 kbps, and the manifest entries
when --encode is given; build_all.py does the same for the whole set).

  python3 tools/audio/gen_radio.py [--map ist,sf] [--encode] [--base-manifest <path>]

--base-manifest: manifest.json to merge into when assets/audio/manifest.json does not exist yet (a checkout that gets the
other sounds from the asset pack or the dev server's cache).
"""
import json
import os
import shutil
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import elevenlabs as el  # noqa: E402
from dsp import OUT, SR, lufs, peak_dbfs, write_wav  # noqa: E402

ROOT = el.ROOT
BITRATE = 24000
MODEL = 'eleven_v4'
# speaking rate per role: the controllers get the [rushed] tag; the player's pilots (no tag) and the background a faster
# rate. Low stability: a lively, uneven delivery like real radio (docs/audio/ses-plani.md §8).
SPEED = {'pa': 1.08, 'pf': 1.08, 'ph': 1.06, 'pa_ist': 1.03, 'pf_ist': 1.06, 'ph_ist': 1.03,
         'ist_twr': 1.06, 'ist_app': 1.08, 'sf_twr': 1.1, 'sf_app': 1.1}   # × the clip's own factor (radio-data.js clipSpeed)
STABILITY = 0.2                      # (third take, the user: "too robotic": a freer, more uneven delivery)
# retakes: a clip whose take came out wrong (a repeated word, a garbled call sign; found by STT) gets another seed
RETAKE = {}


def table(maps):
    js = ("const fs=await import('node:fs');const m=await import('./src/audio/radio-data.js');const o={};"
          f"for(const k of {json.dumps(maps)}){{const r=JSON.parse(fs.readFileSync('data/'+k+'/runways.json','utf8'));"
          "o[k]=m.radioClips(k,m.runwayEndsOf(r));}o.voices=m.RADIO_VOICES;console.log(JSON.stringify(o));")
    out = subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT, check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def trim(x, thr_db=-42, pad=0.02):
    env = np.abs(x)
    k = int(0.01 * SR)
    sm = np.convolve(env, np.ones(k) / k, 'same')
    on = np.where(sm > 10 ** (thr_db / 20) * np.max(sm))[0]
    if not len(on):
        return x
    a = max(0, on[0] - int(pad * SR))
    b = min(len(x), on[-1] + int(pad * SR))
    y = x[a:b].copy()
    f = int(0.006 * SR)
    y[:f] *= np.linspace(0, 1, f)
    y[-f:] *= np.linspace(1, 0, f)
    return y


def encode_speech(rel, x):
    """AAC-LC at 24 kHz / 24 kbps: the radio band ends at 2.9 kHz, so a 12 kHz bandwidth is plenty (≈ 3 KB per second)."""
    import tempfile
    from scipy.io import wavfile
    dst = os.path.join(OUT, rel + '.m4a')
    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, 'in.wav')
        wavfile.write(src, SR, np.clip(np.round(x * 32767), -32768, 32767).astype(np.int16))
        subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac@24000', '-b', str(BITRATE), '-q', '127', '-s', '0', src, dst],
                       check=True, capture_output=True)
    return dst


def render(c, voices, bump=0):
    import zlib
    vid = voices[c['role']][0]
    seed = (zlib.crc32(c['id'].encode()) + 7919 * bump) % 100000    # one take per clip, stable across runs (cache)
    x = el.tts(c['text'], vid, model=MODEL, stability=STABILITY, similarity=0.75, speed=round(SPEED.get(c['role'], 1.0) * c.get('speed', 1.0), 3), seed=seed)
    return trim(x - np.mean(x))


def gen(maps=('ist', 'sf'), workers=4):
    """Render the WAV masters of the maps (a few requests in parallel); returns their manifest-relative names. Clips
    of an earlier table that are no longer in it are removed from assets/audio/radio_<map>/."""
    from concurrent.futures import ThreadPoolExecutor
    t = table(list(maps))
    voices = t['voices']
    written = []
    for mp in maps:
        with ThreadPoolExecutor(workers) as ex:
            xs = list(ex.map(lambda c: render(c, voices, RETAKE.get(f"{mp}/{c['id']}", 0)), t[mp]))   # (all rendered first)
        d = os.path.join(OUT, f'radio_{mp}')
        keep = {c['id'] for c in t[mp]}
        if os.path.isdir(d):
            for f in os.listdir(d):
                if os.path.splitext(f)[0] not in keep:
                    os.remove(os.path.join(d, f))
        for c, x in zip(t[mp], xs):
            rel = f'radio_{mp}/{c["id"]}.wav'
            write_wav(rel, x, target_lufs=-20, peak_db=-1.5)
            written.append(rel[:-4])
        print(f'{mp}: {len(t[mp])} clips')
    print(f'{len(written)} clips; new TTS characters: {el.chars_used()}')
    return written


def main():
    maps = ['ist', 'sf']
    if '--map' in sys.argv:
        maps = sys.argv[sys.argv.index('--map') + 1].split(',')
    written = gen(maps)
    if '--encode' in sys.argv:
        import encode
        mpath = os.path.join(OUT, 'manifest.json')
        if not os.path.exists(mpath) and '--base-manifest' in sys.argv:
            shutil.copy(sys.argv[sys.argv.index('--base-manifest') + 1], mpath)
        man = json.load(open(mpath)) if os.path.exists(mpath) else {}
        mine = set(written)
        for k in [k for k in man if k.split('/')[0] in {f'radio_{m}' for m in maps} and k not in mine]:
            del man[k]                                   # clips of the older table
        tot = 0
        for rel in written:
            from dsp import read_wav
            x = read_wav(os.path.join(OUT, rel + '.wav'))
            dst = encode_speech(rel, x)
            kb = os.path.getsize(dst) / 1024
            tot += kb
            man[rel] = {'dur': round(len(x) / SR, 3), 'lufs': round(float(lufs(x)), 2), 'peak': round(peak_dbfs(x), 2),
                        'm4a': round(kb, 1)}
        json.dump(man, open(mpath, 'w'), indent=0, sort_keys=True)
        print(f'M4A {tot:.0f} KB, manifest {len(man)} entries')


if __name__ == '__main__':
    main()
