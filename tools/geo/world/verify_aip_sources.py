"""Read DHMİ AD 2 and PRKG PDFs sequentially, without writing any data.

    python3 -B tools/geo/world/verify_aip_sources.py <directory of LT_AD_2_LT??*_en.pdf>
"""
import argparse
import json
import re
import sys
from pathlib import Path

import pymupdf

from runways import distance

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/geo/tr'))
import airfields_aip
import airfields_stands

IST = {'LTBA', 'LTFM', 'LTFJ'}
PAVEMENT = {'ASP': 'asphalt', 'CON': 'concrete', 'PEM': 'composite'}
ROUNDED = {'LTAE 21': (2767, 843.4), 'LTCN 07': (1617, 493)}


def check_strip(icao, r, ends, bearings):
    surfaces = set()
    for side in ('a', 'b'):
        ident = r[side + 'Ident']
        label = icao + ' ' + ident
        e, point = ends[ident], r[side]
        mark = point.get('threshold', point)
        assert (e['lat'], e['lon']) == (mark['lat'], mark['lon']), label
        assert (e['length'], e['width']) == (r['lengthM'], r['widthM']), label
        # Dual-unit cells round their metric value. Keep the published
        # feet converted to metres as in the regional extraction.
        if label in ROUNDED:
            feet, metres = ROUNDED[label]
            assert mark['elevationM'] == round(feet * .3048, 2) and e['elevation'] == metres, label
        else:
            assert e['elevation'] == mark['elevationM'], label
        if e['surface']:
            surfaces.add(e['surface'])
        # LTBV's true-bearing column is split in the PDF. Read by eye.
        printed = {'06': 63, '24': 243}[ident] if icao == 'LTBV' else e['brg']
        if abs((point['headingDeg'] - printed + 180) % 360 - 180) > .4:
            bearings.add(icao)
        if icao in ('LTBI', 'LTBN', 'LTBP', 'LTBV'):
            assert not e.get('tora') and not e.get('lda'), label
            assert 'toraM' not in point and 'ldaM' not in point, label
        else:
            for key, role in [('tora', 'departureIdent'), ('lda', 'arrivalIdent')]:
                declared = point.get(key + 'M', r['lengthM']) if r.get(role, ident) == ident else None
                assert e.get(key) == declared, (label, key, e.get(key), declared)
    if not surfaces:
        assert icao == 'LTAD' and r['surfaceSource'] == 'OurAirports runways.csv 239294'
    else:
        assert surfaces == {PAVEMENT[r['surface']]}, (icao, surfaces)


def check_parking(folder):
    gates = (ROOT / 'data/world/airfield-gates.js').read_text(encoding='utf8')
    offsets = {}
    for code, line in re.findall(r'^  (LT[A-Z]{2}): (\[.*\]),$', gates, re.M):
        if code in IST:
            continue
        ref, _, lon, lat, *_ = json.loads(line)
        stops = [s for path in folder.glob(f'LT_AD_2_{code}_PRKG*_en.pdf') for s in airfields_stands.stands(path)]
        assert stops, code + ' missing PRKG INS coordinates'
        nearest = sorted((distance(s, dict(lat=lat, lon=lon)), s['ref'] or '') for s in stops)
        error, number = nearest[0]
        assert number == ref and error < 20, (code, ref, nearest[:2])
        offsets[code] = error
    assert len(offsets) == 53
    farthest = max(offsets, key=offsets.get)
    print(f'PASS {len(offsets)} TR stand numbers. Largest model to INS offset {farthest} {offsets[farthest]:.2f} m')


def main(folder):
    local = json.loads((ROOT / 'data/tr/airfields.json').read_bytes())['airfields']
    catalog = json.loads((ROOT / 'data/world/airfield-aip.json').read_bytes())['airfields']
    reviewed = {f['icao']: f for f in catalog.values()}
    bearings = set()
    fields = pairs = 0
    for f in local:
        code = f['icao']
        if not code.startswith('LT'):
            continue
        path = folder / f'LT_AD_2_{code}_en.pdf'
        with pymupdf.open(path) as doc:
            assert re.search(r'\b' + code + r'\s+AD\s*2\.1\b', doc[0].get_text()), code
        page = airfields_aip.field(path)
        row = reviewed.get(code)
        elevation = row['elevationM'] if row else f['elevation']
        assert round(page['elevationFt'] * .3048, 2) == elevation, code
        ends = {e['ident'] for r in f['runways'] for e in r['ends']}
        if code == 'LTBK':  # no published THR coordinates
            ends.clear()
        if code == 'LTFM':  # unpaired 09, excluded from the regional pairs
            ends.add('09')
        assert set(page['ends']) == ends, code
        fields += 1
        if row:
            for r in row['runways']:
                check_strip(code, r, page['ends'], bearings)
                pairs += 1
    assert (fields, pairs) == (79, 85)
    assert bearings == {'LTBV', 'LTBW', 'LTCW', 'LTDB', 'LTFL', 'LTFO'}, bearings
    print(f'PASS {fields} AD 2 pages, {pairs * 2} published ends. Reviewed bearing differences', *sorted(bearings))
    check_parking(folder)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    main(parser.parse_args().folder)
