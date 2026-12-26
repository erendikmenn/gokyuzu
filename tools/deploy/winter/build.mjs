// Run from staging_access.sh --page, or pass a scratch directory for a local preview.
// The HTML travels in the small CloudFront function. Only content-addressed
// files under js/ (preserved by deploy.sh) are shared with unlisted visitors.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const dir=import.meta.dirname;
const out=resolve(process.argv[2]||'.cache/winter');
const bundle={bundle:true,write:false,minify:true,legalComments:'inline',target:'es2020'};
await mkdir(join(out,'js'),{recursive:true});

async function asset(ext,bytes) {
  const hash=createHash('sha256').update(bytes).digest('hex').slice(0,20);
  const url='/js/irtifa-winter-'+hash+'.'+ext;
  await writeFile(join(out,url),bytes);
  return url;
}

// Render a transparent still from the same model for browsers without WebGL.
const renderer=await build({...bundle,stdin:{
  resolveDir:dir,contents:`import {flight} from './flight.js';
    const canvas=document.querySelector('canvas');
    flight(canvas).draw();
    window.poster=canvas.toDataURL('image/webp',.89);`
}});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
let poster;
try {
  const page=await browser.newPage();
  await page.setContent('<style>canvas{width:1280px;height:976px}</style><canvas></canvas>');
  await page.addScriptTag({content:renderer.outputFiles[0].text});
  poster=await page.evaluate(()=>window.poster);
  if (!poster?.startsWith('data:image/webp;base64,') || poster.length<10000)
    throw new Error('Could not render the winter scene');
} finally {
  await browser.close();
}
const license=await readFile(join(dir,'../../../node_modules/three/LICENSE'),'utf8');
const js=(await build({...bundle,banner:{js:'/*! '+license+' */'},entryPoints:[join(dir,'main.js')]})).outputFiles[0].text;
const image=await asset('webp',Buffer.from(poster.split(',')[1],'base64'));
const script=await asset('js',js);
const backdrop=await readFile(join(dir,'pist.webp'));
const logo=await readFile(join(dir,'title.webp'));
const sky=await asset('webp',backdrop);
const title=await asset('webp',logo);
const html=(await readFile(join(dir,'page.html'),'utf8'))
  .replace('POSTER_URL',image).replace('SCRIPT_URL',script)
  .replace('SKY_URL',sky).replace('TITLE_URL',title);
const data=JSON.stringify({art:[script,image,sky,title],html});
await writeFile(join(out,'page.js'),'var PAGE = '+data+';\n');
// This standalone copy never contains the allow list or deployment configuration.
await writeFile(join(out,'preview.html'),html.replace(image,poster)
  .replace(sky,'data:image/webp;base64,'+backdrop.toString('base64'))
  .replace(title,'data:image/webp;base64,'+logo.toString('base64'))
  .replace('<script src="'+script+'"></script>',()=>'<script>'+js+'</script>'));
console.log('403 HTML: '+Buffer.byteLength(html)+' B, scene: '+Buffer.byteLength(js)+' B, still: '+Math.round(poster.length*.75)+' B');
