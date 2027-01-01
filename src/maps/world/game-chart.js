import { loadCode } from '../../core/load-code.js';
import { landmarkSites } from './game-landmark-sites.js';
import { loadBayMap, BAY_BRIDGES } from '../../ui/baymap.js';
import { chartEarth } from './earth-source.js';
import { routeBlocks, paintRoute, routeDetail } from './route-raster.js';
import { chartTile } from '../../ui/map-tiles.js';
import { chartInk, chartWater, chartWorkerReady, paper } from '../../ui/chart-water.js';
import { $t } from '../../i18n/index.js';

// Preserve the old menu artwork, including its full extent. Both the clickable
// spawn buttons and runway strokes are in the flight's grid, not the pack's.
export function regionalAxes(grid,utm,x=0,z=0){
  const t=grid.transform(utm,x,z);
  const det=t.a*t.d-t.b*t.c;
  const a=t.d/det,b=-t.c/det,c=-t.b/det,d=t.a/det;
  return [a,b,c,d,x-a*t.u-c*t.v,z-b*t.u-d*t.v];
}
export function legendFor(id,map,axes){
  const [a,b,c,d,u,v]=axes;
  const project=([x,z])=>[a*x+c*z+u,b*x+d*z+v];
  const bridges=id==='sf'?BAY_BRIDGES:map.bridges||[];
  const labels=id==='sf'?[
    {t:'Golden Gate',x:-6400,z:-23100,k:'water',menu:true},
    {t:'San Francisco',x:-5600,z:-17200,k:'city',menu:true},
    {t:'Oakland',x:12500,z:-16500,k:'city',menu:true},
  ]:map.labels || [];
  return {
    bridges:bridges.map(br=>({...br,a:project(br.a),b:project(br.b)})),
    labels:labels.map(l=>{const [x,z]=project([l.x,l.z]);return {...l,x,z};}),
  };
}
function nativeCard({img,meta:m},axes,legend) {
  const [a,b,c,d,x,z]=axes;
  const points=[m.minX,m.maxX].flatMap(u=>[m.minZ,m.maxZ].map(v=>[a*u+c*v+x,b*u+d*v+z]));
  const range=(i)=>[Math.min(...points.map(p=>p[i])),Math.max(...points.map(p=>p[i]))];
  const [minX,maxX]=range(0), [minZ,maxZ]=range(1);
  const scale=1/m.metersPerPixel;
  const canvas=document.createElement('canvas');
  const width=canvas.width=Math.round((maxX-minX)*scale), height=canvas.height=Math.round((maxZ-minZ)*scale);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(a*scale,b*scale,c*scale,d*scale,(x-minX)*scale,(z-minZ)*scale);
  ctx.drawImage(img,m.minX,m.minZ,m.maxX-m.minX,m.maxZ-m.minZ);
  return {img:canvas,meta:{minX,maxX,minZ,maxZ,width,height},legend};
}
export function airportChart(field,regions,utm,spawns) {
  let ready;
  const {regional:id,lon,lat}=field;
  async function load(){
    if(regions && (id==='sf'||id==='ist')) {
      const [card,pack,info]=await Promise.all([
        loadBayMap(id==='sf'?'bay-map':'ist-map'),regions.read(id),id==='ist'?loadCode(() => import('../ist.js')):null
      ]);
      if(card){
        const axes=regionalAxes(pack.grid,utm);
        return nativeCard(card,axes,legendFor(id,info?.MAP,axes));
      }
    }
    const span=Math.max(40000,...spawns.map(p=>2.22*Math.max(Math.abs(p.x),Math.abs(p.z))));
    return draw(lon,lat,Math.min(120000,span));
  }
  return () => ready ||= load().catch(()=>{ready=null;return null;});
}

