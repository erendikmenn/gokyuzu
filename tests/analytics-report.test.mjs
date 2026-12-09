// tools/analytics/report.py, performance fields (CONTRACTS-SF.md §11) and new-feature fields (src/core/flight-stats.js):
// runs tools/analytics/test_report_perf.py and test_report_features.py, which
// feeds synthetic CloudFront access-log lines (old and new beacons) through the report, the day records and the
// dashboard snapshot. Needs python3 ≥ 3.9 (no AWS, no packages: boto3 is stubbed); skipped when there is none.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scripts = ['test_report_perf.py', 'test_report_features.py'].map((f) => fileURLToPath(new URL(`../tools/analytics/${f}`, import.meta.url)));
const py = ['python3', 'python'].find((p) => {
  const r = spawnSync(p, ['-c', 'import sys, zoneinfo; sys.exit(0 if sys.version_info >= (3, 9) else 1)'], { encoding: 'utf8' });
  return r.status === 0;
});
if (!py) {
  console.log('SKIP  analytics report test: no python3 ≥ 3.9 on this machine');
  process.exit(0);
}
let ok = true;
for (const script of scripts) {
  const r = spawnSync(py, [script], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  process.stdout.write(r.stdout || '');
  process.stderr.write(r.stderr || '');
  ok = ok && r.status === 0;
}
process.exit(ok ? 0 : 1);
