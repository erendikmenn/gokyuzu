// The big map (src/ui/map.js) under a player's hands: points added, moved, put into a leg and deleted, runways approached, heights and speeds changed,
// wheel, two fingers, keys. With the real route, flight models, autopilot and runways of both maps. First each thing on its own (what lies under the
// pointer is what is taken, what is added lies under the pointer), then random hands in random flights: every state of the route can be flown and
// read, nothing unreadable is written, nothing drawn that a browser refuses. Run: node tests/big-map.test.mjs
import { readFileSync } from 'node:fs';
import { setupPage, SmallNode, Ev } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';
import { seen, Canvas } from './strict-canvas.mjs';

let clock = 1e6; performance.now = () => clock;
const page = setupPage(); readMarkup();
globalThis.Image = class { set src(v) {} };
globalThis.fetch = async () => new Response('', { status: 404 });
SmallNode.prototype.getContext = function (k) {
  if (this.tagName !== 'CANVAS' || k !== '2d') return null;
  if (!this._cv) { const self = this, c = new Canvas(); Object.defineProperties(c, { width: { get: () => self.width || 300 }, height: { get: () => self.height || 150 } }); this._cv = c.getContext('2d'); }
  return this._cv;
};
globalThis.OffscreenCanvas = Canvas;
Object.defineProperty(SmallNode.prototype, 'content', { get() { return this; } });   // (a <template>)
document.createDocumentFragment = () => document.createElement('fragment');
const box = { W: 900, H: 640 };
for (const [k, v] of [['clientWidth', () => box.W], ['clientHeight', () => box.H]]) Object.defineProperty(SmallNode.prototype, k, { get: v, configurable: true });

