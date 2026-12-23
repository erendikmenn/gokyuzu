// Data textures must decode to the same bytes in every engine: node tools/qa/data-textures.mjs [base URL]
// WebKit decodes images premultiplied, so numbers stored under a near-zero alpha are lost there (İstanbul was drawn
// under water in Safari). Uploads each file the way the game does and compares per-channel sums between engines.
import { launch } from '../perf/lib.mjs';

const base = process.argv[2] || 'http://127.0.0.1:5173/';
const FILES = ['assets/ist/daylight/core_rgb.png', 'assets/ist/daylight/ltfm_rgb.png', 'assets/ist/terrain/water_depth.png', 'assets/tr/terrain/water_depth.png'];
async function read(engine) {
  const { browser, page } = await launch({ engine, width: 400, height: 300, gl: 'off' });
  try {
    await page.goto(new URL('robots.txt', base).href);
    return await page.evaluate(async (files) => {
      const out = {};
      for (const f of files) {
        const res = await fetch('/' + f);
        if (!res.ok) { out[f] = 'missing'; continue; }
        const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const gl = document.createElement('canvas').getContext('webgl2');
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
        const t = gl.getParameter(gl.TEXTURE_BINDING_2D);
        gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        const p = new Uint8Array(bmp.width * 32 * 4), sum = [0, 0, 0];
        for (let y = 0; y + 32 <= bmp.height; y += 256) {
          gl.readPixels(0, y, bmp.width, 32, gl.RGBA, gl.UNSIGNED_BYTE, p);
          for (let i = 0; i < p.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += p[i + c];
        }
        out[f] = sum.join(',');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      return out;
    }, FILES);
  } finally { await browser.close(); }
}
const [cr, wk] = await Promise.all([read('chromium'), read('webkit')]);
let bad = 0;
for (const f of FILES) { const ok = cr[f] === wk[f]; if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', f, cr[f], ok ? '' : wk[f]); }
process.exit(bad ? 1 : 0);
