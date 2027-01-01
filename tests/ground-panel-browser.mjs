// Optional UI-only smoke test. One muted, offline headless shell. No
// renderer, web server, downloads, audio assets or saved browser profile.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const scratch=resolve(process.env.GK_PANEL_SCRATCH || '.cache/yer51/panel');
await mkdir(scratch,{recursive:true});
process.env.TMPDIR=scratch;
const {chromium}=await import('playwright');
const browser=await chromium.launch({headless:true,downloadsPath:scratch,
  env:{...process.env,HOME:scratch,XDG_CACHE_HOME:scratch,XDG_CONFIG_HOME:scratch},
  args:['--mute-audio','--disable-gpu','--disable-accelerated-2d-canvas','--disable-webgl','--disable-webgl2',
    '--disable-background-networking','--disable-breakpad','--disable-crash-reporter',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
try {
  const errors=[];
  const page=await newSilentPage(browser,{offline:true,serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>errors.push(e.message));
  const origin='http://127.0.0.1';
  const serve=async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html>
      <html lang="tr"><style>body{margin:0;background:#20374a}main{position:fixed;inset:0}</style>
      <script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js",
      "three/addons/":"/node_modules/three/examples/jsm/"}}</script><main></main></html>`});
    if(url.pathname==='/src/aircraft/a350/layout.json'){
      return route.fulfill({path:resolve('.'+url.pathname),contentType:'application/json'});
    }
    if(!/^\/(src|data|node_modules\/three)\/[\w./-]+\.js$/.test(url.pathname))return route.abort();
    await route.fulfill({path:resolve('.'+url.pathname),contentType:'text/javascript'});
  };
  await page.route('**/*',serve);
  await page.goto(origin);
  const read=async name=>JSON.parse(await readFile('data/sf/'+name+'.json','utf8'));
  const start=async(target=page,touch=false,atStand=false)=>target.evaluate(async ({region,runways,touch,atStand})=>{
    for(const id of ['webgl','webgl2']){
      if(document.createElement('canvas').getContext(id))throw Error(id+' must be disabled');
    }
    const {Scene}=await import('three');
    const {createHUD}=await import('/src/ui/hud.js');
    const {createOnboarding}=await import('/src/ui/tutorial.js');
    const {createGroundOps}=await import('/src/ground/runtime.js');
    const {createInput}=await import('/src/flight/input.js');
    const {createFixedWingModel}=await import('/src/flight/fixedwing.js');
    const {runwayEnds}=await import('/src/flight/fixedwing-autopilot.js');
    const {createInThreadHost}=await import('/src/sim/host.js');
    const {gameAirfield}=await import('/src/maps/world/game-airfield.js');
    const {regionalGrid}=await import('/src/maps/world/region-grid.js');
    const {default:spec}=await import('/src/aircraft/a350/spec.js');
    const hud=createHUD(document.querySelector('main')),scene=new Scene();
    const input=createInput();
    input.setAircraft(spec);
    const onboarding=createOnboarding(document.querySelector('main'),{hud,input});
    const grid=regionalGrid(region),utm={fwd(lon,lat){const p=grid.position({lon,lat});return [p.x,-p.z];}};
    const field=gameAirfield(scene,{id:'KSFO',regional:'sf'},runways.airports,utm);
    const r=runwayEnds(runways).find(e=>e.airport==='KSFO' && e.ident==='28R');
    const world={runways,terrain:{object:scene,fields:[field]},layers:[],getGroundHeight:()=>r.elevation,
      isOnRunway:()=>!atStand,isWater:()=>false,hitTest:()=>null};
    const host=createInThreadHost({world}),view=host.attach(createFixedWingModel(spec));
    const gate=field.gate;
    view.reset(atStand ? {x:gate.x,z:gate.z,heading:gate.heading,gate:true,airport:'KSFO'} :
      {x:r.px+r.dx*1350,z:r.pz+r.dz*1350,heading:r.course},world,{parkingBrake:true});
    const def={id:spec.id,spec};
    hud.setAircraft(def,{quiet:true});
    hud.setNavMap({});
    const state={view,world,def,readyAt:1,audio:{muted:true},navMap:{},settings:{}};
    const controls=touch && (await import('/src/ui/touch.js')).createTouchControls(hud.element,{input,hud,
      getState:()=>({flying:true,paused:!!state.paused,mapOpen:false})});
    const ops=createGroundOps({state,scene,hud,input,
      loader:{loadGLTF:async()=>({scene:new Scene()})},useControls:owner=>state.owner=owner});
    window.groundPanel={hud,onboarding,ops,view,world,state,controls,input,advance(n,camera='exterior'){
      for(let i=0;i<n;i++){
        const cmd=state.owner?.control(input.state,.1)||input.state;
        host.step(.1,cmd);
        input.setThrottle(cmd.throttle);
        ops.frame(host.frame(),.1);
      }
      hud.update(view,{world,view:camera,ground:!!ops.active});
      if(controls)controls.update(.1,view,{view:camera});
    }};
    window.groundPanel.advance(10);
  },{region:await read('region'),runways:await read('runways'),touch,atStand});
  await start();
  const button=name=>page.getByRole('button',{name,exact:true});
  const advance=n=>page.evaluate(n=>window.groundPanel.advance(n),n);
  const panel=page.getByRole('article');
  const problems=[];
  const sizes=[[1920,1080],[1440,900],[1366,768],[1180,720],[1024,600],[950,540],[844,390],[667,375],[568,320],[531,340],[390,844],[320,568]];
  const apronSizes=[...sizes,[540,320],[480,360],[479,537],[390,390],[320,480]];

  // Use the real stand allocator and result handlers at the end of rollout.
  await page.evaluate(async()=>{
    const {hud,ops,view,state,world}=window.groundPanel;
    const {createLandingCard}=await import('/src/ui/landing.js');
    const plane={...view,onGround:true,groundSpeed:0,on(type,fn){this[type]=fn;}};
    const landing=state.landing=createLandingCard({hud,getWorld:()=>world,gateLabel:id=>ops.label(id)});
    landing.attach(plane,state.def);
    plane.touchdown({onRunway:true,verticalSpeed:-1,pitch:2,roll:0});
    landing.update(3,plane);landing.update(1.1,plane);
  });
  const result=page.getByRole('dialog',{name:'İniş tamamlandı'});
  await result.waitFor();
  await page.keyboard.press('F8');
  assert.ok(await panel.isHidden() && await button('Yer hizmetleri · F8').isHidden());
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    assert.ok(await result.evaluate(c=>[...c.querySelectorAll('.gkls-actions button')].every(b=>{
      const r=b.getBoundingClientRect();
      return r.x>=0 && r.y>=0 && r.right<=innerWidth && r.bottom<=innerHeight &&
        document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b;
    })),'landing options at '+width+'×'+height);
  }
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Uçuşu bitir');
  await page.keyboard.press('Tab');
  assert.match(await page.evaluate(()=>document.activeElement.textContent),/Kapıya ilerle.*A7/);
  await page.keyboard.press('Enter');
  await result.waitFor({state:'hidden'});
  assert.equal(await page.locator('.gkls-card').evaluate(c=>getComputedStyle(c).visibility),'hidden',
    'no fading landing score under the camera selector');
  await advance(1);
  assert.match(await panel.innerText(),/Park freni çekili\. Taksi yolunu/);
  await button('Otomatik taksiyi hazırla').click();
  await advance(10);
  const shortcut=async name=>{
    const b=button(name);
    assert.equal(await b.getAttribute('aria-keyshortcuts'),'F9');
    assert.equal(await b.locator('kbd').innerText(),'F9');
    assert.ok(await b.locator('kbd').isVisible());
  };
  await shortcut('Pisti terk izni iste');
  await button('Pisti terk izni iste').click();
  await advance(50);
  await page.setViewportSize({width:390,height:390});
  const map=page.locator('.gkh-map'),systems=page.locator('.gkh-sys');
  assert.ok(await map.isHidden() && await systems.isHidden());
  await page.keyboard.press('F8');
  await panel.waitFor({state:'hidden'});
  assert.ok(await map.isVisible() && await systems.isVisible());
  await page.keyboard.press('F8');
  await panel.waitFor({state:'visible'});
  assert.match(await panel.innerText(),/vacate runway 28R/);
  await shortcut('İzni tekrar et');
  for(const [width,height] of apronSizes){
    await page.setViewportSize({width,height});
    for(const mode of ['full','compact']){
      await page.evaluate(mode=>window.groundPanel.hud.setMode(mode),mode);
      const result=await panel.evaluate(card=>{
        card.scrollTop=0;
        const r=card.getBoundingClientRect();
        const reply=card.querySelector('[data-op="atc-readback"]').getBoundingClientRect();
        const overlap=[...document.querySelectorAll('.gkh-tape,.gkh-info,.gkh-map,.gkh-sys,.gkc')].some(el=>{
          const b=el.getBoundingClientRect();
          return b.width && r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top;
        });
        return {inView:r.top>=0 && r.left>=0 && r.bottom<=innerHeight && r.right<=innerWidth,
          clipped:card.scrollWidth>card.clientWidth+1 || reply.bottom>r.bottom,overlap};
      });
      if(!result.inView || result.clipped || result.overlap)problems.push({width,height,mode,...result});
      await button('İzni tekrar et').click({trial:true});
    }
  }
  await button('İzni tekrar et').click();
  await advance(20);
  const inReach=async(op,width,height)=>assert.ok(await panel.evaluate((card,op)=>{
    card.scrollTop=0;
    const button=card.querySelector('[data-op="'+op+'"]'),b=button.getBoundingClientRect();
    const r=card.getBoundingClientRect();
    return b.height>0 && b.top>=r.top && b.bottom<=r.bottom && document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===button;
  },op),op+' must be in view without scrolling at '+width+'×'+height);
  for(const [width,height] of apronSizes){
    await page.setViewportSize({width,height});
    await inReach('autoIn',width,height);
  }
  await button('Pisti terk et').click();
  await advance(25);
  for(const [width,height] of apronSizes){
    await page.setViewportSize({width,height});
    await inReach('stop',width,height);
    if(width===568 && height===320){
      await inReach('manual',width,height);
      assert.ok(await panel.evaluate(card=>{
        const b=card.querySelector('.drive').getBoundingClientRect();
        return b.height && b.bottom<=card.getBoundingClientRect().bottom;
      }),'automatic taxi key hints stay above the fold');
    }
  }
  const motion=()=>page.evaluate(()=>{
    const {ops,view}=window.groundPanel;
    return {phase:ops.active.phase,brake:view.parkingBrake,speed:view.groundSpeed};
  });
  assert.match(await panel.innerText(),/Durunca park freni çekilir.*Devralınca fren sende/);
  await button('Dur').click();
  assert.match(await panel.innerText(),/Fren yapılıyor/);
  assert.ok(await button('Taksiye devam et').isHidden());
  await advance(80);
  const stopped=await motion();
  assert.ok(stopped.phase==='taxiStop' && stopped.brake && stopped.speed<.12);
  assert.match(await panel.innerText(),/Park freni çekili.*Devam.*çözülür.*devralınca çekili/);
  await button('Taksiye devam et').click();
  await advance(15);
  const released=await motion();
  assert.ok(released.phase==='taxiIn' && !released.brake && released.speed<.12,JSON.stringify(released));
  await button('Kontrolü devral').click();
  await advance(5);
  assert.equal((await motion()).brake,false);
  assert.match(await page.locator('.gkh-toast.show').innerText(),/Kontrol sende.*Park freni bırakıldı/);
  assert.match(await panel.innerText(),/Elle taksi[\s\S]*Yeşil hattı/);
  const chart=panel.locator('canvas');
  assert.ok(await chart.isVisible());
  const ink=await chart.evaluate(c=>{
    const t=window.groundPanel.ops.active;
    if(t.phase!=='taxi' || t.driver || !t.manualGuide || t.atc)return 0;
    const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let count=0;
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i]===0x66 && pixels[i+1]===0xff && pixels[i+2]===0xcc)count++;
    }
    return count;
  });
  assert.ok(ink>80,'cleared route is painted after manual takeover');
  // Exercise the longest manual Ground caption on the real HUD. Actual
  // flight triggers and utterances are covered in ground-manual-radio.
  const caption=page.locator('.gk-flight-atc');
  await caption.evaluate(box=>{
    box.querySelector('b').textContent='GROUND';
    box.querySelector('span').textContent='Turkish 350 Heavy, parking position 14 assigned. Hold short of all runways.';
    box.querySelector('small').textContent='14 park yeri ayrıldı. Çizgileri elle izle. Pistlere girmeden dur.';
    box.hidden=false;
  });
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    for(const mode of ['full','compact']){
      await page.evaluate(mode=>window.groundPanel.hud.setMode(mode),mode);
      await panel.evaluate(card=>card.scrollTop=0);
      const report=await caption.evaluate(box=>{
        const r=box.getBoundingClientRect(),card=document.querySelector('.gk-apron article');
        const overlap=[...card.querySelectorAll('canvas,button,strong')].some(e=>{
          const c=e.getBoundingClientRect();
          return c.width && c.height && c.left<r.right && c.right>r.left && c.top<r.bottom && c.bottom>r.top;
        });
        return {overlap,clipped:box.scrollWidth>box.clientWidth+1 || r.top<0 || r.bottom>innerHeight ||
          r.left<0 || r.right>innerWidth || (card.contains(box) && r.bottom>card.getBoundingClientRect().bottom)};
      });
      if(report.overlap || report.clipped)problems.push({width,height,mode,...report});
      await page.keyboard.press('F8');
      await panel.waitFor({state:'hidden'});
      await caption.waitFor({state:'visible'});
      await page.keyboard.press('F8');
      await panel.waitFor({state:'visible'});
    }
  }
  await page.keyboard.press('F8');
  await panel.waitFor({state:'hidden'});

  // Isolate the instrument layout with the longer, armed approach message.
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    problems.push(...await page.evaluate(()=>{
      const {hud,view,world}=window.groundPanel;
      const f={...view,onGround:false,agl:730,altitude:730,ias:98,
        nav:{valid:true,index:5,count:7,dist:9252,brg:64,rw:{ident:'06R'},kind:'faf',name:'FAF',legSpeed:98},
        autopilot:{on:true,lnav:true,mode:'LOC ALT APP',speed:98,heading:64,athr:true,altitude:730}};
      const bad=[];
      for(const mode of ['full','compact'])for(const camera of ['exterior','cockpit']){
        hud.setMode(mode);
        hud.update(f,{world,view:camera});
        const bar=document.querySelector(camera==='cockpit'?'.gkh-strip':'.gkh-fma');
        const r=bar.getBoundingClientRect();
        const overlap=[...document.querySelectorAll('.gkh-tape,.gkh-info,.gkc')].some(el=>{
          if(el.closest('.gkh-off,.gkc-off'))return false;
          const b=el.getBoundingClientRect();
          return b.width && r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top;
        });
        if(!bar.textContent.includes('süzülüşü bekliyor') || overlap || r.left<0 || r.top<0 ||
          r.right>innerWidth || r.bottom>innerHeight || bar.scrollWidth>bar.clientWidth+1)
          bad.push({width:innerWidth,height:innerHeight,mode,camera,overlap});
      }
      return bad;
    }));
  }
  // A takeoff call, the departure leg and the gear cue are all live at 50 ft.
  await page.evaluate(async()=>{
    const {view,hud,state,onboarding}=window.groundPanel;
    const box=document.querySelector('.gka-col > .gk-flight-atc');
    const f=window.groundPanel.plane={...view,spec:view.spec,engines:view.engines,fuel:30000,
      onGround:false,ias:85,assist:{on:true},on(){},setAssist(on){this.assist.on=on;}};
    const {patchSettings}=await import('/src/core/settings.js');
    patchSettings({assist:true});
    onboarding.assist.attach(f,state.def);
    document.querySelector('.gkt-f1').classList.add('on');
    const {flightCaption}=await import('/src/ground/atc-panel.js');
    const radio=flightCaption();
    box.replaceWith(radio.box);
    window.groundPanel.radio=radio.show;
    const {mountCruise}=await import('/src/ui/long-haul.js');
    window.groundPanel.speed=mountCruise({...state,hud,view:f,input:{state:{}}},{active:true});
    window.groundPanel.time=0;
  });
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    problems.push(...await page.evaluate(()=>{
      const {plane:f,hud,world,onboarding,radio,speed:cruise}=window.groundPanel;
      const bad=[];
      for(const mode of ['full','compact'])for(const view of ['exterior','cockpit']){
        hud.setMode(mode);
        Object.assign(f,{agl:16,altitude:16,verticalSpeed:5,assist:{on:true,cue:'gearUp',climbout:true},
          nav:{valid:true,index:0,count:7,dist:12964,brg:359,kind:'dep',name:'TIRMAN',legSpeed:108}});
        radio({role:'Pilot',line:'Istanbul Tower, Turkish 350 Heavy, airborne, runway 36.',
          hint:'Kalkış tamamlandı. Yükselişi ve rotanı takip et.'});
        f.gearHandleDown=true; hud.update(f,{world,view});
        f.gearHandleDown=false; hud.update(f,{world,view});
        onboarding.assist.update(.1,f,{view});
        cruise.update(window.groundPanel.time+=300);
        const assist=document.querySelector('.gka-chip-main'),a=assist.getBoundingClientRect();
        const help=document.querySelector('.gkt-f1').getBoundingClientRect();
        if(a.left<0 || a.right>innerWidth || (a.right>help.left && a.top<help.bottom && a.bottom>help.top) ||
          !assist.contains(document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)))
          bad.push({width:innerWidth,height:innerHeight,mode,view,assist:a.right});
        const check=box=>{
          const r=box.getBoundingClientRect();
          const collision=[...document.querySelectorAll('.gka-cue,.gka-app,.gkh-tape,.gkh-strip,.gkh-fma,.gkh-info,.gkc,.gka-chip,.gkh-map,.gkh-sys,.gkh-chip.show')].find(el=>{
            if(el===box || el.closest('.gkh-off,.gkc-off'))return false;
            const b=el.getBoundingClientRect();
            return b.width && r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top;
          });
          if(collision || r.left<0 || r.top<0 || r.right>innerWidth || r.bottom>innerHeight || !r.width ||
            getComputedStyle(box).visibility!=='visible' || onboarding.assist.debug().button)
            bad.push({width:innerWidth,height:innerHeight,mode,view,box:box.className,collision:collision?.className});
        };
        check(document.querySelector('.gk-flight-atc:not([hidden])'));
        const cue=document.querySelector('.gka-cue.on');
        if(!cue)throw Error('Missing departure cue '+JSON.stringify(onboarding.assist.debug()));
        check(cue);
        radio(null);
        check(cue);
        // The approach display needs room for the speed and automatic throttle at the same time.
        Object.assign(f,{agl:625,altitude:625,verticalSpeed:-4,gearHandleDown:true,
          nav:{valid:true,index:5,count:7,dist:11800,brg:64,kind:'faf',name:'FAF',legSpeed:81},
          assist:{on:true,at:{on:true,tgt:81},app:{stage:'final',name:'LTFJ 06R',dir:0,trackCmd:0,glide:0,dist:11800,vert:0}}});
        hud.update(f,{world,view});
        onboarding.assist.update(.1,f,{view});
        cruise.update(window.groundPanel.time+=300);
        const app=document.querySelector('.gka-app.on');
        check(app);
        check(document.querySelector('.gkl-return'));
        const speed=app.querySelector('.gka-t3'),s=speed.getBoundingClientRect();
        const tag=app.querySelector('.gka-at').getBoundingClientRect();
        if(!speed.textContent.includes('kt') || !tag.width || app.scrollWidth>app.clientWidth+1 ||
          (s.right>tag.left && s.bottom>tag.top && s.top<tag.bottom))
          bad.push({width:innerWidth,height:innerHeight,mode,view,approach:app.textContent});
      }
      return bad;
    }));
  }
  // Start the same exchange from F8, independent of the landing card.
  // Only the two active radio actions accept the shortcut.
  await page.reload();
  await start();
  await page.keyboard.press('F8');
  await button('Otomatik taksiyi hazırla').click();
  await advance(10);
  const stage=()=>page.evaluate(()=>window.groundPanel.ops.active.atc.stage);
  assert.equal(await stage(),'idle');
  await page.keyboard.press('Shift+F9');
  await page.keyboard.press('Control+F9');
  await page.evaluate(()=>document.body.appendChild(document.createElement('input')).focus());
  await page.keyboard.press('F9');
  await page.evaluate(()=>document.querySelector('input:focus').remove());
  await page.evaluate(()=>window.groundPanel.state.paused=true);
  await page.keyboard.press('F9');
  await page.evaluate(()=>window.groundPanel.state.paused=false);
  assert.equal(await stage(),'idle','no transmission while typing, paused or with modifiers');
  await page.keyboard.down('F9');
  assert.equal(await stage(),'calling');
  assert.ok(await panel.locator('.gk-atc kbd').isHidden());
  await advance(50);
  await page.keyboard.down('F9');
  await page.keyboard.up('F9');
  assert.equal(await stage(),'reply','holding the key cannot answer the clearance');
  await page.keyboard.press('F8');
  await page.keyboard.press('F9');
  assert.equal(await stage(),'reply','no readback behind a closed panel');
  await page.keyboard.press('F8');
  await page.keyboard.press('F9');
  assert.equal(await stage(),'reading');
  await advance(25);
  await page.keyboard.press('F9');
  assert.equal(await stage(),'clear');
  assert.ok(await button('Pisti terk et').isVisible());
  assert.ok(await page.evaluate(()=>{
    const {ops,view}=window.groundPanel;
    return ops.active.phase==='vacate' && view.parkingBrake && view.groundSpeed<.12;
  }),'readback never releases the brake or starts taxi');
  await button('Pisti terk et').click();
  await advance(60);
  const rolling=await motion();
  assert.ok(rolling.phase==='taxiIn' && !rolling.brake && rolling.speed>.25,JSON.stringify(rolling));
  // Read actual glyph bounds while the driver accelerates through 10 kt.
  // The panel, tape and cockpit strip should all show the same sample.
  const readGroundValues=(mode,roll)=>page.evaluate(([mode,roll])=>{
    const {hud,view:flight,world,ops}=window.groundPanel;
    const view=roll==null?flight:{...flight,groundSpeed:roll};
    const draw=camera=>hud.update(view,{world,view:camera,ground:!!ops.active});
    const t=ops.active,gs=(view.groundSpeed*3600/1852).toFixed(1).replace('.',',');
    const gas=Math.round(view.throttle*100)+'%',paint=[];
    const blocked=[];
    const contexts=[...document.querySelectorAll('.gkh-cv,.gkh-sys canvas')].map(c=>c.getContext('2d'));
    for(const ctx of contexts){
      const fillText=ctx.fillText;
      ctx.fillText=function(text,x,y,...rest){
        const m=this.measureText(text);
        paint.push({text,y,left:x-m.actualBoundingBoxLeft,right:x+m.actualBoundingBoxRight});
        if(x<0 && ['YER HIZI','KT','GS',gs].includes(text)){
          const r=this.canvas.getBoundingClientRect(),tr=this.getTransform();
          const px=v=>r.left+(v*tr.a+tr.e)*r.width/this.canvas.width;
          const py=v=>r.top+(v*tr.d+tr.f)*r.height/this.canvas.height;
          const left=px(x-m.actualBoundingBoxLeft),right=px(x+m.actualBoundingBoxRight);
          const top=py(y-m.actualBoundingBoxAscent),bottom=py(y+m.actualBoundingBoxDescent);
          if(left<0 || right>innerWidth || top<0 || bottom>innerHeight)blocked.push(text+' outside');
          for(const e of document.querySelectorAll('.gkh-map,.gkh-info,.gkh-sys,.gkc,.gk-apron article')){
            const b=e.getBoundingClientRect();
            if(b.width && b.left<right && b.right>left && b.top<bottom && b.bottom>top)
              blocked.push(text+' under '+e.className);
          }
        }
        fillText.call(this,text,x,y,...rest);
      };
    }
    try{hud.setMode(mode);draw('exterior');}
    finally{for(const ctx of contexts)delete ctx.fillText;}
    function separate(label,value){
      const a=paint.find(p=>p.text===label);
      return !!a && paint.some(b=>b.text===value && b.y===a.y && b.left>a.right);
    }
    const bar=document.querySelector('.gk-apron .track i');
    const ratio=bar.getBoundingClientRect().width/bar.parentElement.getBoundingClientRect().width;
    const panel=document.querySelector('.gk-apron header span:last-child').innerText;
    const distance=document.querySelector('.gk-ground-data').innerText;
    draw('cockpit');
    const strip=[...document.querySelectorAll('.gkh-st')].map(s=>s.textContent);
    return {gs,gas,blocked,tape:separate('GS',gs) && separate('YER HIZI','KT'),lever:separate('GAZ',gas),
      panel:panel===gs+' kt' && distance.endsWith(Math.round(t.remaining)+' m'),
      progress:Math.abs(ratio-t.progress)<1e-6,
      strip:strip.includes('GS KT'+gs) && strip.includes('GAZ'+gas)};
  },[mode,roll]);
  // The gentle lever needs about 20 s to 10 kt.
  for(const ticks of [0,150]){
    await advance(ticks);
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      for(const mode of ['full','compact']){
        const values=await readGroundValues(mode);
        if(values.blocked.length)problems.push({width,height,mode,blocked:values.blocked});
        assert.equal(values.gs.length,ticks?4:3);
        assert.ok(values.tape && values.lever && values.panel && values.progress && values.strip,
          mode+' '+JSON.stringify(values));
      }
    }
  }
  await page.setViewportSize({width:568,height:320});
  await page.keyboard.press('F8');
  await panel.waitFor({state:'hidden'});
  const folded=await readGroundValues('full');
  assert.ok(folded.tape && !folded.blocked.length,JSON.stringify(folded));
  await page.keyboard.press('F8');
  await panel.waitFor({state:'visible'});
  assert.ok(await page.evaluate(()=>{
    const {hud,view,world,advance}=window.groundPanel;
    hud.update({...view,onGround:false},{world,view:'exterior',ground:true});
    const restored=hud.mode==='full' && !hud.element.classList.contains('gkh-compact');
    advance(0);
    return restored && hud.mode==='full' && hud.element.classList.contains('gkh-compact');
  }),'ground columns never overwrite the selected flight HUD');
  await button('Kontrolü devral').click();
  await advance(5);
  assert.equal((await motion()).brake,false);
  assert.match(await page.locator('.gkh-toast.show').innerText(),/Kontrol sende.*B ile dur/);
  // A retained manual guide can outlive taxi speeds. Exercise the longest
  // ground reading without changing the actual driver or aircraft velocity.
  await page.setViewportSize({width:1366,height:768});
  for(const mode of ['full','compact']){
    const sample=await readGroundValues(mode,75);
    assert.equal(sample.gs,'145,8');
    assert.ok(sample.tape && sample.strip && !sample.blocked.length,JSON.stringify(sample));
  }

  // A late brake sample must never hide a newer, unrelated alert.
  assert.ok(await page.evaluate(()=>{
    const {hud,advance,view,input}=window.groundPanel;
    const newer='Motor sıcaklığını kontrol et.';
    hud.showMessage(newer,6000);
    input.state.brake=1;
    advance(65);
    input.state.brake=0;
    return view.groundSpeed<.09 && document.querySelector('.gkh-toast.show')?.textContent===newer;
  }),'braking after takeover preserves a newer warning');

  // Outbound manual control collapses the card. F7 can coexist with
  // the F8 service call when stopped, with ground speed still visible.
  await page.evaluate(async()=>{
    const {hud,world}=window.groundPanel;
    const {createGroundPanel}=await import('/src/ground/panel.js');
    document.querySelector('.gk-apron').remove();
    const panel=createGroundPanel(hud,()=>{},world);
    panel.reset(true);
    panel.returnToRunway('22R');
    window.groundPanel.rejoinPanel=panel;
  });
  for(const [width,height] of [...sizes,[500,300],[840,320],[920,610]]){
    await page.setViewportSize({width,height});
    problems.push(...await page.evaluate(()=>{
      const {hud,view,world}=window.groundPanel;
      const bad=[];
      for(const mode of ['full','compact']){
        hud.setMode(mode);
        hud.update(view,{world,view:'exterior',taxiReturn:true});
        const b=document.querySelector('.gk-apron .rejoin').getBoundingClientRect();
        const overlap=[...document.querySelectorAll('.gkh-tape,.gkh-map,.gkh-sys')].some(e=>{
          if(!e.offsetWidth || e.closest('.gkh-off'))return false;
          const r=e.getBoundingClientRect();
          return b.left<r.right && b.right>r.left && b.top<r.bottom && b.bottom>r.top;
        });
        if(!b.width || overlap || b.right>innerWidth || b.bottom>innerHeight)
          bad.push({mode,width:innerWidth,height:innerHeight,op:'rejoin'});
      }
      return bad;
    }));
  }

  // A short keyboard viewport keeps the taxi and tow diagrams below
  // their actions. The initial flap notice must not hide the camera key.
  for(const [width,height] of [[568,320],[500,300],[480,270],[667,375],[320,568],[1024,600]]){
    await page.setViewportSize({width,height});
    problems.push(...await page.evaluate(()=>{
      const {hud,world,view,rejoinPanel:panel}=window.groundPanel;
      const stop={x:0,z:0,h:205,ref:'20'};
      const field={meta:{icao:'HESH',origin:[0,0],stands:[stop]},ground:{children:[]}};
      const f={spec:{id:'a350'},parkingBrake:true,engines:[{out:true,n1:0}],
        mass:205000,fuel:30000,groundSpeed:0,throttle:0,visual:{doors:{'1L':true,AFT:true}}};
      const lane={length:1700,hold:1670,points:[0,1700].map(s=>({s,x:s,z:0}))};
      const path={kind:'link',length:167,exit:{x:45,z:122,h:65},
        points:[{s:0,x:0,z:0},{s:167,x:45,z:122}]};
      const failures=[];
      panel.begin(field,stop,true);
      for(const phase of ['connect','load','loaded','towing','taxiOut']){
        panel.update({phase,planned:true,stop,guide:{p:stop,distance:0},access:'bridge',
          count:60,bags:phase==='loaded'?60:0,fuelTarget:30000,dock:1,carts:1,
          progress:phase==='taxiOut'||phase==='towing'?.5:0,moved:90,towSpeed:2,
          path:phase==='towing'?path:null,lane:phase==='taxiOut'?lane:null,
          departure:{ident:'22R'},remaining:1650,driver:{travelled:50}},f);
        panel.watching(true);
        hud.update(view,{world,view:'exterior',ground:true});
        const card=document.querySelector('.gk-apron article');
        const r=card.getBoundingClientRect();
        const check=op=>failures.push({width:innerWidth,height:innerHeight,phase,op});
        if(phase==='connect'){
          hud.showMessage('Flap: 1+F',1150);
          const b=document.querySelector('.gkh-chip.show').getBoundingClientRect();
          if(b.left<r.right&&b.right>r.left&&b.top<r.bottom&&b.bottom>r.top)check('chip');
        }
        for(const el of card.querySelectorAll('button,.shortcuts,canvas')){
          const b=el.getBoundingClientRect();
          if(b.width && (b.bottom>r.bottom+1||b.right>r.right+1))check(el.dataset.op||el.className||el.tagName);
        }
      }
      return failures;
    }));
  }

  // A short viewport alone does not mount the stick, brake or throttle.
  // Use real touch events and the game's safe area in both flight views.
  const phone=await newSilentPage(browser,{offline:true,serviceWorkers:'block',hasTouch:true,
    viewport:{width:844,height:390}});
  phone.setDefaultTimeout(4500);
  phone.on('pageerror',e=>errors.push(e.message));
  await phone.route('**/*',serve);
  await phone.goto(origin+'/?touch=1');
  await start(phone,true);
  const touchSizes=[[1366,768],[1024,600],[844,390],[667,375],[568,320]];
  const tap=async (name,ticks)=>{
    await phone.getByRole('button',{name,exact:true}).tap();
    await phone.evaluate(n=>window.groundPanel.advance(n),ticks);
  };
  async function measureTouch(action){
    for(const [width,height] of touchSizes){
      await phone.setViewportSize({width,height});
      problems.push(...await phone.evaluate(async action=>{
        const {controls,hud,advance}=window.groundPanel;
        await new Promise(requestAnimationFrame);
        if(!controls.active || controls.debug().rotate)throw Error('touch controls inactive');
        const bad=[],card=document.querySelector('.gk-apron article');
        for(const mode of ['full','compact'])for(const camera of ['exterior','cockpit']){
          hud.setMode(mode);controls.layout();advance(0,camera);
          card.scrollTop=0;
          const r=card.getBoundingClientRect();
          const issues=[];
          if(r.top<0 || r.left<0 || r.bottom>innerHeight || r.right>innerWidth ||
            card.scrollWidth>card.clientWidth+1)issues.push('panel');
          const obstacles='.gkh-tape,.gkh-strip,.gkx-btn,.gkx-stick,.gkx-thr';
          for(const el of document.querySelectorAll(obstacles)){
            if(el.closest('.gkh-off') || !el.offsetWidth)continue;
            const b=el.getBoundingClientRect();
            if(r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top)
              issues.push(el.dataset.id||el.className);
          }
          const buttons=[...card.querySelectorAll('button:enabled')].filter(b=>b.offsetWidth);
          if(!buttons.some(b=>b.dataset.op===action))issues.push('missing '+action);
          if(card.querySelector('.gk-atc kbd')?.offsetWidth)issues.push('keyboard hint');
          for(const b of buttons){
            const box=b.getBoundingClientRect(), hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
            if(box.height<44 || box.width<44 || box.top<r.top || box.bottom>r.bottom || !b.contains(hit))
              issues.push(b.dataset.op);
          }
          if(issues.length)bad.push({action,mode,camera,width:innerWidth,height:innerHeight,issues});
        }
        return bad;
      },action));
    }
  }
  await tap('Yer hizmetleri',3);
  await measureTouch('planIn');
  await tap('Otomatik taksiyi hazırla',10);
  await measureTouch('atc');
  await tap('Pisti terk izni iste',50);
  await measureTouch('atc-readback');
  await tap('İzni tekrar et',25);
  await measureTouch('autoIn');
  await tap('Pisti terk et',60);
  await measureTouch('stop');
  await tap('Dur',80);
  await measureTouch('resume');
  await tap('Taksiye devam et',60);
  await tap('Kontrolü devral',5);
  assert.match(await phone.locator('.gkh-toast.show').innerText(),/Kontrol sende.*FREN ile dur/);
  assert.ok(await phone.evaluate(()=>!window.groundPanel.view.parkingBrake));
  const manual=await phone.getByRole('article').innerText();
  assert.match(manual,/Yeşil hattı.*Çubukla.*FREN ile dur/);
  assert.doesNotMatch(manual,/Q\s*\/\s*E|\b[BZN] ile|F[89]/);
  // Pushback has service controls in addition to the clearance exchange.
  await phone.reload();
  await start(phone,true,true);
  await tap('Yer hizmetleri',2);
  await tap('Motorları durdur',200);
  await tap('Hizmeti atla',160);
  await measureTouch('atc');
  await tap('Geri itme izni iste',50);
  await measureTouch('atc-readback');
  await tap('İzni tekrar et',25);
  await measureTouch('next');
  await tap('Freni bırak ve geri it',75);
  await measureTouch('cancel');
  const tow=await phone.evaluate(()=>{
    const {ops,view}=window.groundPanel;
    return {gs:ops.active.towSpeed*3600/1852,ias:view.ias,brake:view.parkingBrake};
  });
  assert.ok(tow.gs>0 && tow.ias===0 && !tow.brake);
  const speed=tow.gs.toFixed(1).replace('.',',');
  assert.ok((await phone.locator('.gkh-strip').innerText()).includes('GS KT\n'+speed));
  assert.ok((await phone.locator('.gk-ground-data').innerText()).endsWith(speed+' kt'));
  await tap('İptal',5);
  assert.ok(await phone.evaluate(()=>window.groundPanel.view.parkingBrake));
  assert.match(await phone.getByRole('article').innerText(),/Çekici ayrılıyor[\s\S]*Park freni çekili/);
  assert.deepEqual(errors,[]);
  assert.deepEqual(problems,[]);
  console.log('PASS silent HUD,',sizes.length,'window sizes,',apronSizes.length,'apron sizes, F8, Tower captions, F9 request and readback, stop, resume, manual chart and autoland strip',ink,'green pixels');
  console.log('PASS touch,',touchSizes.length,'sizes × 2 modes × 2 views × 10 steps, 44 px targets, takeover and tug release');
} finally {
  await browser.close();
}