const names={
  'sydney-opera':$t('Sidney Opera Binası'),
  'liberty':$t('Özgürlük Heykeli'),'one-wtc':'One World Trade Center',
  'empire-state':'Empire State Building',chrysler:'Chrysler Building',
  rockefeller:'Rockefeller Center','united-nations':$t('Birleşmiş Milletler'),'hudson-yards':'Hudson Yards',flatiron:'Flatiron Building',
  'us-capitol':$t('ABD Kongre Binası'),'washington-monument':$t('Washington Anıtı'),'cn-tower':$t('CN Kulesi'),'rogers-centre':'Rogers Centre','toronto-city-hall':$t('Toronto Belediye Binası'),
  'willis-tower':'Willis Tower','john-hancock':'John Hancock Center','marina-city':'Marina City','gateway-arch':'Gateway Arch','space-needle':'Space Needle',
  'freedom-tower':'Freedom Tower',fontainebleau:$t('Fontainebleau Oteli'),'los-angeles-city-hall':$t('Los Angeles Belediye Binası'),'capitol-records':'Capitol Records','griffith-observatory':$t('Griffith Gözlemevi'),'hollywood-sign':$t('Hollywood Yazısı'),
  'us-bank-tower':'U.S. Bank Tower','wilshire-grand':'Wilshire Grand Center','crypto-arena':'Crypto.com Arena',
  eiffel:$t('Eyfel Kulesi'),'arc-de-triomphe':$t('Zafer Takı'),'elizabeth-tower':'Big Ben',
  'notre-dame':'Notre-Dame de Paris','louvre-pyramid':$t('Louvre Piramidi'),montparnasse:$t('Montparnasse Kulesi'),'sacre-coeur':$t('Sacré-Cœur Bazilikası'),invalides:$t('Invalides Kubbesi'),
  'sagrada-familia':'Sagrada Família','palacio-real':$t('Madrid Kraliyet Sarayı'),
  'como-cathedral':$t('Como Katedrali'),faraglioni:$t('Faraglioni kayalıkları'),
  parthenon:'Parthenon',erechtheion:$t('Erekhtheion'),propylaia:$t('Propylaia ve Athena Nike Tapınağı'),hephaisteion:$t('Hephaistos Tapınağı'),
  'catedral-da-se':'Catedral da Sé',masp:'MASP',copan:'Edifício Copan',
  'altino-arantes':'Altino Arantes','edificio-italia':'Edifício Itália',martinelli:'Edifício Martinelli',
  'london-eye':'London Eye','the-shard':'The Shard',gherkin:'The Gherkin','st-pauls':$t('St Paul’s Katedrali'),'tower-bridge':'Tower Bridge','white-tower':$t('Londra Kulesi'),buckingham:$t('Buckingham Sarayı'),westminster:$t('Westminster Sarayı'),'westminster-abbey':'Westminster Abbey',
  colosseum:$t('Kolezyum'),pantheon:'Pantheon','st-peters':$t('San Pietro Bazilikası'),'st-peters-square':$t('San Pietro Meydanı'),
  brandenburg:$t('Brandenburg Kapısı'),reichstag:'Reichstag','berlin-tv-tower':$t('Berlin Televizyon Kulesi'),'berliner-dom':$t('Berlin Katedrali'),'victory-column':$t('Berlin Zafer Sütunu'),
  rijksmuseum:'Rijksmuseum','dam-palace':$t('Amsterdam Kraliyet Sarayı'),westerkerk:'Westerkerk','amsterdam-centraal':'Amsterdam Centraal',
  atomium:'Atomium','brussels-town-hall':$t('Brüksel Belediye Sarayı'),cinquantenaire:$t('Cinquantenaire Takı'),koekelberg:$t('Koekelberg Bazilikası'),'justice-palace':$t('Brüksel Adalet Sarayı'),
  'st-vitus':$t('Aziz Vitus Katedrali'),'charles-bridge':$t('Karl Köprüsü'),'tyn-church':$t('Týn Kilisesi'),'prague-town-hall':$t('Prag Eski Şehir Belediye Sarayı'),'zizkov-tower':$t('Žižkov Televizyon Kulesi'),
  stephansdom:$t('Aziz Stefan Katedrali'),schonbrunn:$t('Schönbrunn Sarayı'),karlskirche:$t('Karl Kilisesi'),'vienna-city-hall':$t('Viyana Belediye Sarayı'),riesenrad:$t('Viyana Dönme Dolabı'),
  'hungarian-parliament':$t('Macaristan Parlamentosu'),'buda-castle':$t('Buda Kalesi'),'chain-bridge':$t('Zincirli Köprü'),'st-stephens-basilica':$t('Aziz İstvan Bazilikası'),'matthias-church':$t('Matthias Kilisesi'),
  'palace-of-culture':$t('Kültür ve Bilim Sarayı'),'warsaw-royal-castle':$t('Varşova Kraliyet Şatosu'),'national-stadium-warsaw':$t('Varşova Ulusal Stadyumu'),
  christiansborg:'Christiansborg','marble-church-copenhagen':$t('Mermer Kilise'),'our-saviour-copenhagen':$t('Kurtarıcımız Kilisesi'),rosenborg:$t('Rosenborg Şatosu'),
  'stockholm-city-hall':$t('Stockholm Belediye Sarayı'),'stockholm-palace':$t('Stockholm Kraliyet Sarayı'),'riddarholmen-church':$t('Riddarholmen Kilisesi'),'stockholm-globe':'Avicii Arena',
  'saint-basil':$t('Aziz Vasil Katedrali'),'kremlin-wall':$t('Kremlin Surları ve Kuleleri'),'kremlin-cathedrals':$t('Kremlin Katedralleri'),'christ-the-saviour':$t('Kurtarıcı İsa Katedrali'),bolshoi:$t('Bolşoy Tiyatrosu'),'moscow-university':$t('Moskova Devlet Üniversitesi'),ostankino:$t('Ostankino Kulesi'),
  'belem-tower':$t('Belém Kulesi'),jeronimos:$t('Jerónimos Manastırı'),'praca-do-comercio':$t('Ticaret Meydanı'),'lisbon-cathedral':$t('Lizbon Katedrali'),'santa-justa':$t('Santa Justa Asansörü'),'cristo-rei':'Cristo Rei','abril-bridge':$t('25 Nisan Köprüsü'),
  'notre-dame-de-la-garde':'Notre-Dame de la Garde','la-major':$t('La Major Katedrali'),'chateau-dif':$t('If Şatosu'),velodrome:'Vélodrome',negresco:$t('Negresco Oteli'),'carlton-cannes':'Carlton Cannes',
  'cristo-redentor':$t('Kurtarıcı İsa Heykeli'),'pao-de-acucar':$t('Şeker Somunu Dağı'),maracana:'Maracanã','arcos-da-lapa':$t('Lapa Kemerleri'),'catedral-rio':$t('Rio Metropolitan Katedrali'),'museu-do-amanha':$t('Yarının Müzesi'),
  candelaria:$t('Candelária Kilisesi'),'copacabana-palace':'Copacabana Palace','theatro-municipal-rio':$t('Rio Belediye Tiyatrosu'),'mac-niteroi':$t('Niterói Çağdaş Sanat Müzesi'),
  'ponte-estaiada':'Ponte Estaiada','theatro-municipal-sao-paulo':$t('São Paulo Belediye Tiyatrosu'),
  obelisco:$t('Buenos Aires Dikilitaşı'),'casa-rosada':'Casa Rosada','congreso-argentina':$t('Arjantin Ulusal Kongresi'),'teatro-colon':$t('Colón Tiyatrosu'),'palacio-barolo':$t('Barolo Sarayı'),'puente-de-la-mujer':$t('Kadın Köprüsü'),kavanagh:$t('Kavanagh Binası'),bombonera:'La Bombonera',
  'mexico-cathedral':$t('Mexico City Katedrali'),'bellas-artes':$t('Güzel Sanatlar Sarayı'),'angel-independencia':$t('Bağımsızlık Meleği'),'torre-latinoamericana':'Torre Latinoamericana','monumento-revolucion':$t('Devrim Anıtı'),
  soumaya:$t('Soumaya Müzesi'),azteca:$t('Azteca Stadyumu'),'basilica-guadalupe':$t('Guadalupe Bazilikası'),'basilica-vieja':$t('Eski Guadalupe Bazilikası'),'palacio-nacional-mexico':$t('Meksika Ulusal Sarayı'),chapultepec:$t('Chapultepec Şatosu'),
  'burj-khalifa':'Burj Khalifa','burj-al-arab':'Burj Al Arab','dubai-frame':'Dubai Frame','emirates-office':'Emirates Office Tower','emirates-hotel':'Jumeirah Emirates Towers',
  'sheikh-zayed-mosque':$t('Şeyh Zayid Camii'),'doha-tower':$t('Doha Kulesi'),'tornado-tower':'Tornado Tower','kingdom-centre':'Kingdom Centre','al-faisaliah':'Al Faisaliah',
  'masjid-al-haram':$t('Mescid-i Haram ve Kâbe'),'makkah-clock':$t('Mekke Saat Kulesi'),'masjid-an-nabawi':$t('Mescid-i Nebevi'),
  icc:'International Commerce Centre','bank-of-china':'Bank of China Tower','ifc-two':'Two International Finance Centre','central-plaza':'Central Plaza','hsbc-main':$t('HSBC Merkez Binası'),
  'tokyo-government':$t('Tokyo Belediye Binası'),'cocoon-tower':$t('Cocoon Kulesi'),'senso-ji':'Sensō-ji','tokyo-station':$t('Tokyo İstasyonu'),
  'marina-bay-sands':'Marina Bay Sands','artscience-museum':$t('ArtScience Müzesi'),'supertree-grove':$t('Süper Ağaçlar'),'cooled-conservatories':$t('Gardens by the Bay Cam Kubbeleri'),esplanade:$t('Esplanade Tiyatroları'),'singapore-flyer':'Singapore Flyer',
  'oriental-pearl':$t('Doğu İncisi Kulesi'),'shanghai-tower':$t('Şanghay Kulesi'),'shanghai-wfc':$t('Şanghay Dünya Finans Merkezi'),'jin-mao':$t('Jin Mao Kulesi'),
  'n-seoul-tower':$t('N Seul Kulesi'),'lotte-world-tower':$t('Lotte World Kulesi'),'building-63':$t('63 Binası'),
  'cctv-headquarters':$t('CCTV Merkezi'),'citic-tower':$t('CITIC Kulesi'),'birds-nest':$t('Kuş Yuvası Stadyumu'),'grand-theatre':$t('Pekin Opera Binası'),
  'forbidden-city':$t('Yasak Şehir'),'meridian-gate':$t('Meridyen Kapısı'),tiananmen:$t('Tiananmen Kapısı'),'temple-of-heaven':$t('Gök Tapınağı'),
  gyeongbokgung:$t('Gyeongbokgung Sarayı'),'wat-arun':'Wat Arun','wat-phra-kaew':'Wat Phra Kaew','chakri-maha-prasat':$t('Bangkok Büyük Sarayı'),'maha-nakhon':'MahaNakhon',
  'tokyo-tower':$t('Tokyo Kulesi'),'tokyo-skytree':'Tokyo Skytree','zojo-ji':'Zōjō-ji',
  anitkabir:'Anıtkabir',atakule:'Atakule',kocatepe:$t('Kocatepe Camii'),
  'izmir-clock':$t('İzmir Saat Kulesi'),'konak-yali':$t('Yalı Camii'),'konak-pier':'Konak Pier',
  'izmir-hilton':$t('Eski Hilton'),'folkart':'Folkart Towers',
  'yivli-minare':'Yivli Minare','antalya-clock':$t('Antalya Saat Kulesi'),
  'hadrian-gate':$t('Hadrian Kapısı'),'hidirlik':$t('Hıdırlık Kulesi'),
  khufu:$t('Keops Piramidi'),khafre:$t('Kefren Piramidi'),menkaure:$t('Mikerinos Piramidi'),'red-pyramid':$t('Kızıl Piramit'),'bent-pyramid':$t('Eğik Piramit'),sphinx:$t('Büyük Sfenks'),'cairo-tower':$t('Kahire Kulesi'),'muhammad-ali':$t('Mehmed Ali Paşa Camii'),
  'hassan-ii':$t('II. Hasan Camii'),zaytuna:$t('Zeytune Camii'),'djamaa-el-djazair':$t('Cezayir Büyük Camii'),'maqam-echahid':$t('Şehitler Anıtı'),
  'necom-house':'NECOM House','national-theatre':$t('Nijerya Ulusal Tiyatrosu'),kicc:'KICC','hillbrow-tower':'Hillbrow Tower','ponte-city':'Ponte City',
  'cape-town-stadium':$t('Cape Town Stadyumu'),'clock-tower':$t('Cape Town Saat Kulesi'),yamoussoukro:$t('Barış Meryem Ana Bazilikası'),'renaissance-monument':$t('Afrika Rönesansı Anıtı'),
  'sydney-tower':$t('Sidney Kulesi'),'queen-victoria':$t('Kraliçe Victoria Çarşısı'),'st-marys-sydney':$t('Sidney Aziz Meryem Katedrali'),'crown-sydney':'Crown Sydney',
  'eureka-tower':$t('Eureka Kulesi'),'australia-108':'Australia 108','arts-centre-melbourne':$t('Melbourne Sanat Merkezi'),mcg:$t('Melbourne Kriket Sahası'),
  'flinders-street':$t('Flinders Street İstasyonu'),'royal-exhibition':$t('Kraliyet Sergi Binası'),'shrine-melbourne':$t('Anma Anıtı'),
  'sky-tower':$t('Auckland Gökyüzü Kulesi'),'auckland-museum':$t('Auckland Savaş Anıtı Müzesi'),'skyline-queenstown':$t('Queenstown Teleferik İstasyonu'),
  'taj-mahal':$t('Tac Mahal'),humayun:$t('Hümayun Türbesi'),'jama-masjid':$t('Delhi Cuma Camii'),'qutub-minar':$t('Kutub Minar'),'india-gate':$t('Hindistan Kapısı'),'lotus-temple':$t('Lotus Tapınağı'),'lahori-gate':$t('Kızıl Kale, Lahor Kapısı'),rashtrapati:'Rashtrapati Bhavan',
  'gateway-of-india':$t('Hindistan Geçidi'),csmt:$t('Chhatrapati Shivaji Garı'),'taj-palace':'Taj Mahal Palace',antilia:'Antilia',
  badshahi:$t('Badşahi Camii'),'minar-e-pakistan':$t('Pakistan Minaresi'),'mazar-e-quaid':$t('Cinnah’ın Türbesi'),'faisal-mosque':$t('Faysal Camii'),'harmandir-sahib':$t('Altın Tapınak'),
  charminar:$t('Çarminar'),'victoria-memorial':$t('Victoria Anıtı'),'jatiya-sangsad':$t('Bangladeş Ulusal Meclisi'),'lotus-tower':$t('Lotus Kulesi'),boudhanath:$t('Boudhanath Stupası'),
  'sydney-harbour':$t('Sidney Liman Köprüsü')
};
const places=[
  // An incomplete site must not turn into a literal “undefined” label
  // on the canvas. All published sites have names checked by the chart test.
  ...landmarkSites.flatMap(({id,lat,lon})=>{
    const t=names[id];
    return typeof t==='string' && t.trim() ? [{t,lat,lon,k:'lm'}] : [];
  }),
  {t:'Paris',lon:2.3522,lat:48.8566,k:'city'},{t:'Seine',lon:2.309,lat:48.864,k:'water'},
  {t:'Manhattan',lon:-73.986,lat:40.749,k:'city'},{t:'Hudson',lon:-74.0195,lat:40.742,k:'water'},
];
function labelsAt(lon,lat){
  return places.filter(l=>Math.abs(l.lon-lon)<.8 && Math.abs(l.lat-lat)<.6).map(l=>({...l,
    min:l.k==='lm'?.008:0,x:(l.lon-lon)*111320*Math.cos(lat*Math.PI/180),z:(lat-l.lat)*111132
  }));
}

