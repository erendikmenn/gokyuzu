// Each site is a single untextured, vertex-coloured mesh. Bake the scene's
// sun once per LOD, without an additional shader or per-building lights.
import * as T from 'three';
import { landmarkSites } from './game-landmark-sites.js';
import { lowSun } from './landmark-light.js';
import { empireState, chrysler } from './landmark-midtown.js';
import { usBankTower, wilshireGrand, cryptoArena } from './landmark-los-angeles.js';
import { notreDame } from './landmark-notre-dame.js';
import { louvrePyramid } from './landmark-louvre.js';
import { montparnasse } from './landmark-montparnasse.js';
import { buckingham } from './landmark-buckingham.js';
import { towerBridge } from './landmark-tower-bridge.js';
import { westminster } from './landmark-westminster.js';
import { westminsterAbbey } from './landmark-westminster-abbey.js';
import { whiteTower } from './landmark-white-tower.js';
import { invalides } from './landmark-invalides.js';
import { sacreCoeur } from './landmark-sacre-coeur.js';
import { sagradaFamilia } from './landmark-sagrada-familia.js';
import { comoCathedral } from './landmark-como.js';
import { faraglioni } from './landmark-faraglioni.js';
import { palacioReal } from './landmark-palacio-real.js';
import { erechtheion, hephaisteion, parthenon, propylaia } from './landmark-acropolis.js';
import { catedralDaSe } from './landmark-se.js';
import { copan, masp } from './landmark-paulista.js';
import { altinoArantes, edificioItalia, martinelli } from './landmark-paulistano.js';
import { londonEye } from './landmark-london-eye.js';
import { gherkin, theShard } from './landmark-london-towers.js';
import { stPauls } from './landmark-st-pauls.js';
import { colosseum } from './landmark-colosseum.js';
import { stPeters, stPetersSquare } from './landmark-st-peters.js';
import { pantheon } from './landmark-pantheon.js';
import { berlinerDom, brandenburg, reichstag, televisionTower, victoryColumn } from './landmark-berlin.js';
import { amsterdamCentraal, rijksmuseum, royalPalace, westerkerk } from './landmark-amsterdam.js';
import { atomium, brusselsTownHall, cinquantenaire, justicePalace, koekelberg } from './landmark-brussels.js';
import { charlesBridge, oldTownHall, stVitus, tynChurch, zizkovTower } from './landmark-prague.js';
import { karlskirche, riesenrad, schonbrunn, stephansdom, viennaCityHall } from './landmark-vienna.js';
import { budaCastle, chainBridge, hungarianParliament, matthiasChurch, stephenBasilica } from './landmark-budapest.js';
import { nationalStadium, palaceOfCulture, warsawRoyalCastle } from './landmark-warsaw.js';
import { christiansborg, marbleChurch, ourSaviour, rosenborg } from './landmark-copenhagen.js';
import { riddarholmenChurch, stockholmCityHall, stockholmGlobe, stockholmPalace } from './landmark-stockholm.js';
import { crownSydney, queenVictoria, stMarys, sydneyTower } from './landmark-sydney.js';
import { bolshoi, christSaviour, moscowUniversity, ostankino, saintBasil } from './landmark-moscow.js';
import { kremlinCathedrals, kremlinWall } from './landmark-kremlin.js';
import { belemTower, comercio, cristoRei, jeronimos, lisbonCathedral, santaJusta } from './landmark-lisbon.js';
import { abrilBridge } from './landmark-abril-bridge.js';
import { bombonera, casaRosada, congresoArgentina, kavanagh, obelisco, palacioBarolo, puenteDeLaMujer, teatroColon } from './landmark-buenos-aires.js';
import { angelIndependencia, azteca, basilicaGuadalupe, basilicaVieja, bellasArtes, cathedralMexico, chapultepec, monumentoRevolucion, palacioNacional, soumaya, torreLatino } from './landmark-mexico-city.js';
import { ponteEstaiada, theatroMunicipalSaoPaulo } from './landmark-pinheiros.js';
import { arcosDaLapa, candelaria, catedralRio, copacabanaPalace, cristoRedentor, macNiteroi, maracana, museuDoAmanha, paoDeAcucar, theatroMunicipalRio } from './landmark-rio.js';
import { carltonCannes, chateauIf, laMajor, negresco, notreDameGarde, velodrome } from './landmark-riviera.js';
import { burjKhalifa } from './landmark-burj-khalifa.js';
import { burjAlArab } from './landmark-burj-al-arab.js';
import { makkahClock } from './landmark-makkah-clock.js';
import { exhibitionBuilding, flindersStreet, shrineOfRemembrance } from './landmark-melbourne-halls.js';
import { artsCentre, australia108, cricketGround, eureka } from './landmark-melbourne.js';
import { masjidAnNabawi } from './landmark-masjid-an-nabawi.js';
import { sheikhZayed } from './landmark-sheikh-zayed.js';
import { kingdomCentre, alFaisaliah } from './landmark-riyadh-towers.js';
import { icc, bankOfChina, ifcTwo, centralPlaza, hsbc } from './landmark-hongkong.js';
import { tokyoGovernment, cocoonTower } from './landmark-tokyo-towers.js';
import { sensoji } from './landmark-sensoji.js';
import { tokyoStation } from './landmark-tokyo-station.js';
import { marinaBaySands, artScience, supertreeGrove, cooledConservatories, esplanade, singaporeFlyer } from './landmark-singapore.js';
import { emiratesTower, dohaTower, tornadoTower } from './landmark-gulf-towers.js';
import { masjidAlHaram } from './landmark-masjid-al-haram.js';
import { dubaiFrame } from './landmark-dubai-frame.js';
import { orientalPearl, shanghaiTower, shanghaiWfc, jinMao } from './landmark-shanghai.js';
import { nSeoulTower, lotteWorldTower, building63 } from './landmark-seoul.js';
import { cctvHeadquarters, citicTower, birdsNest, grandTheatre } from './landmark-beijing.js';
import { forbiddenCity, meridianGate, tiananmen, templeOfHeaven } from './landmark-beijing-palaces.js';
import { gyeongbokgung } from './landmark-gyeongbokgung.js';
import { watArun, watPhraKaew, chakriMahaPrasat, mahaNakhon } from './landmark-bangkok.js';
import { tokyoTower } from './landmark-tokyo-tower.js';
import { tokyoSkytree } from './landmark-tokyo-skytree.js';
import { zojoji } from './landmark-zojoji.js';
import { anitkabir } from './landmark-anitkabir.js';
import { atakule } from './landmark-atakule.js';
import { izmirClock } from './landmark-izmir-clock.js';
import { konakYali } from './landmark-konak-yali.js';
import { konakPier } from './landmark-konak-pier.js';
import { izmirHilton } from './landmark-izmir-hilton.js';
import { folkart } from './landmark-folkart.js';
import { yivliMinare } from './landmark-yivli.js';
import { antalyaClock } from './landmark-antalya-clock.js';
import { hadrianGate } from './landmark-hadrian.js';
import { hidirlik } from './landmark-hidirlik.js';
import { kocatepe } from './landmark-kocatepe.js';
import { aucklandMuseum, skylineQueenstown, skyTower } from './landmark-new-zealand.js';
import { flatiron, hudsonYards, rockefeller, unitedNations } from './landmark-new-york.js';
import { fontainebleau, freedomTower } from './landmark-miami.js';
import { capitolRecords, griffithObservatory, hollywoodSign, losAngelesCityHall } from './landmark-hollywood.js';
import { gatewayArch, hancock, marinaCity, spaceNeedle, willis } from './landmark-chicago.js';
import { cnTower, rogersCentre, torontoCityHall } from './landmark-toronto.js';
import { cairoTower, muhammadAli, sphinx } from './landmark-cairo.js';
import { djamaa, hassanII, maqam, zaytuna } from './landmark-maghreb.js';
import { capeTownStadium, clockTower, hillbrow, kicc, nationalTheatre, necom, ponte, renaissance, yamoussoukro } from './landmark-africa.js';
import { humayun, jamaMasjid, tajMahal } from './landmark-mughal.js';
import { indiaGate, lahoriGate, lotusTemple, qutubMinar, rashtrapati } from './landmark-delhi.js';
import { antilia, csmt, gatewayOfIndia, tajPalace } from './landmark-mumbai.js';
import { badshahi, boudhanath, charminar, faisalMosque, harmandir, jatiyaSangsad, lotusTower, mazarQuaid, minarPakistan, victoriaMemorial } from './landmark-south-asia.js';
import { usCapitol, washingtonMonument } from './landmark-washington.js';

const TAU = 2 * Math.PI, sides = [-1, 1];
const amber = 0xffcd72, red = 0xff3721, ice = 0xa1d5ff;
const limestone = 0xe8d6b8, shadow = 0x4b4540, lead = 0x91a0ad, brass = 0xc5974f;

