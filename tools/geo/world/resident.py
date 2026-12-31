"""Find z14 pages the game already reads from any index in a staged World archive.

map.json holds direct rows. Most pages sit behind its "survey52" and "planet53"
records. A direct row wins over both in stage-reader.js, so a supplement must
skip every page that one of the three can already serve.
"""
import array
import bisect
import gzip
import struct
import sys

# PMTiles id of z14 0/0. Written out, because native_dem.py runs without pmtiles.
FIRST = ((1 << 28)-1)//3


def words(data):
    values = array.array('I')
    values.frombytes(data)
    if values.itemsize != 4:
        raise RuntimeError('Need 32-bit array columns')
    if sys.byteorder != 'little':
        values.byteswap()
    return values


def record(root, row):
    name, start, size = row
    with (root/'map'/(name+'.bin')).open('rb') as f:
        f.seek(start)
        data = f.read(size)
    if len(data) != size:
        raise ValueError('Truncated index '+name)
    return gzip.decompress(data)


def survey_pages(data, kind=0, name='osm'):
    """Keys of one type. The types are listed in survey_index.py."""
    if len(data) < 12:
        raise ValueError('Invalid survey index')
    magic, rows, files = struct.unpack_from('<4sII', data)
    if magic != b'IWS2' or len(data) != 12+files*12+rows*16:
        raise ValueError('Invalid survey index')
    start, code, found = 12+files*12, 0, set()
    for delta in words(data[start:start+rows*4]):
        code += delta
        if code >> 29 == kind:
            found.add(f'{name}/{code>>14&32767}-{code&16383}')
    return found


def planet_pages(root, data, wanted):
    """Subset of {address: key} with a payload. Reads only the leaves needed."""
    if len(data) < 8:
        raise ValueError('Invalid planet index')
    magic, count = struct.unpack_from('<4sI', data)
    if magic != b'P53D' or len(data) != 8+count*24:
        raise ValueError('Invalid planet index')
    leaves = [(*struct.unpack_from('<III', data, 8+i*24), data[20+i*24:32+i*24].hex())
              for i in range(count)]
    starts = [leaf[0] for leaf in leaves]
    groups = {}
    for address in wanted:
        i = bisect.bisect_right(starts, address)-1
        if i >= 0 and address < leaves[i][1]:
            groups.setdefault(i, []).append(address)
    found = set()
    for i, addresses in groups.items():
        first, last, size, name = leaves[i]
        leaf = record(root, (name, 0, size))
        if len(leaf) < 12:
            raise ValueError('Invalid planet leaf '+name)
        magic, rows, files = struct.unpack_from('<4sII', leaf)
        if magic != b'P53L' or len(leaf) != 12+files*12+rows*20:
            raise ValueError('Invalid planet leaf '+name)
        columns = words(leaf[12+files*12:])
        begins, ends, end = [], [], 0
        for gap, run in zip(columns[:rows], columns[rows:rows*2]):
            begins.append(end+gap)
            end += gap+run
            ends.append(end)
        if begins[0] != first or end != last:
            raise ValueError('Invalid planet leaf '+name)
        for address in addresses:
            j = bisect.bisect_right(begins, address)-1
            if j >= 0 and address < ends[j]:
                found.add(wanted[address])
    return found


def resident(index, root, wanted):
    """Keys of wanted {PMTiles id: key} which the archive already serves."""
    keys = set(wanted.values())
    found = keys & index.keys()
    nested = [name for name in ('survey52', 'planet53') if name in index]
    if nested and root is None:
        raise ValueError(' and '.join(nested)+' need the archive folder. Pass --archive')
    if 'survey52' in index:
        found |= keys & survey_pages(record(root, index['survey52']))
    if 'planet53' in index:
        found |= planet_pages(root, record(root, index['planet53']),
                              {tid-FIRST: key for tid, key in wanted.items()})
    return found
