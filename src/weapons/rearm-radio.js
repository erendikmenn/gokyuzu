// Original Sound dialogue, stored dry. Key one transmission per speaker
// through the game's pilot/ground receiver, including its PTT noise and gain.
import { transmit } from '../audio/atc-bank.js';
import { apronSpeaking } from '../audio/atc-radio.js';

const src = new URL('./rearm.mp3', import.meta.url).href;
const rate = 24000;
// Start and length in mono samples. Guard gaps are not part of the spoken clips.
const cues = {
  // Skip “Winchester” in the same take when the gun or external stores still have rounds.
  'ops':[0,29952], 'return':[48480,27609],
  'inbound':[0,76089], 'repeat':[79209,45288], 'park':[127617,55147], 'amend':[185884,51673],
  'withdraw':[240677,57178], 'hold':[300975,75046], 'ready':[379141,71741], 'cancel':[454002,47731],
  'request':[504853,22108], 'readback':[1215514,48370], 'confirm':[1267004,28741],
  'p:2':[530081,9994], 'p:aim9x':[543195,30325], 'p:4':[576640,12043], 'p:aim120c':[591803,37918],
  'p:1':[632841,11908], 'p:aim7':[647869,31617], 'p:3':[682606,11145], 'p:aim9m':[696871,29608],
  'p:5':[729599,12254], 'p:mk82':[744973,28690], 'p:6':[776783,13179], 'p:mk84':[793082,29432],
  'p:8':[825634,10231], 'p:gbu12':[838985,32446], 'p:7':[874551,11621], 'p:lgk82':[889292,36232],
  'p:hgk82':[928644,36812], 'p:kgk82':[968576,35552], 'p:hgk84':[1007248,37607], 'p:teber82':[1047975,35231],
  'p:som':[1086326,14315], 'p:somj':[1103761,28406], 'p:bozdogan':[1135287,30058], 'p:and':[1168465,10630],
  'p:gokdogan':[1182215,30179],
  'g:1':[1298865,11052], 'g:2':[1313037,11143], 'g:3':[1327300,11626], 'g:4':[1342046,12151],
  'g:5':[1357317,12946], 'g:6':[1373383,14097], 'g:7':[1390600,13546], 'g:8':[1407266,10657],
  'g:and':[1421043,10354], 'g:aim9x':[1434517,30559], 'g:aim9m':[1468196,29666], 'g:aim120c':[1500982,37946],
  'g:aim7':[1542048,31619], 'g:mk82':[1576787,29708], 'g:mk84':[1609615,30461], 'g:gbu12':[1643196,31493],
  'g:lgk82':[1677809,36417], 'g:hgk82':[1717346,36017], 'g:kgk82':[1756483,36300], 'g:hgk84':[1795903,35219],
  'g:teber82':[1834242,33098], 'g:som':[1870460,12058], 'g:somj':[1885638,22939], 'g:bozdogan':[1911697,30907],
  'g:gokdogan':[1945724,32371],
  'landing':[1981215,63735], 'repeatLanding':[2048070,17912], 'sign':[2069102,14798], 'pilot:0':[2087020,9228],
  'pilot:1':[2099368,6111], 'pilot:2':[2108599,6953], 'pilot:3':[2118672,8186], 'pilot:4':[2129978,7905],
  'pilot:5':[2141003,8254], 'pilot:6':[2152377,9420], 'pilot:7':[2164917,8817], 'pilot:8':[2176854,6411],
  'pilot:9':[2186385,8784], 'pilot:L':[2198289,8163], 'pilot:R':[2209572,8599], 'pilot:C':[2221291,10465],
  'assign':[2234876,37090], 'cleared':[2275086,23164], 'tower:0':[2301370,9869], 'tower:1':[2314359,6839],
  'tower:2':[2324318,7373], 'tower:3':[2334811,7737], 'tower:4':[2345668,8141], 'tower:5':[2356929,9020],
  'tower:6':[2369069,9288], 'tower:7':[2381477,9241], 'tower:8':[2393838,7044], 'tower:9':[2404002,8453],
  'tower:L':[2415575,8689], 'tower:R':[2427384,9013], 'tower:C':[2439517,11013],
};
const edge = .11;
const quantity = /^[pg]:\d+$/;
function pause(key, next) {
  if (next === 'cleared' || next === 'sign') return .055;
  if (key === 'repeatLanding') return .04;
  if (next.startsWith('tower:') || next.startsWith('pilot:')) return 0;
  if (quantity.test(key)) return 0; // keep the quantity with the name
  if (key.endsWith(':and') || key === 'request') return .025;
  if (next === 'confirm') return .18;
  return .105;
}
function schedule(keys) {
  const marks = [];
  let time = edge;
  const clips = keys.map((key,i) => {
    const [start,length] = cues[key];
    const at = time;
    if (quantity.test(key) || key === 'confirm') marks.push(at);
    time += length / rate + (i+1 < keys.length ? pause(key,keys[i+1]) : 0);
    return { start, length, at };
  });
  return { clips, marks, duration:time + edge };
}
function assemble(ctx, bank, plan) {
  const hz = bank.sampleRate, pcm = bank.getChannelData(0);
  const out = ctx.createBuffer(1,Math.ceil(hz*plan.duration),hz);
  for (const clip of plan.clips) {
    const start = Math.round(clip.start*hz/rate);
    const samples = pcm.subarray(start,start+Math.round(clip.length*hz/rate));
    out.getChannelData(0).set(samples, Math.round(clip.at*hz));
  }
  return out;
}

