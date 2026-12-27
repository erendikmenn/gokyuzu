"""Only synthetic CloudFront lines. Run with python3 -B tools/analytics/test_report_legs.py."""
import datetime as dt
import gzip
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from urllib.parse import urlencode

sys.modules.setdefault('boto3', types.ModuleType('boto3'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import report as R  # noqa: E402

DAY = dt.date(2026, 12, 5)
START = R.day_start(DAY + dt.timedelta(days=1)) - dt.timedelta(seconds=30)
FIELDS = 'date time c-ip cs(User-Agent) sc-status cs-uri-stem cs-uri-query'


def line(n, st, seconds=0, ip='192.0.2.1', ua='Chrome', status='204', **fields):
    at = (START + dt.timedelta(seconds=seconds)).astimezone(dt.timezone.utc)
    q = dict(t='leg', s='private-page', n=n, lv=1, leg=1, st=st, ac='f16', mp='world',
             src='LTFM', dst='LTAC', real=0, sim=0, km=0, rate=1)
    q.update(fields)
    return f'{at:%Y-%m-%d\t%H:%M:%S}\t{ip}\t{ua}\t{status}\t/_e\t{urlencode(q)}'


def load(lines, since=None):
    with tempfile.TemporaryDirectory() as tmp:
        with gzip.open(Path(tmp) / 'synthetic.gz', 'wt') as f:
            f.write('#Fields: ' + FIELDS + '\n' + '\n'.join(lines) + '\n')
        return R.load(Path(tmp), since or START - dt.timedelta(days=2), key_salt='synthetic', mine={'192.0.2.2'})


class LegTests(unittest.TestCase):
    def test_page_sequence_before_leg_and_independent_maxima(self):
        rate = line(1, 'rate', 3, rate=4)
        d = load([line(4, 'end', 65, outcome='landed', real=64, sim=250, km=8.7),
                  line(3, 'tick', 66, real=60, sim=251, km=8.5), rate, rate,
                  line(1, 'rate', 4, leg=99, rate=16), line(0, 'start'), line(2, 'mission', 5, step='done'),
                  line(5, 'start', 70, leg=2), line(0, 'end', 80, s='other-page', outcome='crash')])
        self.assertEqual(len(d.legs), 3)
        f = d.legs[0]
        self.assertEqual((f['real'], f['sim'], f['km10'], f['at']), (64, 251, 87, START))
        self.assertEqual(f['rates'], {'4': 1})
        self.assertTrue(f['completed'])
        self.assertEqual(f['outcome'], 'landed')
        self.assertFalse(d.beacons or d.visitors or d.sessions)
        self.assertNotIn('private-page', str(d.legs))

    def test_exclusions_validation_and_projection(self):
        invalid = [dict(ip='192.0.2.2'), dict(ua='HeadlessChrome'), dict(ua='bot'), dict(status=403),
                   dict(lv=2), dict(s=''), dict(leg=0), dict(leg='²'), dict(real='9' * 5000),
                   dict(sim=-1), dict(km='NaN'), dict(km='1.23'), dict(rate=3), dict(mp='else')]
        d = load([line(i, 'start', **kw) for i, kw in enumerate(invalid)] +
                 ['broken', line('?', 'tick'), line(80, 'other'),
                  line(81, 'end', src='AIR-GGB', dst='text!', mid='bad text', outcome='bad', ac='unknown',
                       name='secret', lat='12.34', lon='56.78', player='secret')])
        self.assertEqual(len(d.legs), 1)
        self.assertEqual(d.legs[0]['events'], {'end': 1})
        self.assertEqual(d.legs[0]['ac'], 'other')
        self.assertFalse({'src', 'dst', 'mid', 'outcome', 'player', 'name', 'lat', 'lon'} & d.legs[0].keys())


if __name__ == '__main__':
    unittest.main()
