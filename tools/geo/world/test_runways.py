"""Runway joins and geometry across the date line, without the downloaded data."""
import unittest

from airports import airports
from runways import attach_runways, distance
from test_airports import field


def runway(**changes):
    row = dict(id='10', airport_ref='1', airport_ident='XX-01', closed='0', le_ident='09', he_ident='27',
               le_latitude_deg='0', le_longitude_deg='179.995', he_latitude_deg='0', he_longitude_deg='-179.995',
               length_ft='3650', width_ft='100', le_heading_degT='90', he_heading_degT='270', surface='Asp')
    return {**row, **changes}


def join(*records, kind='small_airport'):
    fields, _ = airports([field(type=kind)])
    stats = attach_runways(fields, records)
    return fields['1'], stats


class RunwayTest(unittest.TestCase):
    def test_reported(self):
        f, stats = join(runway())
        self.assertEqual(stats['precise'], 1)
        r, = f['runways']
        self.assertEqual((r['lengthM'], r['widthM'], r['surface']), (1112.52, 30.48, 'ASP'))
        self.assertEqual(r['a'], dict(lat=0, lon=179.995))
        self.assertEqual(r['b'], dict(lat=0, lon=-179.995))
        f, stats = join(runway(length_ft=None, width_ft='-5', surface=''))
        r, = f['runways']
        self.assertAlmostEqual(r['lengthM'], 1111.951, places=2)
        self.assertEqual(r['lengthSource'], 'endpoints')
        self.assertIsNone(r['widthM'])
        self.assertEqual((stats['missingLength'], stats['missingWidth'], stats['missingSurface']), (1, 1, 1))

    def test_anchor(self):
        for end, prefix in [('a', 'le_'), ('b', 'he_')]:
            f, stats = join(runway(**{prefix + 'latitude_deg': '', prefix + 'longitude_deg': None}))
            r, = f['runways']
            self.assertEqual((r['estimatedEnd'], stats['estimated']), (end, 1))
            self.assertAlmostEqual(distance(r['a'], r['b']), r['lengthM'], places=3)
            self.assertAlmostEqual(r['b']['lon'], -179.995, places=4)
            self.assertAlmostEqual(r['a']['lon'], 179.995, places=4)

    def test_no_invented_geometry(self):
        single = dict(he_latitude_deg='', he_longitude_deg='')
        cases = [
            (runway(**single, le_latitude_deg='', le_longitude_deg=''), 'missingEnds'),
            (runway(**single, le_heading_degT=None), 'incompleteEnd'),
            (runway(**single, le_heading_degT='361'), 'incompleteEnd'),
            (runway(**single, length_ft='0'), 'incompleteEnd'),
            (runway(**single, he_heading_degT='55'), 'conflictingHeadings'),
            (runway(he_longitude_deg=''), 'invalidEnd'),
            (runway(he_latitude_deg='nan'), 'invalidEnd'),
            (runway(le_longitude_deg='-190'), 'invalidEnd'),
            (runway(le_latitude_deg='50'), 'farFromAirport'),
            (runway(he_longitude_deg='179.995'), 'inconsistentLength'),
            (runway(length_ft='9000'), 'inconsistentLength'),
        ]
        for row, reason in cases:
            f, stats = join(row)
            self.assertEqual(f['runways'], [])
            r, = f['unlocated']
            self.assertEqual((r['geometry'], r['reason'], stats['unknown']), ('unknown', reason, 1))
            self.assertNotIn('a', r)
            self.assertNotIn('b', r)

    def test_exclusions(self):
        f, stats = join(None, runway(airport_ref='2'), runway(airport_ident='ABC'), runway(closed='1'),
                        runway(closed=''), runway(le_ident='H1'), runway(surface='Water'))
        self.assertEqual(f['runways'], [])
        for key in ('malformed', 'excludedAirport', 'invalidIdentity', 'closed', 'unknownStatus', 'padOrBalloon', 'water'):
            self.assertEqual(stats[key], 1)
        for kind in ('heliport', 'balloonport', 'seaplane_base'):
            self.assertEqual(join(runway(), kind=kind)[0]['runways'], [])

    def test_dedup(self):
        f, stats = join(runway(id='1', le_ident='27', he_ident='09', he_longitude_deg=''),
                        runway(id='12', le_ident='08', he_ident='26', le_longitude_deg='-179.995',
                               he_longitude_deg='179.995'), runway(), runway())
        self.assertEqual([r['id'] for r in f['runways']], ['10'])
        self.assertNotIn('unlocated', f)
        self.assertEqual(stats['duplicate'], 3)
