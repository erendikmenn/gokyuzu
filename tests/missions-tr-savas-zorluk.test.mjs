// How hard the dogfight over the Aegean is at each level: two script pilots, twenty days each (with fewer the levels cannot be told apart: a day is one
// flight, and on the easy level the two pilots are only three or four days in twenty apart). The flights and the checks: missions-tr-savas-ucus, part zorluk.
// Run: node tests/missions-tr-savas-zorluk.test.mjs      (about a minute)
process.argv.push('--part', 'zorluk', ...(process.argv.includes('--n') ? [] : ['--n', '20']));
await import('./missions-tr-savas-ucus.test.mjs');
