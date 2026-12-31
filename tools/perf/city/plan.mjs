#!/usr/bin/env node
// plan.mjs <branch version> <cities.json> <win | mini> [--out <dir>]: the jobs of one city branch, in the order they are to run (short ones that find faults
// first). cities.json: [ { id, from: ICAO of the start, lat, lon, hdg } ]. queue.sh hands them out.
import fs from 'node:fs';
import path from 'node:path';
const [B, file, where] = process.argv.slice(2), i = process.argv.indexOf('--out'), dir = i > 0 ? process.argv[i + 1] : path.join(process.env.KUYRUK || path.join(process.env.HOME, 'isler/sehir-kuyrugu'), 'is', where);
const cities = JSON.parse(fs.readFileSync(file, 'utf8')), jobs = [], versions = { A: 'main', B }; fs.mkdirSync(dir, { recursive: true });
if (!/^(win|mini)$/.test(where) || !cities.every((c) => /^[a-z-]+$/.test(c.id) && /^[A-Z]{4}$/.test(c.from) && Number.isFinite(c.lat) && Number.isFinite(c.lon))) throw new Error('plan.mjs <version> <cities.json> <win|mini>');
const add = (kind, list, o) => jobs.push({ kind, versions, cities: list, ...o });
// Windows: the AMD card inside the processor with "low" and "medium", the NVIDIA one with "high". Mac mini: "high".
const cards = where === 'win' ? [['low', 'low'], ['low', 'medium'], ['high', 'high']] : [['', 'high']], [card, quality] = where === 'win' ? cards[1] : cards[0];
for (const c of cities) add('scenarios', [c], { card, quality });
for (const k of where === 'win' ? ['low', 'high'] : ['']) add('crossings', cities, { card: k, quality: 'high' });
for (const [card, quality] of cards) add('survey', cities, { card, quality, reps: 2 });
for (const c of cities) add('stutter', [c], { card, quality });
for (const c of cities) add('soak', [c], { card, quality, minutes: 10 });
cities.forEach((c, n) => add('pilot', [c], { card, quality, minutes: 15, seed: 3100 + n }));
jobs.forEach((j, n) => { j.name = [String(n + 1).padStart(2, '0'), where, j.kind, ...(j.cities.length === 1 ? [j.cities[0].id] : []), ...(['survey', 'crossings'].includes(j.kind) && j.card ? [j.card === 'low' ? 'amd' : 'nvidia'] : []), j.quality].join('-');
  fs.writeFileSync(path.join(dir, `${B}--${j.name}.json`), JSON.stringify(j, null, 1)); console.log(j.name); });
