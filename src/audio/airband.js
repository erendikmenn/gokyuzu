// Narrowband receiver shared by the cockpit, ramp and ground controller.
// Caller owns the lifetime of the source, filters and the carrier nodes.
export function createAirband(ctx) {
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
  return {filter, radio};
}
