// Read the same bounded, checksum-verified taxi slices as the game. The
// fixture directory contains pages.json and the referenced <hash>.bin files.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function loadTaxiCharts(directory) {
  const available = new Set();
  if (!directory) return available;
  const pages = JSON.parse(await readFile(join(directory, 'pages.json'), 'utf8'));
  for (const key of Object.keys(pages)) if (key.startsWith('taxi/')) available.add(key.slice(5));
  globalThis.irtifaTaxi = async (id, signal) => {
    const slot = pages['taxi/' + id];
    if (!slot) return null;
    const [hash, offset, n] = slot;
    assert.match(hash, /^[a-f0-9]{24}$/);
    const page = await readFile(join(directory, hash + '.bin'), { signal });
    assert.equal(createHash('sha256').update(page).digest('hex').slice(0, 24), hash);
    assert.ok(Number.isSafeInteger(offset) && Number.isSafeInteger(n) && offset >= 0 && n > 0 && offset+n <= page.length);
    return page.subarray(offset, offset+n);
  };
  return available;
}
