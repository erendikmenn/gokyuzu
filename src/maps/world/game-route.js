import { AIRLINER_MASS } from '../../aircraft/airliner-mass.js';
import { isPavedSurface } from '../world-airports/runways.js';
import { bearing, distanceM, R, RAD } from '../world-airports/geo.js';
import { departureVectors } from '../../nav/arrival.js';
import { landingEnds } from '../../flight/assist.js';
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

export function routeWarning(runways,aircraft,spawn,unlimited=false) {
  if(!runways?.airports?.[1]||!aircraft)return '';
  const warnings=[];
  if(!candidates(runways,aircraft.category,aircraft.id).length)
    warnings.push($t('Bu uçak için uygun iniş pisti doğrulanamadı. Rota meydan üzerinde biter.'));
  const estimate=!unlimited && fuelEstimate(aircraft,runways,spawn);
  if(estimate?.rangeWarning) {
    const {payload,trip,reserve,fuel}=estimate;
    const kg=n=>n.toLocaleString(LOCALE)+' kg';
    const reason=trip>fuel?$t('Yakıt yetmeyebilir.'):$t('Yedek yakıt eksik.');
    warnings.push($t`${reason} ${aircraft.name||aircraft.id} · ${kg(payload)} yükle tahmini uçuş yakıtı ${kg(trip)}, yedek ${kg(reserve)}. En fazla ${kg(fuel)} alınabilir.`);
  }
  return warnings.join(' ');
}

// A game flight plan, not published procedures. The ground stream is local:
// do not run an expensive obstacle scan over the entire intercontinental leg.
export function startWorldRoute(route,runways,spawn,destination,category,world,aircraftId) {
  const [origin,target]=runways.airports;
  if (!target || spawn?.final || !spawn || !destination) return null;
  const start = spawn.gate && world?.departureRunway || spawn;
  const dx=target.center.x-start.x, dz=target.center.z-start.z, length=Math.hypot(dx,dz);
  const heli=category==='helicopter', airliner=category==='airliner';
  const ends=candidates(runways,category,aircraftId);
  const score=e=>(target.icao==='KSFO' && e.ident==='28R'?5:0)+Math.min(e.length,3300)/1500+
    (e.dx*dx+e.dz*dz)/Math.max(1,length)+(airliner && e.width>=45?1:0);
  const end=ends.sort((a,b)=>score(b)-score(a))[0];

  route.clear();
  route.setPosition(start.x,start.z,start.heading);
  const rise=heli?680:1450, gate=heli?15000:44000;
  const cruise=Math.min(heli?5600:airliner?11900:12500,
    Math.max(origin.elevation,target.elevation)+Math.min(heli?2900:airliner?10700:8000,length*.021));
  const extended = length > gate * 2;
  if (extended) {
    const climb = Math.min(285000, length * .35);
    const point = (d,alt) => ({ x:start.x+dx*d/length, z:start.z+dz*d/length, alt });
    const mark = p => route.add(p.x,p.z,{alt:p.alt});
    if (!spawn.airborne && (!spawn.gate || start !== spawn)) {
      if (airliner) {
        for (const p of departureVectors(start,point(climb,cruise),origin.elevation)) {
          Object.assign(mark(p),p,{fixedSpd:true,fixedAlt:true});
        }
      } else {
        const runway=heli?4000:14500;
        route.add(start.x+Math.sin(start.heading)*runway,start.z-Math.cos(start.heading)*runway,
          {alt:origin.elevation+rise*.56});
      }
    }
    mark(point(climb,cruise));
    if(length>climb*2+gate) mark(point(length-climb-gate,cruise));
    if(end && !airliner)route.add(end.x-end.dx*gate,end.z-end.dz*gate,{alt:end.elevation+rise});
  }
  if (end && airliner) {
    for (const w of route.user) w.dispatch=true;
    // A distant airport is outside the local launch chart. The arrival is
    // constructed in the common projected world, never clipped to that chart.
    const altitude = extended ? cruise : spawn.altitude ?? origin.elevation;
    const speed = extended ? (altitude>7000?235:165) : spawn.speed || 130;
    route.setApproach(end,category,{dispatched:true,flight:{
      altitude, groundSpeed:speed, ias:extended?140:speed,
      agl:extended?Infinity:Math.max(0,altitude-origin.elevation), onGround:!extended&&!spawn.airborne,
      cruise:extended?cruise:Math.max(altitude,cruise)
    }});
  } else if(end) route.setApproach(end,category,{bounds:world?.region?.local});
  else route.add(target.center.x,target.center.z,{alt:target.elevation+rise});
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
export function routeLoad(spec,runways,spawn) {
  const estimate=fuelEstimate(spec,runways,spawn);
  if(!estimate)return;
  const {fuel,mass,rangeWarning}=estimate;
  return {fuel,mass,rangeWarning};
}
