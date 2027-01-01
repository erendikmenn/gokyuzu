// The room server as one file, for the machine it runs on:  node infra/online/build.mjs <out.mjs>
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

await build({
  entryPoints: [fileURLToPath(new URL('./main.mjs', import.meta.url))], outfile: process.argv[2] || 'dist/online/server.mjs',
  bundle: true, platform: 'node', format: 'esm', target: 'node22', legalComments: 'eof', external: ['bufferutil', 'utf-8-validate'],
  banner: { js: "import { createRequire as gkRequire } from 'node:module'; const require = gkRequire(import.meta.url);" },
});
