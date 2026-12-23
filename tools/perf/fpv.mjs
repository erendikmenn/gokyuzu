#!/usr/bin/env node
// Real cockpit entry, followed by a level flight at simulation speed. The standard
// scenes.mjs cockpit preset is parked/paused. Use drawn frames, not rAF frequency.
// PERF_BASE=http://127.0.0.1:5195/ PERF_OUT=/tmp/deck node tools/perf/fpv.mjs
// --profiles desktop-high,phone-cpu4 --aircraft a320neo,b737 --ms 10000 --rounds 2
// --tag base --shots --min-fps 50 --max-entry-ms 50   (optional guards, milliseconds)
import { launch, openGame, attach, setPose, settle, sleep, arg, flag, save, OUT } from './lib.mjs';
import { PROFILES } from './matrix.mjs';
import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';

const profiles = arg('--profiles', 'desktop-high,phone-cpu4').split(',');
const jets = arg('--aircraft', 'a320neo,b737').split(',');
const ms = Number(arg('--ms', 10000));
const rounds = Number(arg('--rounds', 1));
const tag = arg('--tag', 'fpv');
const minFPS = Number(arg('--min-fps', 0));
const maxEntry = Number(arg('--max-entry-ms', Infinity));
const mode = arg('--probe', 'light');
const head = process.env.FPV_REVISION || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.match(tag, /^[\w-]+$/);
assert.ok(ms >= 1000 && rounds >= 1);
const rows = [];
let failed = false;

async function sample(page, phase, duration, action) {
  const before = await page.evaluate(() => {
    const p = window.__perf, g = window.__game;
    p.wrapPerAircraft?.();
    // probe.js rolls its counters into the frame on the *next* rAF. A paced
    // phone may skip that refresh. Record actual draw boundaries too.
    if (!g.__drawClock) {
      const render = g.renderer.render, clock = g.__drawClock = [];
      g.renderer.render = function (...args) {
        if (args[0] !== g.scene) return render.apply(this, args);
        const start = p.realNow();
        const result = render.apply(this, args);
        clock.push([start, p.realNow()]);
        return result;
      };
    }
    g.__drawClock.length = 0;
    p.mark();
    return { quality: g.quality.id, pr: g.renderer.getPixelRatio(), width: g.renderer.domElement.width,
      height: g.renderer.domElement.height, position: g.view.position.toArray() };
  });
  if (action) await action();
  await sleep(duration);
  const row = await page.evaluate(() => {
    const p = window.__perf, g = window.__game;
    const f = p.frames.slice(p.markIdx).filter(s => s.drawn);
    if (f.length < 3) throw Error('No visible frames');
    const dist = xs => {
      xs.sort((a,b) => a-b);
      const q = p => +xs[Math.min(xs.length-1, Math.floor(xs.length*p))].toFixed(3);
      return { p50:q(.5), p95:q(.95), p99:q(.99), max:q(1), mean:+(xs.reduce((s,v)=>s+v,0)/xs.length).toFixed(3) };
    };
    const gaps = f.slice(1).map((r,i) => r.t-f[i].t);
    const draws = g.__drawClock;
    if (draws.length < 3) throw Error('No main-scene draws');
    const clockStats = k => {
      const xs = draws.slice(1).map((pair,i) => pair[k]-draws[i][k]);
      return { ...dist(xs), over50:xs.filter(d=>d>50).length, over100:xs.filter(d=>d>100).length };
    };
    const drawStart = clockStats(0), drawEnd = clockStats(1);
    const cost = name => dist(f.map(r => r.sub[name] || 0));
    const s = p.summary();
    return { fps:s.perSec.drawnFps, drawStart, drawEnd, seconds:s.secs, rendered:f.length, over50:gaps.filter(d=>d>50).length,
      over100:gaps.filter(d=>d>100).length, gap:dist(gaps), cpu:dist(f.map(r=>r.cpu)), render:cost('render'),
      avionics:cost('avionics'), world:cost('world'), rig:cost('rig'), longTasks:s.longTasks,
      uploadMBps:s.uploadMBPerSec, mipmaps:s.mipmapsPerSec, draw:s.perSec.perDrawn, compile:s.compileMs,
      quality:g.quality.id, pr:g.renderer.getPixelRatio(), width:g.renderer.domElement.width, height:g.renderer.domElement.height,
      position:g.view.position.toArray(), view:g.cameraRig.view, paused:g.paused, crashed:g.view.crashed,
      entryMs:g.__benchReadyAt > p.markT ? +(g.__benchReadyAt-p.markT).toFixed(2) : null,
      stalls:f.map((f,i)=>({at:Math.round(f.t-p.markT),next:i<gaps.length?+gaps[i].toFixed(2):null,
        cpu:+f.cpu.toFixed(2),mb:Math.round(f.upBytes/10485.76)/100,compile:+f.compileMs.toFixed(2),sub:f.sub}))
        .sort((a,b)=>b.cpu-a.cpu).slice(0,5),
      aircraft:g.def.id, cockpit:g.rig.cockpitReady, displays:g.displays.length, sim:g.simHost.kind,
      programs:s.info.programs, geometries:s.info.geometries, textures:s.info.textures };
  });
  for (const k of ['quality','width','height','pr']) assert.equal(row[k], before[k], 'Graphics setting changed during '+phase);
  assert.ok(!row.crashed && !row.paused, 'Simulation suspended during '+phase);
  assert.equal(row.view, phase==='chase'?'exterior':'cockpit');
  if (phase==='flight') assert.ok(Math.hypot(...before.position.map((x,i)=>x-row.position[i]))>10,'Flight did not advance');
  return {phase, before, ...row};
}

