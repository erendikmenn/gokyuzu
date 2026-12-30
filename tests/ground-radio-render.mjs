// OfflineAudioContext -> PCM diagnostics. No microphone, no loudspeaker,
// no outside requests, no operating-system speech engine.
import { chromium,webkit } from 'playwright';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const lines=[
  ['Pilot','Istanbul Ground, Turkish 350 Heavy, stand D16, request pushback.'],
  ['Ground','Turkish 350 Heavy, pushback approved, face northeast.'],
  ['Pilot','Pushback approved, face northeast, Turkish 350 Heavy.'],
  ['Pilot','Sabiha Tower, Turkish 350 Heavy, holding short of runway 06R, ready for departure.'],
  ['Tower','Turkish 350 Heavy, runway 06R, line up and wait.'],
  ['Pilot','Line up and wait, runway 06R, Turkish 350 Heavy.'],
  ['Tower','Turkish 350 Heavy, runway 06R, cleared for takeoff.'],
  ['Pilot','Cleared for takeoff, runway 06R, Turkish 350 Heavy.'],
  ['Pilot','San Francisco Tower, Turkish 350 Heavy, on final, runway 28R.'],
  ['Tower','Turkish 350 Heavy, runway 28R, cleared to land.'],
  ['Pilot','Cleared to land, runway 28R, Turkish 350 Heavy.'],
  ['Pilot','EDDF Tower, Irtifa 320, going around.'],
  ['Tower','Irtifa 320, roger.'],
  ['Tower','Turkish 350 Heavy, cross runway 01R, cross runway 19R, turn left, vacate runway 28R, hold clear and contact Ground.'],
  ['Pilot','Orly Ground, Irtifa 320, clear of runway 07, request taxi to stand E42.'],
  ['Ground','Irtifa 320, taxi to stand E42.'],
  ['Tower','Irtifa 737, runway 11L, slow to taxi speed. Report ready to vacate.'],
  ['Pilot','San Francisco Tower, Irtifa one, lined up on runway 10R.']
];
const output=process.env.GK_RADIO_OUTPUT;
const browser=await (process.argv.includes('--webkit') ? webkit.launch():chromium.launch({args:['--mute-audio']}));
try {
  const page=await browser.newPage();
  await page.route('**/*',async r=>{
    const path=new URL(r.request().url()).pathname;
    if(path==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if(!/^\/src\/audio\/[a-z-]+\.js$/.test(path))return r.abort();
    await r.fulfill({body:await readFile('.'+path),contentType:'text/javascript'});
  });
  await page.goto('http://127.0.0.1/');
  const results=await page.evaluate(async([lines,save])=>{
    const {loadBank,assembleSpeech,transmit}=await import('/src/audio/atc-bank.js');
    const {speakable,stationFor}=await import('/src/audio/atc-radio.js');
    const rows=[],takes=new Map();
    for(const [role,line] of lines){
      const bank=await loadBank(role,globalThis,speakable(line),stationFor(role,line));
      if(!!bank?.named!==line.startsWith('EDDF Tower,'))throw Error('Unexpected pilot station address');
      if(!bank)throw Error(role+' did not decode');
      if(!!bank.extra!==/\brunway \d{2}[LCR]\b/i.test(line))throw Error('Unexpected side module for '+line);
      if(!!bank.landing!==/on final|cleared to land|going around|roger/i.test(line))throw Error('Unexpected landing module for '+line);
      const take=takes.get(role)??0;
      const buffer=assembleSpeech(new OfflineAudioContext(1,1,24000),speakable(line),bank,take);
      takes.set(role,(take+1)%3);
      if(!buffer)throw Error(line);
      const ctx=new OfflineAudioContext(1,buffer.length+2400,24000);
      const trace=[];
      transmit({context:ctx,input:ctx.destination,radioEvent:(role,e)=>trace.push(e)},role,buffer,()=>{});
      const pcm=(await ctx.startRendering()).getChannelData(0);
      let energy=0,peak=0,quiet=0,run=0;
      const copy=new Int16Array(pcm.length);
      for(let i=0;i<pcm.length;i++){
        copy[i]=Math.round(pcm[i]*32767);
        peak=Math.max(peak,Math.abs(pcm[i]));energy+=pcm[i]**2;
        run=Math.abs(pcm[i])<.025?run+1:0;quiet=Math.max(run,quiet);
      }
      let b='';
      if(save){
        const u=new Uint8Array(copy.buffer);
        for(let i=0;i<u.length;i+=8192)b+=String.fromCharCode(...u.subarray(i,i+8192));
      }
      rows.push({role,offset:bank.offset,rms:Math.sqrt(energy/pcm.length),peak,quiet:quiet/24,
        seconds:buffer.duration,trace,data:save?btoa(b):''});
    }
    return rows;
  },[lines,!!output],{timeout:60000});
  for(const {rms,peak,quiet,trace} of results){
    assert.ok(peak<.96 && rms>.029 && rms<.31 && quiet<690,JSON.stringify({rms,peak,quiet}));
    assert.ok(trace[0].duration>1);
  }
  if(output){
    await mkdir(output,{recursive:true});
    await writeFile(output+'/radio.pcm',Buffer.concat(results.map(r=>Buffer.from(r.data,'base64'))));
    await writeFile(output+'/radio.json',JSON.stringify(results.map(({data,...r},i)=>({...r,line:lines[i][1]})),null,2));
  }
  console.log(browser.browserType().name(),results.length,'lines',results.reduce((n,r)=>n+r.seconds,0).toFixed(1),'seconds, peak',Math.max(...results.map(r=>r.peak)).toFixed(3),'longest quiet (ms)',Math.round(Math.max(...results.map(r=>r.quiet))));
} finally {await browser.close();}
