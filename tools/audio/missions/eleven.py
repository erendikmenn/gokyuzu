"""Fetch the raw material of prompts.json (cached under data/sf/raw/elevenlabs/sfx, never in git): one run per new prompt only.

    python3 tools/audio/missions/eleven.py [name …]      the key: $ELEVENLABS_API_KEY; 40 credits per second
"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
from elevenlabs import sfx_seconds, sound_effect  # noqa: E402


def takes(name):
    """Every take of one prompt as float samples at 48 kHz."""
    sec, loop, influence, n, text = json.load(open(os.path.join(HERE, 'prompts.json')))[name]
    # the takes of one prompt differ in the influence only: it is part of the cache key
    return [sound_effect(text, sec, round(influence - 0.05 * i, 2), tag=f'mission_{name}', loop=loop) for i in range(n)]


if __name__ == '__main__':
    names = sys.argv[1:] or [k for k in json.load(open(os.path.join(HERE, 'prompts.json'))) if k != '_']
    with ThreadPoolExecutor(4) as ex:
        for k, t in zip(names, ex.map(takes, names)):
            print(k, [round(len(x) / 48000, 2) for x in t], flush=True)
    print(f'{sfx_seconds():.0f} s generated, about {40 * sfx_seconds():.0f} credits')
