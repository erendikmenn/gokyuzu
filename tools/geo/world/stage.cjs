// Private staging only. Group static assets into bounded, range-readable bundles.
// The external game module, workers and data are all served from the same origin.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),esbuild=require('esbuild');
const {createHash}=require('node:crypto');
const out=process.env.STAGE_DIR || '.cache/world-stage';
if(!/^\.cache\/world-stage[-a-z0-9]*$/.test(out))throw Error('Invalid destination');
const read=f=>fs.readFileSync(f,'utf8');
const write=(f,b)=>{const file=path.join(out,f);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,b)};
const copy=(file,relative=file)=>write(relative,fs.readFileSync(file));
const entries=Object.create(null), queue=[];
let size=0,parts=0;
function flush(){
 if(!queue.length)return;
 const raw=Buffer.concat(queue.map(v=>v[1]));
 const digest=createHash('sha256').update(raw).digest('hex').slice(0,24);
 write('map/'+digest+'.bin',raw);
 let offset=0;
 for(const [id,b]of queue){
  entries[id]=[digest,offset,b.length];
  offset+=b.length;
 }
 parts++;queue.length=0;size=0;
}
function add(id,bin){
 if(!bin.length)throw Error('Empty: '+id);
 if(size+bin.length>6*1024**2)flush();
 queue.push([id,bin]);size+=bin.length;
}
const cat='.cache/world-airports/',manifest=JSON.parse(read(cat+'manifest.json'));
const keep=(f)=>add('/'+cat+f,z.gzipSync(fs.readFileSync(cat+f)));
keep('manifest.json');
for(const name of fs.readdirSync(cat+manifest.revision,{recursive:true}).sort()){
 if(/\.json$/.test(name))keep(manifest.revision+'/'+name);
}
flush();
for(const name of fs.readdirSync('.cache/global/v1').sort()){
 const m=/^(dem|1|4|20)-(\d+)-(\d+)\.(gz|webp)$/.exec(name);
 if(m)add('v1/'+m[1]+'/'+m[2]+'/'+m[3]+'.'+m[4],fs.readFileSync('.cache/global/v1/'+name));
}
flush();
for(const name of fs.readdirSync('.cache/peaks').sort())if(/^[a-z]+\.gz$/.test(name))
 add('peaks/'+name,fs.readFileSync('.cache/peaks/'+name));
add('relief.gz',fs.readFileSync('.cache/global/relief.gz'));
const lamps=Buffer.alloc(2048*2048*2);
for(let y=0;y<4;y++)for(let x=0;x<4;x++){
 const file='assets/tr/terrain/night/0/'+(x+25)+'_'+(y+25)+'.bin';
 if(!fs.existsSync(file))continue;
 const a=z.inflateSync(fs.readFileSync(file));
 if(a.length!==2*512*512)throw Error('Lamp format');
 for(let i=0;i<512*512;i++){
  const j=2*((y*512+(i>>9))*2048+x*512+(i&511));
  lamps[j]=Math.round(a[i]*255/31);lamps[j+1]=Math.round(a[i+262144]*255/31);
 }
}
add('istanbul-lamps.gz',z.gzipSync(lamps));
for(const name of fs.readdirSync('assets/lagoon').sort()){
 if(/^(city-[a-z]+|oludeniz|fethiye|ksfo|lszh|aletsch)\.webp$/.test(name))add('photo/'+name,fs.readFileSync('assets/lagoon/'+name));
}
flush();
for(const name of fs.readdirSync('.cache/vector/samples').sort()){
 if(!/^\d+-\d+\.pbf$/.test(name))continue;
 const base=fs.readFileSync('.cache/vector/samples/'+name);
 const fields='.cache/vector/fields/'+name;
 add('osm/'+name.slice(0,-4),z.gzipSync(fs.existsSync(fields)?Buffer.concat([base,fs.readFileSync(fields)]):base));
}
flush();
write('map.json',JSON.stringify(entries));
for(const file of ['assets/aircraft/a350/a350.glb','assets/aircraft/a350/a350_cockpit.glb','assets/aircraft/a350/a350_lod.glb','assets/aircraft/a320neo/a320neo.glb','data/tr/airfields.json','data/sf/runways.json','data/sf/region.json','favicon.svg'])copy(file);
for(const file of ['draco/gltf/draco_wasm_wrapper.js','draco/gltf/draco_decoder.wasm','basis/basis_transcoder.js','basis/basis_transcoder.wasm'])copy('node_modules/three/examples/jsm/libs/'+file,'libs/'+file);
copy('rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm','flight.wasm');
for(const file of ['rock_face.jpg','rocky_terrain_03.jpg'])copy('assets/lagoon/'+file,file);
copy('.cache/global/earth.webp','earth.webp');
for(let x=0;x<24;x++)for(let y=0;y<12;y++){
 const file='atlas/'+x+'-'+y+'.webp';
 copy('.cache/'+file,file);
}
const mods=fs.existsSync('node_modules/pbf')?'node_modules':'.cache/vector/node_modules';
const terms=['@mapbox/vector-tile/LICENSE.txt','@mapbox/point-geometry/LICENSE','pbf/LICENSE'].map(f=>read(mods+'/'+f));
terms.push(read('node_modules/three/LICENSE'),read('.cache/offline/DRACO-LICENSE.txt'),'Basis Universal, Binomial LLC and Google Draco, Apache License 2.0');
write('notices.txt',terms.join('\n'));
const opts={bundle:true,minify:true,legalComments:'inline',target:'es2022',nodePaths:[mods]};
esbuild.buildSync({...opts,entryPoints:['src/maps/world/cover-worker.js'],outfile:out+'/map-worker.js',format:'iife'});
esbuild.buildSync({...opts,entryPoints:['src/maps/world/stage.js'],outfile:out+'/src/maps/world/game.js',format:'esm'});
const html=read('src/maps/world/index.html')
 .replace('href="/favicon.svg"','href="./favicon.svg"').replace(/<script type="importmap">.*?<\/script>/,'')
 .replace(/<p id="notice">.*?<\/p>/,'<p id="notice">Dünya haritası hazırlanıyor…</p>')
 .replace('<title>İrtifa · Dünya rota deneyi</title>','<title>İrtifa · Dünya ve A350-900</title>')
 .replace('Kinematik rota deneyi. Arazi ve yer teması yok. İrtifa WGS84 elipsoidine göre ölçülür.','A350-900 · Deneysel dünya. Görsel arazi. Katalogdaki her meydanda inişe uygun pist bulunmaz.')
 .replace('src="./boot.js"','src="./src/maps/world/game.js"')
 .replace('OpenFreeMap yol ve arazi verilerini, yerel harita sunucusu açıksa uydu ve yükseklik verilerini alır','Rotada eksik olan uydu, arazi yüksekliği ve sokak verilerini yükler')
 .replace('</small>\n      <button id="overview"',' · <a href="./notices.txt">Lisanslar</a></small>\n      <button id="overview"');
if(!html.includes('src="./src/maps/world/game.js"')||html.includes('type="importmap"'))throw Error('boot');
write('index.html',html);
console.log({out,parts,entries:Object.keys(entries).length,airports:manifest.stats.airports.kept});