// Lateral basis in route metres. The grid can be rotated by more than
// 90 degrees at the far end of a leg. Keep the previous chart pinned to
// its old centre while the next one arrives.
export function movingChart(utm,span=56000) {
  let current,revision;
  const pages=span>150000?null:rollingPages();
  const at=({x,z}) => {
    // Restoring the free-flight frame can change location and axes at
    // identical simulator coordinates. Check it before the distance threshold.
    if (current && revision===utm.revision &&
        Math.hypot(x-current.x,z-current.z) < (span>150000?50000:9000)) return current;
    revision=utm.revision;
    const {lon,lat}=utm.inv(x,-z);
    const mx=111320*Math.max(.08,Math.cos(lat*Math.PI/180));
    const [e,n]=utm.fwd(lon+100/mx,lat);
    const [u,v]=utm.fwd(lon,lat-100/111132);
    const axes=[(e-x)/100,(-n-z)/100,(u-x)/100,(-v-z)/100,x,z];
    // A route can turn considerably between the flight's position and
    // the panned city. Project remote labels from their actual coordinates
    // once per wide sheet, not through the departure sheet's axes.
    const labels=labelsAt(lon,lat);
    if(span>150000)for(const l of labels) {
      const [e,n]=utm.fwd(l.lon,l.lat);
      l.routeX=e;l.routeZ=-n;
    }
    // At the exact transport point the terrain is unchanged. Keep the
    // raster (and its pending decoder), but refresh its local metric basis.
    if (current && current.x===x && current.z===z &&
        Math.abs(lon-current.geo.lon)<1e-8 && Math.abs(lat-current.geo.lat)<1e-8) {
      current.axes=axes;
      current.labels=labels;
      return current;
    }
    current?.cancel?.();
    current=Object.assign(sheet(lon,lat,span,pages),{x,z,axes,geo:{lon,lat},labels});
    return current;
  };
  at.dispose=()=>{current?.cancel?.();pages?.dispose();current=null;};
  return at;
}

