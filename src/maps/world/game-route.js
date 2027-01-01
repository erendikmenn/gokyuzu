import { AIRLINER_MASS } from '../../aircraft/airliner-mass.js';
import { isPavedSurface } from '../world-airports/runways.js';
import { bearing, distanceM, R, RAD } from '../world-airports/geo.js';
import { buildApproach } from '../../nav/route.js';
import { departureVectors, clearDeparture } from '../../nav/arrival.js';
import { landingEnds } from '../../flight/assist.js';
import { clearance, margin, raise } from '../../nav/terrain-path.js';
import { $t, LOCALE } from '../../i18n/index.js';

// Oblique spherical coordinates: the selected great circle is the equator.
// The chart cut is opposite the leg midpoint. A trans-Pacific leg can cross
// ±180°, and both runway thresholds remain in a locally metric coordinate frame.
export function routeProjection(a,b) {
  const course=bearing(a,b), s=Math.sin(course), c=Math.cos(course);
  const cut=distanceM(a,b)/(2*R)-Math.PI;
  const L=a.lon*RAD, F=a.lat*RAD, C=Math.cos(F), S=Math.sin(F);
  const unit=(lon,lat)=>[Math.cos(lat)*Math.cos(lon), Math.cos(lat)*Math.sin(lon), Math.sin(lat)];
  const A=unit(L,F), east=[-Math.sin(L),Math.cos(L),0], north=[-S*Math.cos(L),-S*Math.sin(L),C];
  const D=east.map((v,i)=>s*v+c*north[i]), N=east.map((v,i)=>-c*v+s*north[i]);
  const dot=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2];
  return {
    fwd(lon,lat) {
      const p=unit(lon*RAD,lat*RAD);
      let u=Math.atan2(dot(p,D),dot(p,A));
      if (u<cut) u+=2*Math.PI;
      const v=Math.asin(Math.max(-1,Math.min(1,dot(p,N))));
      return [R*(s*u-c*v),R*(c*u+s*v)];
    },
    inv(x,n) {
      const u=(s*x+c*n)/R, v=(-c*x+s*n)/R;
      const a=Math.cos(u)*Math.cos(v), d=Math.sin(u)*Math.cos(v), k=Math.sin(v);
      const X=a*A[0]+d*D[0]+k*N[0], Y=a*A[1]+d*D[1]+k*N[1], Z=a*A[2]+d*D[2]+k*N[2];
      return {lon:Math.atan2(Y,X)/RAD, lat:Math.atan2(Z,Math.hypot(X,Y))/RAD};
    },
  };
}

function candidates(runways,category,id) {
  const target=runways.airports[1], min=category==='airliner'?2300:category==='fighter'?1800:0;
  if(!target)return [];
  const width=id==='a350'?45:category==='airliner'?35.8:0;
  const usable=new Set(target.runways.filter(r=>r.width>=width &&
    (category==='helicopter'||isPavedSurface(r.surface)))
    .flatMap(r=>r.ends.map(e=>e.ident)));
  return landingEnds(runways,min).filter(e=>e.airport===target.icao&&usable.has(e.ident));
}