// Local north = -z. Bake the geographic bearing into vertices and rotate the
// finished mesh only by grid convergence. Two-sided faces also cover open skirts.
// The relief can stand above the surveyed ground. sink lowers the finished
// model by that error, so that its rooftops keep their true elevation. A
// negative value raises it.
// skirt lengthens the foundations, everything drawn at -4 m or lower, down
// to that depth where the relief falls away from the centre of the site.
function masonry(bearing, night, detail, limit, light, sink=0, skirt=0) {
  // At most three distinct vertices per triangle. Preallocate for just
  // one build, then copy only the used prefixes into the mesh. Retain full
  // precision until the terrain bindings and positions have been baked.
  const vertices=new Float64Array(limit*9);
  // A low sun leaves a few hundredths of the light. Eight linear bits would
  // show that as coloured steps, so these colours take sixteen.
  const fade=lowSun(light?.y,light?.cloud),dim=fade.sun[2]<1;
  const colours=new (dim?Uint16Array:Uint8Array)(limit*9),top=dim?65535:255;
  const indices=new Uint16Array(limit*3),palette=new Map();
  let cursor=0,indexCount=0;
  const footings=[];
  const cs = Math.cos(bearing), sn = Math.sin(bearing);
  // Inverse bearing, from geographic north into the architect's drawing.
  // The regular studio illumination remains available for model inspection.
  const sx=light ? cs*light.x+sn*light.z : 0;
  const sz=light ? cs*light.z-sn*light.x : 0;
  const sy=light?.y ?? 0;
  const cloud=light?.cloud ?? 0;
  const colour = code => {
    if (!palette.has(code)) palette.set(code, new T.Color(code));
    return palette.get(code);
  };
  // Optional local wash on masonry. Sample it only while baking the night
  // colours. It shares the normal shading and never brightens a lit window.
  let wash, strength;
  function floodlight(tint,falloff) {
    if(night<=.5)return;
    wash=colour(tint);
    strength=falloff;
  }
  function face(code, a, b, c, d) {
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
    const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    const x = uy*vz-uz*vy, y = uz*vx-ux*vz, z = ux*vy-uy*vx;
    const length=Math.hypot(x,y,z) || 1;
    const sun=light ? (sx*x+sy*y+sz*z)/length :
      ((cs*x-sn*z)*-.47 + y*.78 + (sn*x+cs*z)*.4)/length;
    // A negative colour encodes a self-lit pane or lamp (see glow).
    const lit = code < 0 || code === amber || code === red || code === ice;
    // The lamps of the city come on from sunset. The sky is dark by then, so
    // dusk has the unlit masonry of the night.
    const k = lit ? 1 : (.66 + .34 * sun) * (night ? .12 : 1);
    const col=colour(code<0?~code:code),start=cursor/3;
    // Linear albedo, before the shared atmosphere and tone mapper. The sky
    // lights a horizontal terrace more than a vertical wall. The sun adds
    // a warmer, one-sided term, suppressed under an overcast sky. Both
    // follow the low sun down.
    let redGain=k,greenGain=k,blueGain=k;
    if(light && !lit) {
      const sky=.132+.094*y/length+.067*cloud;
      const direct=(1-.88*cloud)*Math.max(0,sun)*(.58+.17*sy);
      const up=Math.max(0,y/length),fill=v=>v+(fade.roof-v)*up;
      redGain=Math.min(1,sky*.85*fill(fade.sky[0])+direct*1.09*fade.sun[0]);
      greenGain=Math.min(1,sky*.97*fill(fade.sky[1])+direct*fade.sun[1]);
      blueGain=Math.min(1,sky*1.19*fill(fade.sky[2])+direct*.86*fade.sun[2]);
    }
    const count=d?4:3;
    for(let j=0;j<count;j++) {
      const p=j===0?a:j===1?b:j===2?c:d;
      const px=p[0],py=p[1],pz=p[2];
      vertices[cursor]=cs*px-sn*pz;
      vertices[cursor+1]=(py<=-4 ? Math.min(py,-skirt) : py)-sink;
      vertices[cursor+2]=sn*px+cs*pz;
      const light=wash&&!lit ? strength(code,px,py,pz)*(.79+.21*sun) : 0;
      if(light>0) {
        colours[cursor]=Math.round(255*col.r*Math.min(1,k+wash.r*light));
        colours[cursor+1]=Math.round(255*col.g*Math.min(1,k+wash.g*light));
        colours[cursor+2]=Math.round(255*col.b*Math.min(1,k+wash.b*light));
      } else {
        colours[cursor]=Math.round(top*redGain*col.r);
        colours[cursor+1]=Math.round(top*greenGain*col.g);
        colours[cursor+2]=Math.round(top*blueGain*col.b);
      }
      cursor+=3;
    }
    indices[indexCount++]=start;
    indices[indexCount++]=start+1;
    indices[indexCount++]=start+2;
    if(d) {
      indices[indexCount++]=start;
      indices[indexCount++]=start+2;
      indices[indexCount++]=start+3;
    }
  }
  function skin(a,b,code,cap=true) {
    for (let i=0; i<a.length; i++) {
      const j=(i+1)%a.length;
      face(code,a[i],a[j],b[j],b[i]);
    }
    if (cap) for (let j=2;j<b.length;j++) face(code,b[0],b[j-1],b[j]);
  }
  const rect = (x,y,z,w,d) => [[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2]];
  function box(x,y,z,w,h,d,col,topW=w,topD=d) {
    skin(rect(x,y,z,w,d),rect(x,y+h,z,topW,topD),col);
  }
  function ring(x,y,z,r,n) {
    return Array.from({length:n},(_,i)=>[x+r*Math.sin(i*TAU/n),y,z+r*Math.cos(i*TAU/n)]);
  }
  function tower(x,y,z,r,h,top,col,n=12) {
    skin(ring(x,y,z,r,n),ring(x,y+h,z,top,n),col);
  }
  function dome(x,y,z,r,h) {
    const n=r<4 ? 8 : r<10 ? 12 : 24, rows=r<4 ? 3 : 5;
    let prev=ring(x,y,z,r,n);
    for (let j=1;j<=rows;j++) {
      const a=j*Math.PI/(2*rows), next=ring(x,y+h*Math.sin(a),z,r*Math.cos(a),n);
      skin(prev,next,lead,false);
      if(r>16) for(let i=0;i<n;i++) beam(prev[i],next[i],.14,0x617283);
      prev=next;
    }
    if (r>=5) tower(x,y+h-.1,z,.31,1.4,.12,brass,6);
  }
  // Flat arched reveals are tangent to the curved stone rather than projecting
  // box-shaped windows. The same profile forms the larger courtyard arcade.
  function arch(x,y,z,angle,w,h,col,trim) {
    const u=Math.cos(angle), v=Math.sin(angle);
    const pos=(dx,dy)=>[x+u*dx,y+dy,z-v*dx];
    const r=w/2, head=h-r, arc=(i,a)=>pos(a*Math.cos(i*Math.PI/6),head+a*Math.sin(i*Math.PI/6));
    face(col,pos(-r,0),pos(r,0),pos(r,head),pos(-r,head));
    for(let j=0;j<6;j++) {
      face(col,pos(0,head),arc(j,r),arc(j+1,r));
      if(trim) face(trim,arc(j,r),arc(j,r*1.2),arc(j+1,r*1.2),arc(j+1,r));
    }
  }
  function beam(a,b,r,col) {
    const u = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a)).normalize();
    const v = new T.Vector3().crossVectors(u,Math.abs(u.y)>.95 ? new T.Vector3(1,0,0) : new T.Vector3(0,1,0)).normalize();
    const w = new T.Vector3().crossVectors(u,v);
    // A triangular cross section keeps the fine truss members visible at any angle.
    const corners = r<=1.1 ? [[0,1.37],[-1.19,-.685],[1.19,-.685]] : [[-1,-1],[1,-1],[1,1],[-1,1]];
    const section = p => corners.map(([s,t]) => [
      p[0]+r*(s*v.x+t*w.x),p[1]+r*(s*v.y+t*w.y),p[2]+r*(s*v.z+t*w.z)]);
    skin(section(a),section(b),col,false);
  }
  // Some plazas span several DEM samples. An outbuilding moves as one
  // rigid range.
  // For an entrance against a fixed wall the threshold follows the square.
  // Fade just its jambs back to the measured elevation at the first gallery.
  function footing(draw,x,z,threshold,gallery) {
    const first=cursor;
    draw();
    const range={x:cs*x-sn*z,z:sn*x+cs*z,first,end:cursor};
    if(gallery!==undefined) {
      const span=gallery-threshold;
      range.maxRise=span*.4;
      range.weights=new Float32Array((cursor-first)/3);
      for(let i=first+1,k=0;i<cursor;i+=3,k++)
        range.weights[k]=T.MathUtils.clamp((gallery-vertices[i])/span,0,1);
    }
    footings.push(range);
  }
  // What stands on a building of the city has its level: that of the ground
  // at the building's centre, raised where the ground along the walls
  // lies more than -clear metres above that level. See fitToGrade.
  function seat(draw,x,z,walls,clear) {
    footing(draw,x,z);
    Object.assign(footings.at(-1),{clear,walls:walls.map(([u,v])=>[cs*u-sn*v,sn*u+cs*v])});
  }
  function drape(draw,corners,maxRise) {
    const first=cursor;
    draw();
    if(corners) {
      // A square roof has four planar sectors meeting at its fixed apex.
      // In each sector only the two adjacent corners have positive weights.
      for(const [u,v] of corners) {
        const x=cs*u-sn*v,z=sn*u+cs*v,d=u*u+v*v;
        footings.push({x,z,first,end:cursor,dx:x/d,dz:z/d,maxRise});
      }
      return;
    }
    // Paving has independent corners. Sample each shared position just
    // once, including both ends of a vertical retaining wall.
    const points=new Map();
    for(let i=first;i<cursor;i+=3) {
      const x=Math.fround(vertices[i]),z=Math.fround(vertices[i+2]),key=x+','+z;
      if(!points.has(key))points.set(key,{x,z,indices:[]});
      points.get(key).indices.push(i+1);
    }
    for(const p of points.values())footings.push(p);
  }
  function finish() {
    if(indexCount>indices.length)throw new RangeError('Landmark exceeds '+limit+' triangles');
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices.subarray(0,cursor),3));
    geometry.setAttribute('color',new T.BufferAttribute(colours.slice(0,cursor),3,true));
    geometry.setIndex(new T.Uint16BufferAttribute(indices.subarray(0,indexCount),1));
    if(footings.length)geometry.userData.footings=footings;
    geometry.computeBoundingSphere();
    return geometry;
  }
  return { face, skin, rect, box, tower, dome, arch, beam, footing, seat, drape, floodlight, finish, detail, night: night > .5 };
}

