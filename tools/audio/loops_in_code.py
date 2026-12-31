"""The engine, rotor and wind loops, and the knocks, warnings and weather redrawn with them → src/audio/loops/<folder>/*.m4a and src/audio/loops/index.js.

They are in git, not in the asset pack: the pack of the release stays what it is, and these take the place of its files of the
same name (src/audio/index.js loadBuffer). After gen_fighters.py, gen_airliners.py, gen_a350.py, gen_uh60.py, gen_common.py,
gen_alerts.py or gen_weather.py:

    python tools/audio/encode.py f16 …            # WAV → M4A in assets/audio, with the guard round the loop
    python tools/audio/loops_in_code.py [--from DIR]

A file that the asset pack does not have (the cabins) also comes as MP3, for a browser that cannot play AAC.
"""
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys

from dsp import OUT, ROOT

DST = os.path.join(ROOT, 'src', 'audio', 'loops')
FIGHTER = ('whine_lo', 'whine_mid', 'whine_hi', 'core', 'howl', 'roar_lo', 'roar_hi', 'ab', 'ab_lightoff', 'ab_out', 'rumble', 'cabin')
AIRLINER = ('fan_lo', 'fan_mid', 'fan_hi', 'buzzsaw', 'jet_lo', 'jet_hi', 'reverse', 'cabin')
FILES = {**{a: FIGHTER for a in ('f16', 'f22', 'f35', 'kaan', 'nf5')}, 'f4': FIGHTER + ('pedal_shaker',), 'a320neo': AIRLINER, 'b737': AIRLINER + ('shaker', 'clacker', 'fire_bell'),
         'a350': tuple(n for n in AIRLINER if n != 'buzzsaw') + ('hp', 'ip', 'wind_deck', 'spoiler', 'touchdown_light', 'touchdown_heavy'),
         'uh60': ('rotor', 'slap', 'tail', 'turbine', 'gearbox', 'wash'), 'common': ('wind_ext', 'wind_canopy', 'wind_deck', 'gear_drag', 'speedbrake', 'spoiler_deploy', 'touchdown_light',
                    'touchdown_heavy', 'canopy_seal'),
         'weather': ('snow_glass', 'thunder_near', 'thunder_near_2', 'thunder_near_3')}



def mp3(rel, to):
    """The MP3 beside an M4A, with the same guard round the loop → the hash of its content. (LAME makes it 5 % quieter)"""
    if rel.split('/')[1] != 'cabin':
        return ''
    out = to[:-4] + '.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', to, '-map_metadata', '-1', '-af', 'volume=1/0.95', '-c:a', 'libmp3lame', '-b:a', '96k', out], check=True)
    return f", mp3: '{hashlib.sha256(open(out, 'rb').read()).hexdigest()[:10]}'"


def main():
    src = sys.argv[sys.argv.index('--from') + 1] if '--from' in sys.argv else OUT
    man = json.load(open(os.path.join(src, 'manifest.json')))
    for old in glob.glob(os.path.join(DST, '*', '*.m[4p][a3]')):
        os.remove(old)
    rows, size = [], 0
    for d, names in FILES.items():
        for name in names:
            rel, f = f'{d}/{name}', os.path.join(src, d, name + '.m4a')
            if not os.path.exists(f):          # (a turbojet has no core, only the F-4 howls, KAAN borrows the F-16's fan)
                continue
            to = os.path.join(DST, d, name + '.m4a')
            os.makedirs(os.path.dirname(to), exist_ok=True)
            shutil.copyfile(f, to)
            m, size = man[rel], size + os.path.getsize(f)
            loop = f", loopStart: {m['loopStart']}, loopDur: {m['loopDur']:.6f}" if 'loopDur' in m else ''
            h = hashlib.sha256(open(f, 'rb').read()).hexdigest()[:10]
            rows.append(f"  '{rel}': {{ h: '{h}', dur: {m['dur']}, lufs: {m['lufs']}{loop}{mp3(rel, to)} }},")
    with open(os.path.join(DST, 'index.js'), 'w') as fh:
        fh.write('// The engine, rotor and wind loops that come with the code, in place of the asset pack\'s: file → { h: hash of its content,\n'
                 '// dur: seconds, lufs, loopStart, loopDur, mp3: hash of the MP3 of one that the pack lacks }. Written by tools/audio/loops_in_code.py.\nexport const LOOPS = {\n' + '\n'.join(sorted(rows)) + '\n};\n')
    print(f'{len(rows)} files, {size / 1e6:.2f} MB')


if __name__ == '__main__':
    main()
