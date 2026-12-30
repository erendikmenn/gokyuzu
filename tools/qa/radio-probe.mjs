// Playwright init script. Does not connect any node to a hardware sink.
// In diagnostic mode find the final gain feeding the game's mix. Meter
// that branch only, so a silent clearance cannot pass on engine noise.
export function observeBuffers(measureMix) {
  const edges = new WeakMap();
  const connect = AudioNode.prototype.connect;
  if (measureMix) AudioNode.prototype.connect = function (...args) {
    const result = connect.apply(this, args);
    if (args[0] instanceof AudioNode) {
      if (!edges.has(this)) edges.set(this, new Set());
      edges.get(this).add(args[0]);
    }
    return result;
  };
  const branch = (node,mix,seen=new Set()) => {
    if (!node || seen.has(node) || seen.size > 28) return;
    seen.add(node);
    for (const out of edges.get(node) || []) {
      if (out === mix) return node;
      const found = branch(out,mix,seen);
      if (found) return found;
    }
  };
  // Match actual buffer starts to the labelled apron events in collect().
  // Record only timing and levels. The test never saves or plays the samples.
  const start = AudioBufferSourceNode.prototype.start;
  const clips = window.__clips = [];
  AudioBufferSourceNode.prototype.start = function (...args) {
    const result = start.apply(this, args);
    const sprite = args.length >= 3 && this.buffer?.duration > 10;
    const oneShot = !args.length && !this.loop && this.buffer?.duration > .35 && this.buffer.duration <= 24;
    if ((sprite || oneShot) && clips.length < 400) {
      const [when = 0, offset = 0, duration = this.buffer.duration] = args;
      const rate = this.buffer.sampleRate, samples = this.buffer.getChannelData(0);
      let peak = 0, energy = 0, count = 0;
      const end = Math.min(samples.length, (offset + duration) * rate);
      for (let i = Math.floor(offset * rate); i < end; i += 8) {
        peak = Math.max(peak, Math.abs(samples[i]));
        energy += samples[i] * samples[i];
        count++;
      }
      const row = { sprite, offset, duration, wall: performance.now(), start: Math.max(when, this.context.currentTime),
        t: this.context.currentTime, state: this.context.state, rate: this.playbackRate.value,
        peak, rms: Math.sqrt(energy / Math.max(1,count)) };
      clips.push(row);
      const mix = measureMix && window.__game?.audio?.input;
      const level = oneShot && mix && branch(this,mix);
      if (level) {
        const scope = this.context.createAnalyser();
        scope.fftSize = 1024;
        const v = new Float32Array(scope.fftSize);
        row.mixed = { gain: level.gain?.value, peakRms:0, nonSilent:0, ticks:0 };
        connect.call(level,scope);
        const timer = setInterval(() => {
          scope.getFloatTimeDomainData(v);
          let e = 0;
          for (const sample of v) e += sample * sample;
          const rms = Math.sqrt(e / v.length);
          row.mixed.peakRms = Math.max(row.mixed.peakRms, rms);
          if (rms > .001) row.mixed.nonSilent++;
          row.mixed.ticks++;
        }, 90);
        this.addEventListener('ended', () => {
          clearInterval(timer);
          try { level.disconnect(scope); } catch { /* voice already disconnected */ }
        }, { once: true });
      }
      this.addEventListener('ended', () => { row.end = this.context.currentTime; row.endWall = performance.now(); });
    }
    return result;
  };
}