// A completed or pending sheet can be shared. If every page failed,
// leave the next explicit request (e.g. reopening J) free to try again.
// The HUD owns its rolling pages. Only a remote pan has its own signal.
function sheet(lon,lat,span,pages){
  let ready,loading,partial,failed=false;
  function load(){
    if(ready)return ready;
    const job=loading=pages || new AbortController();
    return ready=draw(lon,lat,span,pages,job.signal,partial).catch(()=>partial||null).then(image=>{
      if(loading!==job)return null;
      loading=null;
      if(!image){
        failed=true;
        ready=null;
      }else{
        // The HUD keys off this function. Refresh after a recovery,
        // never on failure (which would retry on every animation frame).
        if(pages && (failed||partial))result.image=()=>load();
        failed=false;
        partial=image.unread?.size?image:null;
      }
      return image;
    });
  }
  const result={image:load,get imagePending(){return !!loading;},reopen(){
    if(loading || !partial)return null;
    ready=null;
    return partial;
  }};
  // A native edge is queried on every HUD update. Attempt its warm-up
  // once per sheet. A visible HUD or J can still request image() directly.
  if(pages)result.preload=()=>{if(!ready&&!failed)result.image();};
  if(!pages)result.cancel=()=>{
    if(!loading)return !!result.reopen() || (failed && !ready);
    loading.abort();
    ready=loading=null;
    return true;
  };
  return result;
}