// Audio and captions share one turn. A pilot can interrupt an earlier request.
// Only the buffer is cached. A late decode cannot bring an old call back to life.
export function rearmRadio(audio, caption, send = transmit) {
  let decoded, loading, current;
  const waiting = [];
  const silent = () => audio.muted || audio.radioVoiceGain === 0 || !audio.context || !audio.input;
  function prepare() {
    if (silent()) return;
    return loading ??= fetch(src).then(r=>{
      if (r.ok === false) throw Error('Rearm voice bank unavailable');
      return r.arrayBuffer();
    }).then(b=>audio.context.decodeAudioData(b)).then(b=>{ decoded = b; })
      .catch(e=>{ loading = null; console.warn('[rearm] radio',e); });
  }
  function stop() {
    waiting.length = 0;
    const old = current;
    current = null;
    old?.cut?.();
  }
  function advance() {
    const turn = waiting.shift();
    if (!turn) { current = null; return; }
    const plan = schedule(turn.keys);
    current = { ...turn, plan, delay:0, elapsed:0, next:0, left:Math.max(2.6,plan.duration+.3),
      textOnly:silent() || !turn.keys.length, follow:caption(turn) };
  }
  function play(turns, serviceUpdate = false) {
    // A parked aircraft may finish loading before the controller finishes
    // reading back a long list. Supersede queued service reports only.
    if (serviceUpdate && !current?.tower && (current?.role === 'Pilot' || current?.readback)) {
      const reply = waiting.filter(turn => turn.readback);
      waiting.splice(0,waiting.length,...reply,...turns);
      return;
    }
    stop();
    prepare();
    waiting.push(...turns);
    advance();
  }
  function update(dt) {
    const c = current;
    if (!c || !(dt > 0)) return;
    const priority = audio.alertActive || apronSpeaking(audio);
    if (silent() || (c.cut && priority)) {
      c.textOnly = true;
      if (c.cut) {
        const remaining = c.plan.duration - c.elapsed + .28;
        c.cut();
        c.cut = null;
        c.left = Math.max(.28,remaining);
      }
    }
    if (!c.textOnly && !c.started) {
      // Wait for the mixer after the editor closes. Keep captions running
      // independently if audio is unavailable or an aircraft warning has priority.
      if (priority || !decoded || audio.context.state !== 'running') {
        c.delay += dt;
        if (c.delay < 1.35) return;
        c.textOnly = true;
      } else {
        try {
          const buffer = assemble(audio.context,decoded,c.plan);
          c.started = true;
          c.startAt = audio.context.currentTime;
          c.cut = send(audio,c.role,buffer,()=>{ c.cut = null; c.left = .28; });
        } catch (error) {
          c.textOnly = true;
          console.warn('[rearm] transmit',error);
        }
      }
    }
    // Match the receiver's clock even when the flight simulation speeds up.
    // Muted calls keep the same highlights without needing an AudioContext.
    c.elapsed = c.cut ? audio.context.currentTime - c.startAt : c.elapsed + dt;
    while (c.next < c.plan.marks.length && c.elapsed >= c.plan.marks[c.next]) {
      if (typeof c.follow === 'function') c.follow(c.next);
      c.next++;
    }
    c.left -= dt;
    if (!c.cut && c.left <= 0) advance();
  }
  return { play, prepare, update, stop, get active() { return !!current; }, get tower() { return !!current?.tower; } };
}
