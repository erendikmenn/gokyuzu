// Original Sound dialogue, stored dry. Key one transmission per speaker
// through the game's pilot/ground receiver, including its PTT noise and gain.
import { transmit } from '../audio/atc-bank.js';
import { apronSpeaking } from '../audio/atc-radio.js';

const src = new URL('./rearm.mp3', import.meta.url).href;
const rate = 24000;
// Start and length in mono samples. Guard gaps are not part of the spoken clips.
const cues = {
  inbound:[0,76089], repeat:[79929,45288], f16air:[129057,73521], f16strike:[206418,85617],
  f4air:[295875,75154], f4strike:[374869,57817], kaanair:[436526,64977], kaanstrike:[505343,79603],
  amend:[588786,51673], withdraw:[644299,57178], park:[705317,55147], repeatCopy:[764304,84474],
  airCopy:[852618,83770], strikeCopy:[940228,76048], copyAll:[1020116,77112], hold:[1101068,75046],
  ready:[1179954,71741], air:[1255535,51104], mixed:[1310479,49196], bomb:[1363515,40548],
  missile:[1407903,48750], cancel:[1460493,47731],
};
const gap = .065, edge = .11;
const span = keys => keys.reduce((n,key)=>n+cues[key][1]/rate+gap,2*edge-gap);
function assemble(ctx, bank, keys) {
  const hz = bank.sampleRate, pcm = bank.getChannelData(0);
  const out = ctx.createBuffer(1,Math.ceil(hz*span(keys)),hz);
  let offset = edge;
  for (const key of keys) {
    const [p,n] = cues[key], start = Math.round(p*hz/rate);
    out.getChannelData(0).set(pcm.subarray(start,start+Math.round(n*hz/rate)), Math.round(offset*hz));
    offset += n/rate+gap;
  }
  return out;
}

// Keep the exact calls tied to the manifest. A custom mix must never read back
// the counts of a different preset, even if the two use the same ammunition.
const specific = {
  'aim120c:4,aim9x:2':'f16air',
  'aim120c:2,aim9x:2,mk82:6':'f16strike',
  'aim7:4,aim9m:4':'f4air',
  'mk82:6':'f4strike',
  'bozdogan:4,gokdogan:4':'kaanair',
  'bozdogan:2,gokdogan:2,hgk84:4':'kaanstrike',
};
export function requestLine({same,list}) {
  if (same) return 'repeat';
  const match = specific[list.map(p=>p.id+':'+p.count).sort().join(',')];
  if (match) return match;
  const missiles = list.filter(p => /^(aim|som|gokdogan|bozdogan)/.test(p.id));
  if (!missiles.length) return 'bomb';
  if (missiles.length < list.length) return 'mixed';
  return missiles.some(p => p.id.startsWith('som')) ? 'missile' : 'air';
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
    current = { ...turn, delay:0, left:Math.max(2.6,span(turn.keys)+.3), textOnly:silent() || !turn.keys.length };
    caption(turn);
  }
  function play(turns, serviceUpdate = false) {
    // A parked aircraft may finish loading before the controller finishes
    // reading back a long list. Supersede queued service reports only.
    if (serviceUpdate && (current?.role === 'Pilot' || current?.readback)) {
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
        const remaining = c.left;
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
          const buffer = assemble(audio.context,decoded,c.keys);
          c.started = true;
          c.cut = send(audio,c.role,buffer,()=>{ c.cut = null; c.left = .28; });
        } catch (error) {
          c.textOnly = true;
          console.warn('[rearm] transmit',error);
        }
      }
    }
    c.left -= dt;
    if (!c.cut && c.left <= 0) advance();
  }
  return { play, prepare, update, stop, get active() { return !!current; } };
}