// The 56 km HUD sheet advances every 9 km. Reuse its completed masked
// photographs, never the placement, tint or interpolation of the old sheet.
// Only this flight owns these canvases. Each page is 1 MiB at most.
function rollingPages() {
  const images=new Map(), controller=new AbortController();
  const signal=controller.signal;
  function drop(key) {
    const image=images.get(key);
    images.delete(key);
    image.width=image.height=0;
  }
  return {
    signal,
    get(name){
      const image=images.get(name);
      if(image){images.delete(name);images.set(name,image);}
      return image;
    },
    keep(name,image){
      if(signal.aborted || image.width!==512 || image.height!==512 || images.has(name)){
        image.width=image.height=0;
        return;
      }
      if(images.size>=16)drop(images.keys().next().value);
      images.set(name,image);
    },
    dispose(){
      controller.abort();
      for(const name of images.keys())drop(name);
    }
  };
}

async function draw(lon, lat, span = 30000, pages, signal=pages?.signal, previous) {
  const regional = span>150000;
  const width = regional?1024:768, height = width;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const drawPage=regional && globalThis.irtifaAtlas?.drawChartPage;
  const gaps=drawPage ? [] : null;
  const cpu=!regional || !chartWorkerReady();
  const ctx = canvas.getContext('2d', {alpha: !!drawPage,willReadFrequently:cpu});
  ctx.fillStyle = '#193650';
  if(!drawPage)ctx.fillRect(0, 0, width, height);
  const painted=[],unread=new Set(),missing=[];
  const mx = 111320 * Math.max(.08, Math.cos(lat*Math.PI/180)), my = 111132;
  const px = width * mx / span, py = height * my / span;
  const u = lon + 180, v = 90 - lat;
  async function layer(n) {
    const jobs = [];
    for (let j = Math.max(0, Math.floor((v-span/(2*my))*n)); j <= Math.min(180*n-1, Math.floor((v+span/(2*my))*n)); j++)
      for (let i = Math.floor((u-span/(2*mx))*n); i <= Math.floor((u+span/(2*mx))*n); i++) {
        const x = (i+360*n)%(360*n), key = n+'/'+x+'/'+j+'.webp';
        if(previous && !previous.unread.has(key))continue;
        const native = n>=1 && globalThis.irtifaHasAsset?.('s2/'+key);
        const name = (native?'s2/':'v1/')+key;
        if(n<1 && (j<0 || j>=36)) continue;
        if (n > 1 && !native && !globalThis.irtifaHasAsset(name)) {
          if(globalThis.irtifaWorldLive)missing.push({name,
            l:Math.round(width/2+(i/n-u)*px),t:Math.round(height/2+(j/n-v)*py),
            r:Math.round(width/2+((i+1)/n-u)*px),b:Math.round(height/2+((j+1)/n-v)*py)});
          continue;
        }
        unread.add(key);
        jobs.push(async () => {
          if(signal?.aborted)return;
          const left = Math.round(width/2 + (i/n-u)*px);
          const top = Math.round(height/2 + (j/n-v)*py);
          const right = Math.round(width/2 + ((i+1)/n-u)*px);
          const bottom = Math.round(height/2 + ((j+1)/n-v)*py);
          function done(){
            unread.delete(key);
            painted.push({n,left,top,right,bottom});
          }
          const tileAt=n<1 ? {x:Math.round(x*5),y:j*5,n:1,wholePage:true} : {x,y:j,n};
          if(drawPage){
            if(await drawPage(ctx,tileAt,[left,top,right-left,bottom-top],signal)){
              done();
              return;
            }
            if(signal?.aborted)return;
            gaps.push([left,top,right,bottom]);
          }
          const cached=pages?.get(name);
          if(cached){
            ctx.fillRect(left,top,right-left,bottom-top);
            ctx.drawImage(cached,left,top,right-left,bottom-top);
            done();
            return;
          }
          let bytes;
          if(n===1||n===4)try{bytes=await globalThis.irtifaSurface(name,signal);}catch{/* atlas below */}
          if(signal?.aborted)return;
          const tile = bytes ? await createImageBitmap(new Blob([bytes])) : await globalThis.irtifaAtlas(tileAt,signal);
          if (!tile) return;
          try {
            const source=bytes ? await chartWater(tile,name,signal,cpu) : tile;
            if((native && bytes)||source!==tile)ctx.fillRect(left,top,right-left,bottom-top);
            ctx.drawImage(source, left, top, right-left, bottom-top);
            if(source!==tile)pages?.keep(name,source);
            done();
          } finally { tile.close(); }
        });
      }
    // A high-latitude crop can span dozens of pages. Bound the number
    // of decoded photographs and masks waiting for the coastline pass.
    const paint=async job=>{
      try { await job(); } catch { /* retain the chart underneath */ }
    };
    // Both atlas caches hold four pages. Keep a colour/mask pair alive
    // until the slower half is painted before loading the next batch.
    if(drawPage){
      for(let i=0;i<jobs.length;i+=4)await Promise.all(jobs.slice(i,i+4).map(paint));
    }else{
      const pending=jobs.values();
      await Promise.all(Array.from({length:Math.min(4,jobs.length)},async()=>{
        for(const job of pending)await paint(job);
      }));
    }
  }
  if(regional)await layer(.2);
  else {await layer(1);await layer(4);}
  if(signal?.aborted)return null;
  if(!painted.length)throw new Error('Empty local chart');
  const img=await chartInk(canvas,gaps,signal,chartTile,regional);
  if(!img || signal?.aborted)return null;
  const result=previous||{img,legend:{labels:labelsAt(lon,lat).map(l=>({...l,menu:l.k==="city"}))},
    meta:{width,height,minX:-span/2,minZ:-span/2,maxX:span/2,maxZ:span/2,opaque:true}};
  if(unread.size || previous){
    // Grading fills missing areas with the sea colour. Copy only successful
    // rectangles into a transparent sheet so J keeps its backing underneath.
    // On repair, put coarse pages *behind* already loaded district detail.
    if(!previous){
      if(regional){
        result.img=document.createElement('canvas');
        result.img.width=width; result.img.height=height;
      }else result.img=paper(width,height);
    }
    const g=result.img.getContext('2d');
    for(const {n,left,top,right,bottom} of painted){
      g.globalCompositeOperation=n>1?'source-over':'destination-over';
      const w=right-left,h=bottom-top;
      g.drawImage(img,left,top,w,h,left,top,w,h);
    }
    g.globalCompositeOperation='source-over';
    result.unread=unread;
    result.meta.opaque=!unread.size;
  }
  if(missing.length)chartDetails(result,missing,span);
  return result;
}