function worldTrade({box,beam,face,tower,rect,night}) {
  const steel=0xc5d9e7;
  box(0,-12,0,62,73,62,0x59819a);
  for(const side of sides) for(let j=-14;j<=14;j++) {
    box(side*31,1,j*2.1,.8,59,.47,steel);
    box(j*2.1,1,side*31,.47,59,.8,steel);
  }
  const a=rect(0,61,0,62,62), b=[[0,417,32],[32,417,0],[0,417,-32],[-32,417,0]];
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    face(0x70b3dc,a[i],a[j],b[i]);
    face(0x4984a2,b[i],a[j],b[j]);
    beam(a[i],b[i],.65,steel);
    beam(a[j],b[i],.65,steel);
    // Horizontal mullions and mechanical floors on the eight triangular facets.
    for(let k=1;k<81;k++) {
      const t=k/81, lerp=(p,q)=>p.map((v,n)=>v+(q[n]-v)*t);
      const l=lerp(a[i],b[i]), m=lerp(a[j],b[i]), r=lerp(a[j],b[j]);
      const colour=night && (k*3+i)%7<2 ? amber : k>75 ? 0x28455a : 0x426782;
      beam(l,m,k>75?1.35:.38,colour);
      beam(m,r,k>75?1.35:.38,colour);
    }
  }
  face(steel,...b);
  tower(0,417,0,14,9,14,0x3d5865,24);
  for(let i=0;i<24;i++) {
    const at=(j,y,r)=>[r*Math.sin(j*TAU/24),y,r*Math.cos(j*TAU/24)];
    beam(at(i,417,16),at(i,438,16),.49,steel);
    for(const y of [426,431,436]) beam(at(i,y,16),at(i+1,y,16),.62,steel);
    if(i%3===0) beam(at(i,421,20),[0,470,0],.29,steel);
  }
  tower(0,426,0,3,78,1.9,steel);
  tower(0,504,0,1.85,36,.6,ice);
  for (let y=437;y<509;y+=12) tower(0,y,0,2.7,2,2.7,shadow);
  tower(0,540,0,1.1,1.3,1.1,red);
}

function liberty({box,beam,tower,night,face,skin}) {
  const stone=0xb99f81, patina=0x81c5b0, fold=0x559684;
  // Eleven-point Fort Wood perimeter, with the pedestal rising from the centre.
  const star=(i,h)=>{
    const r=(i%2?23:31)+(h<0?2:0);
    return [r*Math.sin(i*TAU/22),h,r*Math.cos(i*TAU/22)];
  };
  for(let i=0;i<22;i++) {
    face(0x998e7e,star(i,-8),star(i+1,-8),star(i+1,6),star(i,6));
    face(0xaba18d,[0,6,0],star(i,6),star(i+1,6));
  }
  box(0,6,0,36,2,36,0x8d826e,34,34);
  box(0,7,0,33,10,33,stone,25,25);
  box(0,17,0,25,22,25,limestone,19,19);
  for(let i=-2;i<=2;i++) for(const s of sides) {
    box(i*3.7,25,s*10.5,2,9,1.8,shadow);
    box(s*10.5,25,i*3.7,1.8,9,2,shadow);
  }
  for (const y of [17,37,41]) box(0,y,0,24,2,24,stone);
  for(const side of sides) for(let k=-3;k<=3;k++) {
    box(k*2.8,38,side*9.4,1.2,4,1.8,limestone);
    box(side*9.4,38,k*2.8,1.8,4,1.2,limestone);
  }
  box(0,43,0,19,3,19,stone,16,16);
  box(0,46,0,16,2,16,shadow);
  // Wind-folded robe. Twist the fluted sections towards the weight-bearing
  // leg and give the waist, shoulder and hem distinct elliptical profiles.
  let prev;
  for(const [x,y,z,w,d,turn] of [[0,48,0,6.9,5.4,0],[-.7,51,0,6.4,5.1,.08],
    [-.9,59,.2,5.2,4,.21],[-.5,64,.2,4.5,3.5,.44],[0,67,0,4.1,3.5,.5],
    [0,71,.3,5.2,3.5,.68],[0,73,0,5,2.9,.8],[0,74,0,2,1.7,.9]]) {
    const ring=Array.from({length:36},(_,i)=>{
      const a=i*TAU/36+turn, r=i%2?1.04:.93;
      return [x+r*w*Math.sin(a),y,z+r*d*Math.cos(a)];
    });
    if(prev) skin(prev,ring,patina,false);
    prev=ring;
  }
  for(let k=0;k<6;k++) {
    const line=[[4.1,73.5-k*.65,1.9],[2.3,72-k*.77,3.6],[0,70-k*.83,3.93],
      [-2.1,69-k,3.2],[-4.35,68-k*1.12,1.85],[-5.6,60-k*1.75,.6]];
    for(let i=1;i<line.length;i++) beam(line[i-1],line[i],.37,k%2?fold:patina);
  }
  tower(0,73,0,1.65,3.8,1.4,fold);
  tower(0,75,.36,1.45,2.2,2.17,patina);
  tower(0,77.2,.36,2.17,2.5,2.06,patina);
  tower(0,75.7,-.55,2.3,4,2.51,fold);
  box(0,76.65,2.46,.69,1.15,.72,patina,.42,.33);
  for(const side of sides) {
    beam([side*.3,77.92,2.55],[side*1.36,77.85,2.13],.2,fold);
    beam([side*2,79,1],[side*2.22,74.1,1.75],.51,patina);
  }
  tower(0,79,0,2.86,1.4,2.3,patina,24);
  tower(0,80.4,0,2.3,.7,.6,fold,24);
  for(let i=0;i<24;i++) {
    const t=TAU*i/24;
    beam([2.84*Math.sin(t),79,2.84*Math.cos(t)],[2.5*Math.sin(t),80,2.5*Math.cos(t)],.19,fold);
  }
  for(let i=-3;i<=3;i++) {
    const a=i*.54, x=Math.sin(a), y=Math.cos(a);
    const tip=[5.9*x,79.6+4.3*y,1.2];
    for(const side of sides) face(side===1?patina:fold,
      [2*x-.55*y,79+.8*y+.55*x,.55],[2*x+.55*y,79+.8*y-.55*x,1.27+side*.36],tip);
  }
  // Upright torch, wrist and cuff above the draped sleeve.
  beam([-3.9,72,0],[-5.7,77,1.1],2.08,patina);
  beam([-5.7,76,1.1],[-6.15,80,1.22],1.42,patina);
  tower(-6.15,79.7,1.22,1.47,6.45,.86,patina);
  tower(-6.15,85.4,1.22,1.07,1.9,1.02,fold);
  tower(-6.15,86.9,1.22,.62,1.5,1.88,patina);
  tower(-6.15,88.4,1.22,1.98,.55,1.96,fold);
  tower(-6.15,88.95,1.22,1.22,1.67,1.55,night?amber:brass);
  tower(-6.15,90.62,1.22,1.55,2.38,.08,night?amber:brass);
  // Tablet held obliquely against the left arm, with raised edges and text.
  beam([3.6,72,0],[6,64,1],1.8,patina);
  beam([6,64,1],[5.6,66,4.59],1.29,patina);
  const slab=(x,y,d)=>[4.6+x*.9+y*.38,65-x*.4+y*.91,4.67+d-x*.27-y*.13];
  const panel=d=>[slab(-2.16,-1,d),slab(2.16,-1,d),slab(2.16,6,d),slab(-2.16,6,d)];
  skin(panel(-1.15),panel(0),fold);
  for(let k=0;k<4;k++) beam(panel(0)[k],panel(0)[(k+1)%4],.16,patina);
  for(let k=0;k<4;k++) beam(slab(-1.42,4.8-k*.72,.06),slab(1.42,4.8-k*.72,.06),.08,patina);
  for(let k=0;k<4;k++) beam(slab(2.23,k*.36,0),slab(.64,k*.36,.28),.21,patina);
}

