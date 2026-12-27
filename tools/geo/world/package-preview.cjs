const fs=require('node:fs'),zlib=require('node:zlib'),esbuild=require('esbuild');
const read=p=>fs.readFileSync(p,'utf8');
const catalog='.cache/world-airports/';
const index=JSON.parse(read(catalog+'manifest.json'));
fs.mkdirSync('.cache/chart',{recursive:true});
const fsdata={};
function store(filename,source) {fsdata[filename]=zlib.gzipSync(fs.readFileSync(source),{level:6}).toString('base64');}
const base='/'+catalog;
store(base+'manifest.json',catalog+'manifest.json');
for(const f of fs.readdirSync(catalog+index.revision,{recursive:true})){
 if (f.endsWith('.json'))store(base+index.revision+'/'+f,catalog+index.revision+'/'+f);
}
for (const f of ['sf/region.json','sf/runways.json','tr/airfields.json']) store(f,'data/'+f);
const rawAssets={'deck':'assets/aircraft/a350/a350_cockpit.glb','wide':'assets/aircraft/a350/a350.glb','jet':'assets/aircraft/a320neo/a320neo.glb'};
for (const file of ['draco/gltf/draco_wasm_wrapper.js','draco/gltf/draco_decoder.wasm','basis/basis_transcoder.js','basis/basis_transcoder.wasm'])rawAssets[file.split('/').pop()]='node_modules/three/examples/jsm/libs/'+file;

