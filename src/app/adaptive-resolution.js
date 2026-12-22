// Dynamic resolution, judged on 1 s windows of flight frames against the rate the pacer aims at (30 on phones, the
// display's rate on desktops): fewer pixels when the frames come too slowly although the main thread is not the reason
// (GPU / compositor bound: WebGL calls are queued, so a GPU-bound frame shows as late frames, not as main-thread time),
// more again after a sustained smooth period. Never for a CPU-bound device (the frame's main-thread work takes half the
// budget: fewer pixels would only blur the picture) or a window with a streaming / shader-compile hitch (> 50 ms).
// A drop that buys nothing is undone: the fps of the window that started the first drop from full resolution is kept;
// after DROP_JUDGE_S at the floor, frames still slower than DROP_GAIN × that fps mean the device is not limited by its pixels
// (30 % of the Intel iGPU sessions on low sat at 0.6 at 45 fps, full resolution gives 60): back to full resolution and no
// further drops in this page.
export const DROP_JUDGE_S = 20, DROP_GAIN = 1.15;

/**
 * limits: () → { min, max } pixel ratios (they change with the preset); apply(pr): set it on the renderer.
 * step({ fps, span, cpuMs, target, hitch }) once per judged window (hitch: also the start-up seconds).
 */
export function createAdaptiveResolution({ limits, apply }) {
  let pr = limits().max;
  let smoothFor = 0, sinceDrop = 99, fpsBeforeDrop = 0, floorSecs = 0, floorFrames = 0, dropsOff = false;
  const set = (v) => { pr = v; apply(v); };
  return {
    get pixelRatio() { return pr; },
    get debug() { return { fpsBeforeDrop, floorSecs, dropsOff }; },
    /** The preset changed: keep the ratio inside the new limits. */
    relimit() { const { min, max } = limits(); set(Math.min(Math.max(pr, min), max)); },
    step({ fps, span, cpuMs, target, hitch = false }) {
      const { min, max } = limits();
      if (max === min) return;
      if (hitch || !(target > 0)) { smoothFor = 0; return; }
      sinceDrop += span;
      const budget = 1000 / target;
      if (fpsBeforeDrop && !dropsOff && pr <= min + 1e-6) {
        floorSecs += span; floorFrames += fps * span;
        if (floorSecs >= DROP_JUDGE_S) {
          if (floorFrames / floorSecs < fpsBeforeDrop * DROP_GAIN) { dropsOff = true; smoothFor = 0; set(max); return; }
          fpsBeforeDrop = 0;   // it helped: keep adapting as before
        }
      } else { floorSecs = 0; floorFrames = 0; }
      if (!dropsOff && fps < target * 0.83 && cpuMs < budget * 0.5 && pr > min) {
        if (pr >= max - 1e-6 && !fpsBeforeDrop) fpsBeforeDrop = fps;
        set(Math.max(min, pr - 0.15));
        smoothFor = 0; sinceDrop = 0;
      } else if (fps > target * 0.975 && pr < max) {
        smoothFor += span;
        if (smoothFor > 8 && sinceDrop > 20) { set(Math.min(max, pr + 0.1)); smoothFor = 0; }
      } else smoothFor = 0;
    },
  };
}