// Reference: toureiffel.paris/en/the-monument/painting-eiffel-tower and
// Wikimedia Commons "Tour Eiffel Wikimedia Commons (cropped)". Progressively
// lighter brown towards the sky. The arches are separate from the load paths.
function eiffel({box,beam,rect,tower,night,face}) {
  const dark=0x796c60, mid=0x93877a, high=0xb6ab99;
  const iron=y=>night ? (y<115 ? amber : 0xe3ad60) : y<57 ? dark : y<115 ? mid : high;
  const brace=night ? 0xab783d : 0x74695f;
  const glass=night ? amber : 0x38454b;
  function lattice(a,b,r,c) {
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      beam(a[i],b[i],r,iron(b[i][1]));
      beam(b[i],b[j],c,iron(b[i][1]));
      beam(a[i],b[j],c,brace);
      beam(a[j],b[i],c,brace);
    }
  }
  for (const sx of sides) for(const sz of sides) {
    box(54*sx,-6,54*sz,18,10,18,0xb9ac96,16,16);
    let prev;
    for(const [y,x,w] of [[3,54,16],[13,50,16],[23,45,16],[34,40,16],[44,36,15],[55,32,14],[64,29,14],[76,25,13],[88,22,12],[100,18,11],[111,16,11]]) {
      const next=rect(sx*x,y,sz*x,w,w);
      if (prev) lattice(prev,next,y<60?1.13:1,.58);
      prev=next;
    }
  }
  for(const side of sides) for(const flip of [0,1]) {
    const point=(x,y,z)=>flip?[z*side,y,x]:[x,y,z*side];
    const across=(y,w,r,col)=>beam(point(-w,y,w),point(w,y,w),r,col);
    const arc=(i,k)=>{
      const a=(i-12)*Math.PI/36;
      const x=(46+k)*Math.sin(a), y=(45+k)*Math.cos(a)-5;
      return point(x,y,59-.41*y);
    };
    for(let i=0;i<24;i++) {
      for(const k of [0,3.2]) beam(arc(i,k),arc(i+1,k),.91,iron(48));
      beam(arc(i,0),arc(i+1,3.2),.36,mid);
      beam(arc(i,3.2),arc(i+1,0),.36,mid);
      if(i>=4 && i<=20) {
        const x=(i-12)*3.8;
        beam(arc(i,3.2),point(x,48,39),.58,iron(53));
      }
    }
    // Open galleries surround a square void. Spandrels and brackets support
    // the projecting public promenade and its narrow canopy.
    for(const [y,w,depth] of [[57,36,11],[115,20.5,8]]) {
      const n=y===57 ? 18:10;
      for(const k of [-8,-3,0,6]) across(y+k,w+(k===6?1:0),k===6?.48:.78,iron(y));
      for(let i=0;i<n;i++) {
        const x=-w+i*2*w/n, X=x+2*w/n;
        beam(point(x,y,w),point(x,y+6,w),.32,mid);
        beam(point(x,y-8,w),point(X,y-3,w),.43,mid);
        beam(point(X,y-8,w),point(x,y-3,w),.43,mid);
        if(i%2===0) beam(point(x,y-5,w-1),point(x,y,w+1),.55,iron(y));
        if(i%4<2) face(glass,point(x,y+1,w-2),point(X,y+1,w-2),point(X,y+5,w-2),point(x,y+5,w-2));
      }
      const ledge=flip ? [depth,1.25,2*w] : [2*w,1.25,depth];
      box(...point(0,y-1,w-depth/2),...ledge,iron(y));
      box(...point(0,y+5.3,w-depth/2),...ledge,mid);
    }
  }
  let prev=rect(0,113,0,34,34);
  for(let j=1;j<=16;j++) {
    const t=j/16, w=10.6+23.4*(1-t)**2;
    const next=rect(0,113+152*t,0,w,w);
    lattice(prev,next,1.05,.55);
    prev=next;
  }
  // Lift run, upper gallery, flat service crown, rings and segmented antenna.
  box(0,107,0,4.5,159,4.5,0x584f48,3,3);
  for (const [y,w,h,c] of [[264,14,7,0x48635a],[271,17,1.4,high],[272.4,15,4,glass],[276,18,1.4,mid],
    [277.4,15,3,glass],[280.4,16,1,high],[281.4,11,2,mid]]) box(0,y,0,w,h,w,c);
  for(const x of [-6,0,6]) for(const z of [-6,6]) beam([x,271,z],[x,281,z],.38,high);
  for (const [y,w,h] of [[283,3.4,4],[287,2,9],[296,1.4,10],[306,1.05,12],[318,.62,11]]) {
    tower(0,y,0,w,h,w,high,8);
    tower(0,y,0,w+1.1,1,w+1.1,shadow,8);
  }
  tower(0,329,0,.8,1,.7,red);
}

function triumph({box,face,beam,tower,night}) {
  const stone=0xeadcc4, relief=0xd1bda2;
  // The great vault and the smaller transverse arch go through the piers.
  function vault(point,radius,spring,top) {
    const rim=(j,s,r=radius)=>point(r*Math.cos(j*Math.PI/20),spring+r*Math.sin(j*Math.PI/20),s);
    for(let i=0;i<20;i++) {
      for(const s of sides) {
        const a=rim(i,s), b=rim(i+1,s);
        face(stone,a,b,[b[0],top,b[2]],[a[0],top,a[2]]);
        beam(a,b,.42,limestone);
        beam(rim(i,s,radius+.91),rim(i+1,s,radius+.91),.19,relief);
      }
      face(0x998976,rim(i,-1),rim(i+1,-1),rim(i+1,1),rim(i,1));
    }
  }
  vault((x,y,s)=>[x,y,s*10.5],7.3,21.9,32);
  for (const sign of sides) {
    const cx=sign*14.9;
    vault((z,y,s)=>[cx+s*7.6,y,z],4.12,14.5,20);
    box(cx,20,0,15.2,12,21,stone);
    for(const s of sides) {
      box(cx,-8,s*7.31,15.2,28,6.38,stone);
      box(cx,21.3,s*10.7,15.6,.86,1.3,limestone);
      box(cx,23.9,s*10.59,11,5.8,.7,limestone);
      box(cx,24.5,s*10.98,10,4.6,.38,relief);
      box(cx,.3,s*10.62,10,5,2.5,stone);
      box(cx,5.1,s*10.62,10.5,.6,3,limestone);
      // Stepped groups stand out from the stone. Back figures are raised.
      for(let i=-2;i<=2;i++) {
        const x=cx+i*1.48, z=s*(i%2?11.72:10.97), y=5.65+(i%2?0:3.7);
        const col=i%2?limestone:relief;
        for(const k of sides) {
          beam([x+k*.85,y,z],[x,y+3.5,z],.52,col);
          beam([x,y+5.95,z],[x+k*1.68,y+5.8+k*sign,z],.45,col);
        }
        tower(x,y+2,z,1.29,4.6,.91,col,7);
        tower(x,y+6.5,z,.65,1.42,.56,col,7);
      }
      for(let j=-4;j<=4;j++) {
        const x=cx+j*1.1;
        beam([x-.3,24.8,s*11.2],[x+.4,27.7+Math.sin(j*3.65),s*11.25],.42,limestone);
      }
    }
  }
  box(0,32,0,45,18,21,stone);
  for(const y of [32,36,38,41,49]) box(0,y,0,47,1.2,23,night && y===38?amber:limestone);
  for(let j=-7;j<=7;j++) for(const side of sides) {
    box(j*2.9,43,side*10.5,1.95,4,1,relief);
    for(let k=0;k<3;k++) box(j*2.9+k-.98,36.5,side*11.5,.57,1.12,.43,stone);
  }
}

