// Voice and equipment cues only observe the current service. They never
// advance the turnaround, apply a brake, or grant pushback clearance.
export function apronEvents(t, prev, emit) {
  const changed = t.phase !== prev.phase;
  const say = (id, ttl = 4) => emit(id, ttl);
  const sound = id => emit(id, 0);
  if (changed && !t.aborting) {
    switch (t.phase) {
      case 'taxi': say('remain'); break;
      case 'parked': say('park'); break;
      case 'connect': say('stop'); break;
      case 'docking': say('arrival', 5); say('door', 8); break;
      case 'unloading': if (t.count) sound('belt'); break;
      case 'load': if (prev.phase === 'refuel') say('done'); break;
      case 'loading':
        if (t.count) sound('belt');
        say('welcome'); break;
      case 'loaded': say('boarded'); break;
      case 'disconnect': prev.boarded = prev.phase === 'loaded'; break;
      case 'hook': say('request'); break;
      case 'push': sound('pin'); if (t.path) say('ready'); break;
      case 'towing': say('release'); say('moving',6); break;
      case 'unhook': say('end'); say('set',6); break;
      case 'start': say('clear'); say('thanks',5); break;
      case 'starting': say('starting',6); break;
    }
  }
  // The tug is stationary for the brake readback. Let the pilot finish
  // before the crew pulls the pin. Never call a cancelled departure secure.
  if (t.phase === 'unhook' && t.progress >= .46 && (changed || prev.progress < .46)) sound('pin');
  if (t.phase === 'disconnect' && !t.aborting && prev.boarded && t.progress >= .27) {
    prev.boarded = false;
    say('secure');
  }
  // The tanker is still driving for the first third of the phase.
  if (!t.aborting && t.phase === 'refuel' && t.progress >= 1/3 && t.progress < 2/3 &&
      (changed || prev.progress < 1/3)) {
    sound('pump'); say('fuel');
  }
  if (t.phase === 'docking' && t.dock >= .64 && prev.dock < .64) sound('lift');
  if (t.phase === 'docking' && t.dock === 1 && prev.dock < 1) sound('seal');
  if (changed && t.phase === 'disconnect' && t.dock === 1) sound('seal');
  if (t.phase === 'disconnect' && t.dock < 1 && prev.dock === 1) sound('lift');
  prev.phase = t.phase;
  prev.progress = t.progress;
  prev.dock = t.dock;
}

