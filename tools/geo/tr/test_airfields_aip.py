"""AD 2.2 source samples. No PDFs or optional geo dependencies needed."""
import unittest

from airfields_aip import elevation_ft


class FieldElevation(unittest.TestCase):
    def test_punctuation_and_dual_units(self):
        template = ('AD 2.2 AERODROME GEOGRAPHICAL AND ADMINISTRATIVE DATA\n'
                    '3\nElevation/Reference temperature / Mean low temperature\n{}\n'
                    '4\nGeoid Undulation at AD ELEV PSN\n115 FT\nAD 2.3 OPERATIONAL HOURS')
        for value, expected in [
            ('3524 FT. 26.2°C / -1.9°C', 3524),  # LTAL
            ('99.0 M (325 FT) AMSL / 29˚C / - 2˚C', 325),  # LTFM
            ('6096 FT / 31 °C / -24.7°C', 6096),  # LTCW
            ('400.26 FT (122 M)', 400.26),  # LTBX
            ('4 FT / 20 °C', 4),
            ('NIL', None),
        ]:
            self.assertEqual(elevation_ft(template.format(value)), expected, value)

    def test_no_height_in_item_three(self):
        self.assertIsNone(elevation_ft('AD 2.2\n4 Geoid Undulation at AD ELEV PSN\n115 FT\n'))
        self.assertIsNone(elevation_ft('AD 2.2\n3 Elevation / Reference temperature NIL\n4 Other\n30 FT\n'))
        self.assertIsNone(elevation_ft('AD 2.2\n3 Elevation / Reference temperature NIL\nAD 2.3\n900 FT\n'))
