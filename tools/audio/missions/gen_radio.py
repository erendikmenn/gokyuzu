"""The missions' radio: every take of src/missions/systems/sound/radio-lines.js spoken, sent through the radio (../radio.py), read back
by speech recognition, spoken again when it was not understood, and written as AAC.

  gen_radio.py --list FILE            the script as a table (nothing is generated)
  gen_radio.py [--only EVENT,…|speaker/what,…] [--again FILE,…|bad] [--budget CREDITS]     make what is missing or has changed
  gen_radio.py --bed DIR              the fight's own noise out of the renders of fight.mjs (--sc fight_bed, --only game and --only missions)
  gen_radio.py --hear                 every pilot's take read back out of that noise; --again weak: three new attempts for those that are lost in it
  gen_radio.py --check                what is missing, what was not understood
  gen_radio.py --sentences            whole reports, joined of their takes as in the game, read back
  gen_radio.py --pack                 everything there is packed anew (another RATE); what nobody says any more is taken off the list

The voices are ready ones of the library, nobody's copy. Every take is spoken the way it is meant (calm, alarmed, straining): none is made
from another. What was heard is kept in .cache/ses/telsiz/uretim.json. Needs ELEVENLABS_API_KEY; the key is never printed.
"""
import argparse, difflib, hashlib, io, json, os, re, subprocess, sys, tempfile, threading, urllib.request, uuid, wave
from concurrent.futures import ThreadPoolExecutor, as_completed
import numpy as np
from scipy import signal
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import elevenlabs as e   # noqa: E402
import radio             # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
ASSETS, WORK = os.path.join(ROOT, 'assets', 'audio'), os.path.join(ROOT, '.cache', 'ses', 'telsiz')
STATE, SR, OUT_SR, RATE, TRIES = os.path.join(WORK, 'uretim.json'), 48000, 16000, 24000, 4
PILOT, DESK = 'pilot', 'desk'
EAR = 25      # credits put aside for one reading back
STRAIN = '[physically straining, pushed out fast in one short breath]'
# who: voice, mask or desk, km away, how loud the cockpit is behind him, by how it is said: (delivery, stability, highest median pitch, longest pause)
WHO = {
    'lider': ('OpoW3DsteOy3H7PNuCr4', PILOT, 1.8, -29, {'sakin': ('[calm, low, brief, fighter pilot on the radio]', .5, 210, .28),
              'telas': ('[alarmed, fast, clipped, low firm voice]', .3, 290, .14), 'yuk': ('[physically straining, pushed out fast in one short breath, low firm voice]', .3, 280, .16)}),
    'iki': ('CoeHIrlMg4PqU3j5qSg8', PILOT, 0, -28, {'sakin': ('[young fighter pilot on the radio, attentive, brief]', .45, 230, .24),
            'telas': ('[suddenly alert, quick, clipped, fighter pilot on the radio]', .35, 290, .16), 'yuk': (STRAIN, .3, 310, .16)}),
    'uc': ('5IRSuKNUc0nJnSPPuxMI', PILOT, 1.2, -29, {'sakin': ('[fighter pilot on the radio, quick, casual, brief]', .45, 220, .2)}),
    'dort': ('Md4RAnfKt9kVIbvqUxly', PILOT, 1.2, -29, {'sakin': ('[fighter pilot on the radio, sober, unhurried, low, brief]', .5, 200, .3)}),
    'kirmizi': ('4QM16qprxvoFfAoAtkKw', PILOT, 2.5, -28, {'sakin': ('[cheeky, good-humored, grinning, fighter pilot on the radio, brief]', .4, 230, .26),
                'telas': ('[cocky, teasing, grinning, fast, clipped, fighter pilot on the radio]', .3, 300, .16), 'yuk': ('[physically straining, still teasing, pushed out fast in one short breath]', .3, 310, .16)}),
    'f4': ('V6jwrhELTameIoMZ1qOx', PILOT, 18, -26, {'sakin': ('[old pilot, dry humor, unhurried, slightly amused]', .45, 210, .4)}),
    'bhm': ('Xen0soH4tcGo78ododZU', DESK, 45, None, {'sakin': ('[flat, calm radar controller, unhurried, no emotion]', .6, 250, .42)}),
    'kule': ('8Ib8z5G3HsPoS0fL4hZt', DESK, 12, None, {'sakin': ('[routine air traffic controller, relaxed, businesslike]', .55, 220, .3)}),
    'hakem': ('JKJ5z8hs4F7XP8fr2Y5U', DESK, 30, None, {'sakin': ('[official, formal, brief, exercise referee on the radio]', .55, 220, .32)}),
}
# how a word is written for the voice; more than one: tried in turn when it was not understood
SPELL = {'BHM': ['B.H.M.'], 'Kırıyorum': ['Kırıyorum', 'Kı-rı-yorum'], 'Kilidim': ['Kilidim', 'Kili-dim'], 'Kurtuldum': ['Kurtuldum', 'Kur-tul-dum'], 'Oh…': ['Oh...']}
DIGIT = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz']
TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan']


