// tools/deploy/deploy.sh: every .json of the assets goes up from the build. Written from the bucket's own copy (a new date on old
// bytes), `aws s3 sync` skipped changed files of equal length: staging got a new ksfo.bin with the old ksfo.json, and no KSFO.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const lines = fs.readFileSync(new URL('../tools/deploy/deploy.sh', import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l));

test('the lists of the assets are uploaded from dist on every deploy', () => {
  const json = lines.filter((l) => /^aws s3 cp \S*assets /.test(l) && l.includes('--include "*.json"'));
  assert.equal(json.length, 1);
  assert.match(json[0], /^aws s3 cp dist\/assets \$BUCKET\/assets --recursive --exclude "\*" --include "\*\.json" --exclude "versions\.json" /);
  assert.match(json[0], /--content-type "application\/json"/);
  const at = (f) => lines.findIndex(f);
  assert.ok(at((l) => l.startsWith('aws s3 sync dist/assets ')) < lines.indexOf(json[0]), 'after the sync');
  assert.ok(lines.indexOf(json[0]) < at((l) => l.startsWith('aws s3 cp dist/assets/versions.json ')), 'before the version map');
});

test('nothing copies .json files of the bucket onto themselves', () => {
  for (const l of lines) if (/aws s3 cp "?\$BUCKET\S* "?\$BUCKET/.test(l)) assert.match(l, /--exclude "\*\.json"/);
});
