// Clean pilot and base performances made with Sound, edited and filtered for the flight radio.
// A single clip bank feeding the same mixer as the aircraft. Never play a stale call after a reset.
const src = new URL('./rearm.mp3', import.meta.url).href;
const cues = {
  empty:[0,3.8341], same:[4.0341,1.945], air:[6.1791,2.1221], mixed:[8.5012,2.133],
  bomb:[10.8342,1.6556], missile:[12.6898,2.036], parked:[14.9258,3.352],
  copy:[18.4778,4.1478], loading:[22.8256,3.7188], loaded:[26.7444,3.3004], cancel:[30.2448,1.9373],
};
export function requestLine({ same, list }) {
  if (same) return 'same';
  const missiles = list.filter(p => /^(aim|som|gokdogan|bozdogan)/.test(p.id));
  if (!missiles.length) return 'bomb';
  if (missiles.length < list.length) return 'mixed';
  return missiles.some(p => p.id.startsWith('som')) ? 'missile' : 'air';
}
export function rearmRadio(audio) {
  let bank, serial = 0;
  const sources = new Set();
  function stop() {
    serial++;
    for (const node of sources) { node.stop(); node.disconnect(); }
    sources.clear();
  }
  function prepare() {
    if (!audio.context || !audio.input) return;
    return bank ??= fetch(src).then(r => r.arrayBuffer()).then(buf => audio.context.decodeAudioData(buf))
      .catch(e => { console.warn('[rearm] radio', e); bank = null; });
  }
  async function play(...keys) {
    stop();
    const id = serial, buffer = await prepare();
    if (id !== serial || !buffer || audio.muted) return;
    // The mixer resumes asynchronously when the pilot closes the editor. Wait for
    // that resume, never resume the device ourselves or replay through a later unmute.
    for (let i = 0; i < 18 && id === serial && !audio.muted && audio.context.state === 'suspended'; i++)
      await new Promise(resolve => setTimeout(resolve, 40));
    if (id !== serial || audio.muted || audio.context.state !== 'running') return;
    let start = audio.context.currentTime + .025;
    for (const key of keys) {
      const [offset, duration] = cues[key];
      const node = audio.context.createBufferSource();
      node.buffer = buffer;
      node.connect(audio.input);
      node.onended = () => { node.disconnect(); sources.delete(node); };
      sources.add(node);
      node.start(start, offset, duration);
      start += duration + .15;
    }
  }
  return { prepare, play, stop };
}