// The compact flight HUD never initiates downloads. Only refine areas of
// an open J chart that the user can actually see. Keep the atlas beneath
// failures and cancel queued work on close or when the sheet changes.
export function chartDetails(result,missing,span) {
  let control, wanted=[], refresh;
  const active=new Set();
  const {width,height}=result.meta;
  result.cancel=()=>{
    const interrupted=active.size>0;
    control?.abort();control=null;wanted=[];active.clear();
    return interrupted;
  };
  async function run(tile,signal){
    active.add(tile);
    try{
      const bytes=await globalThis.irtifaSurface(tile.name,signal);
      if(!bytes || signal.aborted)return;
      const bitmap=await createImageBitmap(new Blob([bytes]));
      try{
        if(signal.aborted)return;
        const patch=paper(tile.r-tile.l,tile.b-tile.t);
        const source=await chartWater(bitmap,tile.name,signal,true);
        if(signal.aborted)return;
        const g=patch.getContext('2d');
        g.fillStyle='#193650';g.fillRect(0,0,patch.width,patch.height);
        g.drawImage(source,0,0,patch.width,patch.height);
        const ink=await chartInk(patch,null,signal,chartTile,false);
        if(!ink || signal.aborted)return;
        result.img.getContext('2d').drawImage(ink,tile.l,tile.t);
        tile.done=true;
        refresh();
      }finally{bitmap.close();}
    }catch{/* A missing network tile leaves its atlas fallback intact. */}
    finally{
      // An aborted request can settle after J reopens on this tile.
      // Only the current controller owns the new pair of request slots.
      if(control?.signal===signal){
        active.delete(tile);
        tile.retry=performance.now()+30000;
        pump();
      }
    }
  }
  function pump(){
    while(control && active.size<2 && wanted.length) {
      const tile=wanted.shift();
      if(!active.has(tile)&&!tile.done&&!(tile.retry>performance.now()))run(tile,control.signal);
    }
  }
  result.refine=(x0,z0,x1,z1,changed)=>{
    if(!globalThis.irtifaWorldLive)return;
    control??=new AbortController();
    refresh=changed;
    const left=width*(.5+x0/span),right=width*(.5+x1/span);
    const top=height*(.5+z0/span),bottom=height*(.5+z1/span);
    const score=q=>(q.l+q.r-left-right)**2+(q.t+q.b-top-bottom)**2;
    wanted=missing.filter(q=>!q.done && !(q.retry>performance.now()) &&
      q.r>left && q.l<right && q.b>top && q.t<bottom).sort((a,b)=>score(a)-score(b));
    pump();
  };
}