// The player is told: m missing of the 300 m asked for far from the runway, less than CLOSE m over the ground anywhere,
// and height (m, by 1.5) left at the final that the autopilot no longer loses with its brakes and its longer way.
// Slopes measured with the autopilots at 0-6000 m: the least of a climb, the steepest of a descent.
const CLIMB={airliner:.05,fighter:.16,helicopter:.1}, DIVE={fighter:.32,helicopter:.107};
const LACK=90, CLOSE=60, HIGH=1500;
const HILLY=$t('İniş meydanının çevresi dağlık, otopilotun yaklaşma yolu dağları güvenle aşmıyor. Dağa yaklaşırsa tırmanıp daire çizerek bekler: o zaman elle in.');
const HILLY_OVER=$t('Rotanın sonu dağlık, otopilotun yolu dağları güvenle aşmıyor. Dağa yaklaşırsa tırmanıp daire çizerek bekler: o zaman elle uç.');
const TOO_HIGH=$t('Alçalmak için yer dar, otopilot piste yüksek gelir. Yer varsa daire çizerek alçalıp iner, yoksa pas geçer: o zaman elle in.');
// (the helicopter's AFCS does not look at the ground ahead)
const HILLY_HELI=$t('İniş meydanının çevresi dağlık. Otopilotun yaklaşma yolu dağları güvenle aşmıyor: alçalmayı elle uç.');
const TOO_HIGH_HELI=$t('Alçalmaya yer yetmiyor. Otopilot piste çok yüksek gelir: alçalmayı elle uç.');
const arrivalWarning=({relief},approach,lands=true)=>{
  const plan=relief?.plan||{};
  // (an end picked on the chart has its own way down, from where it was picked)
  const {arrival=0,high=0,down=Infinity}=approach?.least!=null ? lackOf(approach,relief?.top) : plan;
  const heli=plan.category==='helicopter';
  return arrival>LACK||down<CLOSE ? (heli?HILLY_HELI:lands?HILLY:HILLY_OVER) : high>HIGH ? (heli?TOO_HIGH_HELI:lands?TOO_HIGH:HILLY_OVER) : '';
};
/** What the way down to an approach lacks, its final included. */
function lackOf(a,top) {
  const last=top&&a?finalLack(top,a):{over:0,least:Infinity};
  return {arrival:Math.max(a?.ground||0,last.over),down:Math.min(a?.least??Infinity,last.least),high:Math.max(a?.over||0,last.over)};
}
/** The warning of the arrival once more, 180 km before it: on a long flight the first one is hours old. f: the flight, each frame, and its approach. */
export function arrivalReminder(runways) {
  const [a,b]=runways?.airports||[], far=p=>Math.hypot(p.x-b.center.x,p.z-b.center.z);
  let told=!b||far(a.center)<400000;
  return (f,approach)=>{
    if(told||far(f.position)>180000)return '';
    told=true;
    return arrivalWarning(runways,approach,!!approach);
  };
}
// km on the standard fuel, 85 % of what the autopilot flies level at 9000 m (helicopter 900-5000 m) until the tanks are dry.
const RANGE={f16:1850,f22:2150,f35:1500,kaan:2400,f4:1650,nf5:1300,uh60:450};
export function routeWarning(runways,aircraft,spawn,unlimited=false) {
  if(!runways?.airports?.[1]||!aircraft)return '';
  const warnings=[];
  const lands=candidates(runways,aircraft.category,aircraft.id).length>0;
  if(!lands)
    warnings.push($t('Bu uçak için uygun iniş pisti doğrulanamadı. Rota meydan üzerinde biter.'));
  const {departure=0,out=Infinity}=runways.relief?.plan||{};
  const hills=arrivalWarning(runways,null,lands);
  if(hills)warnings.push(hills);
  if(departure>LACK||departure>0&&out<CLOSE+20)warnings.push($t('Kalkış yolunda dağ var. Otopilotu açmadan önce tırman ve dağlardan uzaklaş.'));
  if(runways.reliefLate)warnings.push($t('Arazi verisi alınamadı. Rota dağları hesaba katmıyor: yüksekliğini kendin izle.'));
  const estimate=!unlimited && fuelEstimate(aircraft,runways,spawn);
  if(estimate?.rangeWarning) {
    const {payload,trip,reserve,fuel}=estimate;
    const kg=n=>n.toLocaleString(LOCALE)+' kg';
    const reason=trip>fuel?$t('Yakıt yetmeyebilir.'):$t('Yedek yakıt eksik.');
    warnings.push($t`${reason} ${aircraft.name||aircraft.id} · ${kg(payload)} yükle tahmini uçuş yakıtı ${kg(trip)}, yedek ${kg(reserve)}. En fazla ${kg(fuel)} alınabilir.`);
  }
  const range=!unlimited && RANGE[aircraft.id]*1000, b=runways.airports[1].center;
  if(range && spawn && Math.hypot(b.x-spawn.x,b.z-spawn.z)>range)
    warnings.push($t`Yakıt yetmeyebilir. ${aircraft.name||aircraft.id} tek depoyla güvenle yaklaşık ${RANGE[aircraft.id].toLocaleString(LOCALE)} km uçar.`);
  return warnings.join(' ');
}

/** Highest known ground (m) under the straight way between the fields, without the first and last 40 km. */
function highest(top,start,dx,dz,length) {
  let h=-Infinity;
  for(let s=40e3;s<length-40e3;s+=2000)h=Math.max(h,top(start.x+dx*s/length,start.z+dz*s/length,2000));
  return h;
}
/** Clearance missing under the final (over, m) and the smallest there is (least; 25 m do on the glide path): level from its first fix, then on the glide path. The last 3 km belong to the runway. */
function finalLack(top,{rw,points}) {
  const first=points[0], far=Math.hypot(first.x-rw.x,first.z-rw.z);
  let over=0, least=Infinity;
  for(let s=3000;s<=far;s+=300) {
    const h=Math.min(first.alt,rw.elevation+(s+300)*rw.gsTan);
    const ground=top(rw.x-rw.dx*s,rw.z-rw.dz*s,300);
    over=Math.max(over,ground+Math.min(100,margin(s)*.6)-h);
    least=Math.min(least,h-ground+CLOSE-25);
  }
  return {over,least};
}