const { createNavMap } = await import('../src/ui/map.js');
const { createRoute } = await import('../src/nav/route.js');
const { ROUTE_SPEED } = await import('../src/nav/speed.js');
const { shared } = await import('../src/ui/shared.js');
const { REGION: { bounds: B } } = await import('../src/geo.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { rng, KT, FT } = await import('../src/missions/util.js');

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const MAPS = ['sf', 'ist'].map((m) => { const runways = json(`../data/${m}/runways.json`); return { runways, ends: runwayEnds(runways), region: json(`../data/${m}/region.json`) }; });
const SPEC = {}; for (const id of ['a320neo', 'f16', 'uh60', 'b737', 'nf5']) SPEC[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const hills = (x, z) => Math.max(0, 40 * Math.sin(x / 700) + 60 * Math.cos(z / 900) + 30);
const NONSENSE = /undefined|NaN|\bnull\b|Infinity|\[object|\bfunction\b/;
let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && (!ok || detail.length < 80) ? `  ${detail}` : ''}`); };

function open(ac, M, { start = null, W = 900, H = 640 } = {}) {
  for (const n of [...document.body.children]) n.remove(); page.window._l = []; document._l = []; Object.assign(box, { W, H });
  Object.assign(page.window, { innerWidth: W + 300, innerHeight: H + 80 }); Object.assign(shared, { mapOpen: false, runways: null });
  Object.assign(B, M.region.local);   // (as src/maps does for the map flown)
  const spec = SPEC[ac], heli = spec.category === 'helicopter', f = (heli ? createHelicopterModel : createFixedWingModel)(spec), route = createRoute(), said = [];
  const world = { runways: M.runways, region: M.region, getGroundHeight: hills, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
  f.setRoute(route); f.reset(start || { x: 2000, z: -9000, heading: 0.7, altitude: heli ? 400 : 2500, speed: spec.spawnSpeed }, world);
  const map = createNavMap({ hud: { showMessage: (t) => said.push(t) }, route }), root = map.element; map.setFlight(f, { id: ac, spec });
  const g = { map, f, route, world, spec, heli, said, root, hands: { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 } };
  const cv = root.querySelector('canvas');
  g.fire = (type, x, y, o = {}) => cv.dispatchEvent(new Ev(type, { target: cv, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, clientX: x, clientY: y, preventDefault() {}, ...o }));
  g.tap = (x, y) => { g.fire('pointerdown', x, y); g.fire('pointerup', x, y); g.frame(); };
  g.drag = (x0, y0, x1, y1) => { g.fire('pointermove', x0, y0); g.fire('pointerdown', x0, y0); for (let k = 1; k <= 6; k++) { g.fire('pointermove', x0 + (x1 - x0) * k / 6, y0 + (y1 - y0) * k / 6); g.frame(); } g.fire('pointerup', x1, y1); g.frame(); };
  g.frame = (dt = 0.3, fly = false) => { clock += dt * 1000; if (fly) { f.step(Math.min(dt, 1 / 30), g.hands, world); } map.update(dt, f, world); };
  g.at = (x, z) => { const p = map.project(x, z); return [p.x, p.y]; };
  g.buttons = (text) => root.querySelectorAll('button').filter((b) => !b.disabled && (text === undefined || b.textContent.trim() === text || b.title === text));
  g.press = (text, i = 0) => { const b = g.buttons(text)[i]; if (!b) return false; b.click(); clock += 800; g.frame(); g.frame(); return true; };
  g.key = (code) => document.body.dispatchEvent(new Ev('keydown', { code, target: document.body, preventDefault() {} }));
  g.pop = () => root.querySelector('.gkn-pop.on');
  map.open(); g.frame();
  return g;
}
const near = (a, b, e) => Math.abs(a - b) <= e;

// The world's card is drawn by the page. Only a view that the sheet round the aircraft does not fill asks for it: once, and again
// after a failure when the map is opened anew.
{
  const { MAPS: registry, useMap } = await import('../src/maps/index.js'), saved = registry.world, turn = () => new Promise(setImmediate);
  let asked = 0, card = null;
  registry.world = { id: 'world', mapImage: async () => { asked++; return card; } };
  useMap('world');
  const g = open('a320neo', MAPS[0]), picture = (r) => ({ img: new Canvas(), meta: { width: 300, height: 150, minX: -r, maxX: r, minZ: -r, maxZ: r, opaque: true } });
  await turn(); g.map.close(); const before = asked;
  const sheetAt = (x, z) => ({ geo: { lon: 0, lat: 0 }, axes: [1, 0, 0, 1, x, z], image: async () => { await turn(); return picture(60000); } });
  let sheet = sheetAt(2000, -9000);
  g.world.terrain = { chartAt: () => sheet };
  g.map.open(); for (let k = 0; k < 4; k++) { g.frame(); await turn(); }
  const inside = asked; for (let k = 0; k < 4; k++) { g.frame(); await turn(); }
  check('J on the world map: no card under a sheet that fills the view', asked === before && inside === before, `${before} ${inside} ${asked}`);
  sheet = sheetAt(400000, 400000); asked = 0;
  g.map.close(); g.map.open(); for (let k = 0; k < 5; k++) { g.frame(); await turn(); }
  check('... beside the sheet it is asked for, not in every frame', asked === 1, `${asked}`);
  card = picture(30000);
  g.map.close(); g.map.open(); for (let k = 0; k < 5; k++) { g.frame(); await turn(); }
  check('... again on the next opening after a failure', asked === 2, `${asked}`);
  g.map.close(); g.map.open(); for (let k = 0; k < 5; k++) { g.frame(); await turn(); }
  check('... and never once it is here', asked === 2, `${asked}`);
  // Nothing but the card is left where the sheet fails or hangs. (In a new flight; the clock of the page is turned by hand.)
  for (const [name, image] of [['fails', async () => null], ['never comes', () => new Promise(() => {})]]) {
    const timers = [], real = globalThis.setTimeout; globalThis.setTimeout = (fn, ms) => (ms === 3000 ? timers.push(fn) : real(fn, ms));
    try {
      g.map.close(); registry.world = { id: 'world', mapImage: async () => { asked++; return null; } }; useMap('world');
      sheet = { ...sheetAt(2000, -9000), image }; asked = 0;
      g.map.open(); for (let k = 0; k < 5; k++) { g.frame(); await turn(); }
      const early = asked; for (const fn of timers) fn(); for (let k = 0; k < 5; k++) { g.frame(); await turn(); }
      check(`... under a sheet that ${name}`, asked === 1 && early === (name === 'fails' ? 1 : 0), `${early} ${asked}`);
    } finally { globalThis.setTimeout = real; }
  }
  let routes = 0, files = 0;
  g.map.close(); registry.world = { id: 'world', mapImage: 'picture', routeChart: async () => { routes++; return null; } }; useMap('world');
  const get = globalThis.fetch; globalThis.fetch = async (u) => { if (/picture/.test(u?.url ?? u)) files++; return get(u); };
  g.map.setFlight(g.f, { id: 'a320neo', spec: g.spec }); await turn(); globalThis.fetch = get;
  check("the route's background and a map's own picture are asked for with the flight", routes === 1 && files > 0, `${routes} ${files}`);
  registry.world = saved; useMap('sf');
}

// A rearm call adds one temporary point to both charts, never an LNAV leg.
{
  const g = open('f16', MAPS[0], { W:800,H:560 });
  g.tap(460,230);
  const original = JSON.stringify(g.route.waypoints);
  const base = { x:g.f.position.x + 15300,z:g.f.position.z + 12000,icao:'BASE' };
  const mini = new Canvas(214,214).getContext('2d');
  const paint = () => g.map.drawMinimapOverlay(mini, x=>x, z=>z, .01, 214);
  g.map.close();
  g.map.setReturnBase(base);
  g.map.open(); g.frame();
  const [x,y] = g.at(base.x,base.z);
  check('rearm field framed and labelled on open', x>0 && x<800 && y>0 && y<560 && seen.words.has('BASE · İKMAL'));
  paint();
  check('off-screen base code on minimap',seen.words.has('BASE'));
  g.map.lookAt(base.x,base.z,.15); g.frame();
  g.map.setReturnBase(base);
  g.map.close(); g.map.open(); g.frame();
  check('amendment preserves chart zoom and position',near(g.at(base.x,base.z)[0],400,1));
  g.map.setReturnBase(null);
  seen.words.delete('BASE'); seen.words.delete('BASE · İKMAL');
  g.frame(); paint();
  check('removing a rearm marker keeps the original flight plan', !seen.words.has('BASE') && !seen.words.has('BASE · İKMAL') && JSON.stringify(g.route.waypoints)===original);
}

// A pilot fitting the map in cruise must still see both airports after
// passing the departure fixes. Use the actual button at desktop and phone sizes.
{
  const { MAPS: registry, useMap } = await import('../src/maps/index.js');
  const saved = registry.world;
  let requests=0, draws=0;
  registry.world = { id:'world', arrival:{ icao:'KLAX' }, chartTowns(){
    requests++;
    return () => { draws++; };
  } };
  useMap('world');
  try {
    const flight = structuredClone(MAPS[0]);
    const ends = [{ x:0,z:0 }, { x:372000,z:411000 }];
    flight.runways.airports = ends.map((center,i) => ({
      ...flight.runways.airports[i], icao:i?'KLAX':'KSFO', center, runways:[]
    }));
    flight.region.local = { minX:-300000,maxX:720000,minZ:-300000,maxZ:720000 };
    for (const [W,H] of [[970,665],[320,478],[500,215]]) {
      requests=draws=0;
      const g = open('a320neo',flight,{ W,H,start:{ x:264000,z:305000,altitude:8000,speed:220,heading:2.3 } });
      const local=requests===0;
      g.tap(W*.7,H*.57);
      const before = JSON.stringify(g.route.waypoints), count = g.route.waypoints.length;
      const fit = g.press('Tüm harita / rota');
      const screen = ends.map(p=>g.at(p.x,p.z));
      const visible = screen.every(([x,y])=>x>=50 && y>=0 && x<50+W && y<H);
      check('whole route still includes the departure '+W+'x'+H,
        fit && visible && count===1 && JSON.stringify(g.route.waypoints)===before,JSON.stringify(screen));
      const visibleCalls=draws;
      g.key('Escape');g.frame();
      if(g.map.isOpen){g.key('Escape');g.frame();}
      g.map.drawMinimapOverlay(new Canvas().getContext('2d'),x=>x/1000,z=>z/1000);
      const quiet=!g.map.isOpen && requests===visibleCalls && draws===visibleCalls;
      g.map.open();g.frame();
      check('towns only on the open route '+W+'x'+H,
        local && visibleCalls>0 && quiet && draws>visibleCalls && JSON.stringify(g.route.waypoints)===before,
        [local,visibleCalls,quiet,requests,draws].join(' '));
    }
    // At this landscape height the four live controls sit on top of
    // the chart in two columns, with two long rulers below the route.
    for (const [from,to,x,z] of [['EGLL','EDDF',649000,133000],['LTFM','LFPG',-2100000,-820000]]) {
      const W=247,H=183;
      const sample=structuredClone(flight);
      sample.region.local={minX:-3500000,maxX:3500000,minZ:-3500000,maxZ:3500000};
      sample.runways.airports[0].icao=from;
      Object.assign(sample.runways.airports[1],{icao:to,center:{x,z}});
      registry.world.arrival.icao=to;
      const g=open('a320neo',sample,{W,H,start:{x:0,z:0,heading:1.5,altitude:880,speed:125}});
      g.map.close();
      Object.assign(page.window,{innerWidth:500,innerHeight:263});
      const controls=g.root.querySelector('.gkn-ctl');
      Object.assign(controls,{offsetLeft:162,offsetTop:8,offsetWidth:77,offsetHeight:77});
      const c=g.root.querySelector('canvas').getContext('2d'),fill=c.fillText,labels=new Map();
      c.fillText=function(s,x,y){
        if(s===from || s===to)labels.set(s,{x,y,right:x+this.measureText(s).width});
        fill.call(this,s,x,y);
      };
      g.route.add(x*.35,z*.35);
      g.route.add(x,z);
      g.map.open();
      g.press('Tüm harita / rota');
      const visible=[...labels.values()].every(a=>a.y+7<H-71 && (a.right<controls.offsetLeft || a.y-7>85));
      const tip=g.at(x,z);
      check('compact chart clears controls and scale '+from+' '+to,labels.size===2 && visible && tip[0]+14<162,
        JSON.stringify([tip,...labels]));
      g.map.close();
    }
  } finally {
    if (saved) registry.world=saved;
    else delete registry.world;
    useMap('sf');
  }
}


// Reopening a map at the same coordinates must resume a cancelled fetch
// even when the cached sheet is exactly aligned to the last frame.
{
  const { MAPS: registry, useMap } = await import('../src/maps/index.js');
  const saved = registry.world, jobs=[];
  registry.world = { id:'world' };
  useMap('world');
  try {
    globalThis.irtifaHasAsset=name=>name.startsWith('s2/');
    globalThis.irtifaSurface=(name,signal)=>new Promise(resolve=>jobs.push({name,signal,resolve}));
    const g=open('a320neo',MAPS[0]);
    const chart={image:'bay-map',axes:[1,0,0,1,2000,-9000],geo:{lon:-118.27,lat:34.06},fields:[]};
    g.world.terrain={chartAt:()=>chart};
    g.map.lookAt(2000,-9000,1/13);
    for(let i=0;i<5;i++)g.frame();
    const initial=jobs.length;
    g.map.close();
    check('J cancels a pending district when closed',initial>0 && jobs.every(r=>r.signal.aborted));
    g.frame();
    g.map.open();
    for(let i=0;i<5;i++)g.frame();
    const live=jobs.filter(r=>!r.signal.aborted);
    check('J resumes a stationary district with no wheel or pan',live.length>0 && live.every(r=>jobs.slice(0,initial).some(t=>t.name===r.name)));
    g.map.close();
    for(const r of jobs)r.resolve(null);
    await new Promise(setImmediate);

    // A full network outage at one coordinate must not cause requests on
    // every draw, but a deliberate close and reopen can retry both sheets.
    delete globalThis.irtifaSurface;
    globalThis.irtifaHasAsset=()=>false;
    const { movingChart }=await import('../src/maps/world/game-chart.js');
    const grid={inv:(x,n)=>({lon:x/111320,lat:n/111132}),fwd:(x,n)=>[x*111320,n*111132]};
    let local=0,wide=0;
    globalThis.irtifaAtlas=async tile=>{if(tile.wholePage)wide++;else local++;return null;};
    const chartAt=movingChart(grid),chartAround=movingChart(grid,430000);
    const lost=open('a320neo',MAPS[0]);
    lost.world.terrain={chartAt,chartAround};
    lost.map.lookAt(2000,-9000,1/95);
    const settle=async()=>{for(let i=0;i<6;i++){lost.frame();await new Promise(setImmediate);}};
    await settle();
    const first={local,wide};
    await settle();
    check('J does not spam absent pages',local>0 && wide>0 && local===first.local && wide===first.wide,JSON.stringify([first,local,wide]));
    lost.map.close();lost.frame();lost.map.open();
    await settle();
    check('J retries both failed charts without panning',local===first.local*2 && wide===first.wide*2,JSON.stringify([first,local,wide]));
    lost.map.close();chartAt.dispose();chartAround.dispose();

    // Four pages straddle this chart centre in both layers. Only the
    // northwest quadrant arrives. A redraw must not retry, an explicit
    // reopen must request only the three holes and retain the old image.
    const calls=[new Map(),new Map()];
    let retry=false;
    globalThis.irtifaAtlas=async tile=>{
      const counts=calls[+!!tile.wholePage];
      const key=tile.x+'/'+tile.y;
      counts.set(key,(counts.get(key)||0)+1);
      if(!retry && counts.size!==1)return null;
      return {width:512,height:512,close(){}};
    };
    const near=movingChart(grid),far=movingChart(grid,430000);
    const partial=open('a320neo',MAPS[0]);
    partial.world.terrain={chartAt:near,chartAround:far};
    partial.map.lookAt(2000,-9000,1/95);
    const cycle=async()=>{for(let i=0;i<12;i++){partial.frame();await new Promise(setImmediate);}};
    await cycle();
    const point={x:2000,z:-9000};
    const before=await Promise.all([near(point).image(),far(point).image()]);
    check('partial J keeps the backing under unavailable pages',before.every(m=>m?.img&&!m.meta.opaque));
    const total=m=>[...m.values()].reduce((a,b)=>a+b,0);
    check('J partial sheets settle with one fetch per quadrant',calls.every(m=>m.size===4 && total(m)===4));
    partial.map.close();partial.frame();retry=true;partial.map.open();
    await cycle();
    const after=await Promise.all([near(point).image(),far(point).image()]);
    check('J fills only missing quarters on reopen',calls.every(m=>total(m)===7 && [...m.values()][0]===1),
      JSON.stringify(calls.map(m=>[...m.values()])));
    check('J retains the original partial canvas during recovery',
      after.every((m,i)=>m?.meta.opaque && m.img===before[i]?.img));
    partial.map.close();partial.frame();partial.map.open();
    await cycle();
    check('J retains complete sheets on subsequent opens',calls.every(m=>total(m)===7));
    // Fly into another sheet with J closed. The HUD has one quadrant
    // before connectivity returns. The very first J open must repair it.
    partial.map.close();
    const moved={x:-2000,z:9000};
    Object.assign(partial.f.position,moved);
    calls[0].clear();retry=false;
    const incoming=near(moved), hud=await incoming.image();
    retry=true;
    await cycle();
    check('HUD does not retry missing pages while J stays closed',
      !hud.meta.opaque && total(calls[0])===4);
    partial.map.open();
    await cycle();
    const repaired=await incoming.image();
    check('first J open after a region change completes the HUD sheet',
      repaired?.img===hud.img && repaired.meta.opaque &&
      total(calls[0])===7 && [...calls[0].values()][0]===1,JSON.stringify([...calls[0]]));
    // If J opens while the HUD is still fetching pages, keep that single
    // recovery opportunity until the first result is known.
    const delayed=async ({x,z},{close=false,online=true,empty=false}={})=>{
      partial.map.close();
      Object.assign(partial.f.position,{x,z});
      const counts=new Map();
      let release;
      const wait=new Promise(resolve=>{release=resolve;});
      globalThis.irtifaAtlas=async tile=>{
        if(!tile.wholePage){
          const key=tile.x+'/'+tile.y;
          const tries=(counts.get(key)||0)+1;
          counts.set(key,tries);
          if(tries===1 && (empty || counts.size>1)){await wait;return null;}
          if(tries>1 && !online)return null;
        }
        return {width:512,height:512,close(){}};
      };
      const incoming=near({x,z}),pending=incoming.image();
      partial.map.open();
      await cycle();
      if(close)partial.map.close();
      const initial=total(counts);
      release();
      const hud=await pending;
      await cycle();
      await cycle();
      return {initial,hud,counts,requests:[...counts.values()]};
    };
    const completedLate=await delayed({x:9000,z:-9000});
    check('J opened during a HUD load repairs the three late gaps once',
      completedLate.initial===4 && completedLate.hud.meta.opaque && completedLate.requests.join()==='1,2,2,2',completedLate.requests.join());
    const offline=await delayed({x:-9000,z:9000},{online:false});
    check('late gaps do not loop if the J repair also fails',
      !offline.hud.meta.opaque && offline.requests.join()==='1,2,2,2',offline.requests.join());
    const closed=await delayed({x:9000,z:-9000},{close:true});
    check('closing J before HUD completion forfeits the queued repair',
      !closed.hud.meta.opaque && closed.requests.join()==='1,1,1,1',closed.requests.join());
    const lateEmpty=await delayed({x:-9000,z:9000},{empty:true});
    check('an empty HUD result after J opens can recover without closing',
      !lateEmpty.hud && lateEmpty.requests.join()==='2,2,2,2' &&
      (await near(partial.f.position).image())?.meta.opaque,lateEmpty.requests.join());
    const outage=await delayed({x:9000,z:-9000},{empty:true,online:false});
    check('an empty late repair is attempted only once',
      !outage.hud && outage.requests.join()==='2,2,2,2',outage.requests.join());
    for(let i=0;i<2;i++){
      partial.map.close();partial.frame();partial.map.open();
      await cycle();await cycle();
    }
    check('each later open in an outage gets just one new request per quadrant',
      [...outage.counts.values()].join()==='4,4,4,4',[...outage.counts.values()].join());
    partial.map.close();near.dispose();far.dispose();
    delete globalThis.irtifaAtlas;
  } finally {
    delete globalThis.irtifaSurface;
    delete globalThis.irtifaHasAsset;
    if (saved) registry.world=saved;
    else delete registry.world;
    useMap('sf');
  }
}

// Picking, panning and zooming must be the exact inverse of the drawn
// chart at a rotated transcontinental arrival, with both signs of turn.
for (const yaw of [-2.38,2.35]) {
  const g=open('a320neo',MAPS[0]), {map,route}=g;
  const c=Math.cos(yaw), s=Math.sin(yaw);
  const chart={image:'bay-map',axes:[c,-s,s,c,2000,-9000],fields:[]};
  g.world.terrain={chartAt:()=>chart};
  map.lookAt(2000,-9000,.05);g.frame();
  const point=g.at(2000+1000*c,-9000-1000*s);
  const upright=near(point[0],500,1e-6)&&near(point[1],320,1e-6);
  g.tap(330,210);
  const w=route.waypoints[0];
  const at=(x,y)=>near(g.at(w.x,w.z)[0],x,1e-6)&&near(g.at(w.x,w.z)[1],y,1e-6);
  const click=at(330,210);
  g.drag(330,210,410,270);const move=at(410,270);
  g.fire('wheel',410,270,{deltaY:-220,deltaMode:0});g.frame();
  const zoom=at(410,270);
  g.drag(95,535,141,505);const pan=at(456,240);
  check('rotated arrival chart '+yaw, upright&&click&&move&&zoom&&pan,
    [upright,click,move,zoom,pan].join(' '));
}

{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); }, g = open('a320neo', MAPS[0]), { map, route } = g;
  map.lookAt(2000, -9000, 0.05); g.frame();
  const P = [[300, 200], [520, 180], [640, 420]];
  for (const p of P) g.tap(...p);
  say(`three touches: three points (${route.waypoints.length})`, route.waypoints.length === 3 && route.waypoints.every((w, i) => { const [x, y] = g.at(w.x, w.z); return near(x, P[i][0], 1e-6) && near(y, P[i][1], 1e-6); }));
  g.drag(300, 200, 350, 260); say('a point drawn away lies under the pointer', route.waypoints.length === 3 && near(g.at(route.waypoints[0].x, route.waypoints[0].z)[0], 350, 1e-6) && near(g.at(route.waypoints[0].x, route.waypoints[0].z)[1], 260, 1e-6));
  const [a, b] = [g.at(route.waypoints[1].x, route.waypoints[1].z), g.at(route.waypoints[2].x, route.waypoints[2].z)], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ids = route.waypoints.map((w) => w.id);
  g.drag(...mid, mid[0] + 90, mid[1] - 30); say('the middle of a leg drawn away: a point between its ends', route.waypoints.length === 4 && route.waypoints[1].id === ids[1] && route.waypoints[3].id === ids[2] && near(g.at(route.waypoints[2].x, route.waypoints[2].z)[0], mid[0] + 90, 1e-6));
  const before = [map.project(0, 0), map.project(1000, 1000)]; g.drag(100, 500, 190, 540); const after = [map.project(0, 0), map.project(1000, 1000)]; say('the empty map drawn away: it goes with the pointer, no point', route.waypoints.length === 4 && near(after[0].x - before[0].x, 90, 1e-6) && near(after[1].y - before[1].y, 40, 1e-6));
  // the wheel and two fingers keep the place under them
  const w = route.waypoints[1], [px, py] = g.at(w.x, w.z); g.fire('wheel', px, py, { deltaY: -240, deltaMode: 0 }); g.frame(); say('the wheel zooms at the pointer', near(g.at(w.x, w.z)[0], px, 1e-6) && near(g.at(w.x, w.z)[1], py, 1e-6));
  g.fire('pointerdown', 300, 300, { pointerType: 'touch' }); g.fire('pointerdown', 500, 300, { pointerType: 'touch', pointerId: 2, isPrimary: false }); const s0 = map.project(1000, 0).x - map.project(0, 0).x;
  g.fire('pointermove', 250, 300, { pointerType: 'touch' }); g.fire('pointermove', 550, 300, { pointerType: 'touch', pointerId: 2, isPrimary: false }); say('two fingers apart: that much larger', near((map.project(1000, 0).x - map.project(0, 0).x) / s0, 1.5, 1e-6)); g.fire('pointerup', 250, 300, { pointerType: 'touch' }); g.fire('pointerup', 550, 300, { pointerType: 'touch', pointerId: 2, isPrimary: false }); g.frame();
  say('and no point where they were', route.waypoints.length === 4 && !g.pop());
  // a point's card
  map.lookAt(2000, -9000, 0.05); g.frame(); const q = () => route.waypoints[1]; g.tap(...g.at(q().x, q().z)); say(`a touch on a point: its card (${g.pop()?.textContent})`, /^Nokta 2Önceki noktadan [\d.,]+ NM · \d{3}°İrtifa/.test(g.pop()?.textContent.trim() || ''));
  const step = (row, dir) => g.pop().querySelectorAll('.gkn-altrow')[row].querySelectorAll('button')[dir].click(), alt0 = route.altFor(q()); step(0, 1); say('irtifa +: 500 ft more, this point only', near(route.altFor(q()) - alt0, 500 * FT, 1) && route.waypoints[2].alt === null); step(0, 0); step(0, 0); say('−: down again', near(alt0 - route.altFor(q()), 500 * FT, 1));
  for (let k = 0; k < 200; k++) step(0, 1); say('up to 39.000 ft', near(q().alt / FT, 39000, 1)); for (let k = 0; k < 200; k++) step(0, 0); say('down to 1.000 ft', near(q().alt / FT, 1000, 1)); g.pop().querySelectorAll('.gkn-altrow')[0].querySelector('b').click(); say('a touch on it: the route\'s own height', q().alt === null);
  step(1, 1); const v1 = q().spd / KT; step(1, 0); say(`hız + and − (${v1} kt)`, near(v1 - q().spd / KT, 10, 0.01)); for (let k = 0; k < 90; k++) step(1, 1); const R = ROUTE_SPEED.airliner; say('to the fastest', near(q().spd, R.max * KT, 0.01)); for (let k = 0; k < 90; k++) step(1, 0); say('to the slowest', near(q().spd, R.min * KT, 0.01));
  g.frame(1); g.frame(1); g.key('Escape'); say('Esc: the card goes, the map stays', !g.pop() && map.isOpen); g.tap(100, 600); say('then a touch adds again', route.waypoints.length === 5); g.key('Delete'); say('Delete takes the last one', route.waypoints.length === 4);
  g.tap(...g.at(q().x, q().z)); g.tap(120, 560); say('a touch beside an open card only closes it', !g.pop() && route.waypoints.length === 4);
  g.tap(...g.at(q().x, q().z)); g.press('Sil'); say('"Sil"', route.waypoints.length === 3 && !g.pop());
  say('"Rotayı uç"', g.press('Rotayı uç') && g.f.autopilot.on && g.f.autopilot.lnav && g.said.at(-1) === 'Otopilot rotada: LNAV' && !g.buttons('Rotayı uç').length);
  const last = route.waypoints[2]; g.tap(...g.at(last.x, last.z)); g.press('Direkt git'); say('"Direkt git": the points before it go', route.waypoints.length === 1 && route.activeWaypoint.id === last.id && g.f.autopilot.lnav);
  say('"Rotayı temizle"', g.press('Rotayı temizle') && !route.waypoints.length && /Rota yok/.test(g.root.textContent)); g.key('Escape'); say('Esc closes', !map.isOpen && !shared.mapOpen);
  check('the map: points, legs, wheel, fingers, a point\'s card, the keys', !no.length, no.join(' · '));
}
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); }; let n = 0, closed = 0;
  for (const M of MAPS) for (const ac of ['a320neo', 'f16', 'uh60']) for (const e of M.ends) {
    const { minX, maxX, minZ, maxZ } = M.region.local, g = open(ac, M, { start: { x: Math.min(maxX, Math.max(minX, e.x - e.dx * 20000 + 4000)), z: Math.min(maxZ, Math.max(minZ, e.z - e.dz * 20000)), heading: Math.atan2(e.dx, -e.dz), altitude: ac === 'uh60' ? 400 : 1500, speed: SPEC[ac].spawnSpeed } }), at = `${ac}, ${e.name}`;
    g.map.lookAt(e.x, e.z, 0.09); g.frame(); g.tap(...g.at(e.x + e.dx * 60, e.z + e.dz * 60)); n++;
    const t = g.pop()?.textContent || ''; say(`${at}: its card (${t.slice(0, 60)})`, t.includes(`Pist ${e.ident}`) && t.includes(`${Math.round(e.length).toLocaleString('de-DE')} m`));
    if (e.landing === false) { closed++; say(`${at}: departures only`, !g.buttons('Bu piste yaklaş').length && /inişe kapalı/.test(t)); continue; }
    say(`${at}: "Bu piste yaklaş"`, g.press('Bu piste yaklaş') && g.route.approach?.name === e.name && g.route.hasActive && g.f.autopilot.on && g.f.autopilot.lnav && /yaklaşması/.test(g.said.at(-1)));
    const P = g.route.waypoints, all = P.concat(g.f.position); say(`${at}: all of it on the map`, all.every((w) => { const [x, y] = g.at(w.x, w.z); return x > -1 && x < 901 && y > -1 && y < 641; }));
    say(`${at}: ends at the runway`, Math.hypot(P.at(-1).x - e.x, P.at(-1).z - e.z) < 400 && P.every((w) => [w.x, w.z].every(Number.isFinite)) && !NONSENSE.test(g.root.textContent));
    say(`${at}: "Yaklaşmayı kaldır"`, g.press('Yaklaşmayı kaldır') && !g.route.approach && !g.route.waypoints.length);
  }
  check(`"Bu piste yaklaş" at all ${n} runway ends of both maps, three aircraft (${closed} for departures only)`, !no.length && n > 60, no.slice(0, 6).join(' · '));
}
{
  const wrong = new Map(), note = (k, w) => { if (!wrong.has(k)) wrong.set(k, w); }, did = {}; let steps = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed * 7919), pick = (a) => a[Math.floor(r() * a.length)], ac = pick(Object.keys(SPEC)), M = pick(MAPS), ground = r() < 0.2, [W, H] = pick([[900, 640], [360, 260], [1700, 1000], [600, 300]]), log = [];
    const e0 = pick(M.ends), g = open(ac, M, { W, H, start: ground ? { x: e0.x + e0.dx * 100, z: e0.z + e0.dz * 100, heading: Math.atan2(e0.dx, -e0.dz) } : null }), { route, map, f } = g;
    for (let i = 0; i < 120; i++) {
      const act = pick(['tap', 'tap', 'tap', 'wpt', 'wpt', 'drag', 'drag', 'button', 'button', 'button', 'wheel', 'pinch', 'key', 'rw', 'fly', 'fly', 'size', 'lost']), x = r() * W, y = r() * H; did[act] = (did[act] || 0) + 1; log.push(act); steps++;
      try {
        if (!map.isOpen) { map.open(); g.frame(); }
        if (act === 'tap') g.tap(x, y); else if (act === 'wpt' && route.length) { const w = pick(route.waypoints), p = g.at(w.x, w.z); if (r() < 0.5) g.tap(...p); else g.drag(...p, x, y); }
        else if (act === 'drag') g.drag(x, y, r() * W, r() * H); else if (act === 'button') { const b = pick(g.buttons()); log.push(b.textContent.trim() || b.title); b.click(); clock += pick([50, 900]); g.frame(); }
        else if (act === 'wheel') { g.fire('wheel', x, y, { deltaY: (r() - 0.5) * 900, deltaMode: pick([0, 1]) }); g.frame(); } else if (act === 'pinch') { const T = { pointerType: 'touch' }, U = { ...T, pointerId: 2, isPrimary: false }; g.fire('pointerdown', x, y, T); g.fire('pointerdown', r() * W, r() * H, U); for (let k = 0; k < 4; k++) { g.fire('pointermove', r() * W, r() * H, pick([T, U])); g.frame(0.02); } g.fire(pick(['pointerup', 'pointercancel']), x, y, T); g.fire('pointerup', x, y, U); g.frame(); }
        else if (act === 'key') { const k = pick(['Escape', 'Delete', 'Backspace']); g.key(k); g.frame(); } else if (act === 'rw') { const e = pick(M.ends); map.lookAt(e.x, e.z, 0.1); g.frame(); g.tap(...g.at(e.x, e.z)); if (r() < 0.7) g.press('Bu piste yaklaş'); }
        else if (act === 'fly') { for (let k = 0; k < 150; k++) g.frame(1 / 30, true); if (f.crashed) { f.reset({ x: 2000, z: -9000, heading: r() * 6, altitude: g.heli ? 400 : 2500, speed: g.spec.spawnSpeed }, g.world); g.frame(); } }
        else if (act === 'size') { [box.W, box.H] = pick([[W, H], [H, W], [500, 340]]); page.window.dispatchEvent(new Ev('resize')); g.frame(); } else if (act === 'lost') { g.fire('pointerdown', x, y, { pointerType: 'touch' }); g.fire('pointermove', x + 40, y, { pointerType: 'touch' }); g.frame(); }   // (its end never comes)
        const where = `seed ${seed}, ${ac}, ${log.slice(-3).join(' > ')}`, text = g.root.textContent;
        if (NONSENSE.test(text)) note(`the page says ${text.match(new RegExp(`.{0,30}(?:${NONSENSE.source}).{0,20}`))[0]}`, where);
        if (route.active < 0 || route.active > route.length || route.length !== route.user.length + (route.approach ? route.approach.points.length : 0)) note('the route has lost count', where);
        const S = ROUTE_SPEED[g.spec.category], top = (g.heli ? 10000 : 39000) * FT + 1;
        for (const w of route.waypoints) { if (![w.x, w.z].every(Number.isFinite)) note('a point that is nowhere', where); if (w.kind === 'wpt' && w.alt !== null && !(w.alt > 0 && w.alt <= top)) note(`a point at ${w.alt} m`, where); if (w.spd != null && !w.fixedSpd && !(w.spd >= S.min * KT - 0.1 && w.spd <= S.max * KT + 0.1)) note(`a leg at ${w.spd / KT} kt`, where); if (w.mach != null && !w.fixedSpd && !(w.mach >= S.machMin - 1e-9 && w.mach <= S.machMax + 1e-9)) note(`a leg at M${w.mach}`, where); }
        if (new Set(route.waypoints.map((w) => w.id)).size !== route.length) note('a point twice in the route', where);
        if (route.hasActive && !Number.isFinite(route.remaining())) note('an endless route', where);
        const c = map.project(f.position.x, f.position.z); if (![c.x, c.y].every(Number.isFinite)) note('a view of nowhere', where);
        if (!Number.isFinite(f.position.x + f.position.y + f.position.z)) note('an aircraft nowhere', where);
        if (g.pop() && !map.isOpen) note('a card on a closed map', where);
      } catch (err) { note(`${err.message} ${(err.stack || '').split('\n').find((l) => /\/src\//.test(l))?.trim().replace(/.*\/src\//, 'src/') ?? (err.stack || '').split('\n')[1]}`, `seed ${seed}, ${ac}, ${log.slice(-4).join(' > ')}`); }
    }
  }
  check(`60 flights with 120 random hands each  ${seen.calls} canvas calls`, !wrong.size, [...wrong].slice(0, 8).map(([k, v]) => `\n      ${k}  (${v})`).join(''));
}
console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);
