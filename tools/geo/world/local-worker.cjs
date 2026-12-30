// Local surface overlays use this fallback when no staged worker URL is set.
const fs = require('node:fs');
const esbuild = require('esbuild');

const mods = fs.existsSync('node_modules/pbf') ? 'node_modules' : '.cache/vector/node_modules';
const worker = esbuild.buildSync({
  entryPoints: ['src/maps/world/cover-worker.js'], bundle: true, write: false, platform: 'browser',
  format: 'iife', target: 'es2022', minify: true, nodePaths: [mods],
}).outputFiles[0].text;
const terms = ['@mapbox/vector-tile/LICENSE.txt', '@mapbox/point-geometry/LICENSE', 'pbf/LICENSE']
  .map(file => fs.readFileSync(mods + '/' + file, 'utf8')).join('\n');
fs.mkdirSync('.cache/vector', { recursive: true });
fs.writeFileSync('.cache/vector/worker.js', '/* ' + terms + ' */\n' + worker);