/**
 * A fighter's or a helicopter's way from the end of its climb to the final. Its autopilot goes down to a point's height at
 * once and flies the rest of the leg level: short steps, begun as near as its slope allows, not one long leg low.
 * Without a landing end (any aircraft) the steps lead over the middle of the field `at`. The first point ends the cruise.
 */
function wayDown(from,end,at,{category,gate,rise,most,top}) {
  const heli=category==='helicopter', slope=heli?.06:category==='airliner'?.045:.07, step=!end?20000:heli?3000:6000, way=[];
  const back=d=>({x:end.x-end.dx*d,z:end.z-end.dz*d}), g=end?back(gate):at, alt=(end||at).elevation+rise;
  const first=end?buildApproach(end,category,{...g,track:end.course},null)[0]:{x:at.x,z:at.z,alt};
  const near=end&&Math.hypot(first.x-end.x,first.z-end.z), dx=g.x-from.x, dz=g.z-from.z, length=Math.hypot(dx,dz);
  const n=Math.floor(Math.min(length*.9,Math.max(0,from.alt-alt)/slope)/step);
  for(let k=n;k>0;k--)way.push({x:g.x-dx*k*step/length,z:g.z-dz*k*step/length,alt:Math.min(from.alt,alt+k*step*slope)});
  if(end||!n)way.push({...g,alt});
  if(end)for(let d=gate-step;d>near+step*.8;d-=step)way.push({...back(d),alt:Math.min(alt,first.alt+(d-near)*slope)});
  way.over=way.ground=0; way.least=Infinity;
  if(top){
    const down=raise(way,from,first,top,end||at,{dive:DIVE[category]||true,down:slope*1.2,most,up:()=>CLIMB[category]});
    const last=end?finalLack(top,{rw:end,points:[first]}):{over:0,least:Infinity};
    way.over=Math.max(down.over,last.over); way.ground=Math.max(down.ground,last.over); way.least=Math.min(down.least,last.least);
  }
  return way;
}

/** No steps at all: from here onto the approach. The same measures as a wayDown. */
function shortWay(from,end,category,top) {
  const plain=buildApproach(end,category,from,null), way=plain.slice(0,plain.findIndex(p=>p.kind==='if'||p.kind==='faf')+1), fix=way.at(-1);
  const flown=clearance(way,from,top,{near:(s,x,z)=>Math.hypot(x-end.x,z-end.z),dive:DIVE[category],up:()=>CLIMB[category]});
  const last=finalLack(top,{rw:end,points:[fix]});
  let length=0, a=from;
  for(const p of way){ length+=Math.hypot(p.x-a.x,p.z-a.z); a=p; }
  // (slowing down on the way it cannot hold its steepest descent; no longer way loses what is too much)
  const ground=Math.max(flown.over,last.over), high=from.alt-(category==='helicopter'?.1:.2)*length-fix.alt;
  return Object.assign([],{ground,over:high>0 ? Math.max(ground,HIGH+high*1.5) : ground,least:Math.min(flown.least,last.least)});
}