function elizabeth({box,beam,face,night,arch,tower,floodlight}) {
  const sandstone=0xd6b581, roof=0x4d586a, navy=0x172f52;
  // The same warm wash as on the palace beside it.
  floodlight(0xffe6c6,(code,x,y)=>code===shadow||code===navy?0:code===roof?.12:.62-.0015*y);
  box(0,-8,0,12,73,12,sandstone);
  for (const y of [13,24,35,46,50,62,65,71,78]) box(0,y,0,y>=71?9:13,.69,y>=71?9:13,limestone);
  for(let j=0;j<4;j++) {
    const angle=j*TAU/4, c=Math.cos(angle), s=Math.sin(angle);
    const on=(x,y,r)=>[x*c+r*s,y,r*c-x*s];
    for(let i=-3;i<=3;i++) {
      arch(...on(i*1.38,5,6.07),angle,.61,40,shadow);
      for(const y of [47,62.6]) arch(...on(i*1.38,y,6.14),angle,.94,2.22,shadow,limestone);
      arch(...on(i*.97,72,4.09),angle,.74,5.75,shadow,brass);
      beam(on(i*1.38+.66,4,6.09),on(i*1.38+.66,46,6.09),.19,limestone);
    }
    const dial=(t,r,d=6.18)=>on(r*Math.sin(t*TAU/60),56.36+r*Math.cos(t*TAU/60),d);
    for(let i=0;i<60;i++) {
      face(night?amber:0xfff6df,on(0,56.36,6.18),dial(i+1,4.59),dial(i,4.59));
      for(const r of [3.1,4.35,4.66]) beam(dial(i,r,6.26),dial(i+1,r,6.26),.11,r>4.5?brass:navy);
      beam(dial(i,2.82,6.23),dial(i,3.03,6.23),.05,navy);
    }
    const glyphs=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
    for(let k=0;k<12;k++) {
      const glyph=glyphs[k];
      for(let t=0;t<glyph.length;t++) {
        const n=k*5+(t-(glyph.length-1)/2)*.94;
        if(glyph[t]==='I') beam(dial(n,3.26,6.26),dial(n,4.23,6.26),.082,navy);
        else for(const dir of sides) beam(dial(n+(glyph[t]==='V'?0:dir*.4),3.26,6.26),dial(n-dir*.4,4.23,6.26),.077,navy);
      }
    }
    for(const t of [50.83,10]) beam(dial(t,-.53,6.46),dial(t,t>30?2.68:4.03,6.46),t>30?.22:.16,navy);
    for(const side of sides) {
      beam(on(side*4.94,51.4,6.18),on(side*4.94,61.36,6.18),.17,brass);
      beam(on(-4.94,56.36+4.96*side,6.18),on(4.94,56.36+4.96*side,6.18),.17,brass);
    }
    beam(on(5.63,0,5.63),on(5.63,66,5.63),.74,sandstone);
    tower(...on(5.63,65,5.63),.84,6.3,.06,brass,8);
    beam(on(4.1,78,4.1),[0,94,0],.23,brass);
    beam(on(6.1,65,6.1),on(4.1,71,4.1),.24,brass);
    for (let k=-1;k<=1;k++) {
      box(...on(k*2.7,66.6,5.42),.89,1.5,.89,shadow,.24,.24);
      box(...on(k*1.74,80,3.64),.78,1.63,.78,shadow,.17,.17);
    }
  }
  box(0,65,0,12,7,12,roof,8,8);
  box(0,72,0,8,7,8,sandstone);
  box(0,79,0,9,14,9,roof,.72,.72);
  tower(0,92.4,0,.59,3.6,.07,brass,8);
}

// Dimensions in metres. Group several courses into a single ledge for flight
// distances, then split the risers into uneven lengths of weathered masonry.
function giza({box,face,beam,night},site) {
  // The core of the Red Pyramid is a limestone stained by iron.
  // The Bent Pyramid has kept most of its smooth casing.
  const tones=site.id==='red-pyramid'?[0xcf9f76,0xd4a67c,0xc99870,0xd9ae86,0xcda077,0xd6a981]:site.bend?[0xd0b088,0xd2b28a,0xcfae86,0xd3b48d,0xd1b189,0xceae87]:[0xd8b582,0xdcb987,0xd6af7e,0xe3c191,0xdab483,0xe1bf8e];
  function courses(x,z,base,width,original,h,rows,casement=false,bend) {
    // bend: height and half width where a bent pyramid changes its slope.
    const radius=y=>!bend?width*.5*(1-y/original):y<bend[0]?width*.5-(width*.5-bend[1])*y/bend[0]:bend[1]*(original-y)/(original-bend[0]);
    const finish=casement?h*.77:h,lip=bend?.08:.46;
    // The relief holds a worn hill in place of the pyramid, and falls away
    // below its foot. The slope goes on down to the sand.
    const foot=width+34*(width*.5-radius(1));
    box(x,base-17,z,foot,17,foot,site.id==='red-pyramid'?0xb98d68:0xbda078,width,width);
    for(let j=0;j<rows;j++) {
      const a=j*finish/rows, b=(j+1)*finish/rows;
      const r=radius(a), t=radius(b), count=Math.max(2,Math.ceil(r/6));
      for(let side=0;side<4;side++) {
        const c=Math.cos(side*TAU/4), s=Math.sin(side*TAU/4);
        const pt=(u,y,d)=>[x+c*u+s*d,base+y,z+c*d-s*u];
        const edge=(k,y,d)=>pt(d*(2*k/count-1),y,d);
        for(let i=0;i<count;i++) {
          const colour=tones[(i*13+j*j+side*7+Math.floor(i*j*.43))%tones.length];
          const granite=site.id==='menkaure' && a<9;
          face(granite?0xba876b:colour,edge(i,a,r),edge(i+1,a,r),edge(i+1,b,t+lip),edge(i,b,t+lip));
        }
        face(0xe0c495,pt(-t-lip,b,t+lip),pt(t+lip,b,t+lip),pt(t,b,t),pt(-t,b,t));
      }
    }
    if(casement) {
      const w=2*radius(finish);
      box(x,base+finish-.22,z,w+1.4,.7,w+1.4,0xab9173,w,w);
      box(x,base+finish+.48,z,w,h-finish-.48,w,0xf4e3c3,2*radius(h),2*radius(h));
    } else {
      const w=2*radius(h);
      box(x,base+h-.1,z,w,.1,w,0xb4916a);
    }
  }
  const {width,original,top,queens=[],bend}=site;
  courses(0,0,0,width,original,top,Math.round(top/2.5),site.id==='khafre',bend);
  for(const [x,z,w,h,base,original=w*.64] of queens) courses(x,z,base,w,original,h,9);
  // Menkaure's north face has a conspicuous scar. Khufu's chevron entrance
  // sits slightly east of its centre axis, the plain one of the Red Pyramid
  // 28 m up.
  if(site.id!=='khafre'&&!bend) {
    const scar=site.id==='menkaure', plain=site.id==='red-pyramid', x=scar?0:plain?4:7, y=scar?23:plain?28:15;
    const p=(u,v)=>[x+u,v,-width*.5*(1-v/original)-.64];
    const top=scar?44:plain?30.5:20;
    face(0x71543b,p(plain?-1.2:-2,y),p(plain?1.2:2,y),p(plain?1.2:3.1,top),p(plain?-1.2:-2.4,top));
    if(!scar&&!plain) for(const side of sides) beam(p(5*side,18),p(0,22),.89,limestone);
  }
  if(night) for(const x of sides) for(const z of sides) box(x*width*.5,1,z*width*.5,1,1,1,amber);
}

// Transport for NSW, Sydney Harbour Bridge arch maintenance units, section 2.
// Twin 28-panel trusses. Loads transfer to bearings, not the granite pylons.
function harbour({box,face,beam,night},site) {
  const w=site.halfWidth, span=site.span/2, steel=0x475461, trim=0x70808b, stone=0xbcae9d;
  const road=z=>58.7-3.8*(z/292)**2;
  const bend=z=>z< -314 ? -.00091*(z+314)**2 : 0;
  const at=(x,z,h=0)=>[x+bend(z),road(z)+h,z];
  const chord=(x,z,top)=>[x,top ? 134-86*(z/span)**2 : 116-104*(z/span)**2,z];
  for(let i=0;i<28;i++) {
    const a=(i-14)*span/14, b=(i-13)*span/14;
    for(const s of sides) {
      const x=s*18.2, up=z=>chord(x,z,true), low=z=>chord(x,z,false);
      beam(up(a),up(b),1.28,steel);
      beam(low(a),low(b),1.36,steel);
      beam(low(a),up(a),.89,steel);
      beam(up(i<14?a:b),low(i<14?b:a),.91,steel);
      beam(up(a),chord(-x,b,true),.5,trim);
      if(Math.abs(a)<191) beam(at(x,a),low(a),.67,steel);
      if(!i || i===27) {
        const z=i?b:a;
        box(x,-9,z,9,22,13,stone);
        if(i) beam(low(b),up(b),1.15,steel);
      }
    }
    beam(chord(-18.2,a,true),chord(18.2,a,true),.84,steel);
    if(Math.abs(a)<180) beam(chord(-18.2,a,false),chord(18.2,a,false),.78,steel);
  }
  for(let i=0;i<64;i++) {
    const a=site.ends[0]+i*1149/64, b=a+1149/64, mid=(a+b)*.5;
    face(0x59585a,at(-w,a),at(-w,b),at(w,b),at(w,a));
    face(steel,at(-w,a,-5),at(w,a,-5),at(w,b,-5),at(-w,b,-5));
    for(const s of sides) {
      const x=s*w;
      beam(at(x,a),at(x,b),.78,trim);
      beam(at(x,a,-5),at(x,b,-5),.7,steel);
      beam(at(x,a),at(x,mid,-5),.58,steel);
      beam(at(x,mid,-5),at(x,b),.58,steel);
      if(i%2===0) {
        beam(at(x,a),at(x,a,5),.21,trim);
        box(...at(x,a,5),1.16,.65,1.16,night?amber:limestone);
      }
    }
    beam(at(-w,a,-1),at(w,a,-1),.81,steel);
    for(const x of [-21,-17,-13,3,20]) beam(at(x,a,.14),at(x,b,.14),.15,limestone);
    for(const x of [-9,-5,-1,7,11,15]) {
      face(0xdfddd0,at(x-.15,a,.12),at(x+.15,a,.12),at(x+.15,mid,.12),at(x-.15,mid,.12));
    }
  }
  for(const s of sides) {
    const z=s*283, y=road(z);
    box(0,-10,z,59,y+4.8,48,stone,54,31);
    box(0,-10,s*269,58,21,49,stone,55,44);
    box(0,y-5.2,z,55,2,33,0x9d9385);
    for(const edge of sides) {
      const x=edge*20.9;
      box(x,y-4,z,12,89-y+2,27,0xd3c1a9,9,19);
      box(x,87,z,10,2,20,limestone);
      for(const f of sides) {
        for(let j=-1;j<=1;j++) {
          beam([x+j*2,y+8,z+f*11.99],[x+j*2,81,z+f*10.3],.37,shadow);
        }
      }
      box(x,81,z,10.9,1.6,22,night?amber:stone);
      for(const d of [358,431,504,574]) {
        const t=d*s;
        box(bend(t)+edge*17,-12,t,9,road(t)+7,10,stone,6,7);
      }
    }
    beam([s*10,132,0],[s*10,151,0],.34,trim);
    face(s>0?0x1d3772:0x9c4337,[s*10,151,0],[s*10+2,150,7],[s*10+2,146,7],[s*10,147,0]);
  }
}

