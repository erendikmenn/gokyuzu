"""Compare offline.mjs calls/quiet renders of the same flight, without playback."""
import json
import sys
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[1]
BANK = json.loads((ROOT / 'assets/audio/manifest.json').read_text())
FLEET = ('f16', 'f22', 'f35', 'f4', 'kaan', 'nf5', 'a320neo', 'b737', 'uh60')


def result(folder, plane):
    def read(name):
        stem = folder / f'{plane}_{name}'
        meta = json.loads(stem.with_suffix('.json').read_text())
        assert not meta['missing'] and not meta['errors'], stem
        rate, samples = wavfile.read(stem.with_suffix('.wav'))
        assert rate == 48000 and np.isfinite(samples).all(), stem
        return meta, samples

    events, mix = read('calls')
    off, background = read('quiet')
    assert not any(v['kind'] == 'voice' for v in off['trace'])
    first = next(v for v in events['trace'] if v['kind'] == 'voice')
    start = first['t']
    stop = start + BANK[first['rel']]['dur']
    window = slice(round(start * 48000), round(stop * 48000))
    band = signal.butter(4, [300, 3400], btype='bandpass', fs=48000, output='sos')

    def level(x):
        speech = signal.sosfilt(band, x.mean(axis=1))[window]
        return 10 * np.log10(np.mean(speech ** 2))

    return level(mix) - level(background), 20 * np.log10(np.max(np.abs(mix)))


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('Pass one or more render directories from the same build.')
    print('Aircraft   median rise (dB)   median mix peak (dBFS)')
    for aircraft in FLEET:
        rows = [result(Path(d), aircraft) for d in sys.argv[1:]]
        rise, peak = np.median(rows, axis=0)
        print(f'{aircraft:9} {rise:9.1f} {peak:20.1f}')
