"""Offline, content-addressed range access for World surface corrections."""
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import re

from survey_index import CHUNK


def reader(pages, files):
    """Read only verified pages. Keep a small, bounded cache across nearby tiles."""
    @lru_cache(maxsize=3)
    def block(digest):
        if not re.fullmatch('[0-9a-f]{24}', digest):
            raise ValueError('Invalid block ID')
        path = Path(files[digest])
        if not 0 < path.stat().st_size <= CHUNK:
            raise ValueError('Invalid block length')
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest()[:24] != digest:
            raise ValueError('Damaged block ' + digest)
        return data

    def read(key):
        digest, start, size = pages[key]
        data = block(digest)
        if type(start) is not int or type(size) is not int or not 0 <= start < start + size <= len(data):
            raise ValueError('Bad range for ' + key)
        return data[start:start+size]

    return read


def write_pack(path, tiles):
    pages, buf, segments = {}, bytearray(), {}
    def flush():
        if not segments:
            return
        digest = hashlib.sha256(buf).hexdigest()[:24]
        (path/(digest+'.bin')).write_bytes(buf)
        for k, (i, length) in segments.items():
            pages[k] = [digest, i, length]
        buf.clear()
        segments.clear()
    for key, tile in tiles:
        if len(buf)+len(tile) > 5500000:
            flush()
        if key in pages or key in segments or not 0 < len(tile) < 5500000:
            raise ValueError(f'Duplicate or oversized page {key}')
        segments[key] = (len(buf), len(tile))
        buf.extend(tile)
    flush()
    (path/'pages.json').write_text(json.dumps(pages, separators=(',', ':')))
    return pages
