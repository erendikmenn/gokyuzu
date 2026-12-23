#!/usr/bin/env node
// PERF_BASE=http://127.0.0.1:5195/ node tools/perf/panel-upload.mjs
// Use the source server. Compare the actual RGBA bytes at three mip levels.
// Times are CPU submission cost, including waits on a busy driver, not GPU time.
import { strict as assert } from 'node:assert';
import { launch, save, arg } from './lib.mjs';

for (const engine of arg('--engines', 'webkit,chromium').split(',')) {
  const { browser, page, log } = await launch({ engine, gl: 'off' });
  try {
    await page.goto(new URL('robots.txt', process.env.PERF_BASE || 'http://127.0.0.1:5195/').href);
    const results = await page.evaluate(async () => {
      const script = document.createElement('script');
      script.type = 'importmap';
      script.textContent = JSON.stringify({ imports: {
        three: '/node_modules/three/build/three.module.js',
        'three/addons/': '/node_modules/three/examples/jsm/',
      } });
      document.head.append(script);
      const { createDisplay, DISPLAY_SPECS, loadAvionicsFonts } = await import('/src/avionics/index.js');
      await loadAvionicsFonts();
      const gl = document.createElement('canvas').getContext('webgl2');
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      const out = [];
      for (const [type, spec] of Object.entries(DISPLAY_SPECS)) {
        if (!/^(b737|a320)\./.test(type) || spec.transparent) continue;
        for (const size of new Set([512, spec.size])) {
          const d = createDisplay(type, { size, shared: false });
          const c = d.canvas, tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.log2(size), gl.SRGB8_ALPHA8, c.width, c.height);
          const upload = () => {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
            gl.generateMipmap(gl.TEXTURE_2D);
          };
          const times = [0, 0];
          const samples = 24;
          for (let round = 0; round < 5; round++) {
            for (const mode of round % 2 ? [0, 1] : [1, 0]) {
              gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, mode);
              for (let i = 0; i < (round ? samples : 5); i++) {
                d.update(.033, { airspeed: 98 + i, altitude: 300 + i }, {}, true);
                const start = performance.now();
                upload();
                if (round) times[mode] += performance.now() - start;
              }
              await new Promise(requestAnimationFrame);
            }
          }
          const read = mode => {
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, mode);
            upload();
            return [0, 1, 2].map(level => {
              const w = c.width >> level, h = c.height >> level;
              gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, level);
              const pixels = new Uint8Array(4 * w * h);
              gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
              if (gl.getError() !== gl.NO_ERROR) throw Error('Could not read ' + type + '/' + level);
              return pixels;
            });
          };
          const a = read(0), b = read(1);
          let mismatch = 0, alpha = 0;
          for (let i = 0; i < a.length; i++) {
            for (let j = 0; j < a[i].length; j++) {
              if (a[i][j] !== b[i][j]) mismatch++;
              if ((j & 3) === 3 && a[i][j] !== 255) alpha++;
            }
          }
          const [straight, native] = times.map(ms => +(ms / (4 * samples)).toFixed(3));
          out.push({ type, size, straight, native, mismatch, alpha, premultiplied: d.texture.premultiplyAlpha });
          gl.deleteTexture(tex);
          d.dispose();
        }
      }
      return out;
    });
    assert.ok(results.length >= 10);
    console.log(engine);
    console.table(results);
    save('panels-' + engine + '.json', results);
    for (const row of results) {
      assert.equal(row.mismatch + row.alpha, 0, row.type + ' ' + row.size);
      assert.equal(row.premultiplied, engine === 'webkit', row.type);
    }
    assert.deepEqual(log.errors, []);
  } finally {
    await browser.close();
  }
}