// One shared decoded buffer per audio context, lazy on the first ground
// request. Speech, machinery and flight warnings use separate gain paths.
export function createApronMix(ctx, output, trace, read = () => import('./apron-clips.js')) {
  let sheet, buffer, loading = false, retry = 0, trip, prev, current, nextAt = 0;
  let cabin, monitor, voice = 0, ambient = 0, departing = false;
  const queue = [], fx = new Map();
  const filter = (kind, hz) => {
    const node = ctx.createBiquadFilter();
    node.type = kind; node.frequency.value = hz; node.Q.value = .56;
    return node;
  };
  // A single short mono noise bed per context. Only keyed calls use it.
  // The carrier, open/close bursts and the voice pass through the same
  // receiving filters and the same interruptible volume envelope.
  let carrier, curve;
  function radio(track, hp, lp, duration, ground) {
    if (!carrier) {
      carrier=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.41),ctx.sampleRate);
      const noise=carrier.getChannelData(0);
      for(let i=0;i<noise.length;i++)noise[i]=Math.random()*2-1;
      curve=Float32Array.from({length:1025},(_,i)=>.39*Math.tanh((i/512-1)*4.3));
    }
    const band=filter('peaking',ground?1580:1670), mic=ctx.createWaveShaper();
    band.Q.value=1.08;
    band.gain.value=ground?4.4:2.6;
    mic.curve=curve;
    const receive=filter('lowpass',ground?3030:3890);
    hp.connect(band).connect(mic).connect(receive).connect(lp);
    const squelch=ctx.createBufferSource(), gain=ctx.createGain(), env=gain.gain;
    squelch.buffer=carrier; squelch.loop=true;
    const now=ctx.currentTime, end=now+duration, k=ground?1:.55;
    env.setValueAtTime(0,now);
    env.linearRampToValueAtTime(.105*k,now+.011);
    env.exponentialRampToValueAtTime(.010*k,now+.043);
    env.setValueAtTime(.010*k,end-.071);
    env.linearRampToValueAtTime(.13*k,end-.058);
    env.exponentialRampToValueAtTime(.0001,end-.005);
    squelch.connect(gain).connect(hp);
    squelch.start(now,Math.random()*.32);
    squelch.stop(end);
    track.radio={squelch,nodes:[squelch,gain,mic,band,receive]};
  }
  function fetchBank() {
    if (buffer || loading || ctx.currentTime < retry) return;
    loading = true;
    read().then(async data => {
      const bytes = Uint8Array.from(atob(data.mp3), c => c.charCodeAt(0));
      const decoded = await ctx.decodeAudioData(bytes.buffer);
      sheet = data.cues; buffer = decoded;
    }).catch(() => { retry = ctx.currentTime + 30; }).finally(() => { loading = false; });
  }
  function stop(track) {
    if (!track || track.ending) return;
    track.ending = true;
    const t = ctx.currentTime;
    track.level.gain.setTargetAtTime(0, t, .009);
    try { track.radio?.squelch.stop(t+.04); track.source.stop(t + .04); } catch { /* already ended */ }
  }
  function silence() {
    stop(current); current = null; queue.length = 0;
    for (const a of fx.values()) stop(a);
    fx.clear(); nextAt = 0;
  }
  function reset() {
    silence(); trip = null; prev = null; departing = false;
  }
  function levelFor(a) {
    if (!a.fx) return voice * (cabin ? .94 : monitor ? .69 : 0);
    const base = a.key === 'diesel' ? .42 : a.key === 'pin' ? .72 : .64;
    const duck = current && (a.key === 'pin' || a.key === 'pump' || a.key === 'seal') ? .60 : 1;
    return base * ambient * (cabin ? .24 : 1) * duck;
  }
  function adjust(track) {
    const target = levelFor(track);
    if (target !== track.target) {
      track.level.gain.setTargetAtTime(target,ctx.currentTime,.032);
      track.target = target;
    }
    const hz = cabin ? 1150 : 9700;
    if (track.fx && track.hz !== hz) {
      track.lp.frequency.setTargetAtTime(hz,ctx.currentTime,.055);
      track.hz = hz;
    }
  }
  function play(key, loop = false) {
    const [offset, length, role] = sheet[key], sound = role === 'fx';
    const source = ctx.createBufferSource(), level = ctx.createGain();
    const pa = role === 'cabin' && key !== 'boarded' && key !== 'secure';
    const keyed=role==='ground' || role==='pilot' && key!=='starting';
    const hp = filter('highpass', {cabin:pa?310:250, ground:425, pilot:keyed?280:135, fx:50}[role]);
    const lp = filter('lowpass', {cabin:pa?4000:5100, ground:3050, pilot:keyed?3970:7400, fx:cabin?1150:9700}[role]);
    const track = { source, level, key, lp, fx:sound };
    level.gain.value = 0;
    source.buffer = buffer;
    source.connect(hp);
    // Each clip has 250 ms of guard silence on both sides. Put PTT edges
    // in the guard, never on the first consonant or last syllable.
    const lead=keyed ? .05 : 0, span=keyed?length+.13:length;
    if(keyed)radio(track,hp,lp,span,role==='ground');
    else hp.connect(lp);
    lp.connect(level).connect(output);
    adjust(track);
    if (sound) { stop(fx.get(key)); fx.set(key,track); }
    else current = track;
    source.onended = () => {
      track.radio?.nodes.forEach(n=>n.disconnect());
      source.disconnect(); hp.disconnect(); lp.disconnect(); level.disconnect();
      if (fx.get(key) === track) fx.delete(key);
      if (current === track) { current = null; nextAt = ctx.currentTime + (key === 'welcome' ? 1.75 : key === 'boarded' ? 1.25 : .26); }
    };
    if (loop) {
      source.loopStart = offset; source.loopEnd = offset + length;
      source.loop = true; source.start(0,offset);
    } else source.start(0,offset-lead,span);
    trace(sound ? 'apron-fx' : 'apron-voice',key,{ role, view:cabin?'cockpit':monitor?'service':'exterior' });
  }
  function emit(id, ttl) {
    if (ttl) {
      if (voice && (cabin || monitor)) queue.push({id, until:ctx.currentTime + ttl});
    } else if (buffer && ambient) {
      play(id);
      if (id === 'pin' || id === 'pump') nextAt = Math.max(nextAt,ctx.currentTime + .24);
    }
  }
  function update(t, inside, watch, vol, speak, alert, flight) {
    cabin = inside; monitor = watch;
    voice = speak && vol.voice > 0 ? vol.voice ** 2 : 0;
    ambient = vol.ambient > 0 ? vol.ambient ** 2 : 0;
    if (t !== trip) {
      const taxiOut = trip?.phase === 'done' && prev?.phase === 'route' && !trip.aborting && !trip.reason;
      reset(); trip = t; departing = !t && taxiOut;
      prev = {progress:0,dock:0};
    }
    if (!trip && !departing && !current && !queue.length && !fx.size) return;
    if (flight.crashed || flight.ditched || !flight.onGround) { reset(); return; }
    if (t) {
      if (voice || ambient) fetchBank();
      if (t.aborting && !prev.aborting) { silence(); prev.aborting = true; }
      if (prev.phase !== t.phase) {
        if (t.phase === 'towing') {
          queue.length = 0;
          if (current?.key === 'ready' || current?.key === 'request') { stop(current); current = null; }
        }
        if (t.phase === 'disconnect') stop(fx.get('pump'));
        if (prev.phase === 'loading' || prev.phase === 'unloading') stop(fx.get('belt'));
      }
      apronEvents(t, prev, emit);
      if (t.phase === 'towing' && !t.aborting && t.towSpeed > .08 && ambient && buffer) {
        if (!fx.has('diesel')) play('diesel',true);
        if (fx.has('diesel')) {
          const track=fx.get('diesel'), rate=.87 + Math.min(.23,t.towSpeed*.1);
          if (Math.abs(rate-(track.rate||0))>.015) {
            track.source.playbackRate.setTargetAtTime(rate,ctx.currentTime,.18);
            track.rate=rate;
          }
        }
      } else stop(fx.get('diesel'));
    } else if (departing && flight.groundSpeed > 2.5) {
      departing=false; emit('seats',4);
    }
    for (const track of fx.values()) if (!track.ending) adjust(track);
    if (!voice || !(cabin || monitor) || alert) {
      if (current) { stop(current); current = null; nextAt = ctx.currentTime + .2; }
      if (!voice || !(cabin || monitor)) queue.length = 0;
      return;
    }
    if (current) adjust(current);
    while (queue.length && queue[0].until < ctx.currentTime) queue.shift();
    if (buffer && !current && queue.length && ctx.currentTime >= nextAt) play(queue.shift().id);
  }
  return {update,reset,silence};
}
