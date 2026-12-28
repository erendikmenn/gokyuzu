"""Only synthetic CloudFront lines. Run with python3 -B tools/analytics/test_report_legs.py."""
import datetime as dt
import gzip
import json
import sys
import tempfile
import types
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlencode

sys.modules.setdefault('boto3', types.ModuleType('boto3'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import report as R  # noqa: E402

DAY = dt.date(2026, 12, 5)
START = R.day_start(DAY + dt.timedelta(days=1)) - dt.timedelta(seconds=30)
NOW = START + dt.timedelta(hours=1)
FIELDS = 'date time c-ip cs(User-Agent) sc-status cs-uri-stem cs-uri-query'


def line(n, st, seconds=0, ip='192.0.2.1', ua='Chrome', status='204', **fields):
    q = dict(t='leg', s='private-page', n=n, lv=1, leg=1, st=st, ac='f16', mp='world',
             src='LTFM', dst='LTAC', real=0, sim=0, km=0, rate=1)
    q.update(fields)
    return receipt(q, seconds, ip, ua, status)


def receipt(q, seconds, ip='192.0.2.1', ua='Chrome', status='204'):
    at = (START + dt.timedelta(seconds=seconds)).astimezone(dt.timezone.utc)
    return f'{at:%Y-%m-%d\t%H:%M:%S}\t{ip}\t{ua}\t{status}\t/_e\t{urlencode(q)}'


def write_logs(folder, lines):
    with gzip.open(Path(folder) / 'synthetic.gz', 'wt') as f:
        f.write('#Fields: ' + FIELDS + '\n' + '\n'.join(lines) + '\n')


def load(lines, since=None):
    with tempfile.TemporaryDirectory() as tmp:
        write_logs(tmp, lines)
        return R.load(Path(tmp), since or START - dt.timedelta(days=2), key_salt='synthetic', mine={'192.0.2.2'})


def tables(payload):
    return {t['id']: t['rows'] for t in payload['tables'] if t['id'].startswith('leg_')}


def check_replay(signals, expected=1):
    """Called by node tests/leg-world-flight.test.mjs --report. No real page or receipts."""
    case = unittest.TestCase()
    old, legs = [], []
    seconds = offset = 0
    for q in signals:
        case.assertFalse({'s', 'm', 'v', 'x', 'y', 'z', 'lat', 'lon', 'name'} & q.keys())
        if q.get('st') == 'start':
            offset = seconds
        if q['t'] == 'leg':
            seconds = offset + int(q['real'])
        (legs if q['t'] == 'leg' else old).append(receipt(dict(q, s='replay'), seconds))
    now = START + dt.timedelta(seconds=seconds + 60)
    before, baseline = R.feed_snapshot(load(old), now)
    data = load(old + legs[::-1] + legs)
    after, state = R.feed_snapshot(data, now)
    case.assertEqual(after['cards'], before['cards'])
    case.assertEqual([t for t in after['tables'] if not t['id'].startswith('leg_')], before['tables'])
    case.assertEqual(len(data.legs), expected)
    case.assertEqual(sum(sum(f['events'].values()) for f in data.legs), len(legs))
    t = tables(after)
    destinations = {row[0]: row for row in t['leg_destinations']}
    routes = [('LFPG', 'EGLL'), ('EGLL', 'LFPG')][:expected]
    real = sim = km10 = 0
    for i, (f, (src, dst)) in enumerate(zip(data.legs, routes), 1):
        rows = [q for q in signals if q.get('leg') == str(i)]
        end, = (q for q in rows if q['st'] == 'end')
        case.assertEqual((f['mp'], f['ac'], f['src'], f['dst'], f['outcome']), ('world', 'a350', src, dst, 'landed'))
        case.assertEqual(f.get('sp'), 'WORLD-GATE-LFPG' if i == 1 else None)
        case.assertEqual((f['depRwy'], f['arrRwy']), (end['depRwy'], end['arrRwy']))
        case.assertEqual(f['rates'], {'16': 1, '1': 1} if i == 1 else {})
        case.assertEqual(f['events'], Counter(q['st'] for q in rows))
        steps = Counter(q['step'] for q in rows if q['st'] == 'service')
        case.assertEqual(Counter(f['service']) + Counter(f.get('clearance', {})), steps)
        case.assertEqual(f['events']['service'], sum(steps.values()))
        case.assertEqual(destinations[dst][-5:], [1, 1, int(end['sinkCms']) / 100,
                                                 int(end['offsetDm']) / 10, int(end['thresholdM'])])
        case.assertEqual((f['real'], f['sim'], f['km10'] / 10), (int(end['real']), int(end['sim']), float(end['km'])))
        real += f['real']
        sim += f['sim']
        km10 += f['km10']
    case.assertEqual(data.legs[0]['service']['parked'], 1)
    case.assertEqual(data.legs[0]['clearance']['cleared_takeoff'], 1)
    case.assertEqual(t['leg_summary'][0][:9], [expected, expected, real, sim, km10 / 10, expected, 0, 0, expected])
    case.assertEqual([r[:3] for r in t['leg_routes']], [[a, b, 1] for a, b in sorted(routes)])
    case.assertEqual(t['leg_outcomes'], [['landed', expected]])
    # Legacy sessions carry page keys in the overlap window. Mixing in legs
    # must leave that exact list unchanged. Legs alone retain no page keys.
    def page_keys(snapshot):
        return {day: r['sids'] for day, r in snapshot['days'].items() if r.get('sids')}
    case.assertEqual(page_keys(state), page_keys(baseline))
    case.assertNotIn('replay', json.dumps(after))
    anonymous, leg_state = R.feed_snapshot(load(legs[::-1] + legs), now)
    case.assertEqual(tables(anonymous), t)
    case.assertNotIn('replay', json.dumps(leg_state))


def example():
    return [line(0, 'start', mid='m1'), line(1, 'rate', 10, real=10, sim=10, km=1, rate=4),
            line(2, 'tick', 60, real=60, sim=210, km=8.2, rate=4),
            line(3, 'mission', 65, real=65, sim=230, km=9.2, step='final', outcome='done', rate=4),
            line(4, 'arrival', 70, real=70, sim=250, km=12.3, outcome='arrived', rate=4),
            line(5, 'service', 80, real=80, sim=290, km=12.3, step='fuel', rate=4),
            line(6, 'end', 90, real=90, sim=330, km=12.3, rate=4, outcome='landed')]


class LegTests(unittest.TestCase):
    def test_world_selection_is_a_game_spawn_only(self):
        choices = ['WORLD-GATE-KJFK', 'WORLD-LTFM-17L', 'WORLD-FINAL-EGLL', 'WORLD-AIR-US-4321',
                   'WORLD-BRIDGE-KSFO', 'WORLD-CITY-LTAC', 'WORLD-KIZKULESI-LTBA']
        rejected = ['WORLD-GATE-USER-1', 'WORLD-GATE-K--JFK', 'WORLD-LTFM-77', 'WORLD-GATE-',
                    'WORLD-MY-PLACE', 'private-page', 'my text', 'WORLD-AIR-123456789']
        d = load([line(i, 'start', leg=i + 1, sp=sp) for i, sp in enumerate(choices + rejected)] +
                 [line(80, 'start', leg=81, mp='sf', sp=choices[0])])
        self.assertEqual([f['sp'] for f in d.legs if 'sp' in f], choices)
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / 'choices.jsonl'
            R.write_legs_jsonl(d.legs, out)
            rows = list(map(json.loads, out.read_text().splitlines()))
            self.assertEqual([r['sp'] for r in rows if 'sp' in r], choices)

    def test_arrival_is_distinct_from_measured_landing(self):
        def result(i, sink, outcome='landed'):
            return line(i, 'end', i, leg=i, outcome=outcome, step='approach',
                        sinkCms=sink, thresholdM=410, offsetDm=13)
        payload, _ = R.feed_snapshot(load([result(1, 70), result(1, 70), result(2, 110),
                                          result(3, 'nan'), result(4, 12, 'arrived')]), NOW)
        row = tables(payload)['leg_destinations'][0]
        self.assertEqual(row[6], 1)
        self.assertEqual(row[-5:], [3, 2, .9, 1.3, 410])

    def test_clear_divert_and_land_on_another_runway(self):
        events = [line(0, 'start'), line(1, 'save', dst='LTBJ', depRwy='35R'),
                  line(2, 'end', dst='', noDst=1, outcome='landed', arrRwy='17L'),
                  line(3, 'start', leg=2), line(4, 'tick', leg=2, dst='', noDst=1),
                  line(5, 'end', leg=2, dst='LTFM', outcome='landed', depRwy='17L', arrRwy='35R'),
                  line(6, 'end', leg=3, depRwy='00', arrRwy='37', outcome='landed'),
                  line(7, 'end', leg=4, depRwy='private', arrRwy='09L', outcome='ditched')]
        d = load(events[::-1] + events)
        cleared, returned, malformed, ditch = d.legs
        self.assertNotIn('dst', cleared)
        self.assertNotIn('arrRwy', cleared)
        self.assertEqual(cleared['depRwy'], '35R')
        self.assertEqual((returned['src'], returned['dst'], returned['depRwy'], returned['arrRwy']),
                         ('LTFM', 'LTFM', '17L', '35R'))
        for f in [malformed, ditch]:
            self.assertFalse({'depRwy', 'arrRwy'} & f.keys())
        payload, _ = R.feed_snapshot(d, NOW)
        self.assertEqual([row[:3] for row in tables(payload)['leg_routes']],
                         [['LTFM', 'LTAC', 2], ['LTFM', 'LTFM', 1]])

    def test_runway_and_quality_stay_with_their_field_and_final_outcome(self):
        touch = dict(outcome='landed', step='approach', depRwy='17L', arrRwy='03R',
                     sinkCms=90, offsetDm=12, thresholdM=410)
        records = [line(1, 'end', **touch), line(2, 'service', dst='', src='', step='parked'),
                   line(3, 'end', leg=2, **touch), line(4, 'end', leg=2, src='LTBJ', dst='LTFM', outcome='landed'),
                   line(5, 'end', leg=3, **touch), line(6, 'end', leg=3, outcome='crash'),
                   line(7, 'end', leg=4, **touch), line(8, 'end', leg=4, dst='', noDst=1, outcome='landed')]
        data = load(records[::-1] + records)
        kept, moved, crashed, cleared = data.legs
        self.assertEqual((kept['depRwy'], kept['arrRwy'], kept['touch']['sinkCms']), ('17L', '03R', 90))
        self.assertNotIn('depRwy', moved)
        self.assertNotIn('dst', cleared)
        for row in (moved, crashed, cleared):
            self.assertNotIn('arrRwy', row)
            self.assertNotIn('touch', row)
        payload, _ = R.feed_snapshot(data, NOW)
        dest = {row[0]: row[-5:] for row in tables(payload)['leg_destinations']}
        self.assertEqual(dest['LTAC'], [1, 1, .9, 1.2, 410])
        self.assertEqual(dest['LTFM'], [1, 0, None, None, None])

    def test_fast_chart_previews_are_world_only(self):
        rows = [line(i, 'end', rate=r, leg=i+1, real=58, sim=1856, km=444.8, outcome='arrived')
                for i, r in enumerate([32, 128, 512, 1024])]
        data = load(rows + [line(6, 'end', leg=5, mp='tr', rate=32)])
        self.assertEqual([r['rate'] for r in data.legs], [32, 128, 512, 1024])
        self.assertTrue(all(r['km10'] == 4448 and r['arrived'] for r in data.legs))

    def test_ground_steps_keep_the_runtime_names_without_accepting_free_text(self):
        phases = ['taxiOut', 'taxiStop', 'taxiOut', 'holdShort', 'lineUp', 'ready', 'cleared_takeoff',
                  'brakeIn', 'vacate', 'taxiIn', 'cross', 'taxiIn', 'inbound', 'taxiIn', 'parked']
        signals = [line(i, 'service', step=phase) for i, phase in enumerate(phases)]
        d = load(signals + signals[::-1] + [line(20, 'mission', step='lineUp'), line(21, 'service', step='someName'),
                                          line(22, 'service', step='taxiOut', s='taxiOut')])
        f, other = d.legs
        self.assertEqual(Counter(f['service']) + Counter(f['clearance']), Counter(phases + ['*']))
        self.assertEqual(f['clearance'], {'cleared_takeoff': 1})
        self.assertEqual(f['mission'], {'*': 1})
        self.assertEqual(other['service'], {'*': 1})
        payload, _ = R.feed_snapshot(d, NOW)
        self.assertIn(['Yer hizmeti', 'taxiIn', 3], tables(payload)['leg_steps'])
        self.assertIn(['İzin teyidi', 'cleared_takeoff', 1], tables(payload)['leg_steps'])

    def test_delayed_start_crosses_midnight_without_freezing_the_feed(self):
        end = line(2, 'end', 60, outcome='arrived', real=60, sim=960, km=230)
        _, stored = R.feed_snapshot(load([end]), NOW)
        rows = [line(1, 'start'), end, line(3, 'start', 70, leg=2)]
        after, _ = R.feed_snapshot(load(rows), NOW, stored)
        clean, _ = R.feed_snapshot(load(rows), NOW)
        self.assertFalse(after['stale'])
        self.assertEqual(tables(after), tables(clean))
        self.assertEqual(tables(after)['leg_summary'][0][0], 2)

    def test_terminal_landing_survives_lost_mission_result(self):
        d = load([line(1, 'start', mid='m1'), line(3, 'end', 20, step='done', outcome='landed', mid='m1'),
                  line(4, 'end', 25, leg=2, outcome='landed', mid='m2')])
        self.assertEqual([r['completed'] for r in d.legs], [True, False])
        self.assertEqual(d.legs[0]['outcome'], 'landed')

    def test_mission_rates_match_starters_and_retries_once(self):
        x = line(1, 'start', t='mission', id='m1')
        y = line(2, 'done', 1, t='mission', id='m1')
        z = line(1, 'done', 2, ip='192.0.2.3', s='second', t='mission', id='m1')
        b = line(2, 'start', 3, ip='192.0.2.3', s='second', t='mission', id='m2')
        payload, _ = R.feed_snapshot(load([x, y, y, y.replace('192.0.2.1', '192.0.2.4'), z, b]), NOW)
        rows = next(t['rows'] for t in payload['tables'] if t['id'] == 'missions')
        m1 = next(r for r in rows if r[0] == 'm1')
        self.assertEqual(m1[6:8], [1, 2])
        self.assertEqual(m1[8], 100)
        self.assertEqual(rows[-1][8], 50)  # m2 starter only finished m1

    def test_partial_window_cannot_erase_the_last_good_history(self):
        rows = [line(1, 'start', ac='a350'), line(2, 'end', 40, ac='a350', real=40, sim=80, km=12)]
        d = load(rows)
        self.assertEqual(d.legs[0]['ac'], 'a350')
        _, state = R.feed_snapshot(d, NOW)
        prior = json.loads(json.dumps(state))
        p, kept = R.feed_snapshot(load([line(9, 'start', 100)]), NOW, state)
        self.assertTrue(p['stale'])
        self.assertEqual(json.loads(json.dumps(kept)), prior)
        again, fresh = R.feed_snapshot(load(rows + [line(3,'start',100,leg=2)]), NOW, state)
        self.assertFalse(again['stale'])
        self.assertEqual(tables(again)['leg_summary'][0][0], 2)
        rec = fresh['days'][DAY.isoformat()]
        rec['final'] = True
        _, replay = R.feed_snapshot(load(rows + [line(4,'start',-10,leg=3),line(3,'start',100,leg=2)]), NOW, fresh)
        self.assertIs(replay['days'][DAY.isoformat()], rec)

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
                 ['broken', '9999-12-31\t23:59:59\t192.0.2.1\tChrome\t204\t/_e\tt=leg', line('?', 'tick'), line(80, 'other'),
                  line(81, 'end', src='AIR-GGB', dst='text!', mid='bad text', outcome='bad', ac='unknown',
                       name='secret', lat='12.34', lon='56.78', player='secret')])
        self.assertEqual(len(d.legs), 1)
        self.assertEqual(d.legs[0]['events'], {'end': 1})
        self.assertEqual(d.legs[0]['ac'], 'other')
        self.assertFalse({'src', 'dst', 'mid', 'outcome', 'player', 'name', 'lat', 'lon'} & d.legs[0].keys())

    def test_tokens_are_bounded_and_never_echo_page_keys(self):
        count = R.LEG_STEPS * 3
        d = load([line(0, 'mission', src='START', dst='--', mid='private-page', step='private-page'),
                  line(1, 'service', src='USER-1', dst='PIN', step='x' * 33)] +
                 [line(i + 2, 'service', src='', dst='US-1234', step=f'stage{i}') for i in range(count)])
        f = d.legs[0]
        self.assertNotIn('src', f)
        self.assertNotIn('mid', f)
        self.assertEqual(f['dst'], 'US-1234')
        self.assertEqual(f['mission'], {'*': 1})
        self.assertLessEqual(len(f['service']), R.LEG_STEPS + 1)
        self.assertEqual(sum(f['service'].values()), count + 1)
        payload, state = R.feed_snapshot(d, NOW)
        for obj in (payload, state):
            self.assertNotIn('private-page', json.dumps(obj))

    def test_midnight_overlap_late_end_and_json_round_trip(self):
        lines = example()
        _, state = R.feed_snapshot(load(lines[:2]), START + dt.timedelta(seconds=20))
        more = [line(7, 'end', 120, leg=2, outcome='crash', real=15, sim=15, km=1.2),
                line(8, 'end', 180, leg=3, outcome='ditched', src='', dst='LTFJ')]
        d = load(lines[::-1] + lines + more)
        payload, state = R.feed_snapshot(d, NOW, json.loads(gzip.decompress(R.dump_state(state))))
        t = tables(payload)
        self.assertEqual(t['leg_summary'], [[3, 2, 105, 345, 13.5, 1, 1, 1, 3, 1, 0, 0, 0, 1, 1, 1, 1, 1]])
        self.assertEqual(t['leg_daily'], [['2026-12-06', 2, 1, 15, 15, 1.2, 0, 1, 1],
                                          ['2026-12-05', 1, 1, 90, 330, 12.3, 1, 0, 0]])
        self.assertEqual(t['leg_rates'], [[4, 1]])
        self.assertEqual(t['leg_missions'], [['m1', 1, 1, 1]])
        self.assertEqual(t['leg_steps'], [['Görev', 'final', 1], ['Yer hizmeti', 'fuel', 1]])
        self.assertEqual(t['leg_routes'], [['LTFM', 'LTAC', 2, 2, 105, 345, 13.5, 1, 1, 0]])
        self.assertEqual(len(t['leg_destinations']), 2)
        self.assertEqual(t['leg_outcomes'], [['landed', 1], ['ditched', 1], ['crash', 1]])
        self.assertNotIn('private-page', json.dumps(state))
        self.assertNotIn('private-page', R.dump_payload(payload))
        # Only Dec 6 can be rewritten. Dec 5's margin includes the first leg. Its totals must stay on Dec 5.
        partial = load(lines + more, START - dt.timedelta(hours=6))
        replay, state = R.feed_snapshot(partial, NOW, json.loads(json.dumps(state)))
        self.assertEqual(tables(replay), t)
        self.assertEqual(tables(R.build_payload(json.loads(json.dumps(state['days'])), NOW)), t)

    def test_legacy_counts_and_ingest_contract(self):
        old = [line(20, 'start', t='fly', lv='std'), line(21, 'done', t='mission', id='m1'),
               line(22, 'tick', t='hb', a=1), line(23, 'end', 100, t='crash')]
        before, _ = R.feed_snapshot(load(old), NOW)
        self.assertFalse(tables(before))
        mixed, _ = R.feed_snapshot(load(old + example()), NOW)
        self.assertEqual(mixed['cards'], before['cards'])
        self.assertEqual([t for t in mixed['tables'] if not t['id'].startswith('leg_')], before['tables'])
        self.assertLessEqual(len(mixed['tables']), 50)
        self.assertEqual(len({t['id'] for t in mixed['tables']}), len(mixed['tables']))
        for t in mixed['tables']:
            self.assertTrue(all(len(row) == len(t['columns']) for row in t['rows']), t['id'])
            self.assertIn(t['tab'], ('genel', 'saatlik', 'gunluk', 'haftalik', 'toplam'))
        self.assertLess(len(R.dump_payload(mixed).encode()), 2_000_000)

    def test_page_asleep_longer_than_feed_margin(self):
        # An old page with no traffic in the six-hour margin wakes to end its first leg and start another.
        lines = [line(0, 'start', -8*3600, m='0.0'), line(1, 'tick', -8*3600+60, real=60, sim=60, m='1.0'),
                 line(2, 'end', 60, real=90, sim=90, m='481.0', outcome='landed'),
                 line(3, 'start', 61, leg=2, m='481.0'), line(4, 'tick', 121, leg=2, m='482.0', real=60, sim=60)]
        first, state = R.feed_snapshot(load(lines), NOW)
        shorter = load(lines, START - dt.timedelta(hours=6))
        second, _ = R.feed_snapshot(shorter, NOW, state)
        self.assertEqual(tables(second)['leg_summary'][0][:4], [2, 2, 150, 150])
        self.assertEqual(tables(second), tables(first))

    def test_checkpoint_starts_from_zero_and_bfcache_keeps_one_section(self):
        # Counter deltas mirror the two in-memory pages in leg-world-resume.test.mjs.
        first = [line(0, 'start'), line(1, 'save', 4, real=4, sim=4, km=1),
                 line(2, 'end', 4, real=4, sim=4, km=1, outcome='quit')]
        restored = [line(0, 'resume', 20, s='restored'),
                    line(1, 'save', 22, s='restored', step='pagehide', real=2, sim=2, km=.5),
                    line(2, 'resume', 200, s='restored', step='bfcache', real=2, sim=2, km=.5),
                    line(3, 'end', 203, s='restored', real=5, sim=5, km=1.2, outcome='landed')]
        d = load(restored[::-1] + first + restored + first[::-1])
        payload, _ = R.feed_snapshot(d, NOW)
        self.assertEqual(len(d.legs), 2)
        self.assertEqual(tables(payload)['leg_summary'][0][:12], [2, 2, 9, 9, 2.2, 0, 0, 0, 2, 0, 2, 2])
        self.assertEqual(tables(payload)['leg_routes'][0][:7], ['LTFM', 'LTAC', 2, 2, 9, 9, 2.2])
        self.assertNotIn('restored', json.dumps(d.legs, default=str))

    def test_resumed_return_never_derives_origin_from_menu_id(self):
        rows = [line(0, 'resume', src='', dst='RJTT', sp='WORLD-GATE-RJTT'),
                line(1, 'end', 5, src='', dst='RJTT', sp='WORLD-GATE-RJTT', outcome='landed',
                     real=5, sim=5, km=1.2, arrRwy='22')]
        payload, _ = R.feed_snapshot(load(rows + rows[::-1]), NOW)
        t = tables(payload)
        self.assertNotIn('leg_routes', t)
        self.assertEqual(t['leg_destinations'][0][:6], ['RJTT', 1, 1, 5, 5, 1.2])
        self.assertEqual(t['leg_destinations'][0][-5:], [1, 0, None, None, None])

    def test_bounded_groups_preserve_totals(self):
        n = R.LEG_GROUPS * 3
        lines = [line(i, 'mission', leg=i+1, dst=f'K{i:03}', step=f's{i}', mid=f'm{i}', real=1) for i in range(n)]
        payload, state = R.feed_snapshot(load(lines), NOW)
        rec = state['days'][DAY.isoformat()]['c']['legs']
        for name in ('missions', 'routes', 'destinations', 'mission'):
            self.assertLessEqual(len(rec[name]), R.LEG_GROUPS + 1)
        t = tables(payload)
        for name, col in (('leg_routes', 2), ('leg_destinations', 1), ('leg_missions', 1), ('leg_steps', 2)):
            self.assertLessEqual(len(t[name]), R.LEG_SHOWN + 1)
            self.assertEqual(sum(row[col] for row in t[name]), n)
        self.assertEqual(t['leg_summary'][0][:3], [n, n, n])
        self.assertLess(len(json.dumps(t)), 16000)

    def test_new_tables_respect_remaining_snapshot_budget(self):
        full, state = R.feed_snapshot(load(example()), NOW)
        old = [t for t in full['tables'] if not t['id'].startswith('leg_')]
        summary = next(t for t in full['tables'] if t['id'] == 'leg_summary')
        limit = len(R.dump_payload(dict(full, tables=old + [summary])).encode()) + 1
        for field, value in [('FEED_BYTE_LIMIT', limit), ('FEED_TABLE_LIMIT', len(old) + 1)]:
            with patch.object(R, field, value):
                p = R.build_payload(state['days'], NOW, old[-1]['rows'], START + dt.timedelta(seconds=90))
                self.assertEqual(p['tables'], old[:-1] + [summary, old[-1]])
                self.assertLess(len(R.dump_payload(p).encode()), limit)

    def test_opt_in_local_export_only(self):
        class Clock(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return NOW.astimezone(tz)

        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            output = folder / 'flights.jsonl'
            lines = example() + [line(7, 'save', 91, leg=77, name='secret', player='private', lat=34.1, lon=11.2),
                                 line(8, 'resume', 92, leg=77), line(9, 'seek', 93, leg=77),
                                 line(10, 'end', leg=87, ip='192.0.2.2'), line(11, 'start', t='fly')]
            write_logs(folder, lines + lines)
            # No sync, profile, salt, geolocation or legacy report is needed, even with mixed logs.
            with patch.object(R.dt, 'datetime', Clock), patch.object(R, 'own_ips', return_value={'192.0.2.2'}), \
                    patch.object(R, 'sync', side_effect=AssertionError), patch.object(R, 'salt', side_effect=AssertionError), \
                    patch.object(R.deploy_config, 'profile', side_effect=AssertionError), \
                    patch.object(sys, 'argv', ['report.py', '--logs', tmp, '--legs-jsonl', str(output)]):
                R.main()
            self.assertEqual(output.stat().st_mode & 0o077, 0)
            raw = output.read_text()
            rows = list(map(json.loads, raw.splitlines()))
            self.assertEqual([row['index'] for row in rows], [1, 2])
            self.assertEqual(rows[0]['km'], 12.3)
            self.assertEqual(rows[0]['rates'], {'4': 1})
            self.assertEqual(rows[1]['events'], {'save': 1, 'resume': 1, 'seek': 1})
            for row in rows:
                self.assertFalse({'at', 's', 'n', 'sid', 'vid', 'leg', 'name', 'lat', 'lon', 'player'} & row.keys())
            for private in ('private', 'secret', '192.0.2.', 'Chrome', '2026-', '34.1', '11.2'):
                self.assertNotIn(private, raw)
            with self.assertRaises(FileExistsError):
                R.write_legs_jsonl([], output)
            self.assertEqual(output.read_text(), raw)


if __name__ == '__main__':
    unittest.main()