// Two offset halls and a smaller restaurant. Each rib fans out from one
// springing point on the podium to a curved ridge. The curtain wall recedes
// behind the forward lip, keeping the underside of each shell visible.
function opera({box,skin,beam,face,night}) {
  const bronze=0x6b5945, tile=0xfffcf0, reveal=0x9a866e, glass=night?amber:0x3b4041;
  const outline=[[-65,72],[34,72],[44,36],[71,-54],[54,-65],[32,-70],[16,-65],
    [-12,-89],[-43,-67],[-51,-35]];
  function platform(from,to,scale,col) {
    const ring=y=>outline.map(([x,z])=>[x*scale,y,z*scale]);
    skin(ring(from),ring(to),col);
  }
  platform(-14,1,1.16,0xc5ae8e);
  platform(1,3,1.14,limestone);
  platform(3,11,1,0xc59b78);
  platform(11,12,1.012,0xe0c6a6);
  for(let i=0;i<14;i++) box(-1,1,91-i*1.47,60,2.66+i*.65,1.7,i%2?0xe5cdab:0xd3b791);
  for(let i=0;i<outline.length;i++) {
    const [x,z]=outline[i], [X,Z]=outline[(i+1)%outline.length];
    const n=Math.ceil(Math.hypot(x-X,z-Z)/3);
    for(let j=0;j<n;j++) {
      const a=1.005*(x+(X-x)*j/n), b=1.005*(z+(Z-z)*j/n);
      beam([a,3,b],[a,11,b],.16,reveal);
    }
  }
  function hall(x,z,angle,scale,small=false) {
    const c=Math.cos(angle),s=Math.sin(angle);
    const pos=(u,y,v)=>[x+scale*(u*c-v*s),12+y*scale,z+scale*(u*s+v*c)];
    function shell(root,width,height,front,back,reverse=false) {
      const dir=reverse?-1:1;
      for(const side of sides) {
        function rib(t,v,inside=0) {
          const u=side*width*(1-.31*t-.69*t*t);
          const y=height*(1-.59*v**1.78)*Math.sin(t*1.47)/Math.sin(1.47);
          const along=dir*((v*(front+back)-front)*t**1.39+inside);
          return pos(u,y,root+along);
        }
        for(let j=0;j<8;j++) {
          const t=j/8, next=(j+1)/8;
          for(let i=0;i<9;i++) {
            const a=i/9, b=(i+1)/9;
            const p=rib(t,a), q=rib(next,a), r=rib(next,b), s=rib(t,b);
            const col=i%3===0?0xf5f0df:tile;
            if(dir*side<0) face(col,q,p,s,r);
            else face(col,q,r,s,p);
            if(i===4) beam(p,q,.093*scale,0xe0d9c4);
          }
          for(const v of [0,1]) {
            const edge=v?-1:1;
            const panel=t=>rib(t,v,t*edge*3.4);
            const foot=t=>{
              const p=panel(t);
              const recess=dir*edge*scale*(v?back:front)*t*t*.54;
              return [p[0]-s*recess,12.03,p[2]+c*recess];
            };
            const a=rib(t,v), b=rib(next,v);
            beam(a,b,.28*scale,tile);
            face(reveal,a,b,panel(next),panel(t));
            face(glass,panel(t),panel(next),foot(next),foot(t));
            if(j%2) beam(panel(t),foot(t),.23*scale,bronze);
            beam(panel(t),panel(next),.33*scale,bronze);
          }
        }
      }
    }
    function skirt(start,end,w,h) {
      const side=(t,y,d)=>pos(t*w,y,d);
      const corners=(y,r)=>[side(-r,y,end),side(r,y,end),side(r,y,start),side(-r,y,start)];
      skin(corners(.01,.88),corners(h,.94),glass);
      skin(corners(h,.97),corners(h+.64,.97),reveal);
      for(const dir of sides) {
        const high=dir>0?end:start;
        for(let i=-3;i<=3;i++) beam(side(i*.22,0,high),side(i*.22,h,high),.16,bronze);
      }
    }
    if(small) {
      skirt(-19,21,18,4);
      shell(-5,19,23,32,9);
      shell(4,19,27,34,10,true);
    } else {
      skirt(-65,32,20,7.1);
      // Low white fan vaults bridge the springing points of successive sails.
      for(const side of sides) for(const [from,to,width,depth] of [[-46,-24,22,26],[-24,4,26,25],[4,16,25,22]]) {
        const a=pos(width*side,0,from), b=pos(depth*side,0,to);
        const m=pos(21*side,9,(from+to)*.5), top=pos(12*side,21,(from+to)*.5);
        face(0xefebdc,a,m,top);
        face(0xf9f4e5,m,b,top);
        beam(a,m,.36,tile);
        beam(m,b,.36,tile);
      }
      shell(-46,22,29,33,15);
      shell(-24,26,41,36,17);
      shell(4,25,55,42,23);
      shell(16,22,25,28,15,true);
    }
  }
  hall(-16,0,.038,1);
  hall(29,.3,.38,.77);
  hall(-44,51,.02,.51,true);
}