def script():
    js = "import('./src/missions/systems/sound/radio-lines.js').then((m) => console.log(JSON.stringify({ takes: m.takes(), events: Object.fromEntries(Object.keys(m.EVENTS).map((k) => [k, [...m.groupsOf([k], { lead: true, mate: 'uc' }), ...m.groupsOf([k], { lead: false, mate: 'dort' }), ...m.groupsOf([k], { lead: false, mate: 'uc' }), ...m.groupsOf([k], { lead: false, mate: null }), ...m.groupsOf([k], { lead: true, ref: true })]])), speakers: m.SPEAKERS })))"
    return json.loads(subprocess.run(['node', '-e', js], cwd=ROOT, capture_output=True, text=True, check=True).stdout)


def spelled(text, k):
    for w, ways in SPELL.items():
        text = text.replace(w + '.' if w == 'BHM' and w + '.' in text else w, ways[k % len(ways)])
    return text


def number(m):
    n = int(m.group().replace('.', ''))
    if len(m.group()) == 3 and m.group()[0] in '0123' and n <= 360:
        return ' '.join(DIGIT[int(c)] for c in m.group())
    if n >= 1000 and n % 1000 == 0:
        return ('' if n == 1000 else words(n // 1000) + ' ') + 'bin'
    return words(n) if n < 100 else m.group()


def words(n):
    return ' '.join(w for w in (TENS[n // 10], DIGIT[n % 10] if n % 10 or n < 10 else '') if w)


def plain(t):
    t = re.sub(r'\[.*?\]|\(.*?\)', '', t).replace('İ', 'i').replace('I', 'ı').lower().replace('â', 'a')
    t = re.sub(r'\b[bv][\W_]*h[\W_]*m\b\.?|\b[bv]e[\W_]*he[\W_]*me\b', 'bhm', t)
    t = re.sub(r'\d[\d.]*\d|\d', number, t)
    return ' '.join(re.sub(r'[^\wçğıöşü ]+', ' ', t).split())


def score(want, got):
    return difflib.SequenceMatcher(None, plain(want).replace(' ', ''), plain(got).replace(' ', '')).ratio()


def twice(want, *got):
    """Did the voice give a word more often than it was asked to? (what is written on the screen is what is said)"""
    w = plain(want).split(); return all(any(h.count(q) > w.count(q) > 0 for q in set(h)) for h in (plain(g).split() for g in got))


def other(want, got):
    """A word that became a ruder one on the way ("ulan" said as "lan")."""
    return 'ulan' in plain(want).split() and 'ulan' not in plain(got).split()


def heard(x):
    """What speech recognition makes of it → (the text, its words [(word, from s, to s)])."""
    allowed(EAR)
    b = io.BytesIO()
    with wave.open(b, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
        w.writeframes((np.clip(signal.resample_poly(x, 1, 3), -1, 1) * 32767).astype('<i2').tobytes())
    B = uuid.uuid4().hex
    body = b''.join(f'--{B}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in (('model_id', 'scribe_v2'), ('language_code', 'tur'), ('tag_audio_events', 'false')))
    body += f'--{B}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode() + b.getvalue() + f'\r\n--{B}--\r\n'.encode()
    for k in range(4):
        r = urllib.request.Request(e.API + '/speech-to-text', data=body, method='POST')
        for h, v in (('xi-api-key', e._key()), ('User-Agent', 'audio-tool/1.0'), ('Content-Type', 'multipart/form-data; boundary=' + B)):
            r.add_header(h, v)
        try:
            a = json.loads(urllib.request.urlopen(r, timeout=90).read())
            return a['text'], [(w['text'], w['start'], w['end']) for w in a.get('words', []) if w.get('type') == 'word']
        except urllib.error.HTTPError as err:
            if err.code not in (429, 500, 502, 503) or k == 3:
                raise RuntimeError(f'speech recognition: {err.code}') from None
            threading.Event().wait(3 * (k + 1))


def once(x, text, said):
    """A short cry the voice gave twice ("Sola kırdı, sola kırdı"): the one that was asked for, cut where it is quietest between the two; None: it is not that."""
    w = [(q, a, b) for t, a, b in said for q in plain(t).split()]; want = plain(text).split(); n = len(want); have = [q for q, _, _ in w]
    if len(have) <= n or (have[:n] != want and have[-n:] != want):
        return None
    first = have[:n] == want; i = n if first else len(have) - n; a, b = w[i - 1][2], w[i][1]
    if b - a < 0.03:
        return None
    e = np.convolve(x * x, np.ones(480) / 480, 'same'); lo, hi = int(a * SR), int(b * SR); k = lo + int(np.argmin(e[lo:hi])); f = 480
    y = (x[:k] if first else x[k:]).copy(); ramp = np.linspace(0, 1, f)
    if first:
        y[-f:] *= ramp[::-1]
    else:
        y[:f] *= ramp
    return y


def pitch(x):
    n, out = 2400, []
    for i in range(0, len(x) - n, 1200):
        p = x[i:i + n] * np.hanning(n)
        if np.sqrt(np.mean(p * p)) < .01:
            continue
        c = np.fft.irfft(np.abs(np.fft.rfft(p, 8192)) ** 2); a, b = SR // 420, SR // 70; k = a + int(np.argmax(c[a:b]))
        if c[k] > .35 * c[0]:
            out.append(SR / k)
    return float(np.median(out)) if out else 0.0


def recording(path):
    r, x = wavfile.read(path)
    x = x.astype(float) / (32768 if x.dtype == np.int16 else 1)
    return x.mean(axis=1) if x.ndim > 1 else x


def credits():
    r = e._request('GET', '/user/subscription', None); r = json.loads(r) if isinstance(r, (bytes, str)) else r
    return r['character_limit'] - r['character_count']


BED, BREATH, FIGHT = None, {}, []
SPENT, LIMIT, LOCK = [0], [1e9], threading.Lock()


def allowed(n):
    """n credits more: only while the budget has room for them (looked at before every request)."""
    with LOCK:
        if SPENT[0] + n > LIMIT[0]:
            raise RuntimeError('the budget is used up')
        SPENT[0] += n


PARTS = (157.0, 259.0, 371.0, 46.0)      # s into that flight: tracked and nearly locked; our own lock; tracked with the burner on; on the way (for what is said calmly)


def noisy(y, how):
    """As it is heard in the cockpit, the engine stepped back as player.js does it (BED) and the voice where it puts it (RADIO, a lock on him: 0.8 of it)."""
    for b in ([FIGHT[3]] if how == 'sakin' else FIGHT[:3]):
        n = min(len(b), len(y) + 9600); z = b[:n].copy(); m = min(len(y), n - 4800); z[4800:4800 + m] += y[:m] * 10 ** ((4.4 if how == 'sakin' else 2.5) / 20); yield z


def in_noise(y, t):
    return float(np.mean([score(t['text'], heard(z)[0]) for z in noisy(y, t['how'])])) if FIGHT and WHO[t['who']][1] == PILOT else 1.0


def speak(t, k, x=None):
    """One attempt → (raw, as it is received, what it was made of); x: the raw one, spoken already."""
    voice, kind, km, bed, hows = WHO[t['who']]; tag, stable, top, pause = hows[t['how']]
    seed = 1000 + 37 * k + int(hashlib.sha1(t['file'].encode()).hexdigest()[:4], 16) % 900
    said = f"{tag} {spelled(t['text'], k)}"
    if x is None:
        allowed(len(said))
    x = x if x is not None else e.tts(said, voice, model='eleven_v4', stability=stable, similarity=.8, seed=seed)
    n = int(hashlib.sha1(t['file'].encode()).hexdigest()[4:10], 16)
    br = None
    if t['how'] == 'yuk':
        pick = lambda name, db: BREATH[name] * 10 ** ((-20 + db - radio.level(BREATH[name])) / 20)
        short = lambda b, n, end: b if len(b) <= n else (b[-n:] * np.minimum(1, np.arange(n) / 2400) if end else b[:n] * np.minimum(1, np.arange(n)[::-1] / 4800))      # (a word, not a breathing exercise: he is off the air again soon)
        br = (short(pick(('hard_in_1', 'hard_in_2', 'work_in_2')[n % 3], -9), int(.3 * SR), True) if n % 4 else None, short(pick(('hard_out_1', 'hard_out_2')[n % 2], -9), int(.4 * SR), False) if n % 3 else None)
    noise = BED if bed is not None else np.random.default_rng(n).standard_normal(SR * 12)
    y = radio.line(x, kind, km, noise, bed if bed is not None else -33, br, pause, n % 10000, t['edge'])
    return x, y, {'seed': seed, 'said': said, 'top': top}


def tight(path):
    """The empty room afconvert leaves between the index and the sound taken out (3 KB in every file)."""
    b = bytearray(open(path, 'rb').read()); at, i = {}, 0
    while i < len(b):
        n = int.from_bytes(b[i:i + 4], 'big'); at[bytes(b[i + 4:i + 8])] = (i, n); i += n
    if b'free' not in at or list(at) != [b'ftyp', b'moov', b'free', b'mdat']:
        return
    k = b.find(b'stco', at[b'moov'][0]); i, n = at[b'free']; assert k > 0 and b.find(b'stco', k + 4, i) < 0
    for j in range(int.from_bytes(b[k + 8:k + 12], 'big')):
        o = k + 12 + 4 * j; b[o:o + 4] = (int.from_bytes(b[o:o + 4], 'big') - n).to_bytes(4, 'big')
    del b[i:i + n]; open(path, 'wb').write(b)


def write(rel, y=None):
    """16 kHz mono: a WAV beside an AAC file, each written beside its place and renamed (other checkouts share these files). No y: the WAV as it is, packed anew."""
    dst = os.path.join(ASSETS, rel); os.makedirs(os.path.dirname(dst), exist_ok=True)
    pcm = wavfile.read(dst + '.wav')[1] if y is None else (np.clip(signal.resample_poly(y, 1, 3), -1, 1) * 32767).round().astype('<i2')
    wavfile.write(dst + '.new.wav', OUT_SR, pcm)
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', str(RATE), '-q', '127', '-s', '2', dst + '.new.wav', dst + '.new.m4a'], check=True, capture_output=True)
    tight(dst + '.new.m4a'); os.replace(dst + '.new.wav', dst + '.wav'); os.replace(dst + '.new.m4a', dst + '.m4a')
    md5 = lambda p: hashlib.md5(open(p, 'rb').read()).hexdigest()[:10]
    return {'dur': round(len(pcm) / OUT_SR, 3), 'peak': round(20 * np.log10(np.abs(pcm.astype(float)).max() / 32768), 2), 'm4a': round(os.path.getsize(dst + '.m4a') / 1024, 1), 'h': {k: md5(f'{dst}.{k}') for k in ('m4a', 'wav')}}


def understood(v, part):
    """A sentence has to be read back through the radio; a number alone is too short for that: it is judged by the raw voice and in whole reports (--sentences)."""
    return bool(v['air'] >= .85 or (v['raw'] >= .95 and v['air'] >= (0 if part else .8)))


def make(t, was=None):
    """Up to TRIES attempts; the first one that is understood through the radio and in the cockpit's noise, or the best. was: what there is, to be beaten by three new ones."""
    best = None
    for k in range(TRIES) if was is None else range(was['tries'], was['tries'] + TRIES - 1):
        try:
            x, y, how = speak(t, k); f = pitch(x); long = len(x) / SR / (0.9 + 0.085 * len(t['text']))
            air = heard(y)[0]; a = score(t['text'], air); r = 1.0; raw = ''; cut = False
            if a < .9 or twice(t['text'], air):
                raw, said = heard(x); r = score(t['text'], raw); z = once(x, t['text'], said) if r < .95 or twice(t['text'], raw) else None
                if z is not None:
                    x, y, how = speak(t, k, z); air = heard(y)[0]; a = score(t['text'], air); raw = heard(x)[0]; r = score(t['text'], raw); long = len(x) / SR / (0.9 + 0.085 * len(t['text'])); cut = True
            q = in_noise(y, t) if a >= .8 else 0; more = twice(t['text'], air, raw or air) or other(t['text'], air); slow = 1.15 if t['how'] == 'yuk' else 1.7
            fit = a + .5 * r + q - (.3 if f > how['top'] else 0) - (.3 if long > slow else 0) - (.5 if more else 0)
            if best is None or fit > best[0]:
                best = (fit, y, {'text': t['text'], 'how': t['how'], 'try': k + 1, 'seed': how['seed'], 'said': how['said'], 'air': round(a, 2), 'raw': round(r, 2), 'noise': round(q, 2), 'heard': air, 'heard_raw': raw, 'cut': cut, 'twice': more, 'f0': round(f), 'edge': t['edge']})
            if a >= .85 and f <= how['top'] and long <= slow and not more and q >= (.9 if t['how'] == 'sakin' else .75):
                break
        except Exception:
            if best is None:
                raise
            print(f"   {t['file'][15:]}: attempt {k + 1} failed, the best of those before it is kept", flush=True); k -= 1; break
    if was is not None and best[2]['noise'] <= was['noise'] + .03:
        return t, None, {**was, 'tries': k + 1}
    best[2]['tries'] = k + 1; best[2]['ok'] = understood(best[2], bool(t.get('part'))) and not best[2]['twice']
    return t, write(t['file'], best[1]), best[2]


def sentences(T):
    """Whole reports joined as the player joins them (player.js: 6 ms from one take into the next), every number once: read back, and how far
    level and noise jump where two takes meet."""
    by = {}
    for t in T:
        if t['who'] == 'bhm' and t['edge']:
            by.setdefault(t.get('part') or ('first' if t['edge'] == 'first' and '/temas-' in t['file'] else 'last' if '/hatta' in t['file'] else ''), []).append(t)
    wav = lambda t: recording(os.path.join(ASSETS, t['file'] + '.wav'))
    f = int(0.006 * OUT_SR); ramp = np.linspace(0, 1, f); jobs = []
    for i in range(max(len(by[k]) for k in ('yon', 'mil', 'irtifa'))):
        five = [by[k][(i * 5 + j) % len(by[k])] for j, k in enumerate(('first', 'yon', 'mil', 'irtifa', 'last'))]; five[1] = by['yon'][i % len(by['yon'])]; five[2] = by['mil'][i % len(by['mil'])]; five[3] = by['irtifa'][i % len(by['irtifa'])]
        y = wav(five[0]); jumps = []
        for t in five[1:]:
            z = wav(t).copy(); quiet = lambda q: 20 * np.log10(np.sqrt(np.mean(q ** 2)) + 1e-9); jumps.append(abs(quiet(y[-480:]) - quiet(z[:480])))
            z[:f] *= ramp; y = y.copy(); y[-f:] *= ramp[::-1]; y = np.concatenate([y[:-f], y[-f:] + z[:f], z[f:]])
        jobs.append((five, signal.resample_poly(y, 3, 1), jumps))
    with ThreadPoolExecutor(5) as ex:
        for (five, y, jumps), air in zip(jobs, ex.map(lambda j: heard(j[1])[0], jobs)):
            want = ' '.join(t['text'] for t in five); a = score(want, air); print(f"{'ok ' if a >= .9 else '?? '}{a:.2f} {len(y) / SR:4.1f} s  seams {max(jumps):4.1f} dB  {want}{'' if a >= .97 else '  →  ' + air}", flush=True)


def table(S, path):
    by = {}
    for ev, gs in S['events'].items():
        for g in dict.fromkeys(gs):
            by.setdefault(g, []).append(ev)
    how = {'sakin': 'sakin', 'telas': 'telaşlı', 'yuk': 'yük altında'}
    with open(path, 'w', encoding='utf8') as f:
        f.write(f"# Telsiz sözleri\n\n{len(S['takes'])} söz, {sum(len(t['text']) for t in S['takes'])} harf. Dosya: `assets/audio/missions/radio/<kişi>/<söz>_<s|t|y><sıra>.m4a`\n\n| Olay | Kişi | Söz | Söyleniş | Metin |\n|---|---|---|---|---|\n")
        for t in S['takes']:
            ev = 'sayı (temas, hedef, İHA)' if t.get('part') else ', '.join(by.get(t['group'], ['—']))
            f.write(f"| {ev} | {t['who']} | {os.path.basename(t['file'])} | {how[t['how']]} | {t['text']} |\n")


def main():
    global BED
    ap = argparse.ArgumentParser(); [ap.add_argument('--' + a) for a in ('list', 'only', 'again', 'budget')]; [ap.add_argument('--' + n, action='store_true') for n in ('check', 'sentences', 'pack', 'hear')]; ap.add_argument('--bed'); a = ap.parse_args()
    S = script(); T = S['takes']
    if a.list:
        return table(S, a.list)
    if a.bed:
        g, m = (wavfile.read(os.path.join(a.bed, f'f16_fight_bed_{k}.wav'))[1].astype(float).mean(axis=1) for k in ('game', 'missions'))
        wavfile.write(os.path.join(WORK, 'dovus.wav'), SR, np.concatenate([(.42 * g + .8 * m)[int(t * SR):int((t + 7) * SR)] for t in PARTS]).astype('f4')); return
    if os.path.exists(os.path.join(WORK, 'dovus.wav')):
        x = recording(os.path.join(WORK, 'dovus.wav')); FIGHT.extend(x[i * 7 * SR:(i + 1) * 7 * SR] for i in range(4))
    LIMIT[0] = float(a.budget or 100000)
    if a.sentences:
        return sentences(T)
    done = json.load(open(STATE, encoding='utf8')) if os.path.exists(STATE) else {}
    if a.check:
        gone = [t['file'] for t in T if t['file'] not in done]; bad = [(k, v) for k, v in done.items() if not v['ok']]
        print(f"{len(T)} takes, {len(gone)} missing, {len(bad)} not understood"); [print(f"  {k[15:]:28s} {v['air']:.2f}/{v['raw']:.2f}  {v['text']}  →  {v['heard']}  |  {v['heard_raw']}") for k, v in bad]; return
    if a.only:
        want = a.only.split(','); groups = {g for w in want for g in S['events'].get(w, [w])}; numbers = any(w in ('contact', 'contact-look', 'target', 'drone') for w in want)
        T = [t for t in T if (numbers if t.get('part') else t['group'] in groups or t['who'] in want)]
    again = set((a.again or '').split(',')) | ({k[15:] for k, v in done.items() if not v['ok']} if a.again == 'bad' else {t['file'][15:] for t in S['takes'] if done.get(t['file'], {}).get('noise', 1) < (.8 if t['how'] == 'sakin' else .65)} if a.again == 'weak' else set())
    T = [t for t in T if t['file'][15:] in again or (not a.again and (t['file'] not in done or done[t['file']]['text'] != t['text'] or done[t['file']]['how'] != t['how'] or done[t['file']]['edge'] != t['edge'] or not done[t['file']]['said'].startswith(WHO[t['who']][4][t['how']][0])))]
    BED = recording(os.path.join(WORK, 'kokpit.wav'))
    for n in ('hard_in_1', 'hard_in_2', 'work_in_2', 'hard_out_1', 'hard_out_2'):
        BREATH[n] = recording(os.path.join(ASSETS, 'missions', n + '.wav'))
    if a.hear:
        P = [t for t in S['takes'] if WHO[t['who']][1] == PILOT and t['file'] in done]
        with ThreadPoolExecutor(8) as ex:
            for t, q in zip(P, ex.map(lambda t: in_noise(signal.resample_poly(recording(os.path.join(ASSETS, t['file'] + '.wav')), 3, 1), t), P)):
                done[t['file']]['noise'] = round(q, 2)
        json.dump(done, open(STATE + '.new', 'w', encoding='utf8'), ensure_ascii=False, indent=0, sort_keys=True); os.replace(STATE + '.new', STATE)
        for h in ('sakin', 'telas', 'yuk'):
            v = [done[t['file']]['noise'] for t in P if t['how'] == h]; print(f"{h}: {len(v)} takes, mean {np.mean(v):.2f}, below 0.6: {sum(x < .6 for x in v)}, below 0.75: {sum(x < .75 for x in v)}")
        return
    if a.pack:
        man = json.load(open(os.path.join(ASSETS, 'manifest.json'))); have = {t['file'] for t in S['takes']}
        with ThreadPoolExecutor(6) as ex:
            for f, m in zip(sorted(have & set(done)), ex.map(write, sorted(have & set(done)))):
                man[f] = m
        for f in [f for f in man if f.startswith('missions/radio/') and f not in have]:
            del man[f]; done.pop(f, None); [os.path.exists(p) and os.remove(p) for p in (os.path.join(ASSETS, f + '.wav'), os.path.join(ASSETS, f + '.m4a'))]
        json.dump(man, open(os.path.join(ASSETS, 'manifest.json.new'), 'w'), indent=0, sort_keys=True); os.replace(os.path.join(ASSETS, 'manifest.json.new'), os.path.join(ASSETS, 'manifest.json'))
        json.dump(done, open(STATE + '.new', 'w', encoding='utf8'), ensure_ascii=False, indent=0, sort_keys=True); os.replace(STATE + '.new', STATE)
        r = [m for f, m in man.items() if f.startswith('missions/radio/')]; print(f"{len(r)} takes, {sum(m['m4a'] for m in r) / 1024:.2f} MB, {sum(m['dur'] for m in r):.0f} s"); return
    left, most = credits(), LIMIT[0]; print(f'{len(T)} takes to make, {left} credits left', flush=True)
    man_path = os.path.join(ASSETS, 'manifest.json'); new = {}
    def save():
        man = json.load(open(man_path)); man.update(new)
        json.dump(man, open(man_path + '.new', 'w'), indent=0, sort_keys=True); os.replace(man_path + '.new', man_path)
        json.dump(done, open(STATE + '.new', 'w', encoding='utf8'), ensure_ascii=False, indent=0, sort_keys=True); os.replace(STATE + '.new', STATE)
    for i in range(0, len(T), 20):                      # (in portions: what was really used is looked at between them; before every request: allowed())
        SPENT[0] = max(SPENT[0], left - credits())
        with ThreadPoolExecutor(5) as ex:
            jobs = [ex.submit(make, t, done.get(t['file']) if a.again == 'weak' else None) for t in T[i:i + 20]]; stop = None
            for j in as_completed(jobs):
                if j.exception():
                    stop = j.exception(); continue      # (what the others made is kept)
                t, m, info = j.result()
                if m is None:
                    done[t['file']] = info; print(f"=   {t['file'][15:]:28s} {info['tries']} {info['noise']:.2f} kept  {t['text']}", flush=True); continue
                new[t['file']] = m; done[t['file']] = info
                print(f"{'ok ' if info['ok'] else '?? '}{t['file'][15:]:28s} {info['tries']} {info['air']:.2f}/{info['raw']:.2f}/{info['noise']:.2f} {info['f0']:3d} Hz {m['dur']:.1f} s {m['m4a']:5.1f} KB  {t['text']}{'' if info['ok'] else '  →  ' + info['heard'] + '  |  ' + info['heard_raw']}", flush=True)
        save()
        if stop:
            print(f'stopped: {stop}'); break
    print(f'{left - credits()} credits used, {credits()} left')


if __name__ == '__main__':
    main()