async function run(profile, aircraft, round) {
  const p = PROFILES[profile];
  const { browser, page, cdp, log } = await launch({ engine:p.engine, width:p.width, height:p.height, dpr:p.dpr,
    gl:mode, cpuThrottle:p.cpu, hasTouch:p.touch, isMobile:p.mobile });
  try {
    await openGame(page, { aircraft, spawn:'IST-AIR-LTFJ-FINAL', quality:p.quality, pr:p.pr,
      extra:'&map=ist&telemetry=0&sim=thread'+p.extra+arg('--extra', '') });
    if (cdp && p.cpu>1) await cdp.send('Emulation.setCPUThrottlingRate', {rate:p.cpu});
    await attach(page,{ gpu:false, subs:true });
    // Keep the approach still, but with normal frame pacing until the FPV is ready.
    await setPose(page,'ist-ltfj-final-06l',{hold:'step'});
    const initial = await settle(page,{minMs:3200,maxMs:24000,quietMs:1200});
    const record = r => {
      const { phase, fps, cpu, gap, over50, avionics, draw, uploadMBps }=r;
      console.log(profile, aircraft, phase, 'drawn/s',fps,'CPU',cpu.mean,'p95',cpu.p95,'gap p95',gap.p95,
        'max',gap.max,'>50ms',over50,'draw start/end p95',r.drawStart.p95,r.drawEnd.p95,
        'avionics',avionics.mean,'draws',draw.drawsMain,'MB/s',uploadMBps);
      assert.equal(r.aircraft,aircraft);
      assert.equal(r.crashed, false);
      assert.equal(r.paused, false);
      if (phase === 'flight' || phase === 'steady') {
        assert.equal(r.view,'cockpit');
        assert.ok(r.cockpit && r.displays > 0);
      }
      for (const key of ['pr','width','height','quality']) assert.equal(r[key],r.before[key],key + ' changed mid-sample');
      rows.push({head,profile,round,initial:initial.idle,mode,...r});
      save(tag+'.json', rows);
      if ((phase==='flight' && fps<minFPS) || (phase==='entry' && gap.max>maxEntry)) failed=true;
    };
    record(await sample(page,'chase',Math.min(ms,3000)));
    record(await sample(page,'entry',2200,async()=>{
      await page.evaluate(() => {
        const g=window.__game;
        function check() {
          if (g.cameraRig.view==='cockpit' && g.rig.cockpitReady && g.displays.length) {
            g.__benchReadyAt=window.__perf.realNow();
            window.__perf.wrapPerAircraft();
          } else requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
      });
      await page.keyboard.press('t');
    }));
    await page.waitForFunction(()=>window.__game.rig.cockpitReady && window.__game.displays.length>0,null,{timeout:45000});
    const stable = await settle(page,{minMs:2600,maxMs:24000,quietMs:950});
    if (!initial.idle || !stable.idle) console.warn('Streaming did not settle',profile,aircraft,initial.idle,stable.idle);
    record(await sample(page,'steady',Math.min(ms,5500)));
    if (flag('--shots')) await page.screenshot({path:OUT+'/'+tag+'-'+profile+'-'+aircraft+'-'+round+'.png'});
    await page.evaluate(() => {
      const fl=window.__game.flight;
      if (!fl.__perfStep) throw Error('missing flight step');
      fl.step=fl.__perfStep;
      delete fl.__perfStep;
    });
    record(await sample(page,'flight',ms));
    if (log.errors.length||log.http.length) throw Error([...log.errors,...log.http].slice(0,5).join(' '));
  } finally { await browser.close(); }
}

for (let round=1; round<=rounds; round++) {
  for (const profile of profiles) {
    for (const jet of (round%2 ? jets : [...jets].reverse())) await run(profile,jet,round);
  }
}
if (failed) {
  console.error('Cockpit entry or flight exceeded a requested limit.');
  process.exitCode=2;
}