for (const key of ['city-ist','city-ank','city-izm','city-antalya','city-bogaz','city-kadikoy','city-bursa','city-bodrum','city-eskisehir','city-konya','city-gaziantep','city-trabzon','oludeniz','fethiye','ksfo','lszh','aletsch'])rawAssets[key]='assets/lagoon/'+key+'.webp';
for(const key of ['rock_face','rocky_terrain_03'])rawAssets[key]='assets/lagoon/'+key+'.jpg';
rawAssets['relief.gz']='.cache/global/relief.gz';
if (process.env.PACK==='1' && fs.existsSync('.cache/peaks')) {
 for (const f of fs.readdirSync('.cache/peaks')) if (/^[a-z]+\.gz$/.test(f)) rawAssets['peaks/'+f]='.cache/peaks/'+f;
}
rawAssets.earth='.cache/global/earth.webp';
if(process.env.PACK==='1')for(const name of fs.readdirSync('.cache/global/v1')){
 if(/^dem-\d+-\d+\.gz$/.test(name)){
   const [,x,y]=name.slice(0,-3).split('-').map(Number);
   if((x>=179&&x<=185&&y>=37&&y<=42)||(x===319&&y===54)||x===206&&y===51||(x>=207 && x<=222 && y>=47 && y<=54) || (x>=266 && x<=267 && y>=61 && y<=62) || (x>=109 && x<=110 && y===122) || [[331,123],[216,91],[136,112],[257,61],[106,49],[57,52],[186,44],[187,44],[188,42],[188,43],[186,43],[187,43]].some(a=>a[0]===x&&a[1]===y))
     rawAssets['v1/dem/'+x+'/'+y+'.gz']='.cache/global/v1/'+name;
   continue;
 }
 if (!/^\d+-\d+-\d+\.webp$/.test(name)) continue;
 const [n,x,y]=name.replace('.webp','').split('-').map(Number);
 const id='v1/'+n+'/'+x+'/'+y+'.webp';
 rawAssets[id]='.cache/global/v1/'+name;
}
const bytes=Object.fromEntries(Object.entries(rawAssets).map(([k,f])=>[k,fs.readFileSync(f,'base64')]));
// The offline Istanbul lamp atlas comes from the same OSM road/building
// densities as the country mode. Store only the 16 tiles around the city.
const lamps=Buffer.alloc(2048*2048*2);
for(let y=0;y<4;y++)for(let x=0;x<4;x++){
 const file='assets/tr/terrain/night/0/'+(x+25)+'_'+(y+25)+'.bin';
 if(!fs.existsSync(file))continue;
 const a=zlib.inflateSync(fs.readFileSync(file));
 if(a.length!==2*512*512) throw Error('Invalid light tile '+file);
 for(let i=0;i<512*512;i++){
  const j=2*((y*512+(i>>9))*2048+x*512+(i&511));
  lamps[j]=Math.round(a[i]*255/31);
  lamps[j+1]=Math.round(a[i+262144]*255/31);
 }
}
bytes['istanbul-lamps.gz']=zlib.gzipSync(lamps).toString('base64');
const mods=fs.existsSync('node_modules/pbf')?'node_modules':'.cache/vector/node_modules';
const worker=esbuild.buildSync({entryPoints:['src/maps/world/cover-worker.js'],bundle:true,write:false,platform:'browser',format:'iife',target:'es2022',minify:true,nodePaths:[mods]}).outputFiles[0].text;
fs.mkdirSync('.cache/vector',{recursive:true});
const terms=['@mapbox/vector-tile/LICENSE.txt','@mapbox/point-geometry/LICENSE','pbf/LICENSE'].map(f=>read(mods+'/'+f)).join('\n');
fs.writeFileSync('.cache/vector/worker.js','/* '+terms+' */\n'+worker);
if(fs.existsSync('.cache/vector/samples'))for(const name of fs.readdirSync('.cache/vector/samples')){
 if (!/^\d+-\d+\.pbf$/.test(name))continue;
 const baseTile=fs.readFileSync('.cache/vector/samples/'+name);
 const fields='.cache/vector/fields/'+name;
 // MVT encodes a repeated layer field. Concatenation adds our optional
 // 'fields' layer at the same z/x/y without changing the base-map cache.
 const combined=fs.existsSync(fields)?Buffer.concat([baseTile,fs.readFileSync(fields)]):baseTile;
 bytes['osm/'+name.slice(0,-4)]=zlib.gzipSync(combined).toString('base64');
}
const embedded="const files="+JSON.stringify(bytes)+";window.decodeAsset=id=>Uint8Array.fromBase64?Uint8Array.fromBase64(files[id]).buffer:Uint8Array.from(atob(files[id]),x=>x.charCodeAt(0)).buffer;window.assetURL=id=>'data:application/octet-stream;base64,'+files[id];window.irtifaCoverCode="+JSON.stringify(worker)+";window.irtifaVector=id=>files['osm/'+id]?window.decodeAsset('osm/'+id):null;window.irtifaWorldLive=false;window.irtifaCockpit=async()=>window.decodeAsset('deck');window.irtifaCockpit.draco={js:window.assetURL('draco_wasm_wrapper.js'),wasm:window.assetURL('draco_decoder.wasm')};window.irtifaHasAsset=id=>Object.hasOwn(files,id);";
const plugin={name:'package',setup(b){
 b.onLoad({filter:/maps\/world\/(surface-layer|relief)\.js$/},({path})=>({contents:read(path).replace("const res = bytes ?","if (!bytes && ((window.irtifaPack && !window.irtifaWorldLive) || !navigator.onLine)) return null; const res = bytes ?")}));
 b.onLoad({filter:/aircraft\/a350\/model\.js$/},({path})=>({contents:read(path).replace(/^const url = .*$/m, "const url = suffix=>'/a350/'+suffix;")}));
 b.onLoad({filter:/maps\/world\/runway-view\.js$/},({path})=>({contents:read(path)
 .replace(/const response = await fetch\(model.url,[^]*?await response\.arrayBuffer\(\);/,"const bytes=window.decodeAsset(model.cockpitUrl && model.url.includes('/a350/')?'wide':'jet');")
 .replace("new DRACOLoader().setDecoderPath(libs + 'draco/gltf/')","new DRACOLoader().setDecoderPath({js:window.assetURL('draco_wasm_wrapper.js'),wasm:window.assetURL('draco_decoder.wasm')})")
 .replace("new KTX2Loader()", "new KTX2Loader(new THREE.LoadingManager().setURLModifier(u=>u.includes('/basis/') ? window.assetURL(u.split('/').pop()) : u))")}));


 b.onLoad({filter:/maps\/world-airports\/index\.js$/},({path})=>({contents:read(path).replace('const response = await fetch(path);','return window.irtifaOffline(path);').replace(/  if \(!response\.ok\).*\n  return response\.json\(\);/,'')}));
 b.onLoad({filter:/maps\/world\/demo\.js$/},({path})=>({contents:read(path)
   .replace(/async function read\(path\) \{[^]*?\n\}/,"const read = path => window.irtifaOffline(path);")
   .replace("new URLSearchParams(location.search)", "new URLSearchParams('catalog=1&runway=1&widebody=1&worldSurface=1&'+location.search.slice(1)+'&route=lagoon&view=terrain')")}));
}};
(async()=>{
 const {outputFiles:[file]}=await esbuild.build({stdin:{contents:"import {start} from './src/maps/world/demo.js'; await start();document.getElementById('notice').hidden=true",resolveDir:process.cwd()},plugins:[plugin],bundle:true,write:false,format:'esm',target:'es2022',minify:true,legalComments:'inline'});
 const code="/* "+(terms+'\n'+read('node_modules/three/LICENSE')+'\nBasis Universal, Binomial LLC and Google Draco, Apache License 2.0\n'+read('.cache/offline/DRACO-LICENSE.txt')).split('*/').join('* /')+" */\nconst packed="+JSON.stringify(fsdata)+";window.irtifaOffline=async path=>{if (!Object.hasOwn(packed,path))throw Error('Paket dışında veri'); const raw=Uint8Array.from(atob(packed[path]),c=>c.charCodeAt(0)); return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).json()};\n"+embedded+"window.irtifaPack="+(process.env.PACK==='1'&&process.env.ONLINE!=='1')+";window.irtifaStone=id=>'data:image/jpeg;base64,'+files[id];window.irtifaInset=id=>window.decodeAsset(id);window.irtifaEarth='data:image/webp;base64,'+files.earth;window.irtifaSurface=id=>(id==='relief.gz'||id==='istanbul-lamps.gz'||window.irtifaPack||location.protocol==='file:')&&files[id]?window.decodeAsset(id):null;"+file.text;
 const html=read('src/maps/world/index.html').replace('</head>','<link rel="icon" href="data:,"></head>').replace(/<link rel="icon".*?\n/,'').replace(/<script type="importmap">.*?<\/script>/,'')
 .replace(/<p id="notice">.*?<\/p>/,'<p id="notice">Dünya rotası yükleniyor…</p>')
 .replace(/<option>1<\/option>.*?<option>1024<\/option>/,'<option selected>1</option><option>2</option><option>4</option><option>8</option><option>16</option>')
 .replace('Kinematik rota deneyi. Arazi ve yer teması yok. İrtifa WGS84 elipsoidine göre ölçülür.','Deneysel dünya · A350 uçuşu. Arazi görseldir. OurAirports verileri yalnızca oyun içindir.')
 .replace('Yön tuşları · G Hedef · R Baştan · Boşluk Duraklat','Yön tuşları · G Hedef · R Baştan · Boşluk Duraklat')
 .replace('<script type="module" src="./boot.js"></script>',()=>'<script type="module">'+code.replace(/<\/script/gi,'<\\/script')+'</script>');
 fs.writeFileSync('.cache/chart/'+(process.env.PACK==='1'?'Irtifa-Global':'Irtifa-Pistler')+'.html',html);
 console.log('bytes',Buffer.byteLength(html),'data chunks',Object.keys(fsdata).length);
})().catch(e=>{console.error(e);process.exitCode=1});
