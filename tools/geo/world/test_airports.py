"""Synthetic OurAirports records. Run with python3 -B -m unittest discover -s tools/geo/world."""
import unittest
from tempfile import TemporaryDirectory
from pathlib import Path

from airports import AIRPORT_COLUMNS, airports, rows


def field(ref='1', ident='XX-01', **changes):
    row = dict(id=ref, ident=ident, name='Deneme', type='small_airport', latitude_deg='0', longitude_deg='180',
               elevation_ft='-50', iso_country='tr', icao_code='', iata_code='')
    return {**row, **changes}


class AirportTest(unittest.TestCase):
    def test_csv(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'fixture.csv'
            path.write_text('\ufeff' + AIRPORT_COLUMNS.replace(' ', ',') +
                            '\r\n1,xx-01,small_airport,"Bir, ""iki""\nüç",0,180,-50,tr,abcd,xyz\r\n2,short\r\n',
                            encoding='utf8')
            fields, stats = airports(rows(path, AIRPORT_COLUMNS))
            self.assertEqual(stats['malformed'], 1)
            self.assertEqual(fields['1'], dict(id='XX-01', sourceId='1', name='Bir, "iki"\nüç', type='small_airport',
                                                lat=0, lon=-180, elevationM=-15.24, icao='ABCD', iata='XYZ',
                                                country='TR', runways=[]))
            with self.assertRaises(ValueError):
                list(rows(path, 'airport_ref'))

    def test_invalid_and_missing(self):
        bad = [None, {}, field(type='closed'), field(type=''), field(ident=None), field(ref='0')]
        bad += [field(latitude_deg=x) for x in (None, '', 'NaN', 'inf', '-91', '90.1')]
        bad += [field(longitude_deg=x) for x in ('-181', '181', 'null')]
        fields, stats = airports(bad + [field(elevation_ft=None, icao_code='1234', iata_code='?', iso_country=None)])
        self.assertEqual(len(fields), 1)
        self.assertEqual(stats['closed'], 1)
        self.assertEqual(stats['invalidPosition'], 9)
        for key in ('country', 'elevationM', 'icao', 'iata'):
            self.assertIsNone(fields['1'][key])
            self.assertEqual(stats['missing_' + key], 1)

    def test_duplicates(self):
        data = [field(), field('2', 'XX-02', iata_code='XYZ'), field('3', 'xx-02', name='Other'),
                field('2', 'YY', name='Other'), field('4', 'PAD', type='heliport'),
                field('5', 'ZZ', name='[Duplicate] Deneme'), field('6', 'XX', latitude_deg='1')]
        fields, stats = airports(data)
        self.assertEqual(set(fields), {'2', '4', '6'})
        self.assertEqual(stats['duplicate'], 3)
        self.assertEqual(stats['markedDuplicate'], 1)
        self.assertEqual(airports(reversed(data)), (fields, stats))

    def test_name_status_overrides_open_type(self):
        names = ['Strip [CLOSED]', 'Strip (Closed Indefinitely)', 'Strip (Disused)', 'Strip [ABANDONED]',
                 '(Bogus)Field', '[Delete] Field', '(?Duplicate?)Field', 'Field (under construction)',
                 'Closed Lake (North)']
        fields, stats = airports(field(name=name) for name in names)
        self.assertEqual(fields['1']['name'], 'Closed Lake (North)')
        self.assertEqual(stats['markedClosed'], 4)
        self.assertEqual(stats['markedInvalid'], 2)
        self.assertEqual(stats['underConstruction'], 1)
        self.assertEqual(stats['markedDuplicate'], 1)