const build = {
  'sydney-tower':sydneyTower, 'queen-victoria':queenVictoria, 'st-marys-sydney':stMarys, 'crown-sydney':crownSydney,
  'eureka-tower':eureka, 'australia-108':australia108, 'arts-centre-melbourne':artsCentre, mcg:cricketGround,
  'flinders-street':flindersStreet, 'royal-exhibition':exhibitionBuilding, 'shrine-melbourne':shrineOfRemembrance,
  'sky-tower':skyTower, 'auckland-museum':aucklandMuseum, 'skyline-queenstown':skylineQueenstown,
  'sydney-opera':opera,
  'sydney-harbour':harbour,
  khufu:giza, khafre:giza, menkaure:giza, 'red-pyramid':giza, 'bent-pyramid':giza, sphinx,
  'cairo-tower': cairoTower, 'muhammad-ali': muhammadAli, 'hassan-ii': hassanII, zaytuna, 'djamaa-el-djazair': djamaa, 'maqam-echahid': maqam,
  'necom-house': necom, 'national-theatre': nationalTheatre, kicc, 'hillbrow-tower': hillbrow, 'ponte-city': ponte,
  'cape-town-stadium': capeTownStadium, 'clock-tower': clockTower, yamoussoukro, 'renaissance-monument': renaissance,
  'taj-mahal': tajMahal, humayun, 'jama-masjid': jamaMasjid, 'qutub-minar': qutubMinar, 'india-gate': indiaGate, 'lotus-temple': lotusTemple, 'lahori-gate': lahoriGate, rashtrapati,
  'gateway-of-india': gatewayOfIndia, csmt, 'taj-palace': tajPalace, antilia,
  badshahi, 'minar-e-pakistan': minarPakistan, 'mazar-e-quaid': mazarQuaid, 'faisal-mosque': faisalMosque, 'harmandir-sahib': harmandir,
  charminar, 'victoria-memorial': victoriaMemorial, 'jatiya-sangsad': jatiyaSangsad, 'lotus-tower': lotusTower, boudhanath,
  liberty, 'one-wtc': worldTrade,
  'empire-state': empireState, chrysler,
  'us-bank-tower': usBankTower, 'wilshire-grand': wilshireGrand, 'crypto-arena': cryptoArena,
  rockefeller, 'united-nations': unitedNations, 'hudson-yards': hudsonYards, flatiron,
  'freedom-tower': freedomTower, fontainebleau, 'los-angeles-city-hall': losAngelesCityHall, 'capitol-records': capitolRecords,
  'griffith-observatory': griffithObservatory, 'hollywood-sign': hollywoodSign,
  'willis-tower': willis, 'john-hancock': hancock, 'marina-city': marinaCity, 'gateway-arch': gatewayArch, 'space-needle': spaceNeedle,
  'cn-tower': cnTower, 'rogers-centre': rogersCentre, 'toronto-city-hall': torontoCityHall,
  'us-capitol': usCapitol, 'washington-monument': washingtonMonument,
  eiffel, 'arc-de-triomphe': triumph, 'elizabeth-tower': elizabeth,
  'notre-dame': notreDame, 'louvre-pyramid': louvrePyramid, montparnasse, 'sacre-coeur': sacreCoeur, invalides, buckingham, westminster,
  'westminster-abbey': westminsterAbbey, 'white-tower': whiteTower, 'sagrada-familia': sagradaFamilia, 'palacio-real': palacioReal,
  parthenon, erechtheion, propylaia, hephaisteion, faraglioni, 'como-cathedral': comoCathedral,
  'tower-bridge': towerBridge,
  'catedral-da-se': catedralDaSe, copan, masp,
  'altino-arantes': altinoArantes, 'edificio-italia': edificioItalia, martinelli,
  'london-eye': londonEye, 'the-shard': theShard, gherkin, 'st-pauls': stPauls,
  colosseum, pantheon, 'st-peters': stPeters, 'st-peters-square': stPetersSquare,
  brandenburg, reichstag, 'berlin-tv-tower': televisionTower, 'berliner-dom': berlinerDom, 'victory-column': victoryColumn,
  rijksmuseum, 'dam-palace': royalPalace, westerkerk, 'amsterdam-centraal': amsterdamCentraal,
  atomium, 'brussels-town-hall': brusselsTownHall, cinquantenaire, koekelberg, 'justice-palace': justicePalace,
  'st-vitus': stVitus, 'charles-bridge': charlesBridge, 'tyn-church': tynChurch, 'prague-town-hall': oldTownHall, 'zizkov-tower': zizkovTower,
  stephansdom, schonbrunn, karlskirche, 'vienna-city-hall': viennaCityHall, riesenrad,
  'hungarian-parliament': hungarianParliament, 'buda-castle': budaCastle, 'chain-bridge': chainBridge, 'st-stephens-basilica': stephenBasilica, 'matthias-church': matthiasChurch,
  'palace-of-culture': palaceOfCulture, 'warsaw-royal-castle': warsawRoyalCastle, 'national-stadium-warsaw': nationalStadium,
  christiansborg, 'marble-church-copenhagen': marbleChurch, 'our-saviour-copenhagen': ourSaviour, rosenborg,
  'stockholm-city-hall': stockholmCityHall, 'stockholm-palace': stockholmPalace, 'riddarholmen-church': riddarholmenChurch, 'stockholm-globe': stockholmGlobe,
  'saint-basil': saintBasil, 'kremlin-wall': kremlinWall, 'kremlin-cathedrals': kremlinCathedrals, 'christ-the-saviour': christSaviour, bolshoi, 'moscow-university': moscowUniversity, ostankino,
  'belem-tower': belemTower, jeronimos, 'praca-do-comercio': comercio, 'lisbon-cathedral': lisbonCathedral, 'santa-justa': santaJusta, 'cristo-rei': cristoRei, 'abril-bridge': abrilBridge,
  'notre-dame-de-la-garde': notreDameGarde, 'la-major': laMajor, 'chateau-dif': chateauIf, velodrome, negresco, 'carlton-cannes': carltonCannes,
  'cristo-redentor': cristoRedentor, 'pao-de-acucar': paoDeAcucar, maracana, 'arcos-da-lapa': arcosDaLapa, 'catedral-rio': catedralRio,
  'museu-do-amanha': museuDoAmanha, candelaria, 'copacabana-palace': copacabanaPalace, 'theatro-municipal-rio': theatroMunicipalRio, 'mac-niteroi': macNiteroi,
  'ponte-estaiada': ponteEstaiada, 'theatro-municipal-sao-paulo': theatroMunicipalSaoPaulo,
  obelisco, 'casa-rosada': casaRosada, 'congreso-argentina': congresoArgentina, 'teatro-colon': teatroColon, 'palacio-barolo': palacioBarolo,
  'puente-de-la-mujer': puenteDeLaMujer, kavanagh, bombonera,
  'mexico-cathedral': cathedralMexico, 'bellas-artes': bellasArtes, 'angel-independencia': angelIndependencia, 'torre-latinoamericana': torreLatino,
  'monumento-revolucion': monumentoRevolucion, soumaya, azteca, 'basilica-guadalupe': basilicaGuadalupe, 'basilica-vieja': basilicaVieja,
  'palacio-nacional-mexico': palacioNacional, chapultepec,
  'burj-khalifa': burjKhalifa, 'burj-al-arab': burjAlArab,
  'dubai-frame': dubaiFrame,
  'masjid-al-haram': masjidAlHaram, 'makkah-clock': makkahClock, 'masjid-an-nabawi': masjidAnNabawi, 'sheikh-zayed-mosque': sheikhZayed,
  'kingdom-centre': kingdomCentre, 'al-faisaliah': alFaisaliah,
  icc, 'bank-of-china': bankOfChina, 'ifc-two': ifcTwo, 'central-plaza': centralPlaza, 'hsbc-main': hsbc,
  'tokyo-government': tokyoGovernment, 'cocoon-tower': cocoonTower, 'senso-ji': sensoji, 'tokyo-station': tokyoStation,
  'marina-bay-sands': marinaBaySands, 'artscience-museum': artScience, 'supertree-grove': supertreeGrove,
  'cooled-conservatories': cooledConservatories, esplanade, 'singapore-flyer': singaporeFlyer,
  'emirates-office': emiratesTower, 'emirates-hotel': emiratesTower, 'doha-tower': dohaTower, 'tornado-tower': tornadoTower,
  'oriental-pearl': orientalPearl, 'shanghai-tower': shanghaiTower, 'shanghai-wfc': shanghaiWfc, 'jin-mao': jinMao,
  'n-seoul-tower': nSeoulTower, 'lotte-world-tower': lotteWorldTower, 'building-63': building63,
  'cctv-headquarters': cctvHeadquarters, 'citic-tower': citicTower, 'birds-nest': birdsNest, 'grand-theatre': grandTheatre,
  'forbidden-city': forbiddenCity, 'meridian-gate': meridianGate, tiananmen, 'temple-of-heaven': templeOfHeaven,
  gyeongbokgung, 'wat-arun': watArun, 'wat-phra-kaew': watPhraKaew, 'chakri-maha-prasat': chakriMahaPrasat, 'maha-nakhon': mahaNakhon,
  'tokyo-tower': tokyoTower, 'tokyo-skytree': tokyoSkytree, 'zojo-ji': zojoji,
  anitkabir, atakule, kocatepe,
  'izmir-clock': izmirClock, 'konak-yali': konakYali, 'konak-pier': konakPier,
  'izmir-hilton': izmirHilton,
  folkart,
  'yivli-minare': yivliMinare,
  'antalya-clock': antalyaClock,
  'hadrian-gate': hadrianGate,
  hidirlik,
};

// Reusable, metre-scale asset. The caller owns the result. A site with
// bearing 0 builds in drawing coordinates, with the principal axis along -Z.
export function landmarkGeometry(site, nightK=0, detail=true, light) {
  const night=T.MathUtils.clamp(Number(nightK)||0,0,1);
  const limit=site.detailM&&!detail?2400:12000;
  const model=masonry(site.bearing*Math.PI/180,night,detail,limit,night===0?light:null,site.sinkM,site.skirtM);
  build[site.id](model,site);
  return model.finish();
}

// Submit the visible Manhattan towers in one opaque pass, even at the edge
// of the stream. Keep each site's own geometry, DEM and LOD lifetime.
// The draw buffer uses the first tower's local metres, never flight coordinates
// (which can be millions of metres from the origin).
const manhattan=['one-wtc','empire-state','chrysler','rockefeller','united-nations','hudson-yards','flatiron'];
function manhattanTowers(sites,group,material) {
  const towers=sites.filter(s=>manhattan.includes(s.site.id));
  const active=[];
  let slot,host,draw,parts;
  // The first visible Midtown mesh and the shared draw occupy the same
  // scene slot. Leave both original Lower Manhattan objects in place.
  function setHost(mesh) {
    if(mesh===host)return;
    if(host&&host.parent===slot)group.add(host);
    host=mesh;
    if(!host)return slot?.removeFromParent();
    slot??=new T.Group();
    slot.add(host);
    if(!slot.parent)group.add(slot);
  }
  function release() {
    if(!draw)return;
    draw.removeFromParent();
    draw.geometry.dispose();
    draw=parts=null;
  }
  function assemble() {
    release();
    const g=new T.BufferGeometry();
    let vertices=0,indices=0;
    parts=active.map(({mesh})=>{
      const source=mesh.geometry;
      const part={mesh,source,first:vertices,start:indices};
      vertices+=source.attributes.position.count;
      indices+=source.index.count;
      return part;
    });
    const colors=new active[0].mesh.geometry.attributes.color.array.constructor(3*vertices),index=new (vertices>65535?Uint32Array:Uint16Array)(indices);
    for(const {source,first,start} of parts) {
      colors.set(source.attributes.color.array,3*first);
      for(let i=0;i<source.index.count;i++)index[start+i]=source.index.array[i]+first;
    }
    g.setIndex(new T.BufferAttribute(index,1));
    g.setAttribute('position',new T.BufferAttribute(new Float32Array(vertices*3),3));
    g.setAttribute('color',new T.BufferAttribute(colors,3,true));
    draw=new T.Mesh(g,material);
    draw.castShadow=parts[0].mesh.castShadow;
    draw.name='world-landmark-manhattan';
    draw.position.copy(parts[0].mesh.position);
    draw.rotation.copy(parts[0].mesh.rotation);
    slot.add(draw);
  }
  function update() {
    active.length=0;
    for(const s of towers)if(s.mesh?.visible)active.push(s);
    if(!active.length&&!host)return;
    if(!host?.visible||host.parent!==slot)setHost(active.find(s=>s.site.id!=='one-wtc')?.mesh);
    if(active.length<2)return release();
    if(parts?.length!==active.length||parts.some((p,i)=>p.source!==active[i].mesh.geometry))assemble();
    const out=draw.geometry.attributes.position;
    let changed=false;
    draw.position.y=parts[0].mesh.position.y;
    for(const part of parts) {
      const {mesh,source,first}=part,pos=source.attributes.position;
      // Streaming restores distance visibility at the start of each tick.
      // Only the joined mesh submits these triangles while the pass is active.
      mesh.visible=false;
      const dy=mesh.position.y-draw.position.y;
      if(part.dy===dy&&part.version===pos.version)continue;
      part.dy=dy;
      part.version=pos.version;
      changed=true;
      if(first===0) {
        out.array.set(pos.array);
        continue;
      }
      mesh.updateMatrix();
      draw.updateMatrix();
      const matrix=draw.matrix.clone().invert().multiply(mesh.matrix);
      const point=new T.Vector3();
      for(let j=0;j<pos.count;j++) {
        point.fromBufferAttribute(pos,j).applyMatrix4(matrix);
        out.setXYZ(first+j,point.x,point.y,point.z);
      }
    }
    if(changed) {
      out.needsUpdate=true;
      draw.geometry.computeBoundingSphere();
    }
  }
  function dispose() {
    release();
    slot?.removeFromParent();
    host=undefined;
    active.length=towers.length=0;
  }
  return {update,dispose};
}

