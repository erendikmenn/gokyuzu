// One prioritised cockpit cue. Silence on pause, mute or a higher-priority voice.
import { combatSamples } from './combat-tones.js';

export function combatLoop(audio) {
  const buffers = new Map(), prepared = new Map();
  let playing;
  // A direct launch can finish loading before the first user gesture.
  // Synthesise without an AudioContext, then transfer once on first play.
  async function prepare(modes) {
    for (const mode of modes) {
      if (buffers.has(mode) || prepared.has(mode)) continue;
      await new Promise(resolve => setTimeout(resolve,0));
      prepared.set(mode, combatSamples(mode,24000));
    }
  }
  function stop() {
    if (!playing) return;
    const { source, gain } = playing, t = source.context.currentTime;
    playing = null;
    gain.gain.setTargetAtTime(0,t,.012);
    source.stop(t+.06);
  }
  function update(mode) {
    const ctx = audio.context;
    if (!mode || !ctx || !audio.input || audio.muted || audio.alertActive || ctx.state !== 'running') return stop();
    if (playing?.mode === mode) return;
    stop();
    if (!buffers.has(mode)) {
      const samples = prepared.get(mode) || combatSamples(mode,24000);
      const buffer = ctx.createBuffer(1,samples.length,24000);
      buffer.getChannelData(0).set(samples);
      buffers.set(mode,buffer);
      prepared.delete(mode);
    }
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffers.get(mode);
    source.loop = true;
    source.connect(gain).connect(audio.input);
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(.23,ctx.currentTime,.02);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
    playing = {mode,source,gain};
  }
  return {prepare,update,stop};
}
