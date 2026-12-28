// Local voices only. An unavailable, blocked or silent speech engine must
// never hold the aircraft or send flight information to a remote service.
const alphabet='Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ');
const digits='zero one two three four five six seven eight niner'.split(' ');
const spell=s=>[...s].map(c=>digits[c] || alphabet[c.charCodeAt(0)-65]).join(' ');
export function speakable(text) {
  return text.replace(/\brunway (\d{1,2})([LRC]?)\b/gi,(_,n,side)=>
    'runway '+spell(n)+({L:' left',R:' right',C:' center'}[side.toUpperCase()]||''))
    .replace(/\b[A-Z0-9]{2,8}\b/g,spell);
}

// The longest voice in the lazy apron bank is 3.14 s. Keep a short guard
// for PTT tails without importing the sound bank before the first service.
export function apronSpeaking(audio) {
  if(!audio?.context || audio.muted)return false;
  const last=audio.trace?.findLast?.(e=>e.kind==='apron-voice');
  return !!last && audio.context.currentTime-last.t<3.4;
}

function volume(state,env) {
  const audio=state.audio;
  if(!audio || audio.muted || state.userMuted || state.paused || state.halted || state.leaving ||
    env.document?.hidden || (audio.context?.state && audio.context.state!=='running') ||
    audio.alertActive || apronSpeaking(audio) || (audio.alertPrefs?.voice||'all')!=='all')return 0;
  const {master=1,voice=1}=audio.volumes||{};
  return .85 * (master*voice)**2;
}

// Never enqueue a backlog. The onend signal belongs to one utterance only,
// so a late callback from an abandoned taxi plan cannot release the next one.
export function createATCRadio(state,env=globalThis) {
  let current=null;
  function release(utterance){
    if(current?.utterance!==utterance)return;
    current=null;
    utterance.onend=utterance.onerror=null;
    env.document?.removeEventListener?.('visibilitychange',stop);
    env.removeEventListener?.('pagehide',stop);
  }
  function stop(){
    if(!current)return;
    const {synth,utterance}=current;
    release(utterance);
    try { synth.cancel(); } catch { /* browser may already be closing */ }
  }
  function play(role,text) {
    const level=volume(state,env);
    if(!level || current)return false;
    try {
      const synth=env.speechSynthesis;
      if(!synth || synth.speaking || synth.pending || synth.paused)return false;
      const voices=synth.getVoices().filter(v=>v.localService && /^en(?:[-_]|$)/i.test(v.lang));
      if(!voices.length)return false;
      const utterance=new env.SpeechSynthesisUtterance(speakable(text));
      const index=role==='Pilot'?0:role==='Ground'?1:2;
      const voice=voices[index]||voices[1]||voices[0];
      utterance.voice=voice;
      utterance.lang=voice.lang;
      utterance.volume=level;
      utterance.rate=1.03;
      utterance.pitch=[.92,1.06,1][index];
      utterance.onend=utterance.onerror=()=>release(utterance);
      current={synth,utterance,level};
      env.document?.addEventListener?.('visibilitychange',stop);
      env.addEventListener?.('pagehide',stop);
      synth.speak(utterance);
      return true;
    } catch { stop();return false; }
  }
  function busy(){
    if(current && volume(state,env)!==current.level)stop();
    return !!current;
  }
  return {play,stop,busy};
}
