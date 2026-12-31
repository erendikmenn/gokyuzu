"""Compares a tone with a stretch of a recording: spectrum (third octaves, 500-6300 Hz), modulation and order.

  python tools/audio/compare_tones.py recording.wav start end tone.wav [quiet_start quiet_end]

Prints the mean and largest difference of the third-octave levels, how fast the strength pulses (15-400 Hz) and how deep, and how much of the
sound is steady lines (0 noise .. 1 pure tones). The quiet stretch (hum, engine, breath) is taken off the recording's spectrum."""
import sys
import numpy as np
from scipy import signal
from scipy.io import wavfile

BANDS = 500 * 2 ** (np.arange(12) / 3)


def load(path, a=0.0, b=None, unit=True):
    rate, x = wavfile.read(path)
    x = np.asarray(x, float)
    x = x[int(a * rate):int(b * rate) if b else None]
    y = signal.resample_poly(x, 24000, rate) if rate != 24000 else x
    return y / (np.sqrt(np.mean(y ** 2)) + 1e-12) if unit else y / 32768


def measure(x, rate=24000, quiet=None):
    f, p = signal.welch(x, rate, nperseg=4096)
    if quiet is not None:
        p = np.maximum(p - signal.welch(quiet, rate, nperseg=4096)[1], p * 1e-3)
    t = np.array([p[(f >= c / 2 ** (1 / 6)) & (f < c * 2 ** (1 / 6))].sum() for c in BANDS])
    third = 10 * np.log10(t / t.sum() + 1e-6)
    y = signal.sosfiltfilt(signal.butter(4, [500, 6500], 'band', fs=rate, output='sos'), x)
    e = np.abs(signal.hilbert(y))
    e = e / e.mean()
    n = 1 << 17
    m = np.abs(np.fft.rfft((e - 1) * np.hanning(len(e)), n))
    q = np.fft.rfftfreq(n, 1 / rate)
    k = (q > 15) & (q < 400)
    f2, p2 = signal.welch(y, rate, nperseg=2048)
    k2 = (f2 > 500) & (f2 < 6500)
    flat = np.exp(np.mean(np.log(p2[k2] + 1e-15))) / np.mean(p2[k2])
    return third, q[k][m[k].argmax()], e.std(), 1 - flat


if __name__ == '__main__':
    rec, a, b, tone = sys.argv[1:5]
    quiet = load(rec, float(sys.argv[5]), float(sys.argv[6]), False) if len(sys.argv) > 6 else None
    r, s = measure(load(rec, float(a), float(b), False), quiet=quiet), measure(load(tone))
    use = (r[0] > r[0].max() - 20) | (s[0] > s[0].max() - 20)
    d = (s[0] - r[0])[use]
    print('Hz       ', ' '.join(f'{c:6.0f}' for c in BANDS))
    print('recording', ' '.join(f'{v:6.1f}' for v in r[0]))
    print('tone     ', ' '.join(f'{v:6.1f}' for v in s[0]))
    print(f'mean |difference| {np.abs(d).mean():.1f} dB, largest {np.abs(d).max():.1f} dB')
    print(f'pulsing {r[1]:.1f} / {s[1]:.1f} Hz, depth {r[2]:.2f} / {s[2]:.2f}, order {r[3]:.3f} / {s[3]:.3f}')
