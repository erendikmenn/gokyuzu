"""Offline coverage planning fixtures for the reviewed airport directory."""
import json
from pathlib import Path
import tempfile
import unittest

import city_plan


REVISION = 'f97cfec47c17f59994b6d01bd597bfda99e2de1461895af9f2face54b0847067'


def cukurova(**changes):
    return {**dict(id='LTDB', icao='LTDB', country='TR', sourceId='324731',
                   lat=36.891478, lon=35.071235, type='large_airport', runways=[]), **changes}


class AirportPlans(unittest.TestCase):
    def test_city_plan_uses_only_reviewed_geometry(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / REVISION / 'tiles'
            folder.mkdir(parents=True)
            (root / 'manifest.json').write_text(json.dumps(dict(revision=REVISION)))
            path = folder / '2843.json'
            path.write_text(json.dumps([cukurova()]))
            field, = city_plan.airport_fields(root)
            self.assertEqual(('LTDB', 3500, 1), (field['id'], field['strip'], field['strips']))
            for edit in [dict(country='CY'), dict(icao='LTDA'), dict(sourceId='123'),
                         dict(lat=37.1), dict(type='heliport'), dict(type='closed')]:
                path.write_text(json.dumps([cukurova(**edit)]))
                self.assertEqual([], city_plan.airport_fields(root), edit)