export function gameLandmarks(group, utm, nightK=0, getHeight=()=>0, ctx) {
  const material=new T.MeshBasicMaterial({name:'world-painted',vertexColors:true,side:T.DoubleSide});
  const sun=nightK===0 && ctx?.sunDirection;
  const cloud=T.MathUtils.clamp(ctx?.air?.cover||0,0,1);
  const shadows=!!(sun && ctx.quality?.cityShadows && !cloud);
  const sites=landmarkSites.map(site=>{
    const {lon,lat,bearing}=site;
    const [x,north]=utm.fwd(lon,lat);
    const [a,n]=utm.fwd(lon-.00001,lat), [b,N]=utm.fwd(lon+.00001,lat);
    const angle=Math.atan2(N-n,b-a), az=bearing*Math.PI/180;
    return {site,x,z:-north,angle,cos:Math.cos(angle-az),sin:Math.sin(angle-az),mesh:null};
  }).filter(s=>Number.isFinite(s.x) && Number.isFinite(s.z));
  const towers=manhattanTowers(sites,group,material);
  // The city tests thousands of anchors, including tiles that arrive before
  // the first landmark frame. Index the same broad phase independently of LOD.
  const bands=new Map();
  for(const s of sites) {
    for(let i=Math.floor((s.x-1500)/3000);i<=Math.floor((s.x+1500)/3000);i++) {
      if(!bands.has(i)) bands.set(i,[]);
      bands.get(i).push(s);
    }
  }
  function excludes(x,z) {
    const band=bands.get(Math.floor(x/3000));
    if(!band)return false;
    for(const s of band) {
      const dx=x-s.x, dz=z-s.z;
      if (Math.abs(dx)>1500 || Math.abs(dz)>1500) continue;
      const [w,d,offset=0]=s.site.bounds;
      const u=dx*s.cos-dz*s.sin, v=dx*s.sin+dz*s.cos;
      if(Math.abs(u)<=w && Math.abs(v-offset)<=d) return true;
      if(s.site.parts) for(const [cx,cz,rx,rz] of s.site.parts) {
        if(Math.abs(u-cx)<=rx && Math.abs(v-cz)<=rz) return true;
      }
      if(s.site.queens) for(const [east,south,width] of s.site.queens) {
        if(Math.max(Math.abs(u-east),Math.abs(v-south))<=width/2+2) return true;
      }
    }
    return false;
  }
  function remove(s) {
    s.mesh.removeFromParent();
    s.mesh.geometry.dispose();
    s.mesh=null;
  }
  function settle(s) {
    const height=getHeight(s.x,s.z);
    if(!Number.isFinite(height))return;
    s.mesh.position.y=height;
    const g=s.mesh.geometry, bases=g.userData.footings;
    if(!bases || (s.sampled===height && --s.refresh>0))return;
    s.sampled=height;
    s.refresh=60;
    const cs=Math.cos(s.angle),sn=Math.sin(s.angle);
    const pos=g.attributes.position;
    let changed=false;
    for(const b of bases) {
      const ground=(x,z)=>getHeight(s.x+cs*x+sn*z,s.z-sn*x+cs*z)-height;
      let sample=ground(b.x,b.z);
      if(b.walls)for(const [x,z] of b.walls)sample=Math.max(sample,ground(x,z)+b.clear);
      const h=b.dx!==undefined ? T.MathUtils.clamp(sample,-b.maxRise,b.maxRise) :
        b.weights ? Math.min(b.maxRise,sample) : sample;
      const delta=h-(b.offset||0);
      if(!Number.isFinite(delta)||Math.abs(delta)<.03)continue;
      const p=pos.array;
      if(b.indices) {
        for(const i of b.indices)p[i]+=delta;
      } else if(b.dx!==undefined) {
        for(let i=b.first;i<b.end;i+=3)p[i+1]+=delta*Math.max(0,p[i]*b.dx+p[i+2]*b.dz);
      } else {
        for(let i=b.first+1,k=0;i<b.end;i+=3,k++)p[i]+=delta*(b.weights?.[k]??1);
      }
      b.offset=h;
      changed=true;
    }
    if(changed) {
      pos.needsUpdate=true;
      g.computeBoundingSphere();
    }
  }
  // The first landmark of a flight can appear hours after the loading
  // screen. Link its program some seconds ahead, or that frame waits for it.
  let linked=false;
  function link() {
    // Behind the loading screen the first mesh is linked with the scene.
    // One which is still too far away then is linked right after it.
    if(ctx&&!ctx.playable)return;
    linked=true;
    if(!ctx?.precompile||!ctx.renderer?.isWebGLRenderer)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(new Float32Array(9),3));
    g.setAttribute('color',new T.BufferAttribute(new Uint8Array(9),3,true));
    const stand=new T.Mesh(g,material);
    stand.castShadow=shadows;
    try {Promise.resolve(ctx.precompile(stand,false)).catch(()=>{});}
    catch {} // The first draw links it, as before.
  }
  function stream(point) {
    let next, detail, closest=Infinity;
    for(const s of sites) {
      const d=(point.x-s.x)**2+(point.z-s.z)**2;
      if(!linked&&d<30000**2)link();
      if(s.mesh) {
        if(d>24000**2) { remove(s); continue; }
        s.mesh.visible=d<20000**2;
        if(!s.mesh.visible) continue;
        settle(s);
      } else if(d>=18000**2) continue;
      if(d>=closest) continue;
      let near=true;
      if(s.site.detailM) {
        const ground=s.mesh?.position.y ?? getHeight(s.x,s.z);
        const above=Math.max(0,(point.altitudeM-ground)||0);
        const range=s.site.detailM*(s.mesh && s.detail ? 1.25 : 1);
        near=d+above*above<range*range;
      }
      if(s.mesh && s.detail===near) continue;
      next=s;
      closest=d;
      detail=near;
    }
    if(!next) return;
    // At most one build per frame. Keep the object and shared material when
    // crossing an LOD boundary, and release the previous buffers immediately.
    // The finished mesh has a grid rotation. Where the live sun turns with
    // the grid (environment.js), it has the same bearing at every site, and
    // the baked light stays right when a long flight changes its origin. A
    // sun fixed in the grid needs the rotation undone.
    let light;
    if(sun) {
      const turn=ctx.sunTurns?0:next.angle,c=Math.cos(turn),s=Math.sin(turn);
      light={x:c*sun.x-s*sun.z,y:sun.y,z:s*sun.x+c*sun.z,cloud};
    }
    const geometry=landmarkGeometry(next.site,nightK,detail,light);
    next.detail=detail;
    next.sampled=undefined;
    if(next.mesh) {
      next.mesh.geometry.dispose();
      next.mesh.geometry=geometry;
      settle(next);
      return;
    }
    const mesh=next.mesh=new T.Mesh(geometry,material);
    mesh.castShadow=shadows;
    mesh.name='world-landmark-'+next.site.id;
    mesh.position.set(next.x,0,next.z);
    mesh.rotation.y=next.angle;
    settle(next);
    group.add(mesh);
  }
  function update(point) {
    stream(point);
    towers.update();
  }
  function dispose() {
    towers.dispose();
    for(const s of sites) if(s.mesh) remove(s);
    sites.length=0;
    bands.clear();
    material.dispose();
  }
  return {update,excludes,dispose};
}