// A game flight plan, not published procedures. The ground stream is local.
// Heights come from the relief read before the start (route-relief.js), without it the route is as over flat land.
export function startWorldRoute(route,runways,spawn,destination,category,world,aircraftId) {
  const [origin,target]=runways.airports;
  if (!target || spawn?.final || !spawn || !destination) return null;
  const start = spawn.gate && world?.departureRunway || spawn;
  const dx=target.center.x-start.x, dz=target.center.z-start.z, length=Math.hypot(dx,dz);
  const heli=category==='helicopter', airliner=category==='airliner';
  const ends=candidates(runways,category,aircraftId);
  const score=e=>(target.icao==='KSFO' && e.ident==='28R'?5:0)+Math.min(e.length,3300)/1500+
    (e.dx*dx+e.dz*dz)/Math.max(1,length)+(airliner && e.width>=45?1:0);
  ends.sort((a,b)=>score(b)-score(a));
  let end=ends[0], steps=[];
  const lacks={departure:0,arrival:0,high:0,out:Infinity,down:Infinity};
  const terrain=runways.relief, top=terrain?.top;

  route.clear();
  route.setPosition(start.x,start.z,start.heading);
  const rise=heli?680:1450, gate=heli?15000:44000;
  const ceiling=heli?5600:airliner?11900:12500;
  let cruise=Math.min(ceiling,
    Math.max(origin.elevation,target.elevation)+Math.min(heli?2900:airliner?10700:8000,length*.021));
  // A short flight cruises low. Keep it above the mountains between the fields.
  if(top)cruise=Math.min(ceiling,Math.max(cruise,highest(top,start,dx,dz,length)+600));
  const extended = length > gate * 2, load=airliner&&loadOf(aircraftId,runways,spawn);
  if (extended) {
    const climb = Math.min(285000, length * .35);
    const point = (d,alt) => ({ x:start.x+dx*d/length, z:start.z+dz*d/length, alt });
    const mark = p => route.add(p.x,p.z,{alt:p.alt});
    if (!spawn.airborne && (!spawn.gate || start !== spawn)) {
      if (airliner) {
        const fix=point(climb,cruise);
        const out=top ? clearDeparture(start,fix,origin.elevation,top,load) : departureVectors(start,fix,origin.elevation);
        if(top){ lacks.departure=out.over; lacks.out=out.least; }
        for (const p of out) {
          Object.assign(mark(p),p,{fixedSpd:true,fixedAlt:true});
        }
      } else {
        const runway=heli?4000:14500;
        const out={x:start.x+Math.sin(start.heading)*runway,z:start.z-Math.cos(start.heading)*runway,alt:origin.elevation+rise*.56};
        if(top) {
          const from={x:start.x,z:start.z,alt:origin.elevation}, limit={near:s=>s,skip:4500,
            // (a fighter turns before the first point and gains speed there, level)
            up:s=>!heli && s>=runway-2500 && s<runway+9000 ? 0 : CLIMB[category]};
          const fix=point(climb,cruise), [turnAt,...turn]=heli ? [out] : departureVectors(start,fix,0,runway-2500,4500);
          for(const p of turn)p.alt=cruise;
          const lack=()=>({over:lacks.departure,least:lacks.out}=clearance([turn.length?{...turnAt,alt:out.alt}:out,...turn,fix],from,top,limit)).over;
          if(lack()>0){ out.alt=Math.min(cruise,out.alt+runway*.06); lack(); }
        }
        mark(out);
      }
    } else if(top && spawn.airborne) {
      // A start in the air can lie below the mountains around it: climb in circles first where they are in the way.
      const from={x:start.x,z:start.z,alt:spawn.altitude}, fix=point(climb,cruise);
      const way=airliner ? clearDeparture(start,fix,spawn.altitude,top,load,true) :
        clearance([fix],from,top,{near:s=>s+4000,up:()=>CLIMB[category]});
      if(airliner)for(const p of way)Object.assign(mark(p),p,{fixedSpd:true,fixedAlt:true});
      lacks.departure=way.over; lacks.out=way.least;
    }
    mark(point(climb,cruise));
    if(airliner && (end||!top) && length>climb*2+gate) mark(point(length-climb-gate,cruise));
    if(!airliner || !end && top) {
      const from=point(climb,cruise), at={...target.center,elevation:target.elevation};
      const down=e=>wayDown(from,e,at,{category,gate,rise,top,most:ceiling});
      let best=down(end);
      for(const e of top&&best.over>0 ? ends.slice(1) : []) {
        const way=down(e);
        if(way.over<best.over){ best=way; end=e; }
        if(best.over<=0)break;
      }
      lacks.arrival=best.ground; lacks.high=best.over; lacks.down=best.least;
      // The end of the cruise is the pilot's, like the points before it, until another end is picked. The steps below it go with the approach.
      if(end){ mark(best[0]).descent=true; steps=best.slice(1); } else if(best.length>1 || best[0].x!==at.x) best.forEach(mark);
    }
  }
  if (end && airliner) {
    for (const w of route.user) w.dispatch=true;
    // A distant airport is outside the local launch chart. The arrival is
    // constructed in the common projected world, never clipped to that chart.
    const altitude = extended ? cruise : spawn.altitude ?? origin.elevation;
    const speed = extended ? (altitude>7000?235:165) : spawn.speed || 130;
    const approach=e=>route.setApproach(e,category,{dispatched:true,terrain,flight:{
      altitude, groundSpeed:speed, ias:extended?140:speed,
      agl:extended?Infinity:Math.max(0,altitude-origin.elevation), onGround:!extended&&!spawn.airborne,
      cruise:extended?cruise:Math.max(altitude,cruise)
    }});
    let state;
    const lack=e=>{
      state=lackOf(approach(e),top);
      return state.high;
    };
    // The best end whose whole way down clears the ground, else the one that comes closest to it.
    let least=lack(end);
    Object.assign(lacks,state);
    for (const e of top&&least>0 ? ends.slice(1) : []) {
      const over=lack(e);
      if(over<least){ least=over; end=e; Object.assign(lacks,state); }
      if(over<=0)break;
    }
    if(top && route.approach.rw!==end)approach(end);
  } else if(end) {
    route.setApproach(end,category,{bounds:world?.region?.local});
    route.addSteps(steps);
  }
  else route.add(target.center.x,target.center.z,{alt:target.elevation+rise});
  // Too short for steps down: the way stays low, but the player is told of the ground in it.
  if(top && !extended && !(end && airliner)) {
    const air=spawn.airborne, at=end||target.center, way=route.waypoints.filter(p=>p.kind!=='thr'&&p.kind!=='hov');
    const flown=clearance(way,{x:start.x,z:start.z,alt:spawn.altitude??origin.elevation},top,{skip:air?0:4500,dive:DIVE[category]||true,
      near:(s,x,z)=>Math.min(air?s+4000:s,Math.hypot(x-at.x,z-at.z)),up:()=>CLIMB[category]});
    lacks.down=flown.least+CLOSE;   // (low on purpose: told where the ground beside the way is as high as the way)
  }
  // (m the best way still lacks, 0 where the ground is clear or unknown, and its smallest heights over ground out and down)
  if(terrain) {
    terrain.plan={...lacks,category};
    // Another end picked on the chart (nav/route.js, ui/map.js).
    terrain.steps=(e,from)=>{
      if(!top || e.airport!==target.icao)return null;
      // Near the field the usual short approach, where the ground and the height allow it.
      const near=Number.isFinite(from.track) && Math.hypot(from.x-e.x,from.z-e.z)<gate*2 && shortWay(from,e,category,top);
      if(near && near.over<=LACK && near.least>=200)return near;
      const way=wayDown(from,e,null,{category,gate,rise,top,most:ceiling});
      return near && near.over<=way.over ? near : way;
    };
    terrain.warn=approach=>approach?.rw.airport===target.icao ? arrivalWarning(runways,approach) : '';
    if(route.env && !airliner) {
      route.env={...route.env,terrain};
      // A reset flies from the runway again: a way down begun in the air no longer fits. (JS and WASM; planned again: once)
      terrain.reset?.();
      terrain.reset=route.on(kind=>{
        if(kind==='restart' && route.approach && route.user.length && !route.user.some(w=>w.descent))route.setApproach(route.approach.rw,category);
      });
    }
  }
  return {id:target.icao,airport:target.icao,name:target.name};
}