// A route can be thousands of kilometres longer than either airport chart.
// Sample the existing equirectangular world once in the route's own frame.
// Interpolate small blocks across the date line instead of drawing a seam.
export function routeChart({utm,region:{local:r},arrival}){
  let ready;
  return ()=>ready ||= background().catch(()=>{ready=null;return null;});
  async function background(){
    if(!globalThis.irtifaEarth || !arrival)return null;
    const planet=await chartEarth(globalThis.irtifaEarth);
    const pad=.84*Math.max(r.maxX-r.minX,r.maxZ-r.minZ);
    const minX=r.minX-pad,maxX=r.maxX+pad,minZ=r.minZ-pad,maxZ=r.maxZ+pad;
    const img=document.createElement('canvas');
    const limit=arrival?1024:288;
    const scale=limit/Math.max(maxX-minX,maxZ-minZ);
    const width=img.width=Math.ceil((maxX-minX)*scale),height=img.height=Math.ceil((maxZ-minZ)*scale);
    // Detail pages are merged into a fresh copy of this overview on each
    // zoom or pan. Keep its readbacks on the CPU, without changing either
    // the actual flight canvas or the wide, single-pass ocean chart.
    const refine=Math.max(maxX-minX,maxZ-minZ)<3400000;
    const ctx=img.getContext('2d',refine?{willReadFrequently:true}:undefined);
    const out=ctx.createImageData(width,height);
    const meta={minX,maxX,minZ,maxZ,width,height};
    const blocks=routeBlocks(utm,meta);
    await paintRoute(blocks,planet,{data:out.data,width,height});
    ctx.putImageData(out,0,0);
    const result={img,meta};
    if(refine)routeDetail(result,blocks);
    return result;
  }
}
