"""Fictional radio voices with ElevenLabs Voice Design (text → voice): the İstanbul controllers and pilots speak English
with a Turkish accent, a voice of no real person (the premade voices with an accent tag sounded British).

  python3 tools/audio/design_voices.py preview [role ...]   # 3 previews per role → data/sf/raw/elevenlabs/design/<role>_<n>.wav
  python3 tools/audio/design_voices.py create <role>=<n> …  # keep preview n as an account voice; prints the voice id

The preview text is charged like TTS (≈ 150–250 characters a role). The voice ids go into src/audio/radio-data.js.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(__file__))
import elevenlabs as el  # noqa: E402

D = os.path.join(el.CACHE, 'design')

ROLES = {
    'ist_twr': ("A Turkish man in his fifties, a native Turkish speaker working as the tower controller at Istanbul "
                "airport, speaking English with a very thick Turkish accent, clearly not a native English speaker: "
                "Turkish vowels, tapped r, every syllable even, Turkish stress. Fast, routine, slightly gravelly "
                "baritone, hesitates with eee and ııı.",
                "Turkish eight seven kilo, eee, Istanbul Tower, wind calm, runway three four left, cleared for takeoff. "
                "Sunturk two one niner, ııı, line up and wait, runway three five right."),
    'ist_app': ("A Turkish man in his late thirties, an approach radar controller in Istanbul, speaking English with a "
                "strong Turkish accent, Turkish vowels and rhythm, quick and businesslike, mid-pitched, slightly nasal, "
                "hesitates with Turkish fillers.",
                "Anatolia seven two six, Istanbul Approach, ıııh, radar contact, climb flight level one two zero. "
                "Traffic, two o'clock, eight miles, opposite direction, eee, one thousand feet above."),
    'pa_ist': ("A Turkish airline captain in his forties speaking English with a strong Turkish accent, relaxed and "
               "casual, a little hoarse, slightly low voice, hesitates with Turkish fillers like eee and mmm.",
               "Eee, cleared for takeoff, three four left, Turkish eight seven kilo. Mmm, over to departure, "
               "iyi günler, Turkish eight seven kilo."),
    'pf_ist': ("A Turkish Air Force fighter pilot in his early thirties, confident and energetic, slightly out of breath, "
               "speaking half Turkish and half English with a heavy Turkish accent, short clipped words.",
               "Tamam, cleared for takeoff, eee, üç dört sol, Kartal iki bir. Anlaşıldı, departure'a geçiyorum, "
               "iyi günler, Kartal iki bir."),
    'ph_ist': ("A Turkish army helicopter pilot in his forties, calm and steady, warm low voice, speaking English with "
               "a strong Turkish accent, mixing in Turkish words.",
               "Şahin iki bir, eee, cleared for takeoff, helipad two. Tamam, over to tower, mmm, Şahin iki bir, iyi günler, görüşürüz."),
    'bgt1': ("A Turkish airline first officer in his thirties speaking English with a strong Turkish accent, quick "
             "and a little rushed, bright tenor voice.",
             "Istanbul Approach, Turkish one niner two, eee, descending flight level one two zero, information Kilo. "
             "Left two seven zero, speed two two zero, Sunturk eight four."),
    'bgt2': ("A Turkish woman airline captain in her forties speaking English with a strong Turkish accent, calm, "
             "precise, mid-low voice.",
             "Approach, Anatolia three zero one, ıııh, request direct to the field. Expect three four left, mmm, "
             "Anatolia five one."),
}


def _design(role, seed=7):
    desc, text = ROLES[role]
    body = {'voice_description': desc, 'model_id': 'eleven_ttv_v3', 'text': text, 'seed': seed, 'guidance_scale': 5}
    raw = el._request('POST', '/text-to-voice/design?output_format=mp3_44100_128', body)
    el._chars_used += len(text)
    return json.loads(raw)


def preview(roles):
    os.makedirs(D, exist_ok=True)
    for role in roles:
        r = _design(role)
        meta = []
        for n, p in enumerate(r.get('previews', [])):
            mp3 = os.path.join(D, f'{role}_{n}.mp3')
            with open(mp3, 'wb') as fh:
                fh.write(base64.b64decode(p['audio_base_64']))
            subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16@48000', mp3, mp3[:-4] + '.wav'], check=True, capture_output=True)
            meta.append({'n': n, 'generated_voice_id': p['generated_voice_id']})
        json.dump({'role': role, 'previews': meta}, open(os.path.join(D, f'{role}.json'), 'w'), indent=1)
        print(role, len(meta), 'previews')
    print('characters:', el.chars_used())


def create(picks):
    out = {}
    for pick in picks:
        role, n = pick.split('=')
        meta = json.load(open(os.path.join(D, f'{role}.json')))
        gid = meta['previews'][int(n)]['generated_voice_id']
        body = {'voice_name': f'GokyuzuSF radio {role}', 'voice_description': ROLES[role][0][:500], 'generated_voice_id': gid}
        r = json.loads(el._request('POST', '/text-to-voice', body))
        out[role] = r['voice_id']
        print(role, r['voice_id'])
    return out


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'preview'
    if cmd == 'preview':
        preview(sys.argv[2:] or list(ROLES))
    elif cmd == 'create':
        create(sys.argv[2:])
