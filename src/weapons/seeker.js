import { combatSamples } from '../audio/combat-tones.js';

// This mode only recognises the range's powered target drones.
export const infrared = id => id === 'aim9x' || id === 'aim9m' || id === 'bozdogan';

export function seekerAudio(audio) {
  const buffers = new Map();
  let playing;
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
      const samples = combatSamples('seeker-'+mode,24000);
      const buffer = ctx.createBuffer(1,samples.length,24000);
      buffer.getChannelData(0).set(samples);
      buffers.set(mode,buffer);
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
  return {update,stop};
}