// Game model only. JFK–SFO in the simulator burns about 11.8 / 13.2 t
// gate to gate at high load. Fixed fuel covers taxi, climb and vectors.
// A separate reserve covers variations such as headwinds and longer approaches.
const fuelPlan = {
  a320neo: {kgPerKm:2.75, fixed:1000, reserve:2100},
  b737:    {kgPerKm:3.05, fixed:1000, reserve:2300},
  a350:    {kgPerKm:7.8,  fixed:2500, reserve:5000},
};
function fuelEstimate(spec,runways,spawn) {
  const plan=fuelPlan[spec.id], m=spec.mass || AIRLINER_MASS[spec.id];
  if(!plan||!m||!runways?.airports?.[1]||!spawn||spawn.final)return;
  const end=runways.airports[1].center, reserve=plan.reserve;
  const km=Math.hypot(end.x-spawn.x,end.z-spawn.z)/1000;
  const trip=Math.ceil((km*plan.kgPerKm+plan.fixed)/100)*100;
  const dry=m.typical-m.fuelTypical, required=trip+reserve;
  const fuel=Math.min(Math.max(required,m.fuelTypical),m.mtow-dry,m.fuelCapacity);
  return {fuel,mass:dry+fuel,rangeWarning:fuel<required,trip,reserve,payload:dry-m.empty};
}
/** How a heavy airliner climbs (terrain-path.js climbOut). */
function loadOf(id,runways,spawn) {
  const m=AIRLINER_MASS[id], mass=m && fuelEstimate({id},runways,spawn)?.mass, light={a350:205000,a320neo:65000,b737:65000}[id];
  return mass ? {big:id==='a350',heavy:Math.max(0,Math.min(1,(mass-light)/(m.mtow-light)))} : undefined;
}
export function routeLoad(spec,runways,spawn) {
  const estimate=fuelEstimate(spec,runways,spawn);
  if(!estimate)return;
  const {fuel,mass,rangeWarning}=estimate;
  return {fuel,mass,rangeWarning};
}
